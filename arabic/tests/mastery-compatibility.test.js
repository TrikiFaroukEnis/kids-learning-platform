import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deriveMastery, evaluateReviewEvidence } from '../src/mastery/mastery.js';
import { completeReview, createReviewSchedule } from '../src/review/review.js';
import { addReviewSession, evidenceFixture } from './fixtures/evidence.js';

function legacyEvidence() {
  const input = evidenceFixture();
  input.now = '2026-01-02T00:00:00Z';
  const first = input.sessions[0];
  first.completedAt = '2026-01-01T23:59:00Z';
  for (const attempt of input.attempts.filter(item => item.sessionId === first.id)) {
    attempt.presentedAt = first.completedAt;
    attempt.respondedAt = first.completedAt;
  }
  const state = {
    profileId: input.profileId, skillId: input.skill.id, skillVersion: input.skill.version,
    state: 'demonstrated', confidence: 'high', independentAttemptIds: input.attempts.map(attempt => attempt.id),
    sessionIds: input.sessions.map(session => session.id), reasonCodes: ['two-independent-sessions'],
    engineVersion: '1', computedAt: input.now, demonstratedAt: input.now, lastEvidenceAt: input.now
  };
  const schedule = {
    profileId: input.profileId, skillId: input.skill.id, skillVersion: input.skill.version,
    intervalIndex: 0, dueAt: '2026-01-03T00:00:00.000Z', lastSuccessfulAt: input.now,
    status: 'scheduled', ruleVersion: '1'
  };
  return { input, state, schedule };
}

