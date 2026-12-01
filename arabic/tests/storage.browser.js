import { afterEach, beforeEach, describe, expect, it, run } from './browser-harness.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { openDatabase } from '../src/storage/database.js';
import { createRepositories } from '../src/storage/repositories.js';
import { createBackup, exportProfile, readLatestBackup, restoreBackup, restoreProfile } from '../src/storage/backup.js';
import { migrations } from '../src/storage/migrations/runner.js';
import { renderReader } from '../src/reading/reader.js';
import { sha256Json } from '../src/core/json.js';
import { installRelease } from '../src/storage/release.js';
import { addReviewSession, evidenceFixture } from './fixtures/evidence.js';
import { ltrContractPack, readerContractItem } from './fixtures/ltr-contract-pack.js';

class TestLocks {
  constructor() {
    this.queues = new Map();
  }

  async request(name, options, callback) {
    const previous = this.queues.get(name) || Promise.resolve();
    let release;
    const current = new Promise(resolve => { release = resolve; });
    const tail = previous.then(() => current);
    this.queues.set(name, tail);
    await previous;
    try {
      return await callback();
    } finally {
      release();
      if (this.queues.get(name) === tail) this.queues.delete(name);
    }
  }
}

const clock = { now: () => '2026-01-01T10:00:00.000Z' };
const preferences = { textScale: 1, reducedMotion: false, highContrast: false, audioEnabled: true };
const review = () => Object.fromEntries([
  'spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'
].map(key => [key, { status: 'pending', contentVersion: 1 }]));

const skill = {
  id: 'ar.recognize.ba', version: 1, languagePackId: 'ar', languagePackVersion: 1,
  level: 1, objective: 'Recognize ب', construct: 'recognition',
  prerequisiteSkillIds: [], teachingRuleIds: [], datasetIds: [], assessmentBlueprintIds: [],
  masteryRuleId: 'recognition-rubric', nextSkillIds: []
};
const item = {
  id: 'ar.letter.ba', version: 1, kind: 'letter', languagePackId: 'ar', languagePackVersion: 1,
  displayText: 'ب', exactGraphemes: ['ب'], skillIds: [skill.id], datasetIds: [],
  theme: 'school', features: [], prerequisiteSkillIds: [], mediaIds: [],
  source: { authorId: 'test', provenance: 'fixture' }, review: review()
};
const rubric = { id: 'recognition-rubric', version: 1, construct: 'recognition' };
const assessment = {
  id: 'assessment-1', version: 1, languagePackId: 'ar', primarySkill: { id: skill.id, version: 1 },
  construct: 'recognition', prerequisiteSkillIds: [], datasetIds: [], rubricId: rubric.id, rubricVersion: 1,
  responseMode: 'choice', itemCount: 1, featureRequirements: [{ feature: 'letter', minCount: 1 }],
  hintPolicy: 'no-answer-cues-before-response', allowedStimuli: ['text'],
  items: [{
    content: { id: item.id, version: 1 }, prompt: { id: item.id, version: 1 },
    optionIds: ['ba', 'ta'], correctOptionIds: ['ba'], stimulus: 'text', featureTags: ['letter']
  }]
};

function approvedSource() {
  return {
    ...item, id: 'approved-source',
    review: Object.fromEntries(Object.keys(review()).map(key =>
      [key, { status: 'approved', contentVersion: 1, reviewerId: 'reviewer', reviewedAt: clock.now() }]))
  };
}

async function digest(value) {
  return `sha256:${await sha256Json(value)}`;
}

async function signedRelease(payload) {
  const { signoffs, checksum, ...body } = payload;
  const reviewedHash = await digest(body);
  const signed = {
    ...body, signoffs: ['content-lead', 'quality-assurance', 'product-owner']
      .map(role => ({ role, reviewerId: `reviewer-${role}`, reviewedAt: clock.now(), reviewedHash }))
  };
  return { ...signed, checksum: await digest(signed) };
}

async function releaseFixture() {
  const publishedItem = approvedSource();
  const { review: itemReview, ...itemContent } = publishedItem;
  const itemHash = await digest(itemContent);
  for (const decision of Object.values(publishedItem.review)) decision.contentHash = itemHash;
  const publishedRubric = {
    ...rubric, review: { status: 'approved', reviewerId: 'reviewer', reviewedAt: clock.now() }
  };
  const { review: rubricReview, ...rubricContent } = publishedRubric;
  publishedRubric.review.contentHash = await digest(rubricContent);
  return signedRelease({
    formatVersion: 1, id: 'release-1', languagePackId: 'ar', publishedAt: clock.now(),
    skills: [skill], rubrics: [publishedRubric], items: [publishedItem], assessments: [],
    activityDefinitions: [], pronunciationAssets: [], illustrations: []
  });
}

function questionFor(source) {
  return {
    ...item, id: 'question', kind: 'question',
    question: {
      type: 'word-meaning', source: { id: source.id, version: source.version }, sourceStart: 0, sourceEnd: 1,
      correctAnswerIds: ['answer'], acceptableText: [], distractorIds: ['distractor']
    }
  };
}

function value(result) {
  expect(result.ok, JSON.stringify(result)).toBe(true);
  return result.value;
}

function session(profileId, id = 'session-1') {
  return { id, profileId, skillId: skill.id, mode: 'independent', startedAt: clock.now() };
}

function attempt(profileId, id = 'attempt-1') {
  return {
    id, profileId, sessionId: 'session-1', activityId: 'activity-1', mode: 'independent',
    skill: { id: skill.id, version: 1 }, construct: 'recognition',
    item: { id: item.id, version: 1 }, rubricId: rubric.id, rubricVersion: 1,
    presentedAt: clock.now(), respondedAt: '2026-01-01T10:00:01.000Z',
    firstResponse: { value: 'ب', outcome: 'correct' },
    helpBeforeFirst: { hints: 0, answerAudioReplays: 0, guidedHighlight: false },
    helpAfterFirst: { hints: 0, answerAudioReplays: 0 },
    independence: 'independent', scoringSource: 'automatic',
    languagePackId: 'ar', languagePackVersion: 1
  };
}

function skillState(profileId) {
  return {
    profileId, skillId: skill.id, skillVersion: 1, state: 'practicing', confidence: 'low',
    independentAttemptIds: [], sessionIds: [], reasonCodes: [], engineVersion: '1', computedAt: clock.now()
  };
}

function legacyProfile(id, createdAt = clock.now()) {
  return {
    id, schemaVersion: 1, createdAt, updatedAt: createdAt,
    languagePackId: 'ar', languagePackVersion: 1, preferences
  };
}

async function writeRaw(database, store, record) {
  const transaction = database.transaction(store, 'readwrite');
  transaction.objectStore(store).put(record);
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}

async function readRaw(database, store, key) {
  const request = database.transaction(store, 'readonly').objectStore(store).get(key);
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function signBackup(backup) {
  function sorted(value) {
    if (Array.isArray(value)) return value.map(sorted);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]));
    }
    return value;
  }
  const { checksum, ...payload } = backup;
  const bytes = new TextEncoder().encode(JSON.stringify(sorted(payload)));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  backup.checksum = [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return backup;
}

async function deleteDatabase(name) {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    const timer = setTimeout(() => reject(new Error(`Cleanup blocked: ${name}`)), 10000);
    request.onsuccess = () => { clearTimeout(timer); resolve(); };
    request.onerror = () => { clearTimeout(timer); reject(request.error); };
  });
}

