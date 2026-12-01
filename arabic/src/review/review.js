import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isInstant, isObject, requireValid } from '../core/validation.js';
import { assertMasteryEngineVersion, deriveMastery, evaluateReviewEvidence } from '../mastery/mastery.js';
import { validateStoredRecord } from '../storage/validate-record.js';
import { dueAfter, REVIEW_INTERVAL_DAYS, REVIEW_RULE_VERSION } from './scheduling.js';

function validateStateAndSchedule(state, schedule) {
  validateStoredRecord('skillStates', state);
  assertMasteryEngineVersion(state.engineVersion);
  validateStoredRecord('reviewSchedules', schedule);
  requireValid(['demonstrated', 'retain', 'review-needed'].includes(state.state) && isInstant(state.demonstratedAt)
    && state.profileId === schedule.profileId && state.skillId === schedule.skillId
    && state.skillVersion === schedule.skillVersion && schedule.ruleVersion === REVIEW_RULE_VERSION,
  'Review schedule requires matching demonstrated evidence');
}

function validateDemonstration(input, state, events = []) {
  // Review references are checked by the full replay, not the demonstration-only replay.
  const reviewSessions = new Set(events.map(event => event.sessionId));
  const reviewAttempts = new Set(events.flatMap(event => event.attemptIds));
  const demonstrationState = {
    ...state, sessionIds: state.sessionIds.filter(id => !reviewSessions.has(id)),
    independentAttemptIds: state.independentAttemptIds.filter(id => !reviewAttempts.has(id))
  };
  delete demonstrationState.reviewDueAt;
  const result = deriveMastery({
    ...input, state: demonstrationState, reviewSchedule: undefined, reviewEvents: undefined
  });
  if (!result.ok) throw new FoundationError(result.error.code, result.error.message);
  requireValid(result.value.profileId === state.profileId && result.value.skillId === state.skillId
    && result.value.skillVersion === state.skillVersion, 'Review state does not match the demonstrated skill');
  if (result.value.state !== 'demonstrated'
    || Date.parse(result.value.demonstratedAt) !== Date.parse(state.demonstratedAt)) {
    throw new FoundationError('INSUFFICIENT_EVIDENCE', 'Review requires verified demonstrated evidence');
  }
}

function validateReviewOrder(session, events, eventId) {
  const completedAt = Date.parse(session.completedAt);
  const outOfOrder = events.some(event => {
    const previousCompletedAt = Date.parse(event.completedAt);
    // Equal timestamps are replayed by event ID, not insertion order.
    return completedAt < previousCompletedAt
      || (completedAt === previousCompletedAt && eventId.localeCompare(event.id) < 0);
  });
  if (outOfOrder) throw new FoundationError('CLOCK_ANOMALY', 'Review precedes saved review progress');
}

export function createReviewSchedule(input) {
  try {
    requireValid(isObject(input) && isInstant(input.now), 'A demonstrated skill state and clock are required');
    const { state } = input;
    validateStoredRecord('skillStates', state);
    assertMasteryEngineVersion(state.engineVersion);
    if (state.reviewDueAt) {
      throw new FoundationError('INSUFFICIENT_EVIDENCE', 'An existing review schedule cannot be recreated');
    }
    requireValid(state.state === 'demonstrated' && isInstant(state.demonstratedAt)
      && Date.parse(state.demonstratedAt) <= Date.parse(state.computedAt), 'A demonstrated skill is required');
    if (Date.parse(input.now) < Date.parse(state.computedAt)) {
      throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before saved progress');
    }
    validateDemonstration(input, state);
    const schedule = {
      profileId: state.profileId, skillId: state.skillId, skillVersion: state.skillVersion,
      intervalIndex: 0, dueAt: dueAfter(state.demonstratedAt, 0), lastSuccessfulAt: state.demonstratedAt,
      status: 'scheduled', ruleVersion: REVIEW_RULE_VERSION
    };
    validateStoredRecord('reviewSchedules', schedule);
    return ok(schedule);
  } catch (error) {
    return errorResult(error);
  }
}

export function completeReview(input) {
  try {
    requireValid(isObject(input) && isInstant(input.now) && isId(input.sessionId) && Array.isArray(input.events),
      'Review session, clock and existing events are required');
    const { state, schedule } = input;
    validateStateAndSchedule(state, schedule);
    requireValid(isObject(input.skill) && input.profileId === state.profileId && input.skill.id === state.skillId
      && input.skill.version === state.skillVersion, 'Review belongs to a different profile or skill');
    if (Date.parse(input.now) < Date.parse(schedule.lastSuccessfulAt)
      || Date.parse(input.now) < Date.parse(state.computedAt)) {
      throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before the last saved evidence');
    }
    for (const event of input.events) validateStoredRecord('reviewEvents', event);
    validateDemonstration(input, state, input.events);
    const current = deriveMastery({ ...input, reviewSchedule: schedule, reviewEvents: input.events });
    if (!current.ok) throw new FoundationError(current.error.code, current.error.message);
    const eventId = `review:${input.sessionId}`;
    const existing = input.events.find(event => event.id === eventId);
    if (existing) {
      requireValid(existing.profileId === state.profileId && existing.skillId === state.skillId
        && existing.sessionId === input.sessionId, 'Review event belongs to another session');
      return ok({ event: existing, schedule, state: current.value, alreadyCompleted: true });
    }
    const evidence = evaluateReviewEvidence(input);
    if (!evidence.ok) throw new FoundationError(evidence.error.code, evidence.error.message);
    const { session, outcome, attemptIds } = evidence.value;
    if (Date.parse(session.startedAt) < Date.parse(schedule.lastSuccessfulAt)) {
      throw new FoundationError('CLOCK_ANOMALY', 'Review started before the last successful evidence');
    }
    if (Date.parse(session.startedAt) < Date.parse(schedule.dueAt)) {
      throw new FoundationError('NOT_DUE', 'Review is not yet due');
    }
    validateReviewOrder(session, input.events, eventId);
    const nextIndex = outcome === 'success' ? Math.min(schedule.intervalIndex + 1, REVIEW_INTERVAL_DAYS.length - 1)
      : schedule.intervalIndex;
    const nextSchedule = outcome === 'success'
      ? { ...schedule, intervalIndex: nextIndex, lastSuccessfulAt: session.completedAt,
        dueAt: dueAfter(session.completedAt, nextIndex), status: 'scheduled' }
      : { ...schedule, status: 'due' };
    const event = {
      id: eventId, profileId: state.profileId, skillId: state.skillId, sessionId: session.id,
      dueAt: schedule.dueAt, completedAt: session.completedAt, outcome, attemptIds,
      previousIntervalIndex: schedule.intervalIndex, nextIntervalIndex: nextIndex, ruleVersion: REVIEW_RULE_VERSION
    };
    validateStoredRecord('reviewEvents', event);
    validateStoredRecord('reviewSchedules', nextSchedule);
    const updated = deriveMastery({ ...input, reviewSchedule: nextSchedule, reviewEvents: [...input.events, event] });
    if (!updated.ok) throw new FoundationError(updated.error.code, updated.error.message);
    validateStoredRecord('skillStates', updated.value);
    return ok({ event, schedule: nextSchedule, state: updated.value, alreadyCompleted: false });
  } catch (error) {
    return errorResult(error);
  }
}
