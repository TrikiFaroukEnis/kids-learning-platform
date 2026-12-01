import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deriveMastery, evaluateReviewEvidence } from '../src/mastery/mastery.js';
import { addReviewSession, evidenceFixture as fixture } from './fixtures/evidence.js';

function fluencyFixture() {
  const input = fixture();
  input.skill = { ...input.skill, level: 13, construct: 'fluency' };
  input.rubric = {
    ...input.rubric, construct: 'fluency',
    evidence: {
      type: 'dimensions', itemsPerSession: 1, minimumPassing: 1,
      dimensions: ['accuracy', 'phrasing', 'self-correction'].map(id => ({ id, passingValues: ['observed'] }))
    }
  };
  input.blueprint = { ...input.blueprint, construct: 'fluency', responseMode: 'adult-observed',
    itemCount: 1, featureRequirements: [] };
  input.sessions = input.sessions.map(session => ({
    ...session, selection: { ...session.selection, items: session.selection.items.slice(0, 1) }
  }));
  input.attempts = input.attempts.filter((_, index) => index === 0 || index === 10).map(attempt => ({
    ...attempt, construct: 'fluency', scoringSource: 'adult-observed',
    firstResponse: { value: 'adult observation', outcome: 'unscored' },
    rubricDimensions: ['accuracy', 'phrasing', 'self-correction'].map(id => ({ id, value: 'observed' }))
  }));
  return input;
}

function addExposure(input, attempt, kind, at) {
  const session = {
    id: `exposure-${kind}`, profileId: input.profileId, skillId: input.skill.id,
    mode: kind === 'model' ? 'model' : 'guided', startedAt: at,
    selection: { skill: { id: input.skill.id, version: input.skill.version }, items: [{ content: attempt.item }] }
  };
  const help = { hints: 1, answerAudioReplays: 0, guidedHighlight: false };
  if (kind === 'model') {
    session.completedAt = at;
    session.modelEvents = [{ item: attempt.item, presentedAt: at, completedAt: at, help }];
  } else if (kind === 'unfinished') {
    session.current = { item: attempt.item, presentedAt: at, helpBeforeFirst: help };
  } else {
    session.completedAt = at;
    input.attempts.push({
      ...attempt, id: `${session.id}-attempt`, sessionId: session.id, mode: 'guided',
      presentedAt: at, respondedAt: at, firstResponse: { value: 'acknowledged', outcome: 'unscored' },
      helpBeforeFirst: help, independence: 'supported'
    });
  }
  input.sessions.push(session);
}