describe('IndexedDB foundation', () => {
  let name;
  let lockManager;
  let registry;
  let database;
  let repositories;
  let opened;

  beforeEach(async () => {
    name = `arabic-v2-test-${crypto.randomUUID()}`;
    lockManager = new TestLocks();
    registry = createLanguageRegistry();
    expect(registry.register(arabicPack).ok).toBe(true);
    opened = [];
    database = value(await openDatabase({ name, lockManager, clock }));
    opened.push(database);
    repositories = createRepositories({ database, registry, lockManager, clock });
  });

  afterEach(async () => {
    for (const db of opened) db.close();
    await deleteDatabase(name);
    await deleteDatabase(`${name}-backups`);
    await deleteDatabase(`${name}-restore`);
    await deleteDatabase(`${name}-restore-backups`);
  });

  async function createProfile() {
    return value(await repositories.profiles.create({
      languagePackId: 'ar', languagePackVersion: 1, preferences
    }));
  }

  async function addSharedFixtures() {
    for (const [store, record] of [['skills', skill], ['content', item], ['rubrics', rubric]]) {
      expect((await repositories.shared.add({ store, record })).ok).toBe(true);
    }
  }

  it('keeps unsupported progress opaque and prevents implicit replacement or backup validation', async () => {
    await addSharedFixtures();
    const profile = await createProfile();
    const scope = value(repositories.forProfile({ profileId: profile.id }));
    const state = skillState(profile.id);
    value(await scope.put({ store: 'skillStates', record: state }));
    const backup = value(await exportProfile({ database, profileId: profile.id, lockManager, clock }));
    const futureBackup = structuredClone(backup);
    futureBackup.stores.skillStates[0].engineVersion = 'future';
    await signBackup(futureBackup);
    expect((await restoreProfile({ database, backup: futureBackup, conflictPolicy: 'reject', lockManager }))
      .error.code).toBe('INVALID_BACKUP');

    const futureState = { ...state, engineVersion: 'future', state: 'future-state', history: ['unchanged'] };
    await writeRaw(database, 'skillStates', futureState);
    expect((await scope.list({ store: 'skillStates' })).error.code).toBe('CORRUPT_RECORD');
    expect(value(await scope.list({ store: 'skillStates', allowUnsupportedForDisplay: true }))).toEqual([{
      profileId: profile.id, skillId: skill.id, engineVersion: 'future'
    }]);
    expect((await scope.put({ store: 'skillStates', record: state })).error.code).toBe('VERSION_UNSUPPORTED');
    expect((await exportProfile({ database, profileId: profile.id, lockManager, clock })).error.code)
      .toBe('CORRUPT_RECORD');
    expect(await readRaw(database, 'skillStates', [profile.id, skill.id])).toEqual(futureState);

    await writeRaw(database, 'skillStates', state);
    const futureSchedule = {
      profileId: profile.id, skillId: skill.id, skillVersion: skill.version, intervalIndex: 0,
      dueAt: '2026-01-03T10:00:00.000Z', lastSuccessfulAt: clock.now(), status: 'scheduled', ruleVersion: 'future'
    };
    await writeRaw(database, 'reviewSchedules', futureSchedule);
    expect((await scope.list({ store: 'reviewSchedules' })).error.code).toBe('VERSION_UNSUPPORTED');
    expect(value(await scope.list({ store: 'reviewSchedules', allowUnsupportedForDisplay: true }))).toEqual([{
      profileId: profile.id, skillId: skill.id, ruleVersion: 'future'
    }]);
    expect((await scope.put({ store: 'reviewSchedules', record: { ...futureSchedule, ruleVersion: '1' } }))
      .error.code).toBe('VERSION_UNSUPPORTED');
    expect((await exportProfile({ database, profileId: profile.id, lockManager, clock })).error.code)
      .toBe('CORRUPT_RECORD');
    expect(await readRaw(database, 'reviewSchedules', [profile.id, skill.id])).toEqual(futureSchedule);

    const opaqueSchedule = { profileId: profile.id, skillId: skill.id, ruleVersion: 'future', history: ['unchanged'] };
    await writeRaw(database, 'reviewSchedules', opaqueSchedule);
    expect((await scope.list({ store: 'reviewSchedules' })).error.code).toBe('CORRUPT_RECORD');
    expect(value(await scope.list({ store: 'reviewSchedules', allowUnsupportedForDisplay: true }))).toEqual([{
      profileId: profile.id, skillId: skill.id, ruleVersion: 'future'
    }]);
    expect(await readRaw(database, 'reviewSchedules', [profile.id, skill.id])).toEqual(opaqueSchedule);

    await writeRaw(database, 'reviewSchedules', { ...futureSchedule, ruleVersion: '1' });
    const futureEvent = {
      id: 'review:future', profileId: profile.id, skillId: skill.id, sessionId: 'future',
      dueAt: clock.now(), completedAt: clock.now(), outcome: 'partial', attemptIds: [],
      previousIntervalIndex: 0, nextIntervalIndex: 0, ruleVersion: 'future'
    };
    expect((await scope.add({ store: 'reviewEvents', record: futureEvent })).error.code).toBe('VERSION_UNSUPPORTED');
    await writeRaw(database, 'reviewEvents', futureEvent);
    expect((await scope.list({ store: 'reviewEvents' })).error.code).toBe('VERSION_UNSUPPORTED');
    expect(value(await scope.list({ store: 'reviewEvents', allowUnsupportedForDisplay: true }))).toEqual([{
      profileId: profile.id, skillId: skill.id, ruleVersion: 'future'
    }]);
    expect((await exportProfile({ database, profileId: profile.id, lockManager, clock })).error.code)
      .toBe('CORRUPT_RECORD');
    expect(await readRaw(database, 'reviewEvents', futureEvent.id)).toEqual(futureEvent);

    const opaqueEvent = {
      id: futureEvent.id, profileId: profile.id, skillId: skill.id, ruleVersion: 'future',
      futureHistory: { untouched: true }
    };
    const otherProfile = await createProfile();
    const foreign = { ...futureEvent, id: 'foreign-event', profileId: otherProfile.id };
    await writeRaw(database, 'reviewEvents', opaqueEvent);
    await writeRaw(database, 'reviewEvents', foreign);
    expect((await scope.list({ store: 'reviewEvents' })).error.code).toBe('CORRUPT_RECORD');
    expect(value(await scope.list({ store: 'reviewEvents', allowUnsupportedForDisplay: true }))).toEqual([{
      profileId: profile.id, skillId: skill.id, ruleVersion: 'future'
    }]);
    expect((await scope.get({ store: 'reviewEvents', key: foreign.id })).error.code).toBe('NOT_FOUND');
    expect(await readRaw(database, 'reviewEvents', opaqueEvent.id)).toEqual(opaqueEvent);
    expect(await readRaw(database, 'reviewEvents', foreign.id)).toEqual(foreign);
  });

  async function activityFixture(options = {}) {
    const fixture = evidenceFixture();
    if (options.noAssessment) fixture.skill.assessmentBlueprintIds = [];
    if (options.adult) {
      fixture.skill.construct = 'fluency';
      fixture.rubric.construct = 'fluency';
      fixture.rubric.evidence = {
        type: 'dimensions', itemsPerSession: 2, minimumPassing: 2,
        dimensions: ['accuracy', 'phrasing', 'self-correction'].map(id => ({
          id, passingValues: ['observed'],
          options: [{ value: 'observed', label: 'Observed' }, { value: 'needs-practice', label: 'Needs practice' }]
        }))
      };
      fixture.blueprint.construct = 'fluency';
      fixture.blueprint.responseMode = 'adult-observed';
      fixture.blueprint.itemCount = 2;
      fixture.blueprint.featureRequirements = [];
    }
    if (options.audio) {
      fixture.skill.construct = 'sound-mapping';
      fixture.rubric.construct = 'sound-mapping';
      fixture.blueprint.construct = 'sound-mapping';
      fixture.blueprint.allowedStimuli = ['audio'];
      fixture.blueprint.items = fixture.blueprint.items.map(item => ({ ...item, stimulus: 'audio' }));
    }
    const activity = {
      id: 'assessment-activity', version: 1, primarySkillId: fixture.skill.id, mode: 'assessment',
      assessment: { id: fixture.blueprint.id, version: fixture.blueprint.version }
    };
    const records = [
      ['skills', fixture.skill], ['rubrics', fixture.rubric], ['assessments', fixture.blueprint],
      ['activityDefinitions', activity],
      ...fixture.blueprint.items.map(item => ['content', value(fixture.catalog.get(item.content))])
    ];
    const transaction = database.transaction(['skills', 'rubrics', 'assessments', 'activityDefinitions', 'content'], 'readwrite');
    for (const [store, record] of records) transaction.objectStore(store).add(record);
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    const profile = await createProfile();
    const { createActivityRunner } = await import('../src/activity/runner.js');
    const runner = createActivityRunner({
      database, registry, catalog: fixture.catalog, lockManager,
      clock: options.clock || clock, crypto: options.crypto || crypto
    });
    return { fixture, profile, activity, runner, scope: value(repositories.forProfile({ profileId: profile.id })) };
  }

  it('pins an assessment selection, resumes it and records one immutable first response', async () => {
    const { profile, activity, runner, scope } = await activityFixture();
    const started = value(await runner.start({ profileId: profile.id, activity: { id: activity.id, version: 1 } }));
    expect(started.selection.items).toHaveLength(10);
    expect(started.selection.items.every(item => !Object.hasOwn(item, 'correctOptionIds'))).toBe(true);
    const presented = value(await runner.presentNext({ profileId: profile.id, sessionId: started.id }));
    expect(value(await runner.resume({ profileId: profile.id, sessionId: started.id })).current).toEqual(presented.current);
    const responses = await Promise.all([
      runner.submit({ profileId: profile.id, sessionId: started.id, item: presented.current.item, response: 'no' }),
      runner.submit({ profileId: profile.id, sessionId: started.id, item: presented.current.item, response: 'yes' })
    ]);
    expect(responses.filter(result => result.ok)).toHaveLength(1);
    expect(responses.filter(result => !result.ok)[0].error.code).toBe('CONFLICT');
    const attempts = value(await scope.list({ store: 'attempts' }));
    expect(attempts).toHaveLength(1);
    expect(attempts[0].firstResponse).toEqual({ value: 'no', outcome: 'incorrect' });
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('practicing');
    const saved = value(await scope.get({ store: 'sessions', key: started.id }));
    const changed = structuredClone(saved);
    changed.selection.items.reverse();
    expect((await scope.put({ store: 'sessions', record: changed })).error.code).toBe('CONFLICT');
    const other = await createProfile();
    expect((await runner.resume({ profileId: other.id, sessionId: started.id })).error.code).toBe('NOT_FOUND');
  });

  it('records corrections and later support without changing the first response', async () => {
    const { profile, activity, runner, scope } = await activityFixture();
    const session = value(await runner.start({ profileId: profile.id, activity: { id: activity.id, version: 1 } }));
    const shown = value(await runner.presentNext({ profileId: profile.id, sessionId: session.id }));
    expect((await runner.recordHelp({
      profileId: profile.id, sessionId: session.id, item: shown.current.item, kind: 'hint'
    })).error.code).toBe('CUE_FORBIDDEN');
    const submitted = value(await runner.submit({
      profileId: profile.id, sessionId: session.id, item: shown.current.item, response: 'no'
    }));
    value(await runner.recordHelp({
      profileId: profile.id, sessionId: session.id, item: shown.current.item, kind: 'hint'
    }));
    value(await runner.correct({
      profileId: profile.id, sessionId: session.id, item: shown.current.item, response: 'yes'
    }));
    expect((await runner.correct({
      profileId: profile.id, sessionId: session.id, item: shown.current.item, response: 'yes'
    })).error.code).toBe('CONFLICT');
    const [evidence] = value(await runner.attempts({ profileId: profile.id, sessionId: session.id }));
    expect(evidence.firstResponse).toEqual({ value: 'no', outcome: 'incorrect' });
    expect(evidence.correction).toEqual({ value: 'yes', outcome: 'correct' });
    expect(evidence.helpAfterFirst.hints).toBe(1);
    expect(value(await scope.get({ store: 'attempts', key: submitted.attempt.id }))).toEqual(submitted.attempt);
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('practicing');
    const saved = value(await scope.get({ store: 'sessions', key: session.id }));
    const changed = structuredClone(saved);
    changed.followUps = [];
    expect((await scope.put({ store: 'sessions', record: changed })).error.code).toBe('CONFLICT');
  });

  it('records adult-observed fluency dimensions without recording speech', async () => {
    const { profile, activity, runner, scope } = await activityFixture({ adult: true });
    const session = value(await runner.start({ profileId: profile.id, activity: { id: activity.id, version: 1 } }));
    const shown = value(await runner.presentNext({ profileId: profile.id, sessionId: session.id }));
    const dimensions = [
      { id: 'accuracy', value: 'needs-practice' },
      { id: 'phrasing', value: 'observed' },
      { id: 'self-correction', value: 'observed' }
    ];
    expect((await runner.submit({
      profileId: profile.id, sessionId: session.id, item: shown.current.item,
      dimensions: [dimensions[0], dimensions[1], dimensions[1]]
    })).error.code).toBe('INVALID_INPUT');
    expect((await runner.submit({
      profileId: profile.id, sessionId: session.id, item: shown.current.item,
      dimensions: [{ ...dimensions[0], value: 'unknown' }, dimensions[1], dimensions[2]]
    })).error.code).toBe('INVALID_INPUT');
    expect((await runner.submit({
      profileId: profile.id, sessionId: session.id, item: shown.current.item,
      dimensions, reportedSupport: ['unknown']
    })).error.code).toBe('INVALID_INPUT');
    const submitted = value(await runner.submit({
      profileId: profile.id, sessionId: session.id, item: shown.current.item, dimensions,
      reportedSupport: ['hint', 'audio']
    }));
    expect(submitted.attempt.scoringSource).toBe('adult-observed');
    expect(submitted.attempt.firstResponse).toEqual({ value: 'adult-observed', outcome: 'incorrect' });
    expect(submitted.attempt.rubricDimensions).toEqual(dimensions);
    expect(submitted.attempt.independence).toBe('supported');
    expect(submitted.attempt.helpBeforeFirst.hints).toBe(1);
    expect(submitted.attempt.helpBeforeFirst.answerAudioReplays).toBe(1);
    expect(Object.hasOwn(submitted.attempt, 'recording')).toBe(false);
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('practicing');
  });

  it('persists required listening stimuli separately from optional answer help', async () => {
    const { profile, activity, runner, scope } = await activityFixture({ audio: true });
    const session = value(await runner.start({ profileId: profile.id, activity: { id: activity.id, version: 1 } }));
    const shown = value(await runner.presentNext({ profileId: profile.id, sessionId: session.id }));
    const input = { profileId: profile.id, sessionId: session.id, item: shown.current.item };
    expect((await runner.submit({ ...input, response: 'yes' })).error.code).toBe('STIMULUS_REQUIRED');
    value(await runner.recordStimulus(input));
    value(await runner.recordStimulus(input));
    const resumed = value(await runner.resume(input));
    expect(resumed.current.requiredStimulus.presentations).toBe(2);
    const overflow = structuredClone(resumed);
    overflow.current.requiredStimulus.presentations = Number.MAX_SAFE_INTEGER;
    await writeRaw(database, 'sessions', overflow);
    expect((await runner.recordStimulus(input)).error.code).toBe('CORRUPT_RECORD');
    expect(value(await runner.resume(input)).current.requiredStimulus.presentations).toBe(Number.MAX_SAFE_INTEGER);
    await writeRaw(database, 'sessions', resumed);
    const saved = value(await runner.submit({ ...input, response: 'yes' }));
    expect(saved.attempt.requiredStimulus).toEqual({ type: 'audio', presentations: 2 });
    expect(saved.attempt.independence).toBe('independent');
    expect(saved.attempt.helpBeforeFirst.answerAudioReplays).toBe(0);
    expect(value(await scope.list({ store: 'attempts' }))).toHaveLength(1);
    const backup = value(await exportProfile({ database, profileId: profile.id, lockManager, clock }));
    expect(backup.stores.attempts[0].requiredStimulus).toEqual({ type: 'audio', presentations: 2 });
    const target = value(await openDatabase({ name: `${name}-restore`, lockManager, clock }));
    opened.push(target);
    const invalid = structuredClone(backup);
    invalid.stores.attempts[0].requiredStimulus.presentations = 0;
    await signBackup(invalid);
    expect((await restoreBackup({ database: target, backup: invalid, lockManager })).error.code).toBe('INVALID_BACKUP');
    value(await restoreBackup({ database: target, backup, lockManager }));
    const restored = createRepositories({ database: target, registry, lockManager, clock });
    const restoredScope = value(restored.forProfile({ profileId: profile.id }));
    expect(value(await restoredScope.list({ store: 'attempts' }))[0].requiredStimulus)
      .toEqual({ type: 'audio', presentations: 2 });
  });

  it('records model and supported guided practice without promoting mastery', async () => {
    const { profile, activity, runner, scope } = await activityFixture();
    const model = { id: 'model-activity', version: 1, primarySkillId: activity.primarySkillId,
      mode: 'model', contentKind: 'letter', itemCount: 2 };
    const guided = { ...model, id: 'guided-activity', mode: 'guided' };
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: model })).ok).toBe(true);
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: guided })).ok).toBe(true);
    const modeled = value(await runner.start({ profileId: profile.id, activity: { id: model.id, version: 1 } }));
    for (let index = 0; index < 2; index++) {
      const shown = value(await runner.presentNext({ profileId: profile.id, sessionId: modeled.id }));
      value(await runner.recordHelp({
        profileId: profile.id, sessionId: modeled.id, item: shown.current.item, kind: 'highlight'
      }));
      value(await runner.advanceModel({ profileId: profile.id, sessionId: modeled.id, item: shown.current.item }));
    }
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('introduced');
    const practice = value(await runner.start({ profileId: profile.id, activity: { id: guided.id, version: 1 } }));
    const shown = value(await runner.presentNext({ profileId: profile.id, sessionId: practice.id }));
    value(await runner.recordHelp({
      profileId: profile.id, sessionId: practice.id, item: shown.current.item, kind: 'hint'
    }));
    const saved = value(await runner.submit({
      profileId: profile.id, sessionId: practice.id, item: shown.current.item, response: 'acknowledged'
    }));
    expect(saved.attempt.firstResponse.outcome).toBe('unscored');
    expect(saved.attempt.helpBeforeFirst.hints).toBe(1);
    expect(saved.attempt.independence).toBe('not-applicable');
    expect(saved.state.state).toBe('practicing');
    expect(saved.state.independentAttemptIds).toHaveLength(0);
    expect(value(await runner.resume({ profileId: profile.id, sessionId: practice.id })).completedAt).toBe(undefined);
    const modelHistory = value(await runner.resume({ profileId: profile.id, sessionId: modeled.id })).modelEvents;
    const assessment = value(await runner.start({ profileId: profile.id, activity: { id: activity.id, version: 1 } }));
    expect(assessment.selection.items.some(item => modelHistory.some(event =>
      event.item.id === item.content.id) || item.content.id === shown.current.item.id)).toBe(false);
  });

  it('preserves distinct ordinary and exploratory sessions through backup and restore', async () => {
    const { fixture, profile, activity, scope } = await activityFixture();
    const prerequisite = { ...fixture.skill, id: 'prior-skill', assessmentBlueprintIds: [] };
    expect((await repositories.shared.add({ store: 'skills', record: prerequisite })).ok).toBe(true);
    const items = fixture.blueprint.items.map(entry => value(fixture.catalog.get(entry.content)));
    items[0].prerequisiteSkillIds = [prerequisite.id];
    await writeRaw(database, 'content', items[0]);
    const { createContentCatalog } = await import('../src/content/catalog.js');
    const catalog = value(createContentCatalog({
      items, languages: registry, skills: { list: () => ({ ok: true, value: [fixture.skill, prerequisite] }) }
    }));
    const model = { id: 'explore-model', version: 1, primarySkillId: fixture.skill.id,
      mode: 'model', contentKind: 'letter', itemCount: 1 };
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: model })).ok).toBe(true);
    const { createActivityRunner } = await import('../src/activity/runner.js');
    const makeRunner = target => createActivityRunner({ database: target, registry, catalog, lockManager, clock });
    const runner = makeRunner(database);
    const request = { profileId: profile.id, activity: { id: model.id, version: model.version } };
    const ordinary = value(await runner.start(request));
    const exploratory = value(await runner.start({ ...request, bypassPrerequisites: true }));
    expect(ordinary.id).not.toBe(exploratory.id);
    expect(ordinary.bypassPrerequisites).toBe(undefined);
    expect(exploratory.bypassPrerequisites).toBe(true);
    expect(ordinary.selection.items[0].content.id).toBe('item-1');
    expect(exploratory.selection.items[0].content.id).toBe('item-0');
    const input = { profileId: profile.id, sessionId: exploratory.id };
    const shown = value(await runner.presentNext(input));
    const supported = value(await runner.recordHelp({ ...input, item: shown.current.item, kind: 'highlight' }));
    expect((await scope.put({
      store: 'sessions', record: { ...supported, bypassPrerequisites: false }
    })).error.code).toBe('CONFLICT');
    const scored = value(await runner.start({ profileId: profile.id, activity: { id: activity.id, version: 1 } }));
    expect((await runner.start({
      profileId: profile.id, activity: { id: activity.id, version: 1 }, bypassPrerequisites: true
    })).error.code).toBe('INVALID_INPUT');
    expect(value(await runner.resume({ profileId: profile.id, sessionId: scored.id })).id).toBe(scored.id);

    const backup = value(await exportProfile({ database, profileId: profile.id, lockManager, clock }));
    expect(backup.stores.sessions.find(session => session.id === exploratory.id).bypassPrerequisites).toBe(true);
    const target = value(await openDatabase({ name: `${name}-restore`, lockManager, clock }));
    opened.push(target);
    for (const edit of [
      copy => { copy.stores.sessions.find(session => session.id === exploratory.id).bypassPrerequisites = 'true'; },
      copy => { copy.stores.sessions.find(session => session.id === scored.id).bypassPrerequisites = true; }
    ]) {
      const invalid = structuredClone(backup);
      edit(invalid);
      await signBackup(invalid);
      expect((await restoreBackup({ database: target, backup: invalid, lockManager })).error.code).toBe('INVALID_BACKUP');
    }
    value(await restoreBackup({ database: target, backup, lockManager }));
    const restored = makeRunner(target);
    expect(value(await restored.start(request)).id).toBe(ordinary.id);
    const continued = value(await restored.start({ ...request, bypassPrerequisites: true }));
    expect(continued.id).toBe(exploratory.id);
    expect(continued.current.helpBeforeFirst.guidedHighlight).toBe(true);
    expect(value(await restored.resume(input)).bypassPrerequisites).toBe(true);
    const completed = value(await restored.advanceModel({ ...input, item: continued.current.item }));
    expect(completed.state.independentAttemptIds).toHaveLength(0);
    expect(completed.state.state).toBe('introduced');
  });

  it('rejects a clock rollback between modeled items', async () => {
    let instant = '2026-01-01T10:00:00.000Z';
    const { profile, activity, runner } = await activityFixture({ clock: { now: () => instant } });
    const model = { id: 'clock-model', version: 1, primarySkillId: activity.primarySkillId,
      mode: 'model', contentKind: 'letter', itemCount: 2 };
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: model })).ok).toBe(true);
    const session = value(await runner.start({ profileId: profile.id, activity: { id: model.id, version: 1 } }));
    const first = value(await runner.presentNext({ profileId: profile.id, sessionId: session.id }));
    instant = '2026-01-01T10:05:00.000Z';
    value(await runner.advanceModel({ profileId: profile.id, sessionId: session.id, item: first.current.item }));
    instant = '2026-01-01T10:04:00.000Z';
    expect((await runner.presentNext({ profileId: profile.id, sessionId: session.id })).error.code).toBe('CLOCK_ANOMALY');
  });

  it('keeps introductory practice available when no assessment blueprint exists', async () => {
    const { profile, activity, runner, scope } = await activityFixture({ noAssessment: true });
    const model = { id: 'model-only', version: 1, primarySkillId: activity.primarySkillId,
      mode: 'model', contentKind: 'letter', itemCount: 1 };
    const guided = { ...model, id: 'guided-only', mode: 'guided' };
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: model })).ok).toBe(true);
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: guided })).ok).toBe(true);
    const modeled = value(await runner.start({ profileId: profile.id, activity: { id: model.id, version: 1 } }));
    const modelItem = value(await runner.presentNext({ profileId: profile.id, sessionId: modeled.id }));
    value(await runner.advanceModel({ profileId: profile.id, sessionId: modeled.id, item: modelItem.current.item }));
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('introduced');
    const practice = value(await runner.start({ profileId: profile.id, activity: { id: guided.id, version: 1 } }));
    const practiceItem = value(await runner.presentNext({ profileId: profile.id, sessionId: practice.id }));
    value(await runner.submit({
      profileId: profile.id, sessionId: practice.id, item: practiceItem.current.item, response: 'acknowledged'
    }));
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('practicing');
    expect(value(await scope.list({ store: 'attempts' }))).toHaveLength(1);
  });

  it('commits two separate assessments and a due review with their derived states atomically', async () => {
    let instant = '2026-01-01T10:00:00.000Z';
    const { fixture, profile, activity, runner, scope } = await activityFixture({ clock: { now: () => instant } });
    async function complete(activityRef) {
      const session = value(await runner.start({ profileId: profile.id, activity: activityRef }));
      for (let index = 0; index < 10; index++) {
        const shown = value(await runner.presentNext({ profileId: profile.id, sessionId: session.id }));
        value(await runner.submit({ profileId: profile.id, sessionId: session.id, item: shown.current.item, response: 'yes' }));
      }
      return value(await runner.resume({ profileId: profile.id, sessionId: session.id }));
    }
    const first = await complete({ id: activity.id, version: 1 });
    expect(first.completedAt).toBe(instant);
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('learning');
    const alternate = { ...fixture.blueprint, id: 'alternate-assessment' };
    const alternateActivity = { ...activity, id: 'alternate-activity', assessment: { id: alternate.id, version: 1 } };
    expect((await repositories.shared.add({ store: 'assessments', record: alternate })).ok).toBe(true);
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: alternateActivity })).ok).toBe(true);
    instant = '2026-01-02T10:00:00.000Z';
    const second = await complete({ id: alternateActivity.id, version: 1 });
    expect(second.selection.items.some(item => first.selection.items.some(previous =>
      previous.content.id === item.content.id))).toBe(false);
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('demonstrated');
    expect(value(await scope.get({ store: 'reviewSchedules', key: [profile.id, 'skill'] })).dueAt)
      .toBe('2026-01-03T10:00:00.000Z');
    const review = { ...activity, id: 'review-activity', mode: 'review' };
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: review })).ok).toBe(true);
    expect((await runner.start({ profileId: profile.id, activity: { id: review.id, version: 1 } })).error.code).toBe('NOT_DUE');
    instant = '2026-01-03T10:00:00.000Z';
    await complete({ id: review.id, version: 1 });
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] })).state).toBe('retain');
    expect(value(await scope.get({ store: 'reviewSchedules', key: [profile.id, 'skill'] })).dueAt)
      .toBe('2026-01-06T10:00:00.000Z');
    expect(value(await scope.list({ store: 'reviewEvents' }))).toHaveLength(1);
    expect(value(await scope.list({ store: 'attempts' }))).toHaveLength(30);
  });

  it('resumes a persisted v1 review with long sessions and preserves earlier evidence', async () => {
    const instant = '2026-01-07T00:00:00.000Z';
    const { fixture, profile, activity, runner, scope } = await activityFixture({ clock: { now: () => instant } });
    const times = [
      ['2026-01-02T00:00:00Z', '2026-01-02T23:59:00Z'],
      ['2026-01-03T00:00:00Z', '2026-01-03T00:00:00Z']
    ];
    fixture.profileId = profile.id;
    for (const [index, session] of fixture.sessions.entries()) {
      session.profileId = profile.id;
      [session.startedAt, session.completedAt] = times[index];
      for (const attempt of fixture.attempts.filter(record => record.sessionId === session.id)) {
        attempt.profileId = profile.id;
        attempt.presentedAt = session.completedAt;
        attempt.respondedAt = session.completedAt;
      }
    }
    const history = addReviewSession(fixture, { id: 'legacy-review', at: '2026-01-04T00:00:00Z' });
    const event = {
      id: 'review:legacy-review', profileId: profile.id, skillId: fixture.skill.id, sessionId: 'legacy-review',
      dueAt: '2026-01-04T00:00:00.000Z', completedAt: '2026-01-04T00:00:00Z', outcome: 'success',
      attemptIds: history.attempts.filter(attempt => attempt.sessionId === 'legacy-review').map(attempt => attempt.id),
      previousIntervalIndex: 0, nextIntervalIndex: 1, ruleVersion: '1'
    };
    const schedule = {
      profileId: profile.id, skillId: fixture.skill.id, skillVersion: fixture.skill.version,
      intervalIndex: 1, dueAt: instant, lastSuccessfulAt: event.completedAt, status: 'scheduled', ruleVersion: '1'
    };
    const state = {
      profileId: profile.id, skillId: fixture.skill.id, skillVersion: fixture.skill.version,
      state: 'retain', confidence: 'high', independentAttemptIds: history.attempts.map(attempt => attempt.id),
      sessionIds: history.sessions.map(session => session.id), reasonCodes: ['review-success'], engineVersion: '1',
      computedAt: event.completedAt, demonstratedAt: '2026-01-03T00:00:00Z', lastEvidenceAt: event.completedAt,
      reviewDueAt: schedule.dueAt
    };
    const transaction = database.transaction(['sessions', 'attempts', 'skillStates', 'reviewSchedules', 'reviewEvents'],
      'readwrite');
    for (const record of history.sessions) transaction.objectStore('sessions').add(record);
    for (const record of history.attempts) transaction.objectStore('attempts').add(record);
    transaction.objectStore('skillStates').add(state);
    transaction.objectStore('reviewSchedules').add(schedule);
    transaction.objectStore('reviewEvents').add(event);
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });

    const review = { ...activity, id: 'legacy-review-activity', mode: 'review' };
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: review })).ok).toBe(true);
    const session = value(await runner.start({ profileId: profile.id, activity: { id: review.id, version: 1 } }));
    const request = { profileId: profile.id, sessionId: session.id };
    const shown = value(await runner.presentNext(request));
    const { createActivityRunner } = await import('../src/activity/runner.js');
    const reopened = createActivityRunner({
      database, registry, catalog: fixture.catalog, lockManager, clock: { now: () => instant }
    });
    expect(value(await reopened.resume(request)).current).toEqual(shown.current);
    let completed;
    for (const _ of session.selection.items) {
      const current = value(await reopened.presentNext(request));
      completed = value(await reopened.submit({ ...request, item: current.current.item, response: 'yes' }));
    }

    expect(completed.state.engineVersion).toBe('1');
    expect(completed.state.state).toBe('retain');
    expect(completed.state.demonstratedAt).toBe(state.demonstratedAt);
    for (const id of state.independentAttemptIds) expect(completed.state.independentAttemptIds).toContain(id);
    for (const id of state.sessionIds) expect(completed.state.sessionIds).toContain(id);
    const savedSchedule = value(await scope.get({ store: 'reviewSchedules', key: [profile.id, fixture.skill.id] }));
    expect(savedSchedule.intervalIndex).toBe(2);
    expect(savedSchedule.dueAt).toBe('2026-01-14T00:00:00.000Z');
    const events = value(await scope.list({ store: 'reviewEvents' }));
    expect(events).toHaveLength(2);
    expect(events.find(record => record.id === event.id)).toEqual(event);
    expect(events.find(record => record.id !== event.id).outcome).toBe('success');
    const sessions = value(await scope.list({ store: 'sessions' }));
    const attempts = value(await scope.list({ store: 'attempts' }));
    for (const previous of history.sessions) expect(sessions.find(record => record.id === previous.id)).toEqual(previous);
    for (const previous of history.attempts) expect(attempts.find(record => record.id === previous.id)).toEqual(previous);
  });

  it('uses retained content revisions to evaluate historical evidence after a release changes', async () => {
    let instant = '2026-01-01T10:00:00.000Z';
    const { fixture, profile, activity, runner, scope } = await activityFixture({ clock: { now: () => instant } });
    const first = value(await runner.start({ profileId: profile.id, activity: { id: activity.id, version: 1 } }));
    for (let index = 0; index < 10; index++) {
      const shown = value(await runner.presentNext({ profileId: profile.id, sessionId: first.id }));
      value(await runner.submit({ profileId: profile.id, sessionId: first.id, item: shown.current.item, response: 'yes' }));
    }
    const retired = new Set(first.selection.items.map(selected => selected.content.id));
    const reference = first.selection.items[0].content;
    const previous = value(fixture.catalog.get(reference));
    const revised = {
      ...previous, version: 2, displayText: 'ت', exactGraphemes: ['ت'],
      review: Object.fromEntries(Object.entries(previous.review).map(([key, decision]) =>
        [key, { ...decision, contentVersion: 2 }]))
    };
    expect((await repositories.shared.add({ store: 'content', record: revised })).ok).toBe(true);
    const revisedBlueprint = {
      ...fixture.blueprint, version: 2,
      items: [
        ...fixture.blueprint.items.filter(entry => !retired.has(entry.content.id)),
        { ...fixture.blueprint.items.find(entry => entry.content.id === revised.id),
          content: { id: revised.id, version: 2 }, prompt: { id: revised.id, version: 2 } }
      ]
    };
    const revisedActivity = { ...activity, version: 2, assessment: { id: revisedBlueprint.id, version: 2 } };
    expect((await repositories.shared.add({ store: 'assessments', record: revisedBlueprint })).ok).toBe(true);
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: revisedActivity })).ok).toBe(true);
    const catalog = {
      get(ref) {
        if (ref.id === revised.id && ref.version === revised.version) return { ok: true, value: revised };
        if (retired.has(ref.id)) return { ok: false, error: { code: 'NOT_FOUND', message: 'Revision withdrawn' } };
        return fixture.catalog.get(ref);
      },
      select: fixture.catalog.select
    };
    const { createActivityRunner } = await import('../src/activity/runner.js');
    const nextRunner = createActivityRunner({ database, registry, catalog, lockManager, clock: { now: () => instant } });
    instant = '2026-01-02T10:00:00.000Z';
    const second = value(await nextRunner.start({ profileId: profile.id, activity: { id: activity.id, version: 2 } }));
    expect(second.selection.items.some(selected => retired.has(selected.content.id))).toBe(false);
    for (let index = 0; index < 10; index++) {
      const shown = value(await nextRunner.presentNext({ profileId: profile.id, sessionId: second.id }));
      value(await nextRunner.submit({
        profileId: profile.id, sessionId: second.id, item: shown.current.item, response: 'yes'
      }));
    }
    const state = value(await scope.get({ store: 'skillStates', key: [profile.id, fixture.skill.id] }));
    expect(state.state).toBe('demonstrated');
    expect(state.independentAttemptIds).toHaveLength(20);
    const attempts = value(await scope.list({ store: 'attempts' }));
    expect(attempts.find(attempt => attempt.item.id === reference.id).item.version).toBe(1);
    const revisedRubric = { ...fixture.rubric, version: 2 };
    const changedRule = { ...revisedBlueprint, version: 3, rubricVersion: 2 };
    const changedActivity = { ...revisedActivity, version: 3, assessment: { id: changedRule.id, version: 3 } };
    expect((await repositories.shared.add({ store: 'rubrics', record: revisedRubric })).ok).toBe(true);
    expect((await repositories.shared.add({ store: 'assessments', record: changedRule })).ok).toBe(true);
    expect((await repositories.shared.add({ store: 'activityDefinitions', record: changedActivity })).ok).toBe(true);
    expect((await nextRunner.start({
      profileId: profile.id, activity: { id: activity.id, version: 3 }
    })).error.code).toBe('VERSION_UNSUPPORTED');
    const transaction = database.transaction('content', 'readwrite');
    transaction.objectStore('content').delete([reference.id, reference.version]);
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    expect((await nextRunner.start({
      profileId: profile.id, activity: { id: activity.id, version: 2 }
    })).error.code).toBe('CORRUPT_RECORD');
  });

  it('rolls back a response and its state if its append-only attempt cannot be saved', async () => {
    const ids = ['session-fixed', 'attempt-fixed', 'attempt-fixed', 'attempt-next'];
    const { profile, activity, runner, scope } = await activityFixture({ crypto: { randomUUID: () => ids.shift() } });
    const session = value(await runner.start({ profileId: profile.id, activity: { id: activity.id, version: 1 } }));
    const first = value(await runner.presentNext({ profileId: profile.id, sessionId: session.id }));
    value(await runner.submit({ profileId: profile.id, sessionId: session.id, item: first.current.item, response: 'yes' }));
    const next = value(await runner.presentNext({ profileId: profile.id, sessionId: session.id }));
    const before = value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] }));
    expect((await runner.submit({
      profileId: profile.id, sessionId: session.id, item: next.current.item, response: 'yes'
    })).error.code).toBe('CONFLICT');
    expect(value(await scope.list({ store: 'attempts' }))).toHaveLength(1);
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] }))).toEqual(before);
    expect(value(await runner.resume({ profileId: profile.id, sessionId: session.id })).current).toEqual(next.current);
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (record, ...args) {
      if (this.name === 'skillStates') throw new DOMException('Injected storage failure', 'QuotaExceededError');
      return originalPut.call(this, record, ...args);
    };
    try {
      const failed = await runner.submit({
        profileId: profile.id, sessionId: session.id, item: next.current.item, response: 'yes'
      });
      expect(failed.error.code).toBe('QUOTA_EXCEEDED');
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    expect(value(await scope.list({ store: 'attempts' }))).toHaveLength(1);
    expect(value(await scope.get({ store: 'skillStates', key: [profile.id, 'skill'] }))).toEqual(before);
    expect(value(await runner.resume({ profileId: profile.id, sessionId: session.id })).current).toEqual(next.current);
  });

  it('creates every required store and index with the approved keys', async () => {
    expect(database.version).toBe(1);
    expect([...database.objectStoreNames]).toEqual([
      'activityDefinitions', 'assessments', 'attempts', 'content', 'contentReleases',
      'profiles', 'pronunciationAssets', 'reviewEvents', 'reviewSchedules', 'rubrics',
      'sessions', 'skillStates', 'skills'
    ]);
    const tx = database.transaction(['content', 'attempts', 'reviewSchedules']);
    expect(tx.objectStore('content').keyPath).toEqual(['id', 'version']);
    expect(tx.objectStore('content').index('skillIds').multiEntry).toBe(true);
    expect(tx.objectStore('attempts').index('profileId_sessionId').keyPath).toEqual(['profileId', 'sessionId']);
    expect(tx.objectStore('reviewSchedules').keyPath).toEqual(['profileId', 'skillId']);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  });

  it('creates profiles only for registered packs and isolates their records', async () => {
    expect((await repositories.profiles.create({ languagePackId: 'missing', languagePackVersion: 1, preferences }))
      .error.code).toBe('PACK_UNAVAILABLE');
    expect((await repositories.profiles.create({ languagePackId: '', languagePackVersion: 1, preferences }))
      .error.code).toBe('INVALID_INPUT');
    expect((await repositories.profiles.create({ languagePackId: 'ar', languagePackVersion: 1, preferences: {} }))
      .error.code).toBe('INVALID_INPUT');
    await addSharedFixtures();
    const first = await createProfile();
    const second = await createProfile();
    expect(first.id).not.toBe(second.id);
    expect(value(await repositories.profiles.get({ profileId: first.id }))).toEqual(first);
    const firstScope = value(repositories.forProfile({ profileId: first.id }));
    const secondScope = value(repositories.forProfile({ profileId: second.id }));
    expect((await firstScope.add({ store: 'sessions', record: session(first.id) })).ok).toBe(true);
    expect((await secondScope.get({ store: 'sessions', key: 'session-1' })).error.code).toBe('NOT_FOUND');
    expect(value(await firstScope.list({ store: 'sessions' }))).toHaveLength(1);
    expect(value(await secondScope.list({ store: 'sessions' }))).toHaveLength(0);
    expect((await secondScope.add({ store: 'sessions', record: session(first.id, 'other') })).error.code)
      .toBe('INVALID_INPUT');
  });

  it('persists Unicode names and allocates concurrent default names under the shared lock', async () => {
    const input = { languagePackId: 'ar', languagePackVersion: 1, preferences };
    const named = value(await repositories.profiles.create({ ...input, displayName: '\u2003ليلى 👩🏽‍💻\u00a0' }));
    const duplicate = value(await repositories.profiles.create({ ...input, displayName: 'ليلى 👩🏽‍💻' }));
    expect(named.displayName).toBe('ليلى 👩🏽‍💻');
    expect(duplicate.displayName).toBe(named.displayName);
    expect(duplicate.id).not.toBe(named.id);
    const other = createRepositories({ database, registry, lockManager, clock });
    const created = (await Promise.all(Array.from({ length: 6 }, (_, index) =>
      (index % 2 ? repositories : other).profiles.create({
        ...input, ...(index % 3 ? {} : { displayName: '\u2003 \u00a0' })
      })))).map(value);
    expect([...new Set(created.map(profile => profile.displayName))].sort()).toEqual(
      Array.from({ length: 6 }, (_, index) => `Child ${index + 1}`));
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    const after = createRepositories({ database: reopened, registry, lockManager, clock });
    for (const profile of [named, duplicate, ...created]) {
      expect(value(await after.profiles.get({ profileId: profile.id }))).toEqual(profile);
    }
  });

  it('serializes blank renames and default creation with the same write lock', async () => {
    const input = { languagePackId: 'ar', languagePackVersion: 1, preferences };
    const first = value(await repositories.profiles.create({ ...input, displayName: 'First' }));
    const second = value(await repositories.profiles.create({ ...input, displayName: 'Second' }));
    const other = createRepositories({ database, registry, lockManager, clock });
    const results = (await Promise.all([
      repositories.profiles.rename({ profileId: first.id, displayName: '' }),
      other.profiles.rename({ profileId: second.id, displayName: '\u2003 ' }),
      other.profiles.create(input)
    ])).map(value);
    expect([...new Set(results.map(profile => profile.displayName))].sort())
      .toEqual(['Child 1', 'Child 2', 'Child 3']);
    for (const profile of results) {
      expect(value(await repositories.profiles.get({ profileId: profile.id }))).toEqual(profile);
    }
  });

  it('persists legacy labels and progress across deletion and repeated migration', async () => {
    const first = legacyProfile('legacy-a', '2025-01-01T10:00:00.000Z');
    const second = {
      ...legacyProfile('legacy-b', '2025-01-02T10:00:00.000Z'),
      preferences: { ...preferences, highContrast: true },
      extra: { retained: true }
    };
    await writeRaw(database, 'profiles', first);
    await writeRaw(database, 'profiles', second);
    await addSharedFixtures();
    const firstScope = value(repositories.forProfile({ profileId: first.id }));
    const secondScope = value(repositories.forProfile({ profileId: second.id }));
    const firstSession = session(first.id, 'first-legacy-session');
    const secondSession = session(second.id, 'second-legacy-session');
    const secondState = skillState(second.id);
    expect((await firstScope.add({ store: 'sessions', record: firstSession })).ok).toBe(true);
    expect((await secondScope.add({ store: 'sessions', record: secondSession })).ok).toBe(true);
    expect((await secondScope.put({ store: 'skillStates', record: secondState })).ok).toBe(true);
    const named = [{ ...first, displayName: 'Child 1' }, { ...second, displayName: 'Child 2' }];
    expect(value(await repositories.profiles.ensureDisplayNames())).toEqual(named);
    expect(value(await repositories.profiles.ensureDisplayNames())).toEqual(named);
    expect((await repositories.profiles.delete({ profileId: first.id, confirmed: true })).ok).toBe(true);
    expect(value(await repositories.profiles.ensureDisplayNames())).toEqual([named[1]]);
    expect(value(await secondScope.get({ store: 'sessions', key: secondSession.id }))).toEqual(secondSession);
    expect(value(await secondScope.get({ store: 'skillStates', key: [second.id, skill.id] }))).toEqual(secondState);
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    const persisted = createRepositories({ database: reopened, registry, lockManager, clock });
    expect(value(await persisted.profiles.get({ profileId: second.id }))).toEqual(named[1]);
  });

  it('preserves free legacy fallbacks before resolving collisions with existing names', async () => {
    const first = legacyProfile('a-legacy');
    const second = legacyProfile('b-legacy');
    const named = [
      { ...legacyProfile('c-named'), displayName: 'Child 1' },
      { ...legacyProfile('d-named'), displayName: 'Child 3' }
    ];
    for (const profile of [named[1], second, named[0], first]) await writeRaw(database, 'profiles', profile);
    const expected = [
      { ...first, displayName: 'Child 4' }, { ...second, displayName: 'Child 2' }, ...named
    ];
    expect(value(await repositories.profiles.ensureDisplayNames())).toEqual(expected);
    expect(value(await repositories.profiles.ensureDisplayNames())).toEqual(expected);
  });

  it('serializes legacy migration with concurrent default creation', async () => {
    const first = legacyProfile('b-legacy');
    const second = legacyProfile('c-legacy');
    await writeRaw(database, 'profiles', first);
    await writeRaw(database, 'profiles', second);
    const other = createRepositories({ database, registry, lockManager, clock, crypto: { randomUUID: () => 'a-new' } });
    const results = await Promise.all([
      other.profiles.create({ languagePackId: 'ar', languagePackVersion: 1, preferences }),
      repositories.profiles.ensureDisplayNames(),
      other.profiles.ensureDisplayNames()
    ]);
    results.forEach(value);
    const saved = value(await repositories.profiles.list());
    expect(saved.map(profile => profile.displayName)).toEqual(['Child 4', 'Child 2', 'Child 3']);
    expect(new Set(saved.map(profile => profile.displayName)).size).toBe(3);
    expect(value(await repositories.profiles.ensureDisplayNames())).toEqual(saved);
  });

  it('re-reads queued profile edits under the lock and does not repeat the migration', async () => {
    const first = legacyProfile('legacy-a', '2025-01-01T10:00:00.000Z');
    const second = legacyProfile('legacy-b', '2025-01-02T10:00:00.000Z');
    await writeRaw(database, 'profiles', first);
    await writeRaw(database, 'profiles', second);
    const other = createRepositories({ database, registry, lockManager, clock });
    const changed = { ...preferences, highContrast: true };
    const [updated, renamed, ensured, repeated] = (await Promise.all([
      repositories.profiles.update({ profileId: first.id, preferences: changed }),
      other.profiles.rename({ profileId: second.id, displayName: ' نور ' }),
      repositories.profiles.ensureDisplayNames(),
      other.profiles.ensureDisplayNames()
    ])).map(value);
    const expected = [{ ...updated, displayName: 'Child 1' }, renamed];
    expect(ensured).toEqual(expected);
    expect(repeated).toEqual(expected);
    expect(value(await repositories.profiles.list())).toEqual(expected);
  });

  it('rolls back all legacy names when a profile write fails', async () => {
    const first = legacyProfile('a-legacy');
    const second = legacyProfile('b-legacy');
    await writeRaw(database, 'profiles', first);
    await writeRaw(database, 'profiles', second);
    const put = IDBObjectStore.prototype.put;
    let result;
    try {
      IDBObjectStore.prototype.put = function (record, ...args) {
        if (this.name === 'profiles' && record.id === second.id) {
          throw new DOMException('Quota reached', 'QuotaExceededError');
        }
        return put.call(this, record, ...args);
      };
      result = await repositories.profiles.ensureDisplayNames();
    } finally {
      IDBObjectStore.prototype.put = put;
    }
    expect(result.error.code).toBe('QUOTA_EXCEEDED');
    expect(value(await repositories.profiles.list())).toEqual([first, second]);
    expect(value(await repositories.profiles.ensureDisplayNames())).toEqual([
      { ...first, displayName: 'Child 1' }, { ...second, displayName: 'Child 2' }
    ]);
  });

  it('reserves legacy list labels and round-trips both legacy and named profiles in backups', async () => {
    function original(id, createdAt, displayName) {
      const profile = legacyProfile(id, createdAt);
      if (displayName !== undefined) profile.displayName = displayName;
      return profile;
    }
    const originals = [
      original('legacy-a', '2025-01-01T10:00:00.000Z'),
      original('named-b', '2025-01-02T10:00:00.000Z', 'Child 2'),
      original('legacy-c', '2025-01-03T10:00:00.000Z'),
      original('named-d', '2025-01-04T10:00:00.000Z', 'Child 4')
    ];
    for (const profile of originals) await writeRaw(database, 'profiles', profile);
    const created = await createProfile();
    expect(created.displayName).toBe('Child 5');
    await addSharedFixtures();
    const legacySession = session(originals[0].id, 'legacy-session');
    const legacyScope = value(repositories.forProfile({ profileId: originals[0].id }));
    expect((await legacyScope.add({ store: 'sessions', record: legacySession })).ok).toBe(true);
    expect(value(await repositories.profiles.list()).map(profile => profile.id))
      .toEqual([...originals.map(profile => profile.id), created.id]);
    for (const profile of originals) {
      expect(value(await repositories.profiles.get({ profileId: profile.id }))).toEqual(profile);
    }
    const backup = value(await createBackup({ database, lockManager, clock }));
    expect(backup.stores.profiles.find(profile => profile.id === originals[0].id)).toEqual(originals[0]);
    expect(backup.stores.profiles.find(profile => profile.id === created.id)).toEqual(created);
    const target = value(await openDatabase({ name: `${name}-restore`, lockManager, clock }));
    opened.push(target);
    expect((await restoreBackup({ database: target, backup, lockManager })).ok).toBe(true);
    const restored = createRepositories({ database: target, registry, lockManager, clock });
    expect(value(await restored.profiles.get({ profileId: originals[0].id }))).toEqual(originals[0]);
    expect(value(await restored.profiles.get({ profileId: created.id }))).toEqual(created);
    const migrated = value(await restored.profiles.ensureDisplayNames());
    expect(migrated.find(profile => profile.id === originals[0].id))
      .toEqual({ ...originals[0], displayName: 'Child 1' });
    expect(migrated.find(profile => profile.id === originals[2].id))
      .toEqual({ ...originals[2], displayName: 'Child 3' });
    const reset = value(await restored.profiles.rename({ profileId: originals[0].id, displayName: '\u2003 ' }));
    expect(reset.displayName).toBe('Child 6');
    expect(value(await restored.profiles.rename({ profileId: originals[0].id, displayName: ' نور ' })))
      .toEqual({ ...reset, displayName: 'نور' });
    const restoredScope = value(restored.forProfile({ profileId: originals[0].id }));
    expect(value(await restoredScope.get({ store: 'sessions', key: legacySession.id }))).toEqual(legacySession);
    expect(value(await repositories.profiles.get({ profileId: originals[0].id }))).toEqual(originals[0]);
  });

  it('reserves legacy fallback labels before and after a timestamp-tied insertion', async () => {
    const legacy = {
      id: 'z-legacy', schemaVersion: database.version, createdAt: clock.now(), updatedAt: clock.now(),
      languagePackId: 'ar', languagePackVersion: 1, preferences
    };
    await writeRaw(database, 'profiles', legacy);
    const directed = createRepositories({ database, registry, lockManager, clock, crypto: { randomUUID: () => 'a-new' } });
    const created = value(await directed.profiles.create({ languagePackId: 'ar', languagePackVersion: 1, preferences }));
    expect(created.displayName).toBe('Child 3');
    expect(value(await repositories.profiles.list())).toEqual([created, legacy]);
  });

  it('renames or resets a profile without changing progress, preferences or other profiles', async () => {
    await addSharedFixtures();
    const input = { languagePackId: 'ar', languagePackVersion: 1, preferences };
    const first = value(await repositories.profiles.create({ ...input, displayName: 'Leila' }));
    const second = value(await repositories.profiles.create({ ...input, displayName: 'Child 1' }));
    const firstScope = value(repositories.forProfile({ profileId: first.id }));
    const secondScope = value(repositories.forProfile({ profileId: second.id }));
    const state = { ...skillState(first.id), independentAttemptIds: ['attempt-1'], sessionIds: ['session-1'] };
    expect((await firstScope.commit({ operations: [
      { store: 'sessions', operation: 'add', record: session(first.id) },
      { store: 'attempts', operation: 'add', record: attempt(first.id) },
      { store: 'skillStates', operation: 'put', record: state }
    ] })).ok).toBe(true);
    expect((await secondScope.add({ store: 'sessions', record: session(second.id, 'second-session') })).ok).toBe(true);
    const later = '2026-01-01T10:00:02.000Z';
    const after = createRepositories({ database, registry, lockManager, clock: { now: () => later } });
    const changed = { ...preferences, highContrast: true, textScale: 1.5 };
    const withPreferences = value(await after.profiles.update({ profileId: first.id, preferences: changed }));
    const renamed = value(await after.profiles.rename({ profileId: first.id, displayName: ' \u2003مريم 🐱\u00a0' }));
    expect(renamed).toEqual({ ...withPreferences, displayName: 'مريم 🐱' });
    const reset = value(await after.profiles.rename({ profileId: first.id, displayName: '\u2003 \u00a0' }));
    expect(reset.displayName).toBe('Child 2');
    expect(reset.preferences).toEqual(changed);
    expect(value(await repositories.profiles.get({ profileId: second.id }))).toEqual(second);
    expect(value(await firstScope.get({ store: 'attempts', key: 'attempt-1' }))).toEqual(attempt(first.id));
    expect(value(await firstScope.get({ store: 'skillStates', key: [first.id, skill.id] }))).toEqual(state);
    expect(value(await secondScope.list({ store: 'sessions' }))).toEqual([session(second.id, 'second-session')]);
    const updatedPreferences = { ...changed, audioEnabled: false };
    const concurrent = await Promise.all([
      after.profiles.rename({ profileId: first.id, displayName: 'نور' }),
      after.profiles.update({ profileId: first.id, preferences: updatedPreferences })
    ]);
    concurrent.forEach(value);
    const saved = value(await repositories.profiles.get({ profileId: first.id }));
    expect(saved.displayName).toBe('نور');
    expect(saved.preferences).toEqual(updatedPreferences);
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    const persisted = createRepositories({ database: reopened, registry, lockManager, clock });
    expect(value(await persisted.profiles.get({ profileId: first.id }))).toEqual(saved);
  });

  it('rejects invalid names and clock or lock failures without changing profiles', async () => {
    const input = { languagePackId: 'ar', languagePackVersion: 1, preferences };
    const original = value(await repositories.profiles.create({ ...input, displayName: 'Original' }));
    const invalid = [null, 4, {}, [], 'A\nB', '\t', 'A\u0000B', 'A\u007fB', 'A\u0085B', 'x'.repeat(81), '🐱'.repeat(41)];
    for (const displayName of invalid) {
      expect((await repositories.profiles.create({ ...input, displayName })).error.code).toBe('INVALID_INPUT');
      expect((await repositories.profiles.rename({ profileId: original.id, displayName })).error.code).toBe('INVALID_INPUT');
    }
    expect((await repositories.profiles.rename({ profileId: original.id })).error.code).toBe('INVALID_INPUT');
    expect((await repositories.profiles.rename({ profileId: 'missing', displayName: 'Name' })).error.code).toBe('NOT_FOUND');
    const rollback = createRepositories({
      database, registry, lockManager, clock: { now: () => '2025-01-01T00:00:00.000Z' }
    });
    expect((await rollback.profiles.rename({ profileId: original.id, displayName: 'Name' })).error.code)
      .toBe('CLOCK_ANOMALY');
    const unlocked = createRepositories({ database, registry, lockManager: null, clock });
    expect((await unlocked.profiles.rename({ profileId: original.id, displayName: 'Name' })).error.code)
      .toBe('STORAGE_UNAVAILABLE');
    expect(value(await repositories.profiles.list())).toEqual([original]);
    const boundary = value(await repositories.profiles.rename({ profileId: original.id, displayName: '🐱'.repeat(40) }));
    expect(boundary.displayName.length).toBe(80);
  });

  it('updates and deletes only the explicitly confirmed local profile', async () => {
    await addSharedFixtures();
    const first = await createProfile();
    const second = await createProfile();
    const firstScope = value(repositories.forProfile({ profileId: first.id }));
    const secondScope = value(repositories.forProfile({ profileId: second.id }));
    expect((await firstScope.add({ store: 'sessions', record: session(first.id, 'first-session') })).ok).toBe(true);
    expect((await secondScope.add({ store: 'sessions', record: session(second.id, 'second-session') })).ok).toBe(true);
    const changed = { ...preferences, textScale: 1.5, highContrast: true };
    expect(value(await repositories.profiles.update({ profileId: first.id, preferences: changed })).preferences).toEqual(changed);
    expect(value(await repositories.profiles.list())).toHaveLength(2);
    expect((await repositories.profiles.delete({ profileId: first.id, confirmed: false })).error.code).toBe('INVALID_INPUT');
    expect((await repositories.profiles.delete({ profileId: first.id, confirmed: true })).ok).toBe(true);
    expect((await repositories.profiles.get({ profileId: first.id })).error.code).toBe('NOT_FOUND');
    expect(value(await repositories.profiles.get({ profileId: second.id }))).toEqual(second);
    expect(value(await secondScope.list({ store: 'sessions' }))).toHaveLength(1);
    expect(value(await repositories.profiles.list())).toHaveLength(1);
  });

  it('exports and restores one profile without exposing or replacing another', async () => {
    await addSharedFixtures();
    const first = await createProfile();
    const second = await createProfile();
    const firstScope = value(repositories.forProfile({ profileId: first.id }));
    const secondScope = value(repositories.forProfile({ profileId: second.id }));
    expect((await firstScope.add({ store: 'sessions', record: session(first.id, 'first-session') })).ok).toBe(true);
    expect((await secondScope.add({ store: 'sessions', record: session(second.id, 'second-session') })).ok).toBe(true);
    const backup = value(await exportProfile({ database, profileId: first.id, lockManager, clock }));
    expect(backup.stores.profiles).toEqual([first]);
    expect(backup.stores.sessions).toEqual([session(first.id, 'first-session')]);
    expect((await restoreProfile({ database, backup, lockManager, conflictPolicy: 'reject' })).error.code).toBe('CONFLICT');
    expect((await repositories.profiles.delete({ profileId: first.id, confirmed: true })).ok).toBe(true);
    expect((await restoreProfile({ database, backup, lockManager, conflictPolicy: 'reject' })).ok).toBe(true);
    expect(value(await repositories.profiles.get({ profileId: first.id }))).toEqual(first);
    expect(value(await repositories.profiles.get({ profileId: second.id }))).toEqual(second);
    expect(value(await firstScope.list({ store: 'sessions' }))).toHaveLength(1);
    expect(value(await secondScope.list({ store: 'sessions' }))).toHaveLength(1);
  });

  it('rejects duplicate immutable revisions, malformed content and unsupported stores', async () => {
    await addSharedFixtures();
    expect((await repositories.shared.add({ store: 'content', record: item })).error.code).toBe('CONFLICT');
    expect((await repositories.shared.add({ store: 'content', record: { ...item, id: 'bad', displayText: 'ا\u0654' } }))
      .error.code).toBe('INVALID_INPUT');
    expect((await repositories.shared.add({ store: 'content', record: { ...item, id: 'bad', exactGraphemes: ['ت'] } }))
      .error.code).toBe('INVALID_INPUT');
    expect((await repositories.shared.add({ store: 'content', record: { ...item, id: 'bad', skillIds: Array(1) } }))
      .error.code).toBe('INVALID_INPUT');
    expect((await repositories.shared.add({ store: 'profiles', record: {} })).error.code).toBe('INVALID_INPUT');
  });

  it('checks attempt references and prevents changes to first responses', async () => {
    await addSharedFixtures();
    const profile = await createProfile();
    const scope = value(repositories.forProfile({ profileId: profile.id }));
    expect((await scope.add({ store: 'sessions', record: session(profile.id) })).ok).toBe(true);
    expect((await scope.add({ store: 'attempts', record: { ...attempt(profile.id), item: { id: 'missing', version: 1 } } }))
      .error.code).toBe('NOT_FOUND');
    expect((await scope.add({ store: 'attempts', record: attempt(profile.id) })).ok).toBe(true);
    expect((await scope.add({ store: 'attempts', record: attempt(profile.id) })).error.code).toBe('CONFLICT');
    expect((await scope.put({ store: 'attempts', record: attempt(profile.id) })).error.code).toBe('INVALID_INPUT');
    expect(value(await scope.get({ store: 'attempts', key: 'attempt-1' })).firstResponse.outcome).toBe('correct');
  });

  it('rolls back a whole profile-scoped commit when any write fails', async () => {
    await addSharedFixtures();
    const profile = await createProfile();
    const scope = value(repositories.forProfile({ profileId: profile.id }));
    expect((await scope.add({ store: 'sessions', record: session(profile.id) })).ok).toBe(true);
    expect((await scope.add({ store: 'attempts', record: attempt(profile.id) })).ok).toBe(true);
    const result = await scope.commit({ operations: [
      { store: 'skillStates', operation: 'put', record: skillState(profile.id) },
      { store: 'attempts', operation: 'add', record: attempt(profile.id) }
    ] });
    expect(result.error.code).toBe('CONFLICT');
    expect((await scope.get({ store: 'skillStates', key: [profile.id, skill.id] })).error.code).toBe('NOT_FOUND');
  });

  it('exports a verified backup and restores atomically to a separate empty database', async () => {
    await addSharedFixtures();
    const profile = await createProfile();
    const backup = value(await createBackup({ database, lockManager, clock }));
    const restored = value(await openDatabase({ name: `${name}-restore`, lockManager, clock }));
    opened.push(restored);
    expect((await restoreBackup({ database: restored, backup, lockManager })).ok).toBe(true);
    const restoredRepositories = createRepositories({ database: restored, registry, lockManager, clock });
    expect(value(await restoredRepositories.profiles.get({ profileId: profile.id }))).toEqual(profile);
    expect((await restoreBackup({ database: restored, backup, lockManager })).error.code).toBe('CONFLICT');
    const tampered = structuredClone(backup);
    tampered.stores.profiles[0].languagePackId = 'changed';
    expect((await restoreBackup({ database: restored, backup: tampered, lockManager })).error.code).toBe('INVALID_BACKUP');
  });

  it('backs up before upgrade and preserves old data when migration fails', async () => {
    const profile = await createProfile();
    const result = await openDatabase({
      name, version: 2, lockManager, clock,
      migrations: [...migrations, { version: 2, upgrade() { throw new Error('test migration failure'); } }]
    });
    expect(result.error.code).toBe('MIGRATION_FAILED');
    const snapshot = value(await readLatestBackup({ databaseName: name }));
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.stores.profiles[0].id).toBe(profile.id);
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    const after = createRepositories({ database: reopened, registry, lockManager, clock });
    expect(value(await after.profiles.get({ profileId: profile.id }))).toEqual(profile);
  });

  it('does not migrate when the pre-upgrade backup cannot be created', async () => {
    await createProfile();
    const result = await openDatabase({
      name, version: 2, lockManager, clock, crypto: null,
      migrations: [...migrations, { version: 2, upgrade(db) { db.createObjectStore('extra'); } }]
    });
    expect(result.error.code).toBe('STORAGE_UNAVAILABLE');
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    expect(reopened.version).toBe(1);
  });

  it('upgrades idempotently and keeps a verified pre-upgrade snapshot', async () => {
    const profile = await createProfile();
    const steps = [...migrations, { version: 2, upgrade(db) { db.createObjectStore('extra'); } }];
    const upgraded = value(await openDatabase({ name, version: 2, migrations: steps, lockManager, clock }));
    opened.push(upgraded);
    expect(upgraded.version).toBe(2);
    expect([...upgraded.objectStoreNames]).toContain('extra');
    expect(value(await readLatestBackup({ databaseName: name })).stores.profiles[0].id).toBe(profile.id);
    const reopened = value(await openDatabase({ name, version: 2, migrations: steps, lockManager, clock }));
    opened.push(reopened);
    expect(reopened.version).toBe(2);
  });

  it('commits an attempt and its state together and reloads them', async () => {
    await addSharedFixtures();
    const profile = await createProfile();
    const scope = value(repositories.forProfile({ profileId: profile.id }));
    const state = { ...skillState(profile.id), independentAttemptIds: ['attempt-1'], sessionIds: ['session-1'] };
    expect((await scope.commit({ operations: [
      { store: 'sessions', operation: 'add', record: session(profile.id) },
      { store: 'attempts', operation: 'add', record: attempt(profile.id) },
      { store: 'skillStates', operation: 'put', record: state }
    ] })).ok).toBe(true);
    database.close();
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    const restored = value(createRepositories({ database: reopened, registry, lockManager, clock })
      .forProfile({ profileId: profile.id }));
    expect(value(await restored.get({ store: 'attempts', key: 'attempt-1' })).firstResponse.value).toBe('ب');
    expect(value(await restored.get({ store: 'skillStates', key: [profile.id, skill.id] }))).toEqual(state);
  });

  it('stores assessment definitions and append-only review evidence with pinned references', async () => {
    await addSharedFixtures();
    const fixtures = [
      ['assessments', assessment],
      ['activityDefinitions', { id: 'activity-1', version: 1, primarySkillId: skill.id, mode: 'assessment' }],
      ['contentReleases', { id: 'release-1', languagePackId: 'ar' }]
    ];
    for (const [store, record] of fixtures) {
      expect((await repositories.shared.add({ store, record })).ok).toBe(true);
      const key = record.version ? [record.id, record.version] : record.id;
      expect(value(await repositories.shared.get({ store, key }))).toEqual(record);
    }
    const invalidAssessment = { ...assessment, id: 'bad-assessment', items: [{
      ...assessment.items[0], correctOptionIds: ['missing']
    }] };
    expect((await repositories.shared.add({ store: 'assessments', record: invalidAssessment })).error.code)
      .toBe('INVALID_INPUT');
    const profile = await createProfile();
    const scope = value(repositories.forProfile({ profileId: profile.id }));
    const assessmentSession = { ...session(profile.id), mode: 'assessment' };
    const assessedAttempt = { ...attempt(profile.id), mode: 'assessment', assessment: { id: assessment.id, version: 1 } };
    const event = {
      id: 'review-event-1', profileId: profile.id, skillId: skill.id, ruleVersion: '1',
      dueAt: clock.now(), completedAt: clock.now(), attemptIds: [assessedAttempt.id],
      outcome: 'success', previousIntervalIndex: 0, nextIntervalIndex: 1
    };
    expect((await scope.commit({ operations: [
      { store: 'sessions', operation: 'add', record: assessmentSession },
      { store: 'attempts', operation: 'add', record: assessedAttempt },
      { store: 'reviewEvents', operation: 'add', record: event }
    ] })).ok).toBe(true);
    expect(value(await scope.list({ store: 'reviewEvents' }))).toEqual([event]);
    expect((await scope.put({ store: 'reviewEvents', record: event })).error.code).toBe('INVALID_INPUT');
    expect((await createBackup({ database, lockManager, clock })).ok).toBe(true);
  });

  it('isolates due schedules and rejects dates before successful review', async () => {
    await addSharedFixtures();
    const first = await createProfile();
    const second = await createProfile();
    const firstScope = value(repositories.forProfile({ profileId: first.id }));
    const secondScope = value(repositories.forProfile({ profileId: second.id }));
    const schedule = {
      profileId: first.id, skillId: skill.id, skillVersion: 1, intervalIndex: 0,
      dueAt: '2026-01-02T10:00:00.000Z', lastSuccessfulAt: clock.now(), status: 'scheduled', ruleVersion: '1'
    };
    expect((await firstScope.put({ store: 'reviewSchedules', record: {
      ...schedule, dueAt: '2025-12-31T10:00:00.000Z'
    } })).error.code).toBe('INVALID_INPUT');
    expect((await firstScope.put({ store: 'reviewSchedules', record: schedule })).ok).toBe(true);
    expect(value(await firstScope.list({ store: 'reviewSchedules' }))).toEqual([schedule]);
    expect(value(await secondScope.list({ store: 'reviewSchedules' }))).toHaveLength(0);
    expect((await secondScope.get({ store: 'reviewSchedules', key: [first.id, skill.id] })).error.code).toBe('NOT_FOUND');
  });

  it('rejects supported evidence, foreign sessions and evidence from another profile', async () => {
    await addSharedFixtures();
    const first = await createProfile();
    const second = await createProfile();
    const firstScope = value(repositories.forProfile({ profileId: first.id }));
    const secondScope = value(repositories.forProfile({ profileId: second.id }));
    expect((await firstScope.add({ store: 'sessions', record: session(first.id) })).ok).toBe(true);
    const supported = { ...attempt(first.id), helpBeforeFirst: { hints: 1, answerAudioReplays: 0, guidedHighlight: false } };
    expect((await firstScope.add({ store: 'attempts', record: supported })).error.code).toBe('INVALID_INPUT');
    expect((await secondScope.add({ store: 'attempts', record: attempt(second.id) })).error.code).toBe('INVALID_INPUT');
    expect((await secondScope.put({ store: 'sessions', record: session(second.id) })).error.code).toBe('NOT_FOUND');
    expect((await firstScope.add({ store: 'attempts', record: attempt(first.id) })).ok).toBe(true);
    const secondSession = session(second.id, 'session-2');
    expect((await secondScope.add({ store: 'sessions', record: secondSession })).ok).toBe(true);
    const foreignEvidence = { ...skillState(second.id), independentAttemptIds: ['attempt-1'] };
    expect((await secondScope.put({ store: 'skillStates', record: foreignEvidence })).error.code).toBe('INVALID_INPUT');
  });

  it('requires an approved question source and a grapheme-bounded span', async () => {
    await addSharedFixtures();
    const question = questionFor(item);
    expect((await repositories.shared.add({ store: 'content', record: question })).error.code).toBe('INVALID_INPUT');
    const approved = approvedSource();
    expect((await repositories.shared.add({ store: 'content', record: approved })).ok).toBe(true);
    question.question.source = { id: approved.id, version: approved.version };
    question.question.sourceEnd = 2;
    expect((await repositories.shared.add({ store: 'content', record: question })).error.code).toBe('INVALID_INPUT');
    question.question.sourceEnd = 1;
    expect((await repositories.shared.add({ store: 'content', record: question })).ok).toBe(true);
  });

  it('stores reviewed browser voices separately from reviewed human recordings', async () => {
    await addSharedFixtures();
    const voice = {
      id: 'local-ar-voice', version: 1, contentId: item.id, contentVersion: 1, transcriptVersion: 1,
      locale: 'ar', context: 'isolated', source: 'browser-tts', status: 'reviewed',
      voiceId: 'arabic-local', reviewerId: 'reviewer', reviewedAt: clock.now()
    };
    expect((await repositories.shared.add({ store: 'pronunciationAssets', record: { ...voice, voiceId: '' } }))
      .error.code).toBe('INVALID_INPUT');
    expect((await repositories.shared.add({ store: 'pronunciationAssets', record: voice })).ok).toBe(true);
    const human = {
      ...voice, id: 'human', source: 'human-recording', educationallyCritical: true,
      checksum: `sha256:${'a'.repeat(64)}`, rights: { license: 'permission', consentReference: 'consent-1' }
    };
    expect((await repositories.shared.add({ store: 'pronunciationAssets', record: human })).error.code)
      .toBe('INVALID_INPUT');
    expect((await repositories.shared.add({ store: 'pronunciationAssets',
      record: { ...human, uri: 'https://example.invalid/audio.ogg' } })).error.code).toBe('INVALID_INPUT');
    expect((await repositories.shared.add({ store: 'pronunciationAssets',
      record: { ...human, uri: '../audio/human.ogg' } })).error.code).toBe('INVALID_INPUT');
    expect((await repositories.shared.add({ store: 'pronunciationAssets',
      record: { ...human, uri: 'audio/human.ogg', rights: {} } })).error.code).toBe('INVALID_INPUT');
    expect((await repositories.shared.add({ store: 'pronunciationAssets', record: { ...human, uri: 'audio/human.ogg' } }))
      .ok).toBe(true);
  });

  it('reports corrupt records, unavailable locking and quota failures explicitly', async () => {
    const profile = await createProfile();
    await writeRaw(database, 'profiles', { ...profile, preferences: {} });
    expect((await repositories.profiles.get({ profileId: profile.id })).error.code).toBe('CORRUPT_RECORD');
    expect((await repositories.profiles.create({ languagePackId: 'ar', languagePackVersion: 1, preferences }))
      .error.code).toBe('CORRUPT_RECORD');
    expect((await createBackup({ database, lockManager, clock })).error.code).toBe('CORRUPT_RECORD');
    expect((await openDatabase({ name, lockManager: null, clock })).error.code).toBe('STORAGE_UNAVAILABLE');
    const quotaLock = { request() { throw new DOMException('Storage quota reached', 'QuotaExceededError'); } };
    const limited = createRepositories({ database, registry, lockManager: quotaLock, clock });
    expect((await limited.profiles.create({ languagePackId: 'ar', languagePackVersion: 1, preferences }))
      .error.code).toBe('QUOTA_EXCEEDED');
    expect((await openDatabase({ name: 'jh', lockManager, clock })).error.code).toBe('INVALID_INPUT');
  });

  it('surfaces missing backup capabilities and incompatible restore targets', async () => {
    expect((await readLatestBackup({ databaseName: name })).error.code).toBe('NOT_FOUND');
    expect((await readLatestBackup({ databaseName: '' })).error.code).toBe('INVALID_INPUT');
    expect((await createBackup({ database: null, lockManager, clock })).error.code).toBe('INVALID_INPUT');
    expect((await createBackup({ database, lockManager, clock: null })).error.code).toBe('STORAGE_UNAVAILABLE');
    expect((await createBackup({ database, lockManager, clock, indexedDB: null })).error.code).toBe('STORAGE_UNAVAILABLE');
    expect((await createBackup({ database, lockManager, clock: { now: () => 'bad' } })).error.code).toBe('CORRUPT_RECORD');
    const backup = value(await createBackup({ database, lockManager, clock }));
    expect((await restoreBackup({ database: null, backup, lockManager })).error.code).toBe('INVALID_INPUT');
    expect((await restoreBackup({ database, backup: null, lockManager })).error.code).toBe('INVALID_BACKUP');
    expect((await restoreBackup({ database, backup: { invalid() {} }, lockManager })).error.code).toBe('INVALID_BACKUP');
    expect((await restoreBackup({ database, backup, lockManager })).error.code).toBe('INVALID_BACKUP');
    const target = value(await openDatabase({
      name: `${name}-restore`, version: 2, lockManager, clock,
      migrations: [...migrations, { version: 2, upgrade(db) { db.createObjectStore('extra', { keyPath: 'id' }); } }]
    }));
    opened.push(target);
    expect((await restoreBackup({ database: target, backup, lockManager })).error.code).toBe('VERSION_UNSUPPORTED');
  });

  it('rejects correctly signed backups with malformed data or broken references', async () => {
    await addSharedFixtures();
    const profile = await createProfile();
    const scope = value(repositories.forProfile({ profileId: profile.id }));
    const state = { ...skillState(profile.id), independentAttemptIds: ['attempt-1'], sessionIds: ['session-1'] };
    expect((await scope.commit({ operations: [
      { store: 'sessions', operation: 'add', record: session(profile.id) },
      { store: 'attempts', operation: 'add', record: attempt(profile.id) },
      { store: 'skillStates', operation: 'put', record: state }
    ] })).ok).toBe(true);
    const source = approvedSource();
    expect((await repositories.shared.add({ store: 'content', record: source })).ok).toBe(true);
    expect((await repositories.shared.add({ store: 'content', record: questionFor(source) })).ok).toBe(true);
    const voice = {
      id: 'voice', version: 1, contentId: item.id, contentVersion: 1, transcriptVersion: 1,
      locale: 'ar', context: 'isolated', source: 'browser-tts', status: 'reviewed',
      voiceId: 'local', reviewerId: 'reviewer', reviewedAt: clock.now()
    };
    expect((await repositories.shared.add({ store: 'pronunciationAssets', record: voice })).ok).toBe(true);
    const backup = value(await createBackup({ database, lockManager, clock }));
    const target = value(await openDatabase({ name: `${name}-restore`, lockManager, clock }));
    opened.push(target);
    const mutations = [
      copy => { copy.formatVersion = 2; },
      copy => { copy.schema.push(structuredClone(copy.schema[0])); },
      copy => { copy.schema.find(store => store.name === 'profiles').autoIncrement = true; },
      copy => { copy.schema.find(store => store.name === 'profiles').keyPath = ''; },
      copy => { copy.stores.profiles[0].id = null; },
      copy => { copy.stores.profiles.push(structuredClone(copy.stores.profiles[0])); },
      copy => { copy.stores.profiles = {}; },
      copy => { copy.stores.content[0] = 'not-a-record'; },
      copy => { copy.stores.profiles[0].preferences = {}; },
      copy => { copy.stores.profiles[0].displayName = 'bad\nname'; },
      copy => { copy.stores.profiles[0].displayName = 'x'.repeat(81); },
      copy => { copy.schema = copy.schema.filter(store => store.name !== 'skills'); delete copy.stores.skills; },
      copy => { copy.stores.attempts[0].profileId = 'missing'; },
      copy => { copy.stores.attempts[0].skill.version = 2; },
      copy => { copy.stores.attempts[0].assessment = { id: 'missing', version: 1 }; },
      copy => { copy.stores.skillStates[0].independentAttemptIds = ['missing']; },
      copy => { copy.stores.skillStates[0].sessionIds = ['missing']; },
      copy => { copy.stores.content.find(entry => entry.id === 'question').question.source.id = 'missing'; },
      copy => { copy.stores.pronunciationAssets[0].contentId = 'missing'; }
    ];
    for (const mutate of mutations) {
      const copy = structuredClone(backup);
      mutate(copy);
      await signBackup(copy);
      expect((await restoreBackup({ database: target, backup: copy, lockManager })).error.code).toBe('INVALID_BACKUP');
    }
    expect((await restoreBackup({ database: target, backup, lockManager })).ok).toBe(true);
  });

  it('rejects a backup if stored attempts reference missing records', async () => {
    await addSharedFixtures();
    const profile = await createProfile();
    const scope = value(repositories.forProfile({ profileId: profile.id }));
    expect((await scope.add({ store: 'sessions', record: session(profile.id) })).ok).toBe(true);
    expect((await scope.add({ store: 'attempts', record: attempt(profile.id) })).ok).toBe(true);
    await writeRaw(database, 'attempts', { ...attempt(profile.id), sessionId: 'missing' });
    expect((await createBackup({ database, lockManager, clock })).error.code).toBe('CORRUPT_RECORD');
    const upgrade = await openDatabase({
      name, version: 2, lockManager, clock,
      migrations: [...migrations, { version: 2, upgrade(db) { db.createObjectStore('extra'); } }]
    });
    expect(upgrade.error.code).toBe('CORRUPT_RECORD');
    expect(database.version).toBe(1);
  });

  it('rejects async migrations and rolls back their schema changes', async () => {
    await createProfile();
    const result = await openDatabase({
      name, version: 2, lockManager, clock,
      migrations: [...migrations, { version: 2, async upgrade(db) { db.createObjectStore('extra'); } }]
    });
    expect(result.error.code).toBe('MIGRATION_FAILED');
    const thenable = await openDatabase({
      name, version: 2, lockManager, clock,
      migrations: [...migrations, { version: 2, upgrade(db) { db.createObjectStore('extra'); return Promise.resolve(); } }]
    });
    expect(thenable.error.code).toBe('MIGRATION_FAILED');
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    expect(reopened.version).toBe(1);
    expect([...reopened.objectStoreNames].includes('extra')).toBe(false);
  });

  it('rolls back migrations that remove required schema', async () => {
    const profile = await createProfile();
    const result = await openDatabase({
      name, version: 2, lockManager, clock,
      migrations: [...migrations, { version: 2, upgrade(db) { db.deleteObjectStore('profiles'); } }]
    });
    expect(result.error.code).toBe('MIGRATION_FAILED');
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    const after = createRepositories({ database: reopened, registry, lockManager, clock });
    expect(value(await after.profiles.get({ profileId: profile.id }))).toEqual(profile);
  });

  it('cancels a blocked upgrade instead of running it later', async () => {
    const profile = await createProfile();
    const blocker = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    blocker.onversionchange = () => {};
    try {
      const result = await openDatabase({
        name, version: 2, lockManager, clock,
        migrations: [...migrations, { version: 2, upgrade(db) { db.createObjectStore('extra'); } }]
      });
      expect(result.error.code).toBe('STORAGE_BLOCKED');
    } finally {
      blocker.close();
    }
    const reopened = value(await openDatabase({ name, lockManager, clock }));
    opened.push(reopened);
    expect(reopened.version).toBe(1);
    expect([...reopened.objectStoreNames].includes('extra')).toBe(false);
    expect(value(await readLatestBackup({ databaseName: name })).stores.profiles[0].id).toBe(profile.id);
  });

  it('serializes writes across browser contexts and snapshots queued input', async () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    let release;
    let acquired;
    const entered = new Promise(resolve => { acquired = resolve; });
    const gate = new Promise(resolve => { release = resolve; });
    const holding = frame.contentWindow.navigator.locks.request(`${name}:write`, { mode: 'exclusive' }, async () => {
      acquired();
      await gate;
    });
    await entered;
    const browserRepositories = createRepositories({ database, registry, lockManager: navigator.locks, clock });
    const input = { store: 'skills', record: skill };
    let settled = false;
    const pending = browserRepositories.shared.add(input).then(result => { settled = true; return result; });
    input.store = 'profiles';
    try {
      await new Promise(resolve => setTimeout(resolve, 30));
      expect(settled).toBe(false);
    } finally {
      release();
      await holding;
      frame.remove();
    }
    expect((await pending).ok).toBe(true);
    expect(value(await browserRepositories.shared.get({ store: 'skills', key: [skill.id, skill.version] }))).toEqual(skill);
  });

  it('restores a validated snapshot even if its caller mutates the input afterward', async () => {
    const profile = await createProfile();
    const backup = value(await createBackup({ database, lockManager, clock }));
    const target = value(await openDatabase({ name: `${name}-restore`, lockManager, clock }));
    opened.push(target);
    const restoring = restoreBackup({ database: target, backup, lockManager });
    backup.stores.profiles[0].languagePackId = 'changed';
    expect((await restoring).ok).toBe(true);
    const after = createRepositories({ database: target, registry, lockManager, clock });
    expect(value(await after.profiles.get({ profileId: profile.id }))).toEqual(profile);
  });

  it('installs a verified release atomically without replacing immutable revisions', async () => {
    const profile = await createProfile();
    const release = await releaseFixture();
    expect((await installRelease({ database, registry, release, lockManager })).ok).toBe(true);
    expect((await installRelease({ database, registry, release, lockManager })).ok).toBe(true);
    expect(value(await repositories.shared.get({ store: 'content', key: ['approved-source', 1] })).id)
      .toBe('approved-source');
    const changed = structuredClone(release);
    changed.id = 'release-2';
    changed.skills.unshift({ ...skill, id: 'new-skill' });
    changed.skills[1].objective = 'Changed without a new revision';
    const result = await installRelease({ database, registry, release: await signedRelease(changed), lockManager });
    expect(result.error.code).toBe('CONFLICT');
    expect((await repositories.shared.get({ store: 'skills', key: ['new-skill', 1] })).error.code).toBe('NOT_FOUND');
    expect(value(await repositories.profiles.get({ profileId: profile.id }))).toEqual(profile);
  });
});

