import { assertAssessmentBlueprint, scoreChoice } from '../assessment/assessment.js';
import { canonicalJson } from '../core/json.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isInstant, isObject, isRef, isVersion, requireValid } from '../core/validation.js';
import { dueAfter, REVIEW_INTERVAL_DAYS, REVIEW_RULE_VERSION } from '../review/scheduling.js';
import { validateStoredRecord } from '../storage/validate-record.js';

export const MASTERY_ENGINE_VERSION = '2';
const legacyEngineVersion = '1';
const day = 24 * 60 * 60 * 1000;
const comprehensionConstructs = new Set(['reading-comprehension', 'listening-comprehension']);

export function isSupportedMasteryEngineVersion(version) {
  return version === legacyEngineVersion || version === MASTERY_ENGINE_VERSION;
}

export function assertMasteryEngineVersion(version) {
  if (!isSupportedMasteryEngineVersion(version)) {
    throw new FoundationError('VERSION_UNSUPPORTED', 'Unsupported mastery engine version');
  }
}

export function assertMasteryRubric(skill, rubric, blueprint, unreviewedPreview = false) {
  assertAssessmentBlueprint(blueprint, skill, rubric, unreviewedPreview);
  const rule = rubric.evidence;
  requireValid(isObject(rule) && isVersion(rule.itemsPerSession) && rule.itemsPerSession === blueprint.itemCount,
    'A reviewed session evidence rule is required');
  if (rule.type === 'dimensions') {
    requireValid(rule.type === 'dimensions' && blueprint.responseMode === 'adult-observed'
      && (skill.construct === 'fluency' || comprehensionConstructs.has(skill.construct))
      && isVersion(rule.minimumPassing) && rule.minimumPassing <= rule.itemsPerSession
      && Array.isArray(rule.dimensions) && rule.dimensions.length > 0
      && rule.dimensions.every(dimension => isObject(dimension) && isId(dimension.id)
        && Array.isArray(dimension.passingValues) && dimension.passingValues.length > 0
        && dimension.passingValues.every(isId))
      && new Set(rule.dimensions.map(dimension => dimension.id)).size === rule.dimensions.length,
    'Construct-specific reviewed dimensions are required');
    if (skill.construct === 'fluency') {
      requireValid(['accuracy', 'phrasing', 'self-correction'].every(id =>
        rule.dimensions.some(dimension => dimension.id === id)), 'Fluency requires all three reviewed dimensions');
    }
  } else {
    const floor = comprehensionConstructs.has(skill.construct) ? 0
      : skill.level === 1 && skill.construct === 'recognition' ? 0.85 : 0.8;
    requireValid(rule.type === 'accuracy' && Number.isSafeInteger(rule.minimumCorrect)
      && rule.minimumCorrect >= Math.max(1, Math.ceil(rule.itemsPerSession * floor))
      && rule.minimumCorrect <= rule.itemsPerSession && skill.construct !== 'fluency',
    'Accuracy rule is weaker than the approved minimum');
  }
}