describe('mastery evidence', () => {
  it('requires two fresh independent ten-item sessions at least 24 hours apart', () => {
    const input = fixture();
    const demonstrated = deriveMastery(input);
    assert.equal(demonstrated.ok, true, JSON.stringify(demonstrated));
    assert.equal(demonstrated.value.state, 'demonstrated');
    assert.equal(demonstrated.value.independentAttemptIds.length, 20);
    assert.equal(deriveMastery(fixture({ secondDay: '2026-01-01T23:59:00Z' })).value.state, 'learning');
    assert.equal(deriveMastery(fixture({ reuse: true })).value.state, 'learning');
    assert.equal(deriveMastery(fixture({ supported: true })).value.state, 'learning');
  });

  it('measures spacing between completed and subsequent sessions, not their opening times', () => {
    const input = fixture();
    const first = input.sessions[0];
    first.completedAt = '2026-01-01T23:59:00Z';
    for (const attempt of input.attempts.filter(item => item.sessionId === first.id)) {
      attempt.presentedAt = first.completedAt;
      attempt.respondedAt = first.completedAt;
    }
    const second = input.sessions[1];
    const moveSecondSession = at => {
      second.startedAt = at;
      second.completedAt = at;
      for (const attempt of input.attempts.filter(item => item.sessionId === second.id)) {
        attempt.presentedAt = at;
        attempt.respondedAt = at;
      }
    };

    assert.equal(deriveMastery(input).value.state, 'learning');
    moveSecondSession('2026-01-02T23:58:00Z');
    assert.equal(deriveMastery(input).value.state, 'learning');
    moveSecondSession('2026-01-02T23:59:00Z');
    assert.equal(deriveMastery(input).value.state, 'demonstrated');
  });

  it('orders conflicting evidence by completion when an earlier session is resumed later', () => {
    const input = addReviewSession(fixture(), { id: 'third-session', at: '2026-01-03T00:00:00Z' });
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

    const result = deriveMastery(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value.state, 'learning');
    assert.deepEqual(result.value.reasonCodes, ['conflicting-evidence']);
    assert.equal(result.value.demonstratedAt, '2026-01-03T00:00:00Z');
    assert.equal(result.value.lastEvidenceAt, '2026-01-04T00:00:00Z');
  });

  it('uses first responses and the stricter level-one threshold', () => {
    assert.equal(deriveMastery(fixture({ secondCorrect: 7 })).value.state, 'learning');
    assert.equal(deriveMastery(fixture({ level: 1, threshold: 9, secondCorrect: 8 })).value.state, 'learning');
    assert.equal(deriveMastery(fixture({ level: 1, threshold: 9, secondCorrect: 9 })).value.state, 'demonstrated');
    assert.equal(deriveMastery(fixture({ level: 1, threshold: 8 })).error.code, 'INVALID_INPUT');
    const corrected = fixture({ secondCorrect: 7 });
    corrected.attempts.at(-1).correction = { value: 'yes', outcome: 'correct' };
    assert.equal(deriveMastery(corrected).value.state, 'learning');
  });

  it('uses each session’s pinned blueprint when assessments have approved alternate forms', () => {
    const input = fixture();
    const alternate = { ...input.blueprint, id: 'alternate-assessment' };
    input.sessions[1].selection.assessment = { id: alternate.id, version: alternate.version };
    for (const attempt of input.attempts.filter(item => item.sessionId === input.sessions[1].id)) {
      attempt.assessment = { id: alternate.id, version: alternate.version };
    }
    const result = deriveMastery({ ...input, blueprints: [input.blueprint, alternate] });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value.state, 'demonstrated');
    assert.equal(deriveMastery(input).error.code, 'INVALID_INPUT');
  });

  it('rejects altered or malformed selected items instead of scoring a different presentation', () => {
    const changes = [
      ['prompt revision', item => { item.prompt = { ...item.prompt, version: 2 }; }],
      ['stimulus', item => { item.stimulus = 'image'; }],
      ['options', item => { item.optionIds = ['yes']; }],
      ['answer key exposed', item => { item.correctOptionIds = ['yes']; }]
    ];
    for (const [label, change] of changes) {
      const input = fixture();
      change(input.sessions[1].selection.items[0]);
      const result = deriveMastery(input);
      assert.equal(result.ok, false, `${label}: ${JSON.stringify(result)}`);
    }
    const malformed = fixture();
    malformed.sessions[1].selection.items[0] = null;
    const result = deriveMastery(malformed);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'INVALID_INPUT');
  });

  it('does not promote guided practice or accept falsified and unreviewed evidence', () => {
    const guided = fixture();
    guided.sessions = guided.sessions.map(session => ({ ...session, mode: 'guided' }));
    guided.attempts = guided.attempts.map(attempt => ({ ...attempt, mode: 'guided', independence: 'supported' }));
    assert.equal(deriveMastery(guided).value.state, 'practicing');
    const falsified = fixture();
    falsified.attempts[0].firstResponse.outcome = 'incorrect';
    assert.equal(deriveMastery(falsified).error.code, 'CORRUPT_RECORD');
    const pending = fixture();
    pending.catalog = { get: () => ({ ok: false, error: { code: 'REVIEW_REQUIRED', message: 'pending' } }) };
    assert.equal(deriveMastery(pending).error.code, 'REVIEW_REQUIRED');
  });

  it('does not treat a previously shown practice item as fresh independent evidence', () => {
    for (const kind of ['guided', 'model', 'unfinished']) {
      const input = fixture();
      addExposure(input, input.attempts[10], kind, '2026-01-01T12:00:00Z');
      const result = deriveMastery(input);
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(result.value.state, 'learning', kind);
      assert.equal(result.value.independentAttemptIds.length, 10, kind);
    }

    const laterPractice = fixture();
    addExposure(laterPractice, laterPractice.attempts[10], 'guided', '2026-01-02T00:01:00Z');
    assert.equal(deriveMastery(laterPractice).value.state, 'demonstrated');
  });

  it('detects a backward clock when an unfinished item presentation is in the future', () => {
    const input = fixture();
    addExposure(input, input.attempts[10], 'unfinished', '2026-01-02T12:00:00Z');
    input.sessions.at(-1).current.presentedAt = '2026-02-02T00:00:00Z';
    const result = deriveMastery(input);
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.equal(result.error.code, 'CLOCK_ANOMALY');
  });

  it('rejects review items previously shown in practice without rewriting earlier evidence', () => {
    for (const kind of ['guided', 'model', 'unfinished']) {
      const input = addReviewSession(fixture());
      addExposure(input, input.attempts[20], kind, '2026-01-02T12:00:00Z');
      const result = evaluateReviewEvidence({ ...input, sessionId: 'review-session' });
      assert.equal(result.ok, false, `${kind}: ${JSON.stringify(result)}`);
      assert.equal(result.error.code, 'INSUFFICIENT_EVIDENCE');
    }

    const laterPractice = addReviewSession(fixture());
    addExposure(laterPractice, laterPractice.attempts[20], 'guided', '2026-01-04T00:00:00Z');
    assert.equal(evaluateReviewEvidence({ ...laterPractice, sessionId: 'review-session' }).value.outcome, 'success');
  });

  it('rejects invalid independent responses in a supported partial review and its replay', () => {
    const valid = addReviewSession(fixture(), { supported: true });
    const partial = evaluateReviewEvidence({ ...valid, sessionId: 'review-session' });
    assert.equal(partial.value.outcome, 'partial');
    assert.equal(partial.value.independentAttemptIds.length, 9);
    const savedState = deriveMastery(valid).value;

    const changes = [
      ['assessment version', attempt => { attempt.assessment = { ...attempt.assessment, version: 2 }; }, 'INVALID_INPUT'],
      ['first score', attempt => { attempt.firstResponse = { ...attempt.firstResponse, outcome: 'incorrect' }; },
        'CORRUPT_RECORD']
    ];
    for (const [label, change, errorCode] of changes) {
      const input = addReviewSession(fixture(), { supported: true });
      const attempt = input.attempts.find(item =>
        item.sessionId === 'review-session' && item.independence === 'independent');
      change(attempt);
      const result = evaluateReviewEvidence({ ...input, sessionId: 'review-session' });
      assert.equal(result.ok, false, `${label}: ${JSON.stringify(result)}`);
      assert.equal(result.error.code, errorCode);

      const review = input.sessions.at(-1);
      input.state = savedState;
      input.reviewSchedule = {
        profileId: input.profileId, skillId: input.skill.id, skillVersion: input.skill.version, intervalIndex: 0,
        dueAt: '2026-01-03T00:00:00Z', lastSuccessfulAt: '2026-01-02T00:00:00Z',
        status: 'due', ruleVersion: '1'
      };
      input.reviewEvents = [{
        id: `review:${review.id}`, profileId: input.profileId, skillId: input.skill.id, sessionId: review.id,
        dueAt: input.reviewSchedule.dueAt, completedAt: review.completedAt, outcome: 'partial',
        attemptIds: input.attempts.filter(item => item.sessionId === review.id).map(item => item.id),
        previousIntervalIndex: 0, nextIntervalIndex: 0, ruleVersion: '1'
      }];
      const replay = deriveMastery(input);
      assert.equal(replay.ok, false, `${label}: ${JSON.stringify(replay)}`);
      assert.equal(replay.error.code, errorCode);
    }
  });

  it('validates recorded independent responses even when a review is incomplete', () => {
    const input = addReviewSession(fixture());
    input.attempts.pop();
    assert.equal(evaluateReviewEvidence({ ...input, sessionId: 'review-session' }).value.outcome, 'partial');
    const attempt = input.attempts.find(item => item.sessionId === 'review-session');
    attempt.firstResponse = { ...attempt.firstResponse, outcome: 'incorrect' };
    const result = evaluateReviewEvidence({ ...input, sessionId: 'review-session' });
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.equal(result.error.code, 'CORRUPT_RECORD');
  });

  it('marks a demonstrated skill ready for review without deleting historical evidence', () => {
    const input = fixture();
    input.state = deriveMastery(input).value;
    input.reviewSchedule = {
      profileId: 'profile', skillId: 'skill', skillVersion: 1, intervalIndex: 0,
      dueAt: '2026-01-03T00:00:00Z', lastSuccessfulAt: '2026-01-02T00:00:00Z',
      status: 'scheduled', ruleVersion: '1'
    };
    const result = deriveMastery(input);
    assert.equal(result.value.state, 'review-needed');
    assert.equal(result.value.independentAttemptIds.length, 20);
    assert.equal(result.value.demonstratedAt, '2026-01-02T00:00:00Z');
    input.reviewEvents = [null, null];
    assert.equal(deriveMastery(input).error.code, 'INVALID_INPUT');
  });

  it('keeps the most recent independent evidence date when replaying an older review', () => {
    let input = addReviewSession(fixture());
    const review = input.sessions.at(-1);
    const event = {
      id: `review:${review.id}`, profileId: input.profileId, skillId: input.skill.id, sessionId: review.id,
      dueAt: '2026-01-03T00:00:00Z', completedAt: review.completedAt, outcome: 'success',
      attemptIds: input.attempts.filter(attempt => attempt.sessionId === review.id).map(attempt => attempt.id),
      previousIntervalIndex: 0, nextIntervalIndex: 1, ruleVersion: '1'
    };
    input = addReviewSession(input, {
      id: 'later-assessment', at: '2026-01-04T00:00:00Z', start: 30, correct: 7
    });
    input.sessions.at(-1).mode = 'assessment';
    for (const attempt of input.attempts.filter(item => item.sessionId === 'later-assessment')) {
      attempt.mode = 'assessment';
    }
    input.state = deriveMastery(input).value;
    input.reviewSchedule = {
      profileId: input.profileId, skillId: input.skill.id, skillVersion: input.skill.version, intervalIndex: 1,
      dueAt: '2026-01-06T00:00:00Z', lastSuccessfulAt: review.completedAt, status: 'scheduled', ruleVersion: '1'
    };
    input.reviewEvents = [event];

    const result = deriveMastery(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value.state, 'learning');
    assert.equal(result.value.lastEvidenceAt, '2026-01-04T00:00:00Z');
  });

  it('accepts adult-observed reading without requiring microphone or automated speech scoring', () => {
    const input = fixture();
    input.blueprint.responseMode = 'adult-observed';
    input.attempts = input.attempts.map(attempt => ({ ...attempt, scoringSource: 'adult-observed' }));
    assert.equal(deriveMastery(input).value.state, 'demonstrated');
  });

  it('requires a recorded audio stimulus before treating listening answers as evidence', () => {
    const input = fixture();
    input.skill.construct = 'listening-comprehension';
    input.rubric.construct = 'listening-comprehension';
    input.blueprint.construct = 'listening-comprehension';
    input.blueprint.allowedStimuli = ['audio'];
    input.blueprint.items = input.blueprint.items.map(item => ({ ...item, stimulus: 'audio' }));
    input.sessions = input.sessions.map(session => ({
      ...session, selection: {
        ...session.selection, items: session.selection.items.map(item => ({ ...item, stimulus: 'audio' }))
      }
    }));
    input.attempts = input.attempts.map(attempt => ({ ...attempt, construct: 'listening-comprehension' }));
    assert.equal(deriveMastery(input).error.code, 'CORRUPT_RECORD');
    input.attempts = input.attempts.map(attempt => ({
      ...attempt, requiredStimulus: { type: 'audio', presentations: 1 }
    }));
    assert.equal(deriveMastery(input).value.state, 'demonstrated');
  });

  it('uses the reviewed accuracy, phrasing and self-correction dimensions for fluency', () => {
    const input = fluencyFixture();
    assert.equal(deriveMastery(input).value.state, 'demonstrated');
    input.attempts[1].rubricDimensions[1].value = 'needs-practice';
    assert.equal(deriveMastery(input).value.state, 'learning');
    input.rubric.evidence.dimensions.pop();
    assert.equal(deriveMastery(input).error.code, 'INVALID_INPUT');
  });

  it('rejects fluency dimensions that contradict the recorded first response', () => {
    const corrected = fluencyFixture();
    corrected.attempts[1].firstResponse.outcome = 'incorrect';
    corrected.attempts[1].correction = { value: 'adult-observed', outcome: 'correct' };
    const result = deriveMastery(corrected);
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.equal(result.error.code, 'CORRUPT_RECORD');

    const inconsistent = fluencyFixture();
    inconsistent.attempts[1].firstResponse.outcome = 'correct';
    inconsistent.attempts[1].rubricDimensions[0].value = 'needs-practice';
    assert.equal(deriveMastery(inconsistent).error.code, 'CORRUPT_RECORD');
  });

  it('does not count incomplete or unreviewed fluency dimensions as a failed session', () => {
    const missing = fluencyFixture();
    missing.attempts[1].rubricDimensions = [
      { id: 'accuracy', value: 'needs-practice' },
      { id: 'self-correction', value: 'observed' }
    ];
    missing.attempts[1].firstResponse.outcome = 'incorrect';
    const result = deriveMastery(missing);
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.equal(result.error.code, 'INVALID_INPUT');

    const unknown = fluencyFixture();
    unknown.rubric.evidence.dimensions[1].options = [{ value: 'observed' }, { value: 'needs-practice' }];
    unknown.attempts[1].rubricDimensions[1].value = 'not-a-reviewed-choice';
    unknown.attempts[1].firstResponse.outcome = 'incorrect';
    assert.equal(deriveMastery(unknown).error.code, 'INVALID_INPUT');
  });
});
