import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deriveMastery } from '../src/mastery/mastery.js';
import { completeReview, createReviewSchedule } from '../src/review/review.js';
import { addReviewSession, evidenceFixture } from './fixtures/evidence.js';

function initial() {
  const input = evidenceFixture();
  input.now = '2026-01-02T00:00:00Z';
  const state = deriveMastery(input).value;
  const schedule = createReviewSchedule({ ...input, state }).value;
  return { input, state, schedule, events: [] };
}

describe('spaced reviews', () => {
  it('uses 1, 3, 7, 14 and 30 day intervals after successful independent reviews', () => {
    let { input, state, schedule, events } = initial();
    assert.equal(schedule.dueAt, '2026-01-03T00:00:00.000Z');
    const expected = [
      '2026-01-06T00:00:00.000Z', '2026-01-13T00:00:00.000Z',
      '2026-01-27T00:00:00.000Z', '2026-02-26T00:00:00.000Z', '2026-03-28T00:00:00.000Z'
    ];
    for (let index = 0; index < expected.length; index++) {
      const sessionId = `review-${index}`;
      input = addReviewSession(input, { id: sessionId, at: schedule.dueAt, start: 20 + 10 * index });
      input.now = schedule.dueAt;
      const result = completeReview({ ...input, state, schedule, sessionId, events });
      assert.equal(result.ok, true, JSON.stringify(result));
      ({ state, schedule } = result.value);
      events = [...events, result.value.event];
      assert.equal(state.state, 'retain');
      assert.equal(schedule.dueAt, expected[index]);
      assert.equal(schedule.intervalIndex, Math.min(index + 1, 4));
    }
  });

  it('keeps failure and supported evidence due without erasing demonstration', () => {
    for (const options of [{ correct: 7 }, { supported: true }]) {
      const { input, state, schedule, events } = initial();
      const result = completeReview({
        ...addReviewSession(input, options), now: '2026-01-03T00:00:00Z',
        state, schedule, sessionId: 'review-session', events
      });
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(result.value.event.outcome, options.supported ? 'partial' : 'failure');
      assert.equal(result.value.schedule.dueAt, schedule.dueAt);
      assert.equal(result.value.state.state, 'review-needed');
      assert.equal(result.value.state.demonstratedAt, state.demonstratedAt);
    }
  });

  it('rejects early, repeated-item and backward-clock reviews; repeated finalization never advances twice', () => {
    const { input, state, schedule, events } = initial();
    const early = addReviewSession(input, { at: '2026-01-02T12:00:00Z' });
    assert.equal(completeReview({ ...early, now: '2026-01-02T12:00:00Z', state, schedule,
      sessionId: 'review-session', events }).error.code, 'NOT_DUE');
    const reused = addReviewSession(input, { start: 0 });
    assert.equal(completeReview({ ...reused, now: '2026-01-03T00:00:00Z', state, schedule,
      sessionId: 'review-session', events }).error.code, 'INSUFFICIENT_EVIDENCE');
    const insufficient = addReviewSession(evidenceFixture({ secondCorrect: 7 }));
    assert.equal(completeReview({ ...insufficient, now: '2026-01-03T00:00:00Z', state, schedule,
      sessionId: 'review-session', events }).error.code, 'INSUFFICIENT_EVIDENCE');
    const review = addReviewSession(input);
    assert.equal(completeReview({ ...review, now: '2026-01-01T00:00:00Z', state, schedule,
      sessionId: 'review-session', events }).error.code, 'CLOCK_ANOMALY');
    const first = completeReview({ ...review, now: '2026-01-03T00:00:00Z', state, schedule,
      sessionId: 'review-session', events }).value;
    const reloaded = deriveMastery({ ...review, now: '2026-01-03T00:00:00Z', state: first.state,
      reviewSchedule: first.schedule, reviewEvents: [first.event] });
    assert.equal(reloaded.value.state, 'retain');
    assert.equal(reloaded.value.independentAttemptIds.length, 30);
    const dueAgain = deriveMastery({ ...review, now: first.schedule.dueAt, state: first.state,
      reviewSchedule: first.schedule, reviewEvents: [first.event] });
    assert.equal(dueAgain.value.state, 'review-needed');
    const forged = { ...first.event, outcome: 'failure' };
    assert.equal(deriveMastery({ ...review, now: '2026-01-03T00:00:00Z', state: first.state,
      reviewSchedule: first.schedule, reviewEvents: [forged] }).error.code, 'INVALID_INPUT');
    const again = completeReview({ ...review, now: '2026-01-03T00:00:00Z', state: first.state,
      schedule: first.schedule, sessionId: 'review-session', events: [first.event] });
    assert.equal(again.value.alreadyCompleted, true);
    assert.equal(again.value.schedule.dueAt, first.schedule.dueAt);
  });

  it('only schedules the profile, skill and version supported by the demonstrated evidence', () => {
    const { input, state } = initial();
    const mismatches = [{ profileId: 'other-profile' }, { skillId: 'other-skill' }, { skillVersion: 2 }];
    const errors = mismatches.map(mismatch =>
      createReviewSchedule({ ...input, state: { ...state, ...mismatch } }).error?.code);
    assert.deepEqual(errors, ['INVALID_INPUT', 'INVALID_INPUT', 'INVALID_INPUT']);
  });

  it('recognizes equivalent UTC representations of a demonstrated instant', () => {
    const { input, state, events } = initial();
    const normalized = { ...state, demonstratedAt: '2026-01-02T00:00:00.000Z' };
    const created = createReviewSchedule({ ...input, state: normalized });
    assert.equal(created.ok, true, JSON.stringify(created));
    assert.equal(created.value.dueAt, '2026-01-03T00:00:00.000Z');
    const review = addReviewSession(input);
    const completed = completeReview({
      ...review, now: '2026-01-03T00:00:00Z', state: normalized,
      schedule: created.value, sessionId: 'review-session', events
    });
    assert.equal(completed.ok, true, JSON.stringify(completed));
  });

  it('reports clock rollback when creating a schedule from saved progress', () => {
    const { input } = initial();
    const saved = deriveMastery({ ...input, now: '2026-01-05T00:00:00Z' }).value;
    const rolledBack = createReviewSchedule({ ...input, now: '2026-01-04T00:00:00Z', state: saved });
    assert.equal(rolledBack.error.code, 'CLOCK_ANOMALY');
    const unchanged = createReviewSchedule({ ...input, now: saved.computedAt, state: saved });
    assert.equal(unchanged.ok, true, JSON.stringify(unchanged));
  });

  it('rejects reviews that would precede saved events while preserving ordered retries', () => {
    const { input, state, schedule, events } = initial();
    const firstInput = addReviewSession(input, {
      id: 'z-failure', at: '2026-01-05T00:00:00Z', correct: 7
    });
    const first = completeReview({
      ...firstInput, now: '2026-01-05T00:00:00Z', state, schedule, events, sessionId: 'z-failure'
    }).value;
    const earlier = ['2026-01-04T00:00:00Z', '2026-01-05T00:00:00Z'].map(at => {
      const retry = addReviewSession(firstInput, { id: 'a-success', at, start: 30 });
      return completeReview({
        ...retry, now: '2026-01-05T00:00:00Z', state: first.state, schedule: first.schedule,
        events: [first.event], sessionId: 'a-success'
      }).error?.code;
    });
    assert.deepEqual(earlier, ['CLOCK_ANOMALY', 'CLOCK_ANOMALY']);

    const retry = addReviewSession(firstInput, { id: 'zz-success', at: '2026-01-05T00:00:00Z', start: 30 });
    const completed = completeReview({
      ...retry, now: '2026-01-05T00:00:00Z', state: first.state, schedule: first.schedule,
      events: [first.event], sessionId: 'zz-success'
    });
    assert.equal(completed.ok, true, JSON.stringify(completed));
    const replay = deriveMastery({
      ...retry, now: '2026-01-05T00:00:00Z', state: completed.value.state, reviewSchedule: completed.value.schedule,
      reviewEvents: [first.event, completed.value.event]
    });
    assert.equal(replay.ok, true, JSON.stringify(replay));
    assert.deepEqual(completed.value.state, replay.value);

    const overlapping = addReviewSession(firstInput, { id: 'overlap', at: '2026-01-04T23:59:00Z', start: 40 });
    overlapping.sessions = overlapping.sessions.map(session => session.id === 'overlap'
      ? { ...session, completedAt: '2026-01-05T00:01:00Z' } : session);
    const overlapResult = completeReview({
      ...overlapping, now: '2026-01-05T00:01:00Z', state: first.state, schedule: first.schedule,
      events: [first.event], sessionId: 'overlap'
    });
    assert.equal(overlapResult.ok, true, JSON.stringify(overlapResult));
    const overlapReplay = deriveMastery({
      ...overlapping, now: '2026-01-05T00:01:00Z', state: overlapResult.value.state,
      reviewSchedule: overlapResult.value.schedule,
      reviewEvents: [first.event, overlapResult.value.event]
    });
    assert.equal(overlapReplay.ok, true, JSON.stringify(overlapReplay));
    assert.deepEqual(overlapResult.value.state, overlapReplay.value);
  });

  it('returns the replayable due state when the next interval has already elapsed', () => {
    const { input, state, schedule, events } = initial();
    const review = addReviewSession(input, { at: '2026-01-04T00:00:00Z' });
    const completed = completeReview({
      ...review, now: '2026-01-07T00:00:00Z', state, schedule, events, sessionId: 'review-session'
    });
    assert.equal(completed.ok, true, JSON.stringify(completed));
    assert.equal(completed.value.schedule.dueAt, '2026-01-07T00:00:00.000Z');
    assert.equal(completed.value.state.state, 'review-needed');
    assert.equal(completed.value.state.demonstratedAt, state.demonstratedAt);
    assert.equal(completed.value.state.confidence, 'high');
    const replay = deriveMastery({
      ...review, now: '2026-01-07T00:00:00Z', state: completed.value.state, reviewSchedule: completed.value.schedule,
      reviewEvents: [completed.value.event]
    });
    assert.deepEqual(completed.value.state, replay.value);
  });

  it('returns an invalid-input result instead of throwing when the skill is missing', () => {
    const { input, state, schedule, events } = initial();
    const review = addReviewSession(input);
    for (const skill of [undefined, null]) {
      const result = completeReview({
        ...review, skill, now: '2026-01-03T00:00:00Z', state, schedule, events, sessionId: 'review-session'
      });
      assert.equal(result.error.code, 'INVALID_INPUT');
    }
  });

  it('reports clocks outside the supported range rather than producing invalid schedules', () => {
    const finalDay = evidenceFixture({ secondDay: '9999-12-31T12:00:00Z' });
    finalDay.now = '9999-12-31T12:00:00Z';
    const finalState = deriveMastery(finalDay).value;
    assert.equal(createReviewSchedule({ ...finalDay, state: finalState }).error?.code, 'CLOCK_ANOMALY');

    const nearEnd = evidenceFixture({ secondDay: '9999-12-29T12:00:00Z' });
    nearEnd.now = '9999-12-29T12:00:00Z';
    const state = deriveMastery(nearEnd).value;
    const schedule = createReviewSchedule({ ...nearEnd, state }).value;
    const review = addReviewSession(nearEnd, { at: '9999-12-30T12:00:00Z' });
    const completed = completeReview({
      ...review, now: '9999-12-30T12:00:00Z', state, schedule, events: [], sessionId: 'review-session'
    });
    assert.equal(completed.error?.code, 'CLOCK_ANOMALY');
  });
});