function validateRecords(input) {
  requireValid(isId(input.profileId) && isInstant(input.now) && Array.isArray(input.sessions)
    && Array.isArray(input.attempts) && input.catalog && typeof input.catalog.get === 'function'
    && (input.unreviewedPreview !== true || input.catalog.unreviewedPreview === true),
  'Profile, evidence, catalog and current time are required');
  const sessions = new Map();
  for (const session of input.sessions) {
    validateStoredRecord('sessions', session);
    requireValid(session.profileId === input.profileId && session.skillId === input.skill.id,
      'Session belongs to a different profile or skill');
    requireValid(!sessions.has(session.id), 'Duplicate session ID');
    if (Date.parse(session.startedAt) > Date.parse(input.now)
      || (session.completedAt && Date.parse(session.completedAt) > Date.parse(input.now))) {
      throw new FoundationError('CLOCK_ANOMALY', 'A session is in the future');
    }
    sessions.set(session.id, session);
  }
  const attemptIds = new Set();
  for (const attempt of input.attempts) {
    validateStoredRecord('attempts', attempt);
    const session = sessions.get(attempt.sessionId);
    requireValid(!attemptIds.has(attempt.id) && session && attempt.profileId === input.profileId
      && attempt.skill.id === input.skill.id && attempt.skill.version === input.skill.version
      && attempt.construct === input.skill.construct && attempt.mode === session.mode
      && attempt.rubricId === input.rubric.id
      && (['model', 'guided'].includes(attempt.mode) || attempt.rubricVersion === input.rubric.version)
      && attempt.languagePackId === input.skill.languagePackId
      && attempt.languagePackVersion === input.skill.languagePackVersion, 'Attempt references do not match');
    requireValid(Date.parse(attempt.presentedAt) >= Date.parse(session.startedAt)
      && (!session.completedAt || Date.parse(attempt.respondedAt) <= Date.parse(session.completedAt)),
    'Attempt is outside its session');
    if (Date.parse(attempt.respondedAt) > Date.parse(input.now)) {
      throw new FoundationError('CLOCK_ANOMALY', 'An attempt is in the future');
    }
    attemptIds.add(attempt.id);
  }
  return sessions;
}

function engineVersionFor(input) {
  if (input.state === undefined) {
    if (input.reviewSchedule || (Array.isArray(input.reviewEvents) && input.reviewEvents.length)) {
      throw new FoundationError('VERSION_UNSUPPORTED', 'Saved mastery state is required to replay review history');
    }
    return MASTERY_ENGINE_VERSION;
  }
  validateStoredRecord('skillStates', input.state);
  assertMasteryEngineVersion(input.state.engineVersion);
  requireValid(input.state.profileId === input.profileId && input.state.skillId === input.skill.id
    && input.state.skillVersion === input.skill.version, 'Saved mastery state does not match the evidence');
  if (Date.parse(input.state.computedAt) > Date.parse(input.now)) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before saved mastery progress');
  }
  return input.state.engineVersion;
}

function validatePresentation(session, presentation, now) {
  requireValid(isObject(presentation) && isRef(presentation.item) && isInstant(presentation.presentedAt)
    && Date.parse(presentation.presentedAt) >= Date.parse(session.startedAt)
    && (!session.completedAt || Date.parse(presentation.presentedAt) <= Date.parse(session.completedAt)),
  'Invalid session item presentation');
  if (Date.parse(presentation.presentedAt) > Date.parse(now)) {
    throw new FoundationError('CLOCK_ANOMALY', 'An item presentation is in the future');
  }
}

function collectExposures(input, sessions) {
  const exposures = new Map();
  const add = (sessionId, item, presentedAt) => {
    const entries = exposures.get(item.id) || [];
    entries.push({ sessionId, presentedAt: Date.parse(presentedAt) });
    exposures.set(item.id, entries);
  };
  for (const attempt of input.attempts) add(attempt.sessionId, attempt.item, attempt.presentedAt);
  for (const session of sessions.values()) {
    if (session.current !== undefined) {
      validatePresentation(session, session.current, input.now);
      add(session.id, session.current.item, session.current.presentedAt);
    }
    if (session.modelEvents === undefined) continue;
    requireValid(session.mode === 'model' && Array.isArray(session.modelEvents), 'Invalid model history');
    for (const event of session.modelEvents) {
      validatePresentation(session, event, input.now);
      requireValid(isInstant(event.completedAt) && Date.parse(event.completedAt) >= Date.parse(event.presentedAt)
        && (!session.completedAt || Date.parse(event.completedAt) <= Date.parse(session.completedAt)),
      'Invalid model event completion');
      if (Date.parse(event.completedAt) > Date.parse(input.now)) {
        throw new FoundationError('CLOCK_ANOMALY', 'A model event is in the future');
      }
      add(session.id, event.item, event.presentedAt);
    }
  }
  return exposures;
}

function hasPriorExposure(attempts, exposures) {
  return attempts.some(attempt => (exposures.get(attempt.item.id) || []).some(exposure =>
    exposure.sessionId !== attempt.sessionId && exposure.presentedAt <= Date.parse(attempt.respondedAt)));
}

