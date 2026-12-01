import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { selectAssessment } from '../src/assessment/assessment.js';
import { createContentCatalog } from '../src/content/catalog.js';
import { createCorpusPools } from '../src/content/corpus-preview.js';
import { createCurriculumRegistry } from '../src/curriculum/registry.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { deriveMastery } from '../src/mastery/mastery.js';
import { recommendActivities } from '../src/recommendation/recommendations.js';
import { completeReview, createReviewSchedule } from '../src/review/review.js';
import { addReviewSession, evidenceFixture } from './fixtures/evidence.js';

function skill(id, prerequisites = []) {
  return {
    id, version: 1, languagePackId: 'ar', languagePackVersion: 1, level: 1, objective: `Skill ${id}`,
    construct: 'recognition', prerequisiteSkillIds: prerequisites, teachingRuleIds: [], datasetIds: [],
    assessmentBlueprintIds: [], masteryRuleId: 'rubric', nextSkillIds: []
  };
}

function state(id, current, reasonCodes = []) {
  return {
    profileId: 'profile', skillId: id, skillVersion: 1, state: current, confidence: 'low',
    independentAttemptIds: [], sessionIds: [], reasonCodes, engineVersion: '1', computedAt: '2026-01-01T00:00:00Z',
    ...(['demonstrated', 'retain', 'review-needed'].includes(current)
      ? { demonstratedAt: '2026-01-01T00:00:00Z' } : {})
  };
}

function fixture() {
  const skills = [skill('known'), skill('prerequisite'), skill('next', ['prerequisite']), skill('weak')];
  const activities = [
    { id: 'known-review', version: 1, primarySkillId: 'known', mode: 'review' },
    { id: 'known-independent', version: 1, primarySkillId: 'known', mode: 'independent' },
    { id: 'pre-model', version: 1, primarySkillId: 'prerequisite', mode: 'model' },
    { id: 'pre-guided', version: 1, primarySkillId: 'prerequisite', mode: 'guided' },
    { id: 'next-guided', version: 1, primarySkillId: 'next', mode: 'guided' },
    { id: 'weak-guided', version: 1, primarySkillId: 'weak', mode: 'guided' },
    { id: 'weak-independent', version: 1, primarySkillId: 'weak', mode: 'independent' }
  ];
  return {
    profileId: 'profile', now: '2026-01-04T00:00:00Z', skills, activities,
    states: [state('known', 'demonstrated'), state('weak', 'learning')],
    schedules: [{
      profileId: 'profile', skillId: 'known', skillVersion: 1, intervalIndex: 0,
      dueAt: '2026-01-03T00:00:00Z', lastSuccessfulAt: '2026-01-02T00:00:00Z',
      status: 'scheduled', ruleVersion: '1'
    }],
    sessions: [{
      id: 'check', profileId: 'profile', skillId: 'weak', mode: 'independent',
      startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:01:00Z'
    }, {
      id: 'guided', profileId: 'profile', skillId: 'weak', mode: 'guided',
      startedAt: '2026-01-02T00:00:00Z', completedAt: '2026-01-02T00:01:00Z'
    }],
    attempts: [{
      id: 'attempt', profileId: 'profile', sessionId: 'check', activityId: 'weak-independent', mode: 'independent',
      skill: { id: 'weak', version: 1 }, construct: 'recognition', item: { id: 'item', version: 1 },
      rubricId: 'rubric', rubricVersion: 1, presentedAt: '2026-01-01T00:00:00Z',
      respondedAt: '2026-01-01T00:00:30Z', firstResponse: { value: 'x', outcome: 'incorrect' },
      helpBeforeFirst: { hints: 0, answerAudioReplays: 0, guidedHighlight: false },
      helpAfterFirst: { hints: 0, answerAudioReplays: 0 }, independence: 'independent',
      scoringSource: 'automatic', languagePackId: 'ar', languagePackVersion: 1
    }],
    dismissedActivityIds: [],
    catalog: { select: () => ({ ok: true, value: [{ prerequisiteSkillIds: [] }] }) }
  };
}

function staggerAttempts(input, sessionId) {
  const session = input.sessions.find(item => item.id === sessionId);
  const start = Date.parse(session.startedAt);
  const attempts = input.attempts.filter(attempt => attempt.sessionId === sessionId);
  attempts.forEach((attempt, index) => {
    attempt.presentedAt = new Date(start + (index + 1) * 1000).toISOString();
    attempt.respondedAt = attempt.presentedAt;
  });
  session.completedAt = new Date(start + attempts.length * 1000).toISOString();
}

function evidenceRecommendations(input, currentState) {
  return {
    profileId: input.profileId, now: input.now, skills: [input.skill],
    activities: ['model', 'guided', 'independent', 'review'].map(mode => ({
      id: `skill-${mode}`, version: 1, primarySkillId: input.skill.id, mode
    })),
    states: [currentState], schedules: [], sessions: input.sessions, attempts: input.attempts,
    dismissedActivityIds: [], catalog: input.catalog
  };
}

function corpusState(id, current, reasonCodes = []) {
  const progress = state(id, current, reasonCodes);
  progress.computedAt = '2026-12-03T00:00:00Z';
  if (progress.demonstratedAt) progress.demonstratedAt = '2026-12-01T00:00:00Z';
  return progress;
}

function corpusRecommendationFixture(skillId, itemPaths) {
  const records = path => JSON.parse(readFileSync(new URL(`../content/${path}`, import.meta.url), 'utf8')).records;
  const skills = records('curriculum/skills.json');
  const rubrics = records('curriculum/rubrics.json');
  const sets = records('assessments/sets.json');
  const assessments = [...records('assessments/blueprints.json'), ...records('reviews/blueprints.json')];
  const skill = skills.find(item => item.id === skillId);
  const pool = sets.find(item => item.skillId === skill.id);
  const blueprint = assessments.find(item => item.primarySkill.id === skill.id);
  const rubric = rubrics.find(item => item.id === blueprint.rubricId);
  const activities = records('assessments/activity-definitions.json');
  const activity = activities.find(item => item.primarySkillId === skill.id && item.mode === 'assessment');
  const guided = activities.find(item => item.primarySkillId === skill.id && item.mode === 'guided');
  const items = itemPaths.flatMap(records).filter(item => item.kind !== 'question' || item.skillIds.includes(skill.id));
  const languages = createLanguageRegistry();
  assert.equal(languages.register(arabicPack).ok, true);
  const curriculum = createCurriculumRegistry({ skills, rubrics }).value;
  const catalogResult = createContentCatalog({ items, languages, skills: curriculum, unreviewedPreview: true });
  assert.equal(catalogResult.ok, true, JSON.stringify(catalogResult));
  const catalog = catalogResult.value;
  const corpusPools = createCorpusPools({ sets, reviewPools: records('reviews/review-pools.json') });
  const session = {
    id: 'corpus-guided', profileId: 'profile', skillId: skill.id, mode: 'guided',
    activity: { id: guided.id, version: guided.version },
    startedAt: '2026-12-02T00:00:00Z', completedAt: '2026-12-02T00:01:00Z',
    selection: {
      skill: { id: skill.id, version: skill.version },
      items: pool.practiceSet.map(({ content, prompt }) => ({ content, prompt }))
    }
  };
  const attempts = pool.practiceSet.map((item, index) => ({
    id: `corpus-guided-${index}`, profileId: 'profile', sessionId: session.id, activityId: guided.id, mode: 'guided',
    skill: { id: skill.id, version: skill.version }, construct: skill.construct, item: item.content,
    rubricId: rubric.id, rubricVersion: rubric.version,
    presentedAt: '2026-12-02T00:00:10Z', respondedAt: '2026-12-02T00:00:10Z',
    firstResponse: { value: 'acknowledged', outcome: 'unscored' },
    helpBeforeFirst: { hints: 0, answerAudioReplays: 0, guidedHighlight: false },
    helpAfterFirst: { hints: 0, answerAudioReplays: 0 }, independence: 'not-applicable',
    scoringSource: 'automatic', languagePackId: skill.languagePackId, languagePackVersion: skill.languagePackVersion
  }));
  const input = {
    profileId: 'profile', now: '2026-12-04T00:00:00Z', skills, activities: [activity],
    states: [...skills.filter(item => item.id !== skill.id).map(item => corpusState(item.id, 'demonstrated')),
      corpusState(skill.id, 'practicing', ['practice-only'])],
    schedules: [], sessions: [session], attempts, dismissedActivityIds: [], catalog, corpusPools
  };
  return { input, skill, blueprint, rubric, assessments, rubrics, catalog, corpusPools, session, attempts };
}