describe('mastery engine compatibility', () => {
  it('replays a persisted v1 state with its original spacing while new states use v2', () => {
    const { input, state, schedule } = legacyEvidence();
    const snapshot = structuredClone({ sessions: input.sessions, attempts: input.attempts, state, schedule });
    const legacy = deriveMastery({ ...input, state, reviewSchedule: schedule });
    assert.equal(legacy.ok, true, JSON.stringify(legacy));
    assert.equal(legacy.value.state, 'demonstrated');
    assert.equal(legacy.value.engineVersion, '1');
    assert.equal(legacy.value.demonstratedAt, state.demonstratedAt);
    assert.equal(legacy.value.reviewDueAt, schedule.dueAt);
    assert.deepEqual({ sessions: input.sessions, attempts: input.attempts, state, schedule }, snapshot);

    const fresh = deriveMastery(input);
    assert.equal(fresh.value.state, 'learning');
    assert.equal(fresh.value.engineVersion, '2');
    const second = input.sessions[1];
    second.startedAt = '2026-01-02T23:58:59.999Z';
    second.completedAt = second.startedAt;
    for (const attempt of input.attempts.filter(item => item.sessionId === second.id)) {
      attempt.presentedAt = second.startedAt;
      attempt.respondedAt = second.startedAt;
    }
    input.now = second.startedAt;
    assert.equal(deriveMastery(input).value.state, 'learning');
    second.startedAt = '2026-01-02T23:59:00Z';
    second.completedAt = second.startedAt;
    for (const attempt of input.attempts.filter(item => item.sessionId === second.id)) {
      attempt.presentedAt = second.startedAt;
      attempt.respondedAt = second.startedAt;
    }
    input.now = second.startedAt;
    assert.equal(deriveMastery(input).value.state, 'demonstrated');
  });

  it('orders legacy evidence by its original start time when sessions overlap', () => {
    const input = addReviewSession(evidenceFixture(), { id: 'third-session', at: '2026-01-03T00:00:00Z' });
    const first = input.sessions[0];
    first.completedAt = '2026-01-04T00:00:00Z';
    for (const attempt of input.attempts.filter(item => item.sessionId === first.id)) {
      attempt.presentedAt = first.completedAt;
      attempt.respondedAt = first.completedAt;
    }
    input.attempts[0].firstResponse = { value: 'no', outcome: 'incorrect' };
    input.sessions[2].mode = 'assessment';
    for (const attempt of input.attempts.filter(item => item.sessionId === 'third-session')) {
      attempt.mode = 'assessment';
    }
    const state = {
      ...legacyEvidence().state, computedAt: input.now, demonstratedAt: '2026-01-03T00:00:00Z',
      lastEvidenceAt: '2026-01-03T00:00:00Z', sessionIds: input.sessions.map(session => session.id),
      independentAttemptIds: input.attempts.map(attempt => attempt.id)
    };
    const legacy = deriveMastery({ ...input, state });
    assert.equal(legacy.ok, true, JSON.stringify(legacy));
    assert.deepEqual(legacy.value, state);
    const current = deriveMastery(input);
    assert.equal(current.value.state, 'learning');
    assert.deepEqual(current.value.reasonCodes, ['conflicting-evidence']);
  });

  it('uses elapsed hours across daylight-saving changes in both engine versions', () => {
    const instants = [
      ['2026-03-07T10:00:00-05:00', '2026-03-08T10:59:59.999-04:00', 'learning'],
      ['2026-03-07T10:00:00-05:00', '2026-03-08T11:00:00-04:00', 'demonstrated'],
      ['2026-10-31T10:00:00-04:00', '2026-11-01T08:59:59.999-05:00', 'learning'],
      ['2026-10-31T10:00:00-04:00', '2026-11-01T09:00:00-05:00', 'demonstrated']
    ];
    for (const [first, second, expected] of instants) {
      const input = evidenceFixture();
      for (const [index, at] of [first, second].entries()) {
        const session = input.sessions[index];
        const instant = new Date(at).toISOString();
        session.startedAt = instant;
        session.completedAt = instant;
        for (const attempt of input.attempts.filter(item => item.sessionId === session.id)) {
          attempt.presentedAt = instant;
          attempt.respondedAt = instant;
        }
      }
      input.now = input.sessions[1].startedAt;
      const state = {
        profileId: input.profileId, skillId: input.skill.id, skillVersion: input.skill.version,
        state: 'not-introduced', confidence: 'low', independentAttemptIds: [], sessionIds: [],
        reasonCodes: ['not-introduced'], engineVersion: '1', computedAt: input.sessions[0].startedAt
      };
      const legacy = deriveMastery({ ...input, state });
      const current = deriveMastery(input);
      assert.equal(legacy.ok, true, JSON.stringify(legacy));
      assert.equal(current.ok, true, JSON.stringify(current));
      assert.equal(legacy.value.engineVersion, '1');
      assert.equal(legacy.value.state, expected, first);
      assert.equal(current.value.state, expected, first);
    }
  });

  it('continues a v1 review history without changing saved evidence or events', () => {
    const { input, state, schedule } = legacyEvidence();
    let history = addReviewSession(input, { id: 'legacy-review', at: schedule.dueAt });
    const previousEvent = {
      id: 'review:legacy-review', profileId: input.profileId, skillId: input.skill.id, sessionId: 'legacy-review',
      dueAt: schedule.dueAt, completedAt: schedule.dueAt, outcome: 'success',
      attemptIds: history.attempts.filter(attempt => attempt.sessionId === 'legacy-review').map(attempt => attempt.id),
      previousIntervalIndex: 0, nextIntervalIndex: 1, ruleVersion: '1'
    };
    const previousSchedule = {
      ...schedule, intervalIndex: 1, dueAt: '2026-01-06T00:00:00.000Z', lastSuccessfulAt: previousEvent.completedAt
    };
    const retained = {
      ...state, state: 'retain', sessionIds: [...state.sessionIds, previousEvent.sessionId],
      independentAttemptIds: [...state.independentAttemptIds, ...previousEvent.attemptIds],
      reasonCodes: ['review-success'], lastEvidenceAt: previousEvent.completedAt,
      reviewDueAt: previousSchedule.dueAt, computedAt: previousEvent.completedAt
    };
    history = addReviewSession(history, { id: 'next-review', at: previousSchedule.dueAt, start: 30 });
    const snapshot = structuredClone({
      sessions: history.sessions, attempts: history.attempts, event: previousEvent, schedule: previousSchedule, retained
    });
    const result = completeReview({
      ...history, now: previousSchedule.dueAt, state: retained, schedule: previousSchedule,
      events: [previousEvent], sessionId: 'next-review'
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value.state.engineVersion, '1');
    assert.equal(result.value.state.demonstratedAt, state.demonstratedAt);
    assert.equal(result.value.event.outcome, 'success');
    assert.equal(result.value.schedule.dueAt, '2026-01-13T00:00:00.000Z');
    assert.deepEqual({
      sessions: history.sessions, attempts: history.attempts, event: previousEvent, schedule: previousSchedule, retained
    }, snapshot);
    const replay = deriveMastery({
      ...history, now: previousSchedule.dueAt, state: result.value.state,
      reviewSchedule: result.value.schedule, reviewEvents: [previousEvent, result.value.event]
    });
    assert.equal(replay.ok, true, JSON.stringify(replay));
    assert.deepEqual(replay.value, result.value.state);

  });

  it('rejects forged independent responses in partial reviews for both engine versions', () => {
    for (const version of ['1', '2']) {
      const { input, state: legacyState, schedule: legacySchedule } = legacyEvidence();
      if (version === '2') {
        input.sessions[0].completedAt = input.sessions[0].startedAt;
        for (const attempt of input.attempts.filter(item => item.sessionId === input.sessions[0].id)) {
          attempt.presentedAt = input.sessions[0].startedAt;
          attempt.respondedAt = input.sessions[0].startedAt;
        }
      }
      const state = version === '1' ? legacyState : deriveMastery(input).value;
      const schedule = version === '1' ? legacySchedule : createReviewSchedule({ ...input, state }).value;
      for (const supported of [true, false]) {
        const partialReview = () => {
          const review = addReviewSession(input, { supported });
          if (!supported) review.attempts = review.attempts.filter(attempt => attempt.id !== 'review-session-attempt-9');
          return review;
        };
        const completed = completeReview({
          ...partialReview(), now: schedule.dueAt, state, schedule, events: [], sessionId: 'review-session'
        });
        assert.equal(completed.ok, true, JSON.stringify(completed));
        assert.equal(completed.value.event.outcome, 'partial');

        for (const [errorCode, alter] of [
          ['INVALID_INPUT', attempt => { attempt.assessment = { ...attempt.assessment, version: 999 }; }],
          ['CORRUPT_RECORD', attempt => { attempt.firstResponse = { ...attempt.firstResponse, outcome: 'incorrect' }; }]
        ]) {
          const partial = partialReview();
          const bad = partial.attempts.find(attempt =>
            attempt.sessionId === 'review-session' && attempt.independence === 'independent');
          alter(bad);
          const snapshot = structuredClone({ sessions: partial.sessions, attempts: partial.attempts, state, schedule });
          const params = { ...partial, now: schedule.dueAt, state, sessionId: 'review-session' };
          assert.equal(evaluateReviewEvidence(params).error?.code, errorCode, version);
          assert.equal(completeReview({ ...params, schedule, events: [] }).error?.code, errorCode, version);
          assert.equal(deriveMastery({
            ...params, reviewSchedule: completed.value.schedule, reviewEvents: [completed.value.event]
          }).error?.code, errorCode, version);
          assert.deepEqual({ sessions: partial.sessions, attempts: partial.attempts, state, schedule }, snapshot);
        }
      }
    }
  });

  it('rejects unknown engine versions for derivation, review and scheduling', () => {
    const input = evidenceFixture();
    const current = deriveMastery(input).value;
    const unknown = { ...current, engineVersion: 'unknown' };
    assert.equal(deriveMastery({ ...input, state: unknown }).error?.code, 'VERSION_UNSUPPORTED');
    assert.equal(createReviewSchedule({ ...input, state: unknown }).error?.code, 'VERSION_UNSUPPORTED');
    const review = addReviewSession(input);
    assert.equal(evaluateReviewEvidence({ ...review, state: unknown, sessionId: 'review-session' }).error?.code,
      'VERSION_UNSUPPORTED');
    const schedule = createReviewSchedule({ ...input, state: current }).value;
    assert.equal(completeReview({ ...review, state: unknown, schedule, events: [], sessionId: 'review-session' })
      .error?.code, 'VERSION_UNSUPPORTED');
  });

  it('requires the saved engine version to replay an existing schedule', () => {
    const input = evidenceFixture();
    const state = deriveMastery(input).value;
    const schedule = createReviewSchedule({ ...input, state }).value;
    const missing = deriveMastery({ ...input, reviewSchedule: schedule });
    assert.equal(missing.ok, false, JSON.stringify(missing));
    assert.equal(missing.error.code, 'VERSION_UNSUPPORTED');
    const pinned = deriveMastery({ ...input, state, reviewSchedule: schedule });
    assert.equal(pinned.ok, true, JSON.stringify(pinned));
    assert.equal(pinned.value.engineVersion, state.engineVersion);
  });

  it('refuses to recreate a missing schedule referenced by saved progress', () => {
    for (const version of ['1', '2']) {
      const historical = legacyEvidence();
      const input = version === '1' ? historical.input : evidenceFixture();
      input.now = '2026-01-02T00:00:00Z';
      const state = version === '1' ? historical.state : deriveMastery(input).value;
      const schedule = version === '1' ? historical.schedule : createReviewSchedule({ ...input, state }).value;
      const saved = deriveMastery({ ...input, state, reviewSchedule: schedule }).value;
      const snapshot = structuredClone({ sessions: input.sessions, attempts: input.attempts, saved, schedule });
      assert.equal(deriveMastery({ ...input, state: saved }).error?.code, 'INSUFFICIENT_EVIDENCE', version);
      assert.equal(createReviewSchedule({ ...input, state: saved }).error?.code, 'INSUFFICIENT_EVIDENCE', version);
      assert.deepEqual({ sessions: input.sessions, attempts: input.attempts, saved, schedule }, snapshot);
    }
  });

  it('refuses to discard persisted evidence when the underlying history is incomplete', () => {
    for (const version of ['1', '2']) {
      for (const missing of ['attempt', 'session']) {
        const input = evidenceFixture();
        const state = { ...deriveMastery(input).value, engineVersion: version };
        if (missing === 'attempt') {
          input.attempts = input.attempts.filter(attempt => attempt.id !== 'session-0-attempt-0');
        } else {
          input.sessions = input.sessions.filter(session => session.id !== 'session-0');
          input.attempts = input.attempts.filter(attempt => attempt.sessionId !== 'session-0');
        }
        const snapshot = structuredClone({ sessions: input.sessions, attempts: input.attempts, state });
        const result = deriveMastery({ ...input, state });
        assert.equal(result.error?.code, 'INSUFFICIENT_EVIDENCE', `${version} ${missing}: ${JSON.stringify(result)}`);
        assert.deepEqual({ sessions: input.sessions, attempts: input.attempts, state }, snapshot);
      }
    }
  });

  it('validates the saved state identity and rejects a backward clock', () => {
    const input = evidenceFixture();
    const state = deriveMastery(input).value;
    for (const wrong of [
      { ...state, profileId: 'another-profile' },
      { ...state, skillId: 'another-skill' },
      { ...state, skillVersion: state.skillVersion + 1 }
    ]) {
      assert.equal(deriveMastery({ ...input, state: wrong }).error?.code, 'INVALID_INPUT');
    }
    const future = { ...state, computedAt: '2026-02-02T00:00:00Z' };
    assert.equal(deriveMastery({ ...input, state: future }).error?.code, 'CLOCK_ANOMALY');
  });
});