function validateSelection(session, blueprint, skill) {
  const selection = session.selection;
  requireValid(isObject(selection) && selection.assessment?.id === blueprint.id
    && selection.assessment?.version === blueprint.version && selection.skill?.id === skill.id
    && selection.skill?.version === skill.version && Array.isArray(selection.items)
    && selection.items.length === blueprint.itemCount, 'Session must retain its selected item revisions');
  const ids = selection.items.map(item => item?.content?.id);
  requireValid(ids.every(isId) && new Set(ids).size === ids.length, 'Session item revisions must be distinct and valid');
  for (const selected of selection.items) {
    const item = blueprint.items.find(candidate => candidate.content.id === selected.content.id
      && candidate.content.version === selected.content.version);
    requireValid(item, 'Session item revision is not in the assessment');
    const { correctOptionIds, ...expected } = item;
    requireValid(canonicalJson(selected) === canonicalJson(expected), 'Session item presentation has changed');
  }
}

function approved(catalog, reference) {
  const result = catalog.get(reference);
  if (!result.ok) throw new FoundationError(result.error.code, result.error.message);
  return result.value;
}

function dimensionsPass(attempt, rule) {
  requireValid(attempt.scoringSource === 'adult-observed' && Array.isArray(attempt.rubricDimensions),
    'Adult-observed rubric dimensions are required');
  const results = rule.dimensions.map(required => {
    const matches = attempt.rubricDimensions.filter(dimension => dimension.id === required.id);
    requireValid(matches.length === 1, 'Every rubric dimension must be recorded once');
    if (required.options !== undefined) {
      requireValid(Array.isArray(required.options) && required.options.some(option =>
        isObject(option) && option.value === matches[0].value), 'Observation must use a reviewed rubric choice');
    }
    return required.passingValues.includes(matches[0].value);
  });
  const passed = results.every(Boolean);
  if (attempt.firstResponse.outcome !== 'unscored'
    && (attempt.firstResponse.outcome === 'correct') !== passed) {
    throw new FoundationError('CORRUPT_RECORD', 'Recorded first-response outcome does not match the rubric');
  }
  return passed;
}

function evaluateAttempt(input, session, attempt) {
  const item = input.blueprint.items.find(candidate =>
    candidate.content.id === attempt.item.id && candidate.content.version === attempt.item.version);
  requireValid(item && attempt.assessment?.id === input.blueprint.id
    && attempt.assessment?.version === input.blueprint.version, 'Evidence must use the pinned assessment');
  if ((item.stimulus === 'audio') !== (attempt.requiredStimulus?.type === 'audio')) {
    throw new FoundationError('CORRUPT_RECORD', 'Evidence does not match the required stimulus');
  }
  const content = approved(input.catalog, item.content);
  const prompt = approved(input.catalog, item.prompt);
  requireValid(content.skillIds.includes(input.skill.id)
    && content.languagePackId === input.skill.languagePackId
    && content.languagePackVersion === input.skill.languagePackVersion
    && prompt.languagePackId === input.skill.languagePackId
    && prompt.languagePackVersion === input.skill.languagePackVersion
    && item.featureTags.every(feature => content.features.includes(feature)),
  'Evidence content, language or features do not match the skill');
  if (input.rubric.evidence.type === 'dimensions') {
    return { passed: dimensionsPass(attempt, input.rubric.evidence), features: item.featureTags };
  }
  if (input.blueprint.responseMode === 'adult-observed') {
    requireValid(attempt.scoringSource === 'adult-observed'
      && ['correct', 'incorrect'].includes(attempt.firstResponse.outcome), 'An adult observation is required');
    return { passed: attempt.firstResponse.outcome === 'correct', features: item.featureTags };
  }
  requireValid(attempt.scoringSource === 'automatic', 'Automatic choice scoring is required for this rubric');
  const result = scoreChoice({ ...input, selection: session.selection, item: attempt.item, response: attempt.firstResponse.value });
  if (!result.ok) throw new FoundationError(result.error.code, result.error.message);
  if (result.value !== attempt.firstResponse.outcome) {
    throw new FoundationError('CORRUPT_RECORD', 'Recorded first-response outcome does not match the answer key');
  }
  return { passed: result.value === 'correct', features: item.featureTags };
}