function selectCorpusAssessments(fixture) {
  const { input, skill, blueprint, rubric, catalog, corpusPools, attempts } = fixture;
  return corpusPools.assessment(skill.id).map(set => selectAssessment({
    blueprint, skill, rubric, catalog,
    demonstratedSkillIds: input.states.filter(item => item.state === 'demonstrated').map(item => item.skillId),
    usedItemIds: attempts.map(item => item.item.id), usedItemRefs: attempts.map(item => item.item),
    allowedItemIds: [...set.contentIds, ...set.alternateContentIds], unreviewedPreview: true
  }));
}

describe('offline recommendations', () => {
  it('orders due reviews, prerequisites and post-guided checks deterministically', () => {
    const input = fixture();
    const result = recommendActivities(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value[0].reasonCode, 'review-due');
    assert.equal(result.value[1].reasonCode, 'prerequisite');
    assert.ok(result.value.some(entry => entry.activityId === 'weak-independent'
      && entry.reasonCode === 'independent-after-guided'));
    const shuffled = recommendActivities({
      ...input, skills: [...input.skills].reverse(), activities: [...input.activities].reverse()
    });
    assert.deepEqual(shuffled.value, result.value);
  });

  it('recommends an assessment after guided practice when no independent activity exists', () => {
    const input = fixture();
    input.activities = input.activities.filter(activity => activity.id !== 'weak-independent');
    input.activities.push({ id: 'weak-assessment', version: 1, primarySkillId: 'weak', mode: 'assessment' });
    const result = recommendActivities(input);
    assert.ok(result.value.some(entry => entry.activityId === 'weak-assessment'
      && entry.reasonCode === 'independent-after-guided'));
  });

  it('allows dismissal and never recommends unavailable or prerequisite-ineligible content', () => {
    const input = fixture();
    input.dismissedActivityIds = ['known-review'];
    const result = recommendActivities(input);
    assert.ok(result.value.every(entry => entry.activityId !== 'known-review'));
    assert.ok(result.value.every(entry => entry.skillId !== 'next'));
    const noContent = recommendActivities({
      ...input, catalog: { select: () => ({ ok: false, error: { code: 'INSUFFICIENT_CONTENT', message: 'empty' } }) }
    });
    assert.equal(noContent.error.code, 'INSUFFICIENT_CONTENT');
  });

  it('lets exploration checks bypass unmet prerequisites while practice stays gated', () => {
    const input = fixture();
    input.activities.push({ id: 'next-independent', version: 1, primarySkillId: 'next', mode: 'independent' });
    input.sessions.push({
      id: 'next-guided-session', profileId: 'profile', skillId: 'next', mode: 'guided',
      startedAt: '2026-01-03T00:00:00Z', completedAt: '2026-01-03T00:01:00Z'
    });
    input.catalog = { select: query => ({ ok: true, value: [{
      id: `${query.skillId}-item`, prerequisiteSkillIds: query.skillId === 'next' ? ['prerequisite'] : []
    }] }) };
    for (const explorationMode of [undefined, false]) {
      const result = recommendActivities({ ...input, explorationMode });
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.ok(result.value.every(entry => entry.skillId !== 'next'));
    }
    const explored = recommendActivities({ ...input, explorationMode: true });
    assert.equal(explored.ok, true, JSON.stringify(explored));
    assert.ok(explored.value.some(entry => entry.activityId === 'next-independent'
      && entry.reasonCode === 'independent-after-guided'));
    assert.ok(explored.value.some(entry => entry.skillId === 'prerequisite' && entry.reasonCode === 'prerequisite'));
    assert.ok(explored.value.every(entry => entry.activityId !== 'next-guided'));
    assert.equal(recommendActivities({ ...input, explorationMode: 'yes' }).error?.code, 'INVALID_INPUT');
  });

  it('asks assessment selection to ignore skill and blueprint prerequisites only in exploration', () => {
    const evidence = evidenceFixture();
    const blueprint = { ...evidence.blueprint, prerequisiteSkillIds: ['prior'] };
    const input = {
      profileId: 'profile', now: evidence.now,
      skills: [{ ...evidence.skill, prerequisiteSkillIds: ['prior'] }, skill('prior')],
      activities: [{
        id: 'skill-independent', version: 1, primarySkillId: 'skill', mode: 'independent',
        assessment: { id: blueprint.id, version: blueprint.version }
      }],
      states: [], schedules: [], attempts: [], dismissedActivityIds: [],
      sessions: [{
        id: 'guided', profileId: 'profile', skillId: 'skill', mode: 'guided',
        startedAt: '2026-01-03T00:00:00Z', completedAt: '2026-01-03T00:01:00Z'
      }],
      assessments: [blueprint], rubrics: [evidence.rubric], catalog: evidence.catalog
    };
    assert.equal(recommendActivities(input).error?.code, 'INSUFFICIENT_CONTENT');
    const explored = recommendActivities({ ...input, explorationMode: true });
    assert.equal(explored.ok, true, JSON.stringify(explored));
    assert.deepEqual(explored.value.map(entry => [entry.activityId, entry.reasonCode]),
      [['skill-independent', 'independent-after-guided']]);
  });

  it('does not recommend an unsupported mastery state or use it as a prerequisite', () => {
    const input = fixture();
    input.states[0] = { ...input.states[0], engineVersion: 'future' };
    input.states.push({ ...state('prerequisite', 'demonstrated'), engineVersion: 'future' });
    const originalStates = structuredClone(input.states);
    const result = recommendActivities(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.ok(result.value.some(entry => entry.skillId === 'weak'));
    assert.ok(result.value.every(entry => !['known', 'prerequisite', 'next'].includes(entry.skillId)));
    assert.deepEqual(input.states, originalStates);
  });

  it('isolates opaque future states without trusting their fields or blocking unrelated skills', () => {
    const input = fixture();
    input.states[0] = {
      profileId: 'profile', skillId: 'known', engineVersion: 'future', state: 'future-state',
      computedAt: '2099-01-01T00:00:00Z', futureEvidence: { unknown: true }
    };
    input.states.push({ profileId: 'profile', skillId: 'prerequisite', engineVersion: 'future' });
    input.schedules[0] = {
      ...input.schedules[0], lastSuccessfulAt: '2099-01-01T00:00:00Z', dueAt: '2099-01-02T00:00:00Z'
    };
    const original = structuredClone({ states: input.states, schedules: input.schedules });
    const result = recommendActivities(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.ok(result.value.some(entry => entry.skillId === 'weak'));
    assert.ok(result.value.every(entry => !['known', 'prerequisite', 'next'].includes(entry.skillId)));
    assert.deepEqual({ states: input.states, schedules: input.schedules }, original);

    const foreign = { ...input, states: [...input.states, {
      profileId: 'another-profile', skillId: 'other', engineVersion: 'future'
    }] };
    assert.equal(recommendActivities(foreign).error.code, 'INVALID_INPUT');
    const duplicate = { ...input, states: [...input.states, state('known', 'learning')] };
    assert.equal(recommendActivities(duplicate).error.code, 'INVALID_INPUT');
  });

  it('does not recommend or trust progress backed by an unsupported review rule', () => {
    const input = fixture();
    input.skills.push(skill('later', ['known']));
    input.activities.push({ id: 'later-guided', version: 1, primarySkillId: 'later', mode: 'guided' });
    input.schedules[0] = { ...input.schedules[0], ruleVersion: 'future-rule' };
    const original = structuredClone({ states: input.states, schedules: input.schedules });
    const result = recommendActivities(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.ok(result.value.some(entry => entry.skillId === 'weak'));
    assert.ok(result.value.every(entry => !['known', 'later'].includes(entry.skillId)));
    assert.deepEqual({ states: input.states, schedules: input.schedules }, original);

    input.schedules[0] = {
      profileId: 'profile', skillId: 'known', ruleVersion: 'future-rule',
      status: 'future-state', dueAt: '2099-01-01T00:00:00Z'
    };
    const opaque = recommendActivities(input);
    assert.equal(opaque.ok, true, JSON.stringify(opaque));
    assert.ok(opaque.value.every(entry => !['known', 'later'].includes(entry.skillId)));
  });

  it('isolates future review events even when the saved schedule still uses the current rule', () => {
    const input = fixture();
    input.skills.push(skill('later', ['known']));
    input.activities.push({ id: 'later-guided', version: 1, primarySkillId: 'later', mode: 'guided' });
    const event = {
      id: 'known-event', profileId: 'profile', skillId: 'known', ruleVersion: '1',
      dueAt: '2026-01-03T00:00:00Z', completedAt: '2026-01-03T00:00:00Z',
      outcome: 'partial', attemptIds: [], previousIntervalIndex: 0, nextIntervalIndex: 0
    };
    const supported = recommendActivities({ ...input, reviewEvents: [event, { ...event, id: 'known-event-2' }] });
    assert.equal(supported.ok, true, JSON.stringify(supported));
    assert.ok(supported.value.some(entry => entry.activityId === 'known-review'));
    assert.ok(supported.value.some(entry => entry.skillId === 'later'));

    input.reviewEvents = [event, {
      profileId: 'profile', skillId: 'known', ruleVersion: 'future-rule',
      futureEvidence: { untouched: true }, completedAt: '2099-01-01T00:00:00Z'
    }];
    const original = structuredClone({ states: input.states, schedules: input.schedules, events: input.reviewEvents });
    const result = recommendActivities(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.ok(result.value.some(entry => entry.skillId === 'weak'));
    assert.ok(result.value.every(entry => !['known', 'later'].includes(entry.skillId)));
    assert.deepEqual({ states: input.states, schedules: input.schedules, events: input.reviewEvents }, original);

    const foreign = { ...input, reviewEvents: [{ profileId: 'another-profile', skillId: 'known',
      ruleVersion: 'future-rule' }] };
    assert.equal(recommendActivities(foreign).error.code, 'INVALID_INPUT');
    const malformedCurrent = { ...input, reviewEvents: [{ profileId: 'profile', skillId: 'known', ruleVersion: '1' }] };
    assert.equal(recommendActivities(malformedCurrent).error.code, 'INVALID_INPUT');
    assert.equal(recommendActivities({ ...input, reviewEvents: null }).error.code, 'INVALID_INPUT');
  });

  it('rejects foreign progress and a clock before the latest successful review', () => {
    const input = fixture();
    assert.equal(recommendActivities({ ...input, states: [state('known', 'demonstrated'), {
      ...state('weak', 'learning'), profileId: 'other'
    }] }).error.code, 'INVALID_INPUT');
    assert.equal(recommendActivities({ ...input, now: '2026-01-01T00:00:00Z' }).error.code, 'CLOCK_ANOMALY');
  });

  it('offers guided practice after a partial review without labeling it a weakness', () => {
    const input = fixture();
    input.states = [state('known', 'review-needed', ['review-partial'])];
    input.activities.push({ id: 'known-guided', version: 1, primarySkillId: 'known', mode: 'guided' });
    const result = recommendActivities(input);
    assert.ok(result.value.some(entry => entry.activityId === 'known-guided' && entry.reasonCode === 'more-evidence'));
  });

  it('keeps previously demonstrated prerequisites available when their review is due', () => {
    const input = fixture();
    input.states.push({
      ...state('prerequisite', 'review-needed', ['review-due']), demonstratedAt: '2026-01-01T00:00:00Z'
    });
    const result = recommendActivities(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.ok(result.value.some(entry => entry.activityId === 'next-guided'));
  });

  it('allows the learner to dismiss every eligible activity without claiming content is missing', () => {
    const input = fixture();
    input.dismissedActivityIds = input.activities.map(activity => activity.id);
    assert.deepEqual(recommendActivities(input), { ok: true, value: [] });
  });

  it('resumes an unfinished check first and ignores abandoned or free-practice sessions', () => {
    const input = fixture();
    input.explorationMode = true;
    input.skills = [skill('base'), skill('letter', ['base']), skill('word', ['base'])];
    input.activities = [['base', 'model'], ['letter', 'model'], ['letter', 'guided'], ['letter', 'assessment'],
      ['word', 'guided'], ['word', 'assessment']]
      .map(([id, mode]) => ({ id: `${id}-${mode}`, version: 1, primarySkillId: id, mode }));
    input.states = [];
    input.schedules = [];
    input.attempts = [];
    const session = (id, skillId, mode, fields) => ({
      id, profileId: 'profile', skillId, mode, activity: { id: `${skillId}-${mode}`, version: 1 }, ...fields
    });
    input.sessions = [
      session('letter-check', 'letter', 'assessment', { startedAt: '2026-01-02T00:00:00Z' }),
      session('word-check', 'word', 'assessment',
        { startedAt: '2026-01-01T00:00:00Z', abandonedAt: '2026-01-01T00:05:00Z' }),
      session('word-free', 'word', 'guided', { startedAt: '2026-01-03T00:00:00Z', bypassPrerequisites: true })
    ];
    input.catalog = { select: query => ({ ok: true, value: [{ id: `${query.skillId}-item`, prerequisiteSkillIds: [] }] }) };

    const result = recommendActivities(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.value[0], {
      activityId: 'letter-assessment', skillId: 'letter', reasonCode: 'resume',
      parentWording: 'لنُكمل نشاطًا بدأناه ولم ننتهِ منه بعد.'
    });
    assert.deepEqual(result.value.filter(entry => entry.reasonCode === 'resume').map(entry => entry.activityId),
      ['letter-assessment']);
    assert.equal(result.value[1].activityId, 'base-model');
  });

  it('offers a playable check rather than an empty list when exploration practice is still gated', () => {
    const input = fixture();
    input.explorationMode = true;
    input.skills = [skill('base'), skill('letter', ['base'])];
    input.activities = ['model', 'guided', 'assessment']
      .map(mode => ({ id: `letter-${mode}`, version: 1, primarySkillId: 'letter', mode }));
    input.states = [];
    input.schedules = [];
    input.attempts = [];
    input.sessions = [{
      id: 'letter-model-session', profileId: 'profile', skillId: 'letter', mode: 'model',
      activity: { id: 'letter-model', version: 1 }, bypassPrerequisites: true,
      startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:01:00Z'
    }];
    input.catalog = { select: query => ({ ok: true, value: [{ id: `${query.skillId}-item`, prerequisiteSkillIds: [] }] }) };
    const summary = value => value.map(entry => [entry.activityId, entry.reasonCode]);

    const fresh = recommendActivities(input);
    assert.equal(fresh.ok, true, JSON.stringify(fresh));
    assert.deepEqual(summary(fresh.value), [['letter-assessment', 'more-evidence']]);

    input.sessions.push({
      id: 'letter-check', profileId: 'profile', skillId: 'letter', mode: 'assessment',
      activity: { id: 'letter-assessment', version: 1 }, startedAt: '2026-01-02T00:00:00Z'
    });
    for (const explorationMode of [true, false]) {
      const resumed = recommendActivities({ ...input, explorationMode });
      assert.equal(resumed.ok, true, JSON.stringify(resumed));
      assert.deepEqual(summary(resumed.value), [['letter-assessment', 'resume']]);
    }
  });

  it('does not report missing content when no recommendation is needed for a known skill', () => {
    const input = fixture();
    input.skills = [skill('known')];
    input.activities = [{ id: 'known-guided', version: 1, primarySkillId: 'known', mode: 'guided' }];
    input.states = [state('known', 'demonstrated')];
    input.schedules = [];
    input.sessions = [];
    input.attempts = [];

    assert.deepEqual(recommendActivities(input), { ok: true, value: [] });
    input.catalog = { select: () => ({ ok: false, error: { code: 'INSUFFICIENT_CONTENT', message: 'empty' } }) };
    assert.equal(recommendActivities(input).error.code, 'INSUFFICIENT_CONTENT');
  });

  it('does not unlock prerequisites or offer review from an unsubstantiated demonstrated state', () => {
    const input = fixture();
    input.skills = [skill('known'), skill('later', ['known'])];
    input.activities = [
      { id: 'known-review', version: 1, primarySkillId: 'known', mode: 'review' },
      { id: 'known-guided', version: 1, primarySkillId: 'known', mode: 'guided' },
      { id: 'later-guided', version: 1, primarySkillId: 'later', mode: 'guided' }
    ];
    input.states = [state('known', 'demonstrated')];
    delete input.states[0].demonstratedAt;
    input.sessions = [];
    input.attempts = [];

    const unsubstantiated = recommendActivities(input);
    assert.equal(unsubstantiated.ok, true, JSON.stringify(unsubstantiated));
    assert.ok(unsubstantiated.value.some(entry => entry.activityId === 'known-guided'
      && entry.reasonCode === 'prerequisite'));
    assert.ok(unsubstantiated.value.every(entry => !['known-review', 'later-guided'].includes(entry.activityId)));

    input.states[0].demonstratedAt = '2026-01-02T00:00:00Z';
    const demonstrated = recommendActivities(input);
    assert.equal(demonstrated.value[0].activityId, 'known-review');
    assert.ok(demonstrated.value.some(entry => entry.activityId === 'later-guided'));
  });

  it('reports a backward clock before using future progress as a prerequisite', () => {
    const input = fixture();
    input.states[0].computedAt = '2026-01-05T00:00:00Z';
    const result = recommendActivities(input);
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.equal(result.error.code, 'CLOCK_ANOMALY');
  });

  it('uses complete assessment evidence instead of treating one incorrect answer as a weak skill', () => {
    for (const twoSessions of [false, true]) {
      const evidence = evidenceFixture({ level: 1, threshold: 9, secondCorrect: 9 });
      if (!twoSessions) {
        evidence.sessions = evidence.sessions.slice(1);
        evidence.attempts = evidence.attempts.filter(attempt => attempt.sessionId === evidence.sessions[0].id);
      }
      staggerAttempts(evidence, 'session-1');
      const mastery = deriveMastery(evidence);
      assert.equal(mastery.value.state, twoSessions ? 'demonstrated' : 'learning');
      const input = evidenceRecommendations(evidence, mastery.value);
      input.skills.push(skill('new'));
      input.activities.push({ id: 'new-guided', version: 1, primarySkillId: 'new', mode: 'guided' });
      const catalog = input.catalog;
      input.catalog = {
        select: query => query.skillId === 'new'
          ? { ok: true, value: [{ id: 'new-item', prerequisiteSkillIds: [] }] } : catalog.select(query)
      };

      const result = recommendActivities(input);
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.ok(result.value.some(entry => entry.activityId === 'new-guided'));
      assert.ok(result.value.every(entry => entry.skillId !== 'skill' || !entry.reasonCode.startsWith('targeted-')));
    }

    const incomplete = evidenceFixture();
    delete incomplete.sessions[1].completedAt;
    incomplete.attempts = incomplete.attempts.filter(attempt =>
      attempt.sessionId === 'session-0' || attempt.id === 'session-1-attempt-9');
    incomplete.attempts.at(-1).presentedAt = '2026-01-02T00:00:01Z';
    incomplete.attempts.at(-1).respondedAt = '2026-01-02T00:00:01Z';
    const incompleteState = deriveMastery(incomplete).value;
    const guidance = recommendActivities(evidenceRecommendations(incomplete, incompleteState));
    assert.ok(guidance.value.some(entry => entry.activityId === 'skill-guided'
      && entry.reasonCode === 'more-evidence'));
    assert.ok(guidance.value.every(entry => !entry.reasonCode.startsWith('targeted-')));

    const weak = evidenceFixture({ secondCorrect: 7 });
    staggerAttempts(weak, 'session-1');
    const mastery = deriveMastery(weak);
    assert.equal(mastery.value.state, 'learning');
    const result = recommendActivities(evidenceRecommendations(weak, mastery.value));
    assert.ok(result.value.some(entry => entry.activityId === 'skill-model' && entry.reasonCode === 'targeted-model'));
    assert.ok(result.value.some(entry => entry.activityId === 'skill-guided'
      && entry.reasonCode === 'targeted-practice'));

    const conflicting = addReviewSession(evidenceFixture(), {
      id: 'later-assessment', at: '2026-01-03T00:00:00Z', correct: 2, start: 20
    });
    conflicting.sessions.at(-1).mode = 'assessment';
    for (const attempt of conflicting.attempts.filter(item => item.sessionId === 'later-assessment')) {
      attempt.mode = 'assessment';
    }
    staggerAttempts(conflicting, 'later-assessment');
    const conflictState = deriveMastery(conflicting).value;
    assert.ok(conflictState.reasonCodes.includes('conflicting-evidence'));
    const uncertainty = recommendActivities(evidenceRecommendations(conflicting, conflictState));
    assert.ok(uncertainty.value.some(entry => entry.activityId === 'skill-guided'
      && entry.reasonCode === 'more-evidence'));
    assert.ok(uncertainty.value.every(entry => !entry.reasonCode.startsWith('targeted-')));
  });

  it('offers supportive practice, not a weak-skill label, after a partial review', () => {
    const initial = evidenceFixture();
    initial.now = '2026-01-02T00:00:00Z';
    const demonstrated = deriveMastery(initial).value;
    const schedule = createReviewSchedule({ ...initial, state: demonstrated }).value;
    const review = addReviewSession(initial, { correct: 7, supported: true });
    staggerAttempts(review, 'review-session');
    review.now = '2026-01-03T00:00:10Z';
    const completed = completeReview({
      ...review, state: demonstrated, schedule, events: [], sessionId: 'review-session'
    });
    assert.equal(completed.ok, true, JSON.stringify(completed));
    assert.equal(completed.value.event.outcome, 'partial');
    const input = evidenceRecommendations(review, completed.value.state);
    input.schedules = [completed.value.schedule];
    input.skills.push(skill('new'));
    input.activities.push({ id: 'new-guided', version: 1, primarySkillId: 'new', mode: 'guided' });
    const catalog = input.catalog;
    input.catalog = {
      select: query => query.skillId === 'new'
        ? { ok: true, value: [{ id: 'new-item', prerequisiteSkillIds: [] }] } : catalog.select(query)
    };

    const result = recommendActivities(input);
    assert.equal(result.value[0].reasonCode, 'review-due');
    assert.ok(result.value.some(entry => entry.activityId === 'skill-guided' && entry.reasonCode === 'more-evidence'));
    assert.ok(result.value.every(entry => !entry.reasonCode.startsWith('targeted-')));
    assert.ok(result.value.every(entry => entry.activityId !== 'skill-independent'));

    input.sessions.push({
      id: 'recovery', profileId: 'profile', skillId: 'skill', mode: 'guided',
      startedAt: '2026-01-03T00:00:11Z', completedAt: '2026-01-03T00:00:12Z'
    });
    input.now = '2026-01-03T00:00:13Z';
    const afterGuided = recommendActivities(input);
    assert.ok(afterGuided.value.some(entry => entry.activityId === 'skill-independent'
      && entry.reasonCode === 'independent-after-guided'));
  });

  it('interleaves a known skill before lower-priority insufficient-evidence guidance', () => {
    const input = fixture();
    input.skills = [skill('known'), skill('new-a'), skill('new-b')];
    input.activities = [
      { id: 'known-independent', version: 1, primarySkillId: 'known', mode: 'independent' },
      { id: 'new-a-independent', version: 1, primarySkillId: 'new-a', mode: 'independent' },
      { id: 'new-a-guided', version: 1, primarySkillId: 'new-a', mode: 'guided' },
      { id: 'new-b-guided', version: 1, primarySkillId: 'new-b', mode: 'guided' }
    ];
    input.states = [state('known', 'demonstrated')];
    input.schedules = [];
    input.sessions = [{
      id: 'new-a-guided-session', profileId: 'profile', skillId: 'new-a', mode: 'guided',
      startedAt: '2026-01-02T00:00:00Z', completedAt: '2026-01-02T00:01:00Z'
    }];
    input.attempts = [];

    const result = recommendActivities(input);
    assert.deepEqual(result.value.map(entry => entry.activityId),
      ['new-a-independent', 'known-independent', 'new-a-guided', 'new-b-guided']);

    input.sessions = [];
    const guidanceOnly = recommendActivities(input);
    assert.ok(guidanceOnly.value.some(entry => entry.activityId === 'known-independent'
      && entry.reasonCode === 'interleave-known'));
  });

  it('does not interleave another known skill until a new skill is recommended', () => {
    const input = fixture();
    input.skills = [skill('known-a'), skill('known-b'), skill('new')];
    input.activities = [
      { id: 'known-a-independent', version: 1, primarySkillId: 'known-a', mode: 'independent' },
      { id: 'known-b-independent', version: 1, primarySkillId: 'known-b', mode: 'independent' },
      { id: 'new-guided', version: 1, primarySkillId: 'new', mode: 'guided' }
    ];
    input.states = [state('known-a', 'demonstrated'), state('known-b', 'demonstrated')];
    input.schedules = [];
    input.sessions = [{
      id: 'known-a-guided-session', profileId: 'profile', skillId: 'known-a', mode: 'guided',
      startedAt: '2026-01-02T00:00:00Z', completedAt: '2026-01-02T00:01:00Z'
    }];
    input.attempts = [];

    const result = recommendActivities(input);
    assert.deepEqual(result.value.map(entry => entry.activityId),
      ['known-a-independent', 'new-guided', 'known-b-independent']);
  });

  it('falls back when too few reviewed practice items meet the prerequisites', () => {
    const input = fixture();
    input.skills = [skill('practice'), skill('unmet')];
    input.activities = [
      { id: 'practice-guided', version: 1, primarySkillId: 'practice', mode: 'guided', itemCount: 2 },
      { id: 'practice-model', version: 1, primarySkillId: 'practice', mode: 'model', itemCount: 1 }
    ];
    input.states = [];
    input.schedules = [];
    input.sessions = [];
    input.attempts = [];
    input.catalog = { select: () => ({ ok: true, value: [
      { id: 'available', prerequisiteSkillIds: [] },
      { id: 'blocked', prerequisiteSkillIds: ['unmet'] }
    ] }) };

    const result = recommendActivities(input);
    assert.deepEqual(result.value.map(entry => entry.activityId), ['practice-model']);
    input.activities = input.activities.filter(activity => activity.mode === 'guided');
    assert.equal(recommendActivities(input).error.code, 'INSUFFICIENT_CONTENT');
  });

  it('does not suggest corpus practice when any required pool entry is unavailable', () => {
    const input = fixture();
    input.skills = [skill('practice')];
    input.activities = [{ id: 'practice-guided', version: 1, primarySkillId: 'practice', mode: 'guided' }];
    input.states = [];
    input.schedules = [];
    input.sessions = [];
    input.attempts = [];
    const entries = [
      { content: { id: 'available', version: 1 }, prompt: { id: 'prompt', version: 1 } },
      { content: { id: 'unreviewed', version: 1 }, prompt: { id: 'prompt', version: 1 } }
    ];
    input.catalog = {
      unreviewedPreview: true,
      select: () => ({ ok: true, value: [] }),
      get: reference => reference.id === 'unreviewed'
        ? { ok: false, error: { code: 'REVIEW_REQUIRED', message: 'Not available' } }
        : { ok: true, value: {
          ...reference, skillIds: ['practice'], languagePackId: 'ar', languagePackVersion: 1, prerequisiteSkillIds: []
        } }
    };
    input.corpusPools = { practice: () => entries, assessment: () => [], review: () => ({}) };

    for (const pool of [entries, [...entries].reverse()]) {
      input.corpusPools.practice = () => pool;
      assert.equal(recommendActivities(input).error?.code, 'INSUFFICIENT_CONTENT');
    }
  });

  it('keeps a saved corpus practice resumable when other pool entries or prerequisites change', () => {
    const input = fixture();
    input.skills = [skill('practice'), skill('unmet')];
    input.activities = [{ id: 'practice-guided', version: 1, primarySkillId: 'practice', mode: 'guided' }];
    input.states = [{
      ...state('unmet', 'learning', ['conflicting-evidence']), demonstratedAt: '2026-01-01T00:00:00Z'
    }];
    input.schedules = [];
    input.attempts = [];
    const selected = { content: { id: 'available', version: 1 }, prompt: { id: 'prompt', version: 1 } };
    const unavailable = { content: { id: 'unreviewed', version: 1 }, prompt: { id: 'prompt', version: 1 } };
    input.sessions = [{
      id: 'active-practice', profileId: 'profile', skillId: 'practice', mode: 'guided',
      activity: { id: 'practice-guided', version: 1 }, startedAt: '2026-01-02T00:00:00Z',
      selection: { skill: { id: 'practice', version: 1 }, items: [selected] }
    }];
    input.catalog = {
      unreviewedPreview: true,
      select: () => ({ ok: true, value: [] }),
      get: reference => reference.id === 'unreviewed'
        ? { ok: false, error: { code: 'REVIEW_REQUIRED', message: 'Not available' } }
        : { ok: true, value: {
          ...reference, skillIds: ['practice'], languagePackId: 'ar', languagePackVersion: 1,
          prerequisiteSkillIds: ['unmet']
        } }
    };
    input.corpusPools = { practice: () => [selected, unavailable], assessment: () => [], review: () => ({}) };

    const resumed = recommendActivities(input);
    assert.equal(resumed.ok, true, JSON.stringify(resumed));
    assert.equal(resumed.value[0].activityId, 'practice-guided');
    input.sessions[0].selection.items = [unavailable];
    assert.equal(recommendActivities(input).error.code, 'INSUFFICIENT_CONTENT');
    input.sessions = [];
    assert.equal(recommendActivities(input).error.code, 'INSUFFICIENT_CONTENT');
  });

  it('skips an exhausted review pool and offers the next due review', () => {
    const input = fixture();
    input.skills = [skill('first'), skill('second')];
    input.activities = ['first', 'second'].map(id => ({
      id: `${id}-review`, version: 1, primarySkillId: id, mode: 'review'
    }));
    input.states = [state('first', 'review-needed', ['review-partial']), state('second', 'demonstrated')];
    input.schedules = [
      { ...input.schedules[0], skillId: 'first', dueAt: '2026-01-02T00:00:00Z',
        lastSuccessfulAt: '2026-01-01T00:00:00Z' },
      { ...input.schedules[0], skillId: 'second' }
    ];
    input.sessions = [{
      id: 'first-session', profileId: 'profile', skillId: 'first', mode: 'review',
      startedAt: '2026-01-03T00:00:00Z', completedAt: '2026-01-03T00:01:00Z'
    }];
    input.attempts = [{
      ...input.attempts[0], id: 'first-attempt', sessionId: 'first-session', activityId: 'first-review',
      mode: 'review', skill: { id: 'first', version: 1 }, item: { id: 'first-item', version: 1 },
      presentedAt: '2026-01-03T00:00:00Z', respondedAt: '2026-01-03T00:00:30Z'
    }];
    input.catalog = {
      unreviewedPreview: true, get: () => ({ ok: true, value: { prerequisiteSkillIds: [] } }),
      select: query => ({ ok: true, value: [{ id: `${query.skillId}-item`, prerequisiteSkillIds: [] }] })
    };
    input.corpusPools = {
      practice: () => [], assessment: () => [],
      review: id => ({ contentIds: [`${id}-item`], alternateContentIds: [] })
    };

    const result = recommendActivities(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value[0].activityId, 'second-review');
    input.schedules.reverse();
    assert.deepEqual(recommendActivities(input).value, result.value);

    input.states[0] = state('first', 'demonstrated');
    input.sessions = [{
      id: 'active-review', profileId: 'profile', skillId: 'first', mode: 'review',
      activity: { id: 'first-review', version: 1 }, startedAt: '2026-01-03T00:00:00Z',
      selection: { items: [{ content: { id: 'first-item', version: 1 } }] }
    }];
    input.attempts[0].sessionId = 'active-review';
    const resumed = recommendActivities(input);
    assert.equal(resumed.value[0].activityId, 'first-review');

    input.skills.push(skill('unmet'));
    input.states.push({
      ...state('unmet', 'learning', ['conflicting-evidence']), demonstratedAt: '2026-01-01T00:00:00Z'
    });
    input.activities[0].itemCount = 10;
    input.activities[0].assessment = { id: 'first-blueprint', version: 1 };
    const savedIds = ['first-item', ...Array.from({ length: 9 }, (_, index) => `gated-${index}`)];
    input.sessions[0].selection = {
      assessment: input.activities[0].assessment, skill: { id: 'first', version: 1 },
      items: savedIds.map(id => ({
        content: { id, version: 1 }, prompt: { id: 'prompt', version: 1 },
        optionIds: ['yes', 'no'], stimulus: 'text', featureTags: []
      }))
    };
    input.corpusPools.review = id => ({
      contentIds: id === 'first' ? savedIds : ['second-item'], alternateContentIds: []
    });
    input.catalog.select = query => ({ ok: true, value: query.skillId === 'first'
      ? savedIds.map(id => ({ id, prerequisiteSkillIds: ['unmet'] }))
      : [{ id: 'second-item', prerequisiteSkillIds: [] }] });
    assert.equal(recommendActivities(input).value[0].activityId, 'first-review');
  });

  it('requires a complete fresh set for reviews and checks without combining pools', () => {
    const initial = evidenceFixture();
    initial.now = '2026-01-02T00:00:00Z';
    const demonstrated = deriveMastery(initial).value;
    const schedule = createReviewSchedule({ ...initial, state: demonstrated }).value;
    const review = addReviewSession(initial);
    review.attempts = review.attempts.filter(attempt =>
      attempt.sessionId !== 'review-session' || attempt.item.id === 'item-20');
    const session = review.sessions.find(item => item.id === 'review-session');
    session.activity = { id: 'skill-review', version: 1 };
    review.now = '2026-01-03T00:00:00Z';
    const completed = completeReview({
      ...review, state: demonstrated, schedule, events: [], sessionId: session.id
    });
    assert.equal(completed.ok, true, JSON.stringify(completed));
    assert.equal(completed.value.event.outcome, 'partial');

    const input = evidenceRecommendations(review, completed.value.state);
    input.activities = [{
      id: 'skill-review', version: 1, primarySkillId: 'skill', mode: 'review',
      assessment: { id: review.blueprint.id, version: review.blueprint.version }
    }];
    input.schedules = [completed.value.schedule];
    input.catalog = { ...review.catalog, unreviewedPreview: true };
    const pool = { contentIds: session.selection.items.map(item => item.content.id), alternateContentIds: [] };
    input.corpusPools = { practice: () => [], assessment: () => [], review: () => pool };
    const select = () => selectAssessment({
      blueprint: review.blueprint, skill: review.skill, rubric: review.rubric, catalog: input.catalog,
      demonstratedSkillIds: [], usedItemIds: review.attempts.map(attempt => attempt.item.id),
      allowedItemIds: [...pool.contentIds, ...pool.alternateContentIds], unreviewedPreview: true
    });

    assert.equal(select().error.code, 'INSUFFICIENT_CONTENT');
    assert.equal(recommendActivities(input).error?.code, 'INSUFFICIENT_CONTENT');
    pool.alternateContentIds.push('item-30');
    assert.equal(select().ok, true);
    assert.equal(recommendActivities(input).value[0].reasonCode, 'review-due');

    input.activities[0] = { ...input.activities[0], id: 'skill-assessment', mode: 'assessment' };
    input.sessions.push({
      id: 'guided-later', profileId: 'profile', skillId: 'skill', mode: 'guided',
      startedAt: '2026-01-03T00:01:00Z', completedAt: '2026-01-03T00:01:01Z'
    });
    input.attempts.push({
      ...review.attempts[0], id: 'guided-exposure', sessionId: 'guided-later', activityId: 'guided',
      mode: 'guided', item: { id: 'item-30', version: 1 }, independence: 'supported',
      presentedAt: '2026-01-03T00:01:00Z', respondedAt: '2026-01-03T00:01:00Z'
    });
    input.now = '2026-01-03T00:02:00Z';
    const sets = [
      { contentIds: review.blueprint.items.slice(20, 30).map(item => item.content.id), alternateContentIds: [] },
      { contentIds: review.blueprint.items.slice(30, 40).map(item => item.content.id), alternateContentIds: [] }
    ];
    input.corpusPools.assessment = () => sets;
    const selectSet = set => selectAssessment({
      blueprint: review.blueprint, skill: review.skill, rubric: review.rubric, catalog: input.catalog,
      demonstratedSkillIds: [], usedItemIds: input.attempts.map(attempt => attempt.item.id),
      allowedItemIds: [...set.contentIds, ...set.alternateContentIds], unreviewedPreview: true
    });
    assert.ok(sets.every(set => selectSet(set).error?.code === 'INSUFFICIENT_CONTENT'));
    assert.equal(recommendActivities(input).error?.code, 'INSUFFICIENT_CONTENT');
    sets[1].alternateContentIds.push('item-40');
    assert.equal(selectSet(sets[1]).ok, true);
    assert.equal(recommendActivities(input).value[0].reasonCode, 'independent-after-guided');
  });

  it('uses the pinned selection of an active assessment to avoid recommending an unavailable check', () => {
    const evidence = evidenceFixture();
    const active = evidence.sessions[0];
    active.mode = 'independent';
    active.activity = { id: 'ongoing-independent', version: 1 };
    delete active.completedAt;
    evidence.sessions = [active, {
      id: 'guided-later', profileId: 'profile', skillId: 'skill', mode: 'guided',
      startedAt: '2026-01-02T00:00:00Z', completedAt: '2026-01-02T00:01:00Z'
    }];
    evidence.attempts = [{
      ...evidence.attempts[0], id: 'guided-attempt', sessionId: 'guided-later', activityId: 'guided',
      mode: 'guided', item: { id: 'item-21', version: 1 }, independence: 'supported',
      presentedAt: '2026-01-02T00:00:00Z', respondedAt: '2026-01-02T00:00:30Z'
    }];
    const currentState = deriveMastery(evidence).value;
    const input = evidenceRecommendations(evidence, currentState);
    input.skills.push(skill('unmet'));
    input.activities = [{
      id: 'skill-assessment', version: 1, primarySkillId: 'skill', mode: 'assessment',
      assessment: { id: evidence.blueprint.id, version: evidence.blueprint.version }
    }];
    const catalog = input.catalog;
    const withPrerequisite = item => item.id === 'item-19'
      ? { ...item, prerequisiteSkillIds: ['unmet'] } : item;
    input.catalog = {
      unreviewedPreview: true,
      get: reference => {
        const result = catalog.get(reference);
        return result.ok ? { ...result, value: withPrerequisite(result.value) } : result;
      },
      select: query => {
        const result = catalog.select(query);
        return result.ok ? { ...result, value: result.value.map(withPrerequisite) } : result;
      }
    };
    const sets = [
      { contentIds: evidence.blueprint.items.slice(0, 10).map(item => item.content.id), alternateContentIds: [] },
      { contentIds: evidence.blueprint.items.slice(10, 20).map(item => item.content.id), alternateContentIds: [] }
    ];
    input.corpusPools = { practice: () => [], assessment: () => sets, review: () => ({}) };
    const select = () => selectAssessment({
      blueprint: evidence.blueprint, skill: evidence.skill, rubric: evidence.rubric, catalog: input.catalog,
      demonstratedSkillIds: [], usedItemIds: [...sets[0].contentIds, 'item-21'],
      allowedItemIds: [...sets[1].contentIds, ...sets[1].alternateContentIds], unreviewedPreview: true
    });

    assert.equal(select().error.code, 'INSUFFICIENT_CONTENT');
    assert.equal(recommendActivities(input).error?.code, 'INSUFFICIENT_CONTENT');
    sets[1].alternateContentIds.push('item-20');
    assert.equal(select().ok, true);
    assert.equal(recommendActivities(input).value[0].reasonCode, 'independent-after-guided');
  });

  it('selects a first real listening check without requiring decoding skills of the heard stories', () => {
    const fixture = corpusRecommendationFixture('ar.comp.listening', ['questions/questions.json', 'stories/stories.json']);
    const { input, skill, blueprint, assessments, rubrics, catalog, session } = fixture;

    input.states = input.states.filter(item => ['ar.print.book-orientation', skill.id].includes(item.skillId));
    session.bypassPrerequisites = true;
    assert.ok(selectCorpusAssessments(fixture).some(result => result.ok));
    assert.equal(recommendActivities(input).error?.code, 'INSUFFICIENT_CONTENT');

    input.states = [...input.skills.filter(item => item.id !== skill.id).map(item => item.id === 'ar.sound.ba'
      ? { ...corpusState(item.id, 'learning', ['conflicting-evidence']), demonstratedAt: '2026-12-01T00:00:00Z' }
      : corpusState(item.id, 'demonstrated')), corpusState(skill.id, 'practicing', ['practice-only'])];
    delete session.bypassPrerequisites;
    input.assessments = assessments;
    input.rubrics = rubrics;
    const known = new Set(input.states.filter(item => item.state === 'demonstrated').map(item => item.skillId));
    assert.ok(blueprint.items.some(item => {
      const question = catalog.get(item.content).value;
      const source = catalog.get(question.question.source).value;
      return [...question.prerequisiteSkillIds, ...source.prerequisiteSkillIds].every(id => known.has(id));
    }));
    assert.ok(selectCorpusAssessments(fixture).some(result => result.ok));
    assert.equal(recommendActivities(input).ok, true);

    input.states = input.states.map(item =>
      item.skillId === 'ar.sound.ba' ? corpusState(item.skillId, 'demonstrated') : item);
    assert.ok(selectCorpusAssessments(fixture).some(result => result.ok));
    assert.equal(recommendActivities(input).value[0].reasonCode, 'independent-after-guided');
  });

  it('uses retained question and source revisions to avoid a false fresh-passage recommendation', () => {
    const fixture = corpusRecommendationFixture('ar.comp.listening', ['questions/questions.json', 'stories/stories.json']);
    const { input, skill, blueprint, assessments, rubrics, catalog, session, attempts } = fixture;
    const candidate = blueprint.items[0];
    const candidateQuestion = catalog.get(candidate.content).value;
    const fresh = blueprint.items.find(item => {
      const question = catalog.get(item.content).value;
      return question.question.source.id !== candidateQuestion.question.source.id;
    });
    const previousAttempt = attempts.find(attempt =>
      catalog.get(attempt.item).value.question.source.id !== candidateQuestion.question.source.id);
    const previousQuestion = catalog.get(previousAttempt.item).value;
    const source = catalog.get(candidateQuestion.question.source).value;
    const revisionReview = review => Object.fromEntries(Object.entries(review).map(([dimension, decision]) =>
      [dimension, { ...decision, contentVersion: 2 }]));
    const historicalSource = { ...source, version: 2, review: revisionReview(source.review) };
    const historicalQuestion = {
      ...previousQuestion, version: 2, review: revisionReview(previousQuestion.review),
      question: { ...previousQuestion.question, source: { id: historicalSource.id, version: 2 } }
    };
    const historyCatalog = { get: reference => {
      if (reference.id === historicalQuestion.id && reference.version === 2) {
        return { ok: true, value: historicalQuestion };
      }
      if (reference.id === historicalSource.id && reference.version === 2) {
        return { ok: true, value: historicalSource };
      }
      return catalog.get(reference);
    } };
    input.attempts = [{ ...previousAttempt, item: { id: historicalQuestion.id, version: 2 } }];
    session.selection.items = [{
      content: { id: historicalQuestion.id, version: 2 }, prompt: { id: historicalSource.id, version: 2 }
    }];
    input.assessments = assessments.map(item =>
      item.id === blueprint.id ? { ...item, itemCount: 1, featureRequirements: [] } : item);
    input.rubrics = rubrics;
    const set = { setId: 'historical-check', contentIds: [candidate.content.id], alternateContentIds: [] };
    input.corpusPools = { ...input.corpusPools, assessment: () => [set] };
    const savedAttempts = structuredClone(input.attempts);
    const savedSession = structuredClone(session);

    assert.equal(recommendActivities({ ...input, historyCatalog }).error?.code, 'INSUFFICIENT_CONTENT');
    set.contentIds.push(fresh.content.id);
    assert.equal(recommendActivities(input).error?.code, 'INSUFFICIENT_CONTENT');
    assert.equal(recommendActivities({ ...input, historyCatalog }).value?.[0].reasonCode, 'independent-after-guided');
    const missingSource = { get: reference => reference.id === historicalSource.id && reference.version === 2
      ? { ok: false, error: { code: 'NOT_FOUND', message: 'missing history' } } : historyCatalog.get(reference) };
    assert.equal(recommendActivities({ ...input, historyCatalog: missingSource }).error?.code, 'INSUFFICIENT_CONTENT');
    assert.deepEqual(input.attempts, savedAttempts);
    assert.deepEqual(session, savedSession);
  });

  it('uses the real blueprint to reject a first check with insufficient feature balance', () => {
    const fixture = corpusRecommendationFixture('ar.sukun.diphthong',
      ['syllables/diphthongs.json', 'sentences/prompts.json']);
    const { input, skill, blueprint, assessments, rubrics, catalog, corpusPools } = fixture;
    input.assessments = assessments;
    input.rubrics = rubrics;
    input.states = input.states.map(item => item.skillId === 'ar.sound.waw'
      ? { ...corpusState(item.skillId, 'learning', ['conflicting-evidence']), demonstratedAt: item.demonstratedAt }
      : item);
    const known = new Set(input.states.filter(item => item.state === 'demonstrated').map(item => item.skillId));
    const requirement = blueprint.featureRequirements.find(item => item.feature === 'diphthong:aw');
    assert.ok(requirement);
    for (const set of corpusPools.assessment(skill.id)) {
      const allowed = new Set([...set.contentIds, ...set.alternateContentIds]);
      const available = blueprint.items.filter(item => allowed.has(item.content.id)
        && [item.content, item.prompt].every(reference =>
          catalog.get(reference).value.prerequisiteSkillIds.every(id => known.has(id))));
      assert.ok(available.length >= blueprint.itemCount);
      assert.ok(available.filter(item => item.featureTags.includes(requirement.feature)).length < requirement.minCount);
    }

    assert.ok(selectCorpusAssessments(fixture).every(result => result.error?.code === 'INSUFFICIENT_CONTENT'));
    assert.equal(recommendActivities(input).error?.code, 'INSUFFICIENT_CONTENT');
    assert.equal(recommendActivities({ ...input, rubrics: undefined }).error.code, 'INVALID_INPUT');
    input.states = input.states.map(item =>
      item.skillId === 'ar.sound.waw' ? corpusState(item.skillId, 'demonstrated') : item);
    const selectable = selectCorpusAssessments(fixture);
    assert.ok(selectable.some(result => result.ok));
    assert.equal(recommendActivities(input).value[0].reasonCode, 'independent-after-guided');

    const index = selectable.findIndex(result => result.ok);
    const active = {
      id: 'active-check', profileId: 'profile', skillId: skill.id, mode: 'assessment',
      activity: { id: input.activities[0].id, version: input.activities[0].version },
      startedAt: '2026-12-03T00:00:00Z',
      selection: { ...selectable[index].value, corpusPool: { setId: corpusPools.assessment(skill.id)[index].setId } }
    };
    input.sessions.push(active);
    input.states = input.states.map(item => item.skillId === 'ar.sound.waw'
      ? { ...corpusState(item.skillId, 'learning', ['conflicting-evidence']), demonstratedAt: item.demonstratedAt }
      : item);
    const [pinned] = recommendActivities(input).value;
    assert.equal(pinned.activityId, input.activities[0].id);
    assert.equal(pinned.reasonCode, 'resume');
  });

  it('uses the blueprint count rather than the size of an oversized corpus set', () => {
    const fixture = corpusRecommendationFixture('ar.sukun.diphthong',
      ['syllables/diphthongs.json', 'sentences/prompts.json']);
    const { input, skill, blueprint, assessments, rubrics, catalog, corpusPools } = fixture;
    input.assessments = assessments;
    input.rubrics = rubrics;
    input.states = input.states.map(item => item.skillId === 'ar.sound.ba'
      ? { ...corpusState(item.skillId, 'learning', ['conflicting-evidence']), demonstratedAt: item.demonstratedAt }
      : item);
    const selected = selectCorpusAssessments(fixture)[0];
    assert.equal(selected.ok, true, JSON.stringify(selected));
    const known = new Set(input.states.filter(item => item.state === 'demonstrated').map(item => item.skillId));
    const original = corpusPools.assessment(skill.id)[0];
    const allowed = new Set([...original.contentIds, ...original.alternateContentIds]);
    const unavailable = blueprint.items.find(item => allowed.has(item.content.id)
      && [item.content, item.prompt].some(reference =>
        !catalog.get(reference).value.prerequisiteSkillIds.every(id => known.has(id))));
    assert.ok(unavailable);
    const oversized = {
      setId: original.setId,
      contentIds: [...selected.value.items.map(item => item.content.id), unavailable.content.id],
      alternateContentIds: []
    };
    input.corpusPools = { ...corpusPools, assessment: () => [oversized] };

    assert.equal(recommendActivities(input).value[0].reasonCode, 'independent-after-guided');
    const withoutDefinitions = { ...input, assessments: undefined, rubrics: undefined };
    assert.equal(recommendActivities(withoutDefinitions).value?.[0]?.reasonCode, 'independent-after-guided');
  });
});