describe('language-neutral reader', () => {
  it('renders registered LTR and RTL test vectors at their own grapheme boundaries', () => {
    const registry = createLanguageRegistry();
    expect(registry.register(arabicPack).ok).toBe(true);
    expect(registry.register(ltrContractPack).ok).toBe(true);
    const arabic = value(registry.get({ id: 'ar', version: 1 }));
    const ltr = value(registry.get({ id: 'en', version: 1 }));
    const container = document.createElement('section');
    const item = readerContractItem(ltr, 'sha\u0338', ['s', 'h', 'a\u0338']);
    const input = { container, item, languagePack: ltr, mode: 'guided' };
    const ranges = [];
    const createRange = document.createRange;
    let reader;
    document.body.append(container);
    try {
      document.createRange = function () {
        const range = createRange.call(this);
        ranges.push(range);
        return range;
      };
      expect(renderReader(input).error.code).toBe('REVIEW_REQUIRED');
      expect(renderReader({ ...input, unreviewedPreview: true, languagePack: arabic }).error.code)
        .toBe('INVALID_INPUT');
      expect(renderReader({
        ...input, unreviewedPreview: true, item: { ...item, exactGraphemes: ['sh', 'a\u0338'] }
      }).error.code).toBe('INVALID_TEXT');

      reader = value(renderReader({ ...input, unreviewedPreview: true }));
      const textElement = container.querySelector('.reader-text');
      const textNode = textElement.firstChild;
      expect(container.lang).toBe('en');
      expect(container.dir).toBe('ltr');
      expect(textElement.childNodes.length).toBe(1);
      expect(textNode.textContent).toBe(item.displayText);
      expect(value(ltr.match({ text: item.displayText, target: 'ʃ', mode: 'phonics', position: 'start' })))
        .toBe(true);
      expect(ltr.supportsFeature('syllables')).toBe(false);
      expect(reader.setHighlight({ start: 0, end: 1 }).ok).toBe(true);
      expect(ranges.at(-1).startOffset).toBe(0);
      expect(ranges.at(-1).endOffset).toBe(1);
      expect(reader.setHighlight({ start: 2, end: 3 }).ok).toBe(true);
      expect(ranges.at(-1).startContainer).toBe(textNode);
      expect(ranges.at(-1).startOffset).toBe(2);
      expect(ranges.at(-1).endOffset).toBe(4);
      expect(container.querySelectorAll('.reader-highlight').length > 0).toBe(true);
      expect(reader.setHighlight({ start: 0, end: 4 }).error.code).toBe('INVALID_INPUT');
      reader.destroy();
      reader = undefined;

      reader = value(renderReader({
        container, item: readerContractItem(arabic, 'بَ', ['بَ']),
        languagePack: arabic, mode: 'guided', unreviewedPreview: true
      }));
      expect(container.lang).toBe('ar');
      expect(container.dir).toBe('rtl');
      expect(reader.setHighlight({ start: 0, end: 1 }).ok).toBe(true);
      expect(ranges.at(-1).startOffset).toBe(0);
      expect(ranges.at(-1).endOffset).toBe(2);
    } finally {
      if (reader) reader.destroy();
      document.createRange = createRange;
      container.remove();
    }
  });
});