function inputForSession(input, session) {
  const reference = session.selection?.assessment;
  if (reference?.id === input.blueprint.id && reference?.version === input.blueprint.version) return input;
  requireValid(Array.isArray(input.blueprints), 'Session assessment revision is unavailable');
  const matches = input.blueprints.filter(blueprint =>
    isObject(blueprint) && blueprint.id === reference?.id && blueprint.version === reference?.version);
  requireValid(matches.length === 1, 'Session assessment revision is unavailable or ambiguous');
  assertMasteryRubric(input.skill, input.rubric, matches[0], input.unreviewedPreview);
  return { ...input, blueprint: matches[0] };
}

function evaluateSession(input, session, attempts, exposures, review = false) {
  const allowedModes = review ? ['review'] : ['independent', 'assessment'];
  if (!session.completedAt || !allowedModes.includes(session.mode)) return undefined;
  input = inputForSession(input, session);
  validateSelection(session, input.blueprint, input.skill);
  const itemIds = attempts.map(attempt => attempt.item.id);
  requireValid(attempts.length <= input.blueprint.itemCount && new Set(itemIds).size === itemIds.length
    && attempts.every(attempt => session.selection.items.some(selected => selected.content.id === attempt.item.id
      && selected.content.version === attempt.item.version)),
  'Each selected item may be answered once');
  if (hasPriorExposure(attempts, exposures)) return undefined;
  const independentAttempts = attempts.filter(attempt => attempt.independence === 'independent');
  const observations = independentAttempts.map(attempt => evaluateAttempt(input, session, attempt));
  if (attempts.length !== input.blueprint.itemCount || independentAttempts.length !== attempts.length) return undefined;
  const covered = input.blueprint.featureRequirements.every(requirement =>
    observations.filter(observation => observation.features.includes(requirement.feature)).length >= requirement.minCount);
  const correct = observations.filter(observation => observation.passed).length;
  const threshold = input.rubric.evidence.type === 'accuracy'
    ? input.rubric.evidence.minimumCorrect : input.rubric.evidence.minimumPassing;
  return { session, attempts, itemIds, passed: covered && correct >= threshold };
}

export function evaluateReviewEvidence(input) {
  try {
    requireValid(isObject(input) && isId(input.sessionId), 'A review session is required');
    assertMasteryRubric(input.skill, input.rubric, input.blueprint, input.unreviewedPreview);
    const sessions = validateRecords(input);
    engineVersionFor(input);
    const exposures = collectExposures(input, sessions);
    const session = sessions.get(input.sessionId);
    requireValid(session && session.mode === 'review' && session.completedAt, 'A completed review session is required');
    const attempts = input.attempts.filter(attempt => attempt.sessionId === session.id);
    if (!attempts.length) throw new FoundationError('INSUFFICIENT_EVIDENCE', 'Review has no responses');
    if (hasPriorExposure(attempts, exposures)) {
      throw new FoundationError('INSUFFICIENT_EVIDENCE', 'Review items must be fresh');
    }
    const evidence = evaluateSession(input, session, attempts, exposures, true);
    return ok({
      session,
      attemptIds: attempts.map(attempt => attempt.id),
      independentAttemptIds: attempts.filter(attempt => attempt.independence === 'independent').map(attempt => attempt.id),
      outcome: evidence ? (evidence.passed ? 'success' : 'failure') : 'partial'
    });
  } catch (error) {
    return errorResult(error);
  }
}

function disjoint(left, right) {
  const ids = new Set(left.itemIds);
  return right.itemIds.every(id => !ids.has(id));
}

function demonstration(evidence, rule, engineVersion) {
  let candidates = [];
  let demonstratedAt;
  let conflicting = false;
  for (const item of evidence) {
    if (!item.passed) {
      candidates = [];
      if (demonstratedAt) conflicting = true;
      continue;
    }
    const previous = candidates.find(candidate => {
      const earlier = engineVersion === legacyEngineVersion ? candidate.session.startedAt : candidate.session.completedAt;
      return Date.parse(item.session.startedAt) - Date.parse(earlier) >= day && disjoint(candidate, item);
    });
    if (previous && (rule.type === 'dimensions' || rule.itemsPerSession >= 10)) {
      if (!demonstratedAt) demonstratedAt = item.session.completedAt;
      conflicting = false;
    }
    candidates.push(item);
  }
  return { demonstratedAt, conflicting };
}

function orderEvidence(evidence, engineVersion) {
  const legacy = engineVersion === legacyEngineVersion;
  return evidence.sort((left, right) => {
    const leftSession = left.session;
    const rightSession = right.session;
    const first = legacy ? 'startedAt' : 'completedAt';
    const difference = Date.parse(leftSession[first]) - Date.parse(rightSession[first]);
    if (difference) return difference;
    if (legacy) return leftSession.id.localeCompare(rightSession.id);
    return Date.parse(leftSession.startedAt) - Date.parse(rightSession.startedAt)
      || (leftSession.id < rightSession.id ? -1 : 1);
  });
}

function applyReview(state, input, demonstratedAt) {
  const events = input.reviewEvents === undefined ? [] : input.reviewEvents;
  requireValid(Array.isArray(events), 'Review events must be an array');
  if (!input.reviewSchedule) {
    requireValid(events.length === 0, 'Review events require a schedule');
    return;
  }
  const schedule = input.reviewSchedule;
  validateStoredRecord('reviewSchedules', schedule);
  requireValid(schedule.profileId === input.profileId && schedule.skillId === input.skill.id
    && schedule.skillVersion === input.skill.version && demonstratedAt
    && schedule.ruleVersion === REVIEW_RULE_VERSION
    && Date.parse(schedule.lastSuccessfulAt) >= Date.parse(demonstratedAt), 'Review schedule does not match evidence');
  if (Date.parse(input.now) < Date.parse(schedule.lastSuccessfulAt)) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before the last successful review');
  }
  for (const event of events) validateStoredRecord('reviewEvents', event);
  const ordered = [...events].sort((left, right) => Date.parse(left.completedAt) - Date.parse(right.completedAt)
    || left.id.localeCompare(right.id));
  let intervalIndex = 0;
  let lastSuccessfulAt = demonstratedAt;
  let dueAt = dueAfter(demonstratedAt, intervalIndex);
  let lastOutcome;
  const seen = new Set();
  for (const event of ordered) {
    requireValid(event.profileId === input.profileId && event.skillId === input.skill.id
      && event.ruleVersion === REVIEW_RULE_VERSION && isId(event.sessionId)
      && event.id === `review:${event.sessionId}` && !seen.has(event.id)
      && Date.parse(event.dueAt) === Date.parse(dueAt) && event.previousIntervalIndex === intervalIndex,
    'Review history does not match its schedule');
    seen.add(event.id);
    const measured = evaluateReviewEvidence({ ...input, sessionId: event.sessionId });
    if (!measured.ok) throw new FoundationError(measured.error.code, measured.error.message);
    const evidence = measured.value;
    const matches = [...event.attemptIds].sort().join('\u0000') === [...evidence.attemptIds].sort().join('\u0000');
    requireValid(matches && event.outcome === evidence.outcome
      && Date.parse(event.completedAt) === Date.parse(evidence.session.completedAt)
      && Date.parse(evidence.session.startedAt) >= Date.parse(dueAt), 'Review event does not match its evidence');
    if (event.outcome === 'success') {
      intervalIndex = Math.min(intervalIndex + 1, REVIEW_INTERVAL_DAYS.length - 1);
      lastSuccessfulAt = event.completedAt;
      dueAt = dueAfter(lastSuccessfulAt, intervalIndex);
    }
    requireValid(event.nextIntervalIndex === intervalIndex, 'Review interval does not match its outcome');
    state.independentAttemptIds = [...new Set([...state.independentAttemptIds, ...evidence.independentAttemptIds])];
    state.sessionIds = [...new Set([...state.sessionIds, event.sessionId])];
    if (!state.lastEvidenceAt || Date.parse(event.completedAt) > Date.parse(state.lastEvidenceAt)) {
      state.lastEvidenceAt = event.completedAt;
    }
    lastOutcome = event.outcome;
  }
  requireValid(schedule.intervalIndex === intervalIndex && Date.parse(schedule.dueAt) === Date.parse(dueAt)
    && Date.parse(schedule.lastSuccessfulAt) === Date.parse(lastSuccessfulAt), 'Review schedule differs from its history');
  state.reviewDueAt = schedule.dueAt;
  if (state.state === 'demonstrated') {
    if ((lastOutcome && lastOutcome !== 'success') || Date.parse(schedule.dueAt) <= Date.parse(input.now)) {
      state.state = 'review-needed';
      state.reasonCodes = [lastOutcome && lastOutcome !== 'success' ? `review-${lastOutcome}` : 'review-due'];
    } else if (lastOutcome === 'success') {
      state.state = 'retain';
      state.reasonCodes = ['review-success'];
    }
  }
}