describe('Arabic reader', () => {
  it('keeps mixed Arabic text in one shaped node while highlighting grapheme ranges', () => {
    const container = document.createElement('section');
    document.body.append(container);
    try {
      const text = 'بَيْت، A';
      const content = {
        ...approvedSource(), kind: 'phrase', displayText: text,
        exactGraphemes: value(arabicPack.segmentGraphemes(text))
      };
      const reader = value(renderReader({ container, item: content, languagePack: arabicPack, mode: 'guided' }));
      const textElement = container.querySelector('.reader-text');
      const textNode = textElement.firstChild;
      const range = document.createRange();
      range.selectNodeContents(textElement);
      const before = range.getBoundingClientRect();
      expect(value(reader.setHighlight({ start: 0, end: 1 }))).toBe(undefined);
      const after = range.getBoundingClientRect();
      expect(textElement.childNodes.length).toBe(1);
      expect(textElement.firstChild).toBe(textNode);
      expect(textNode.textContent).toBe(text);
      expect(container.lang).toBe('ar');
      expect(container.dir).toBe('rtl');
      expect(after.width).toBe(before.width);
      expect(container.querySelectorAll('.reader-highlight').length > 0).toBe(true);
      container.style.fontSize = '200%';
      reader.refresh();
      expect(container.querySelectorAll('.reader-highlight').length > 0).toBe(true);
      reader.destroy();
    } finally {
      container.remove();
    }
  });

  it('prevents answer-revealing highlights before independent responses', () => {
    const container = document.createElement('section');
    document.body.append(container);
    try {
      const reader = value(renderReader({
        container, item: approvedSource(), languagePack: arabicPack, mode: 'assessment'
      }));
      expect(reader.setHighlight({ start: 0, end: 1 }).error.code).toBe('CUE_NOT_ALLOWED');
      reader.markResponded();
      expect(reader.setHighlight({ start: 0, end: 1 }).ok).toBe(true);
      expect(reader.setHighlight({ start: 1, end: 2 }).error.code).toBe('INVALID_INPUT');
      reader.destroy();
    } finally {
      container.remove();
    }
  });
});

await run();