function retainSavedEvidence(state, saved) {
  if (!saved) return;
  if (saved.reviewDueAt && !state.reviewDueAt) {
    throw new FoundationError('INSUFFICIENT_EVIDENCE', 'Saved review schedule cannot be discarded');
  }
  for (const field of ['sessionIds', 'independentAttemptIds']) {
    const retained = new Set(state[field]);
    if (saved[field].some(id => !retained.has(id))) {
      throw new FoundationError('INSUFFICIENT_EVIDENCE', 'Saved mastery evidence cannot be replayed without loss');
    }
  }
}

export function deriveMastery(input) {
  try {
    requireValid(isObject(input), 'Mastery inputs are required');
    assertMasteryRubric(input.skill, input.rubric, input.blueprint, input.unreviewedPreview);
    const sessions = validateRecords(input);
    const engineVersion = engineVersionFor(input);
    const exposures = collectExposures(input, sessions);
    const evidence = orderEvidence([...sessions.values()].map(session =>
      evaluateSession(input, session, input.attempts.filter(attempt => attempt.sessionId === session.id), exposures))
      .filter(Boolean), engineVersion);
    const { demonstratedAt, conflicting } = demonstration(evidence, input.rubric.evidence, engineVersion);
    const models = [...sessions.values()].filter(session => session.mode === 'model' && session.completedAt)
      .sort((left, right) => Date.parse(left.completedAt) - Date.parse(right.completedAt));
    const state = {
      profileId: input.profileId, skillId: input.skill.id, skillVersion: input.skill.version,
      state: demonstratedAt && !conflicting ? 'demonstrated' : evidence.length ? 'learning'
        : input.attempts.length ? 'practicing' : models.length ? 'introduced' : 'not-introduced',
      confidence: demonstratedAt && !conflicting ? 'high' : evidence.length >= 2 ? 'moderate' : 'low',
      independentAttemptIds: evidence.flatMap(item => item.attempts.map(attempt => attempt.id)),
      sessionIds: evidence.map(item => item.session.id),
      reasonCodes: [conflicting ? 'conflicting-evidence' : demonstratedAt ? 'two-independent-sessions'
        : evidence.length ? 'more-independent-evidence-needed' : input.attempts.length ? 'practice-only'
          : models.length ? 'introduced' : 'not-introduced'],
      engineVersion, computedAt: input.now
    };
    if (models.length) state.introducedAt = models[0].completedAt;
    if (demonstratedAt) state.demonstratedAt = demonstratedAt;
    if (evidence.length) state.lastEvidenceAt = evidence.at(-1).session.completedAt;
    applyReview(state, input, demonstratedAt);
    retainSavedEvidence(state, input.state);
    return ok(state);
  } catch (error) {
    return errorResult(error);
  }
}
