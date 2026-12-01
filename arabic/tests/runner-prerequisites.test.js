import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createActivityRunner } from '../src/activity/runner.js';
import { createContentCatalog } from '../src/content/catalog.js';
import { corpusPracticeAudioPrompt, createCorpusPools, PREVIEW_DATABASE_PREFIX } from '../src/content/corpus-preview.js';
import { sha256Json } from '../src/core/json.js';
import { ok } from '../src/core/result.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { deriveMastery } from '../src/mastery/mastery.js';
import { recommendActivities } from '../src/recommendation/recommendations.js';
import { createReviewSchedule } from '../src/review/review.js';
import { exportProfile, restoreProfile } from '../src/storage/backup.js';
import { createRepositories } from '../src/storage/repositories.js';
import { requestValue, runTransaction } from '../src/storage/transactions.js';
import { validateStoredRecord } from '../src/storage/validate-record.js';
import { addReviewSession, evidenceFixture } from './fixtures/evidence.js';

const originalKeyRange = globalThis.IDBKeyRange;
globalThis.IDBKeyRange = { bound: (lower, upper) => ({ lower, upper }) };
after(() => {
  if (originalKeyRange === undefined) delete globalThis.IDBKeyRange;
  else globalThis.IDBKeyRange = originalKeyRange;
});

const keyPaths = {
  profiles: ['id'], skills: ['id', 'version'], assessments: ['id', 'version'],
  rubrics: ['id', 'version'], content: ['id', 'version'], activityDefinitions: ['id', 'version'],
  sessions: ['id'], attempts: ['id'], skillStates: ['profileId', 'skillId'],
  reviewSchedules: ['profileId', 'skillId'], reviewEvents: ['id']
};
const indexPaths = {
  'sessions.profileId_skillId': ['profileId', 'skillId'],
  'attempts.profileId_skillId_respondedAt': ['profileId', 'skill.id', 'respondedAt'],
  'reviewEvents.profileId_skillId_completedAt': ['profileId', 'skillId', 'completedAt'],
  'reviewSchedules.profileId_dueAt': ['profileId', 'dueAt'],
  'skillStates.profileId': ['profileId'],
  'assessments.primarySkill.id': ['primarySkill.id']
};
const field = (record, path) => path.split('.').reduce((value, part) => value?.[part], record);
const keyOf = (record, paths) => paths.length === 1 ? field(record, paths[0]) : paths.map(path => field(record, path));

function compareKeys(left, right) {
  if (Array.isArray(left) && Array.isArray(right)) {
    for (let index = 0; index < Math.min(left.length, right.length); index++) {
      const difference = compareKeys(left[index], right[index]);
      if (difference) return difference;
    }
    return Math.sign(left.length - right.length);
  }
  if (Array.isArray(left)) return 1;
  if (Array.isArray(right)) return -1;
  return left < right ? -1 : left > right ? 1 : 0;
}

function matches(key, query) {
  if (query === undefined) return true;
  if (query && Object.hasOwn(query, 'lower')) {
    return compareKeys(key, query.lower) >= 0 && compareKeys(key, query.upper) <= 0;
  }
  return compareKeys(key, query) === 0;
}

function validIndexKey(key) {
  if (typeof key === 'string') return true;
  if (typeof key === 'number') return !Number.isNaN(key);
  if (key instanceof Date) return !Number.isNaN(key.getTime());
  if (key instanceof ArrayBuffer || ArrayBuffer.isView(key)) return true;
  return Array.isArray(key) && key.every(validIndexKey);
}

class MemoryDatabase {
  constructor(name = 'runner-test') {
    this.name = name;
    this.records = new Map(Object.keys(keyPaths).map(name => [name, new Map()]));
  }

  seed(name, ...records) {
    for (const record of records) {
      this.records.get(name).set(JSON.stringify(keyOf(record, keyPaths[name])), structuredClone(record));
    }
  }

  list(name) {
    return structuredClone([...this.records.get(name).values()]);
  }

  snapshot() {
    return structuredClone(this.records);
  }

  transaction(names, mode) {
    const staged = new Map(names.map(name => [name, structuredClone(this.records.get(name))]));
    let pending = 0;
    let state = 'active';
    const transaction = {
      error: null,
      objectStore: name => {
        const records = staged.get(name);
        assert.ok(records, `Unexpected store: ${name}`);
        const getAll = (paths, query, index = false) => request(() =>
          [...records.values()].filter(record => {
            const key = keyOf(record, paths);
            return (!index || validIndexKey(key)) && matches(key, query);
          }));
        const save = (record, add) => request(() => {
          const key = keyOf(record, keyPaths[name]);
          const serialized = JSON.stringify(key);
          if (add && records.has(serialized)) throw new DOMException('Duplicate key', 'ConstraintError');
          records.set(serialized, structuredClone(record));
          return key;
        });
        return {
          get: key => request(() => records.get(JSON.stringify(key))),
          getAll: query => getAll(keyPaths[name], query),
          index: index => {
            const paths = indexPaths[`${name}.${index}`];
            assert.ok(paths, `Unexpected index: ${name}.${index}`);
            return { getAll: query => getAll(paths, query, true) };
          },
          add: record => save(record, true),
          put: record => save(record, false)
        };
      },
      abort() {
        if (state !== 'active') throw new DOMException('Transaction finished', 'InvalidStateError');
        state = 'aborted';
        setImmediate(() => transaction.onabort());
      }
    };

    const completeWhenIdle = () => setImmediate(() => {
      if (state !== 'active' || pending) return;
      state = 'complete';
      if (mode === 'readwrite') {
        for (const [name, records] of staged) this.records.set(name, records);
      }
      transaction.oncomplete();
    });
    const request = operation => {
      const result = {};
      pending++;
      setImmediate(() => {
        if (state !== 'active') return;
        try {
          result.result = structuredClone(operation());
          result.onsuccess();
        } catch (error) {
          result.error = error;
          transaction.error = error;
          result.onerror();
          transaction.abort();
        }
        pending--;
        completeWhenIdle();
      });
      return result;
    };
    completeWhenIdle();
    return transaction;
  }
}

function locks() {
  let tail = Promise.resolve();
  return {
    request(_name, _options, operation) {
      const result = tail.then(operation);
      tail = result.catch(() => {});
      return result;
    }
  };
}

function value(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
}

const ref = record => ({ id: record.id, version: record.version });
const now = '2026-12-01T10:00:00.000Z';
const profile = {
  id: 'profile', schemaVersion: 1, createdAt: now, updatedAt: now,
  languagePackId: 'ar', languagePackVersion: 1,
  preferences: { textScale: 1, reducedMotion: false, highContrast: false, audioEnabled: true }
};

function languages() {
  const registry = createLanguageRegistry();
  value(registry.register(arabicPack));
  return registry;
}

function runnerFor(database, catalog, extra = {}) {
  let serial = 0;
  return createActivityRunner({
    database, catalog, registry: languages(), lockManager: locks(),
    clock: { now: () => now }, crypto: { randomUUID: () => `generated-${++serial}` }, ...extra
  });
}

const root = new URL('../content/', import.meta.url);
const readRecords = path => JSON.parse(readFileSync(new URL(path, root), 'utf8')).records;
let cachedCorpus;

function corpus() {
  if (!cachedCorpus) {
    const contentPaths = [
      'syllables/cvv.json', 'syllables/cvc.json', 'syllables/cvvc.json',
      'words/surface-forms.json', 'sentences/prompts.json', 'stories/stories.json', 'questions/questions.json'
    ];
    cachedCorpus = {
      skills: readRecords('curriculum/skills.json'),
      rubrics: readRecords('curriculum/rubrics.json'),
      sets: readRecords('assessments/sets.json'),
      reviews: readRecords('reviews/review-pools.json'),
      assessments: [...readRecords('assessments/blueprints.json'), ...readRecords('reviews/blueprints.json')],
      activities: readRecords('assessments/activity-definitions.json'),
      content: new Map(contentPaths.flatMap(path => readRecords(path).map(record => [record.id, record])))
    };
    cachedCorpus.pools = createCorpusPools({ sets: cachedCorpus.sets, reviewPools: cachedCorpus.reviews });
  }
  return cachedCorpus;
}

function corpusFixture(skillId) {
  const data = corpus();
  const skill = data.skills.find(record => record.id === skillId);
  const pool = data.sets.find(record => record.skillId === skillId);
  const activities = data.activities.filter(record => record.primarySkillId === skillId);
  const assessment = activities.find(record => record.mode === 'assessment');
  activities.push({ ...assessment, id: `${assessment.id}.independent-test`, mode: 'independent' });
  const references = [...pool.teachingSet, ...pool.practiceSet].flatMap(item => [item.content, item.prompt]);
  const items = [...new Set(references.map(reference => reference.id))].map(id => {
    const item = data.content.get(id);
    assert.ok(item, `Missing corpus content: ${id}`);
    return item;
  });
  const registry = languages();
  const catalog = value(createContentCatalog({
    items, languages: registry, skills: { list: () => ok(data.skills) }, unreviewedPreview: true
  }));
  const database = new MemoryDatabase(`${PREVIEW_DATABASE_PREFIX}${'a'.repeat(64)}`);
  database.seed('profiles', profile);
  database.seed('skills', skill);
  database.seed('rubrics', ...data.rubrics.filter(record => record.id === skill.masteryRuleId));
  database.seed('assessments', ...data.assessments.filter(record => record.primarySkill.id === skillId));
  database.seed('activityDefinitions', ...activities);
  database.seed('content', ...items);
  const byMode = Object.fromEntries(activities.map(activity => [activity.mode, activity]));
  return { database, catalog, skill, pool, byMode, pools: data.pools,
    runner: runnerFor(database, catalog, { corpusPools: data.pools }) };
}

function listeningAssessmentFixture() {
  const data = corpus();
  const skill = data.skills.find(record => record.id === 'ar.comp.listening');
  const blueprint = data.assessments.find(record =>
    record.primarySkill.id === skill.id && record.id === 'ar.assessment.comp.listening.check');
  const rubric = data.rubrics.find(record => record.id === blueprint.rubricId);
  const activities = data.activities.filter(record => record.primarySkillId === skill.id);
  const items = [...data.content.values()].filter(record => record.kind === 'story'
    || (record.kind === 'question' && record.skillIds.includes(skill.id)));
  const catalog = value(createContentCatalog({
    items, languages: languages(), skills: { list: () => ok(data.skills) }, unreviewedPreview: true
  }));
  const database = new MemoryDatabase(`${PREVIEW_DATABASE_PREFIX}${'b'.repeat(64)}`);
  database.seed('profiles', profile);
  database.seed('skills', skill);
  database.seed('rubrics', rubric);
  database.seed('assessments', blueprint);
  database.seed('activityDefinitions', ...activities);
  database.seed('content', ...items);
  database.seed('skillStates', ...data.skills.filter(record => record.id !== skill.id).map(record => ({
    profileId: profile.id, skillId: record.id, skillVersion: record.version, state: 'demonstrated', confidence: 'high',
    independentAttemptIds: [], sessionIds: [], reasonCodes: ['fixture-prerequisite'], engineVersion: '2',
    computedAt: '2026-01-03T00:00:00Z', demonstratedAt: '2026-01-02T00:00:00Z'
  })));
  return {
    database, catalog, skill, blueprint, pools: data.pools,
    byMode: Object.fromEntries(activities.map(activity => [activity.mode, activity])),
    runner: runnerFor(database, catalog, { corpusPools: data.pools })
  };
}

async function completeCorpusSession(runner, session, blueprint) {
  const request = { profileId: profile.id, sessionId: session.id };
  for (const selected of session.selection.items) {
    const presented = value(await runner.presentNext(request));
    assert.deepEqual(presented.current.item, selected.content);
    if (session.mode === 'model') {
      value(await runner.advanceModel({ ...request, item: selected.content }));
    } else {
      if (session.mode === 'assessment') value(await runner.recordStimulus({ ...request, item: selected.content }));
      const authored = blueprint?.items.find(item => sameTestRef(item.content, selected.content));
      const response = session.mode === 'assessment' ? authored.correctOptionIds[0] : 'acknowledged';
      value(await runner.submit({ ...request, item: selected.content, response }));
    }
  }
}

const sameTestRef = (left, right) => left.id === right.id && left.version === right.version;

function publishedFixture({ gated = false, assessments = false } = {}) {
  const fixture = evidenceFixture();
  const skill = { ...fixture.skill, assessmentBlueprintIds: assessments ? fixture.skill.assessmentBlueprintIds : [] };
  const prerequisite = { ...skill, id: 'prior-skill', assessmentBlueprintIds: [] };
  const items = fixture.blueprint.items.map(item => value(fixture.catalog.get(item.content)));
  if (gated) items[0] = { ...items[0], prerequisiteSkillIds: [prerequisite.id] };
  const catalog = value(createContentCatalog({
    items, languages: languages(), skills: { list: () => ok([skill, prerequisite]) }
  }));
  const model = { id: 'model', version: 1, primarySkillId: skill.id, mode: 'model', contentKind: 'letter', itemCount: 1 };
  const guided = { ...model, id: 'guided', mode: 'guided' };
  const assessment = {
    id: 'assessment-activity', version: 1, primarySkillId: skill.id,
    mode: 'assessment', assessment: ref(fixture.blueprint)
  };
  const database = new MemoryDatabase();
  database.seed('profiles', profile, { ...profile, id: 'other-profile' });
  database.seed('skills', skill, prerequisite);
  database.seed('rubrics', fixture.rubric);
  database.seed('assessments', fixture.blueprint);
  database.seed('activityDefinitions', model, guided, assessment);
  database.seed('content', ...items);
  return { database, fixture, catalog, model, guided, assessment, runner: runnerFor(database, catalog) };
}

const start = (runner, activity, options = {}) =>
  runner.start({ profileId: profile.id, activity: ref(activity), ...options });

test('real listening pools preserve two disjoint balanced assessment sessions before exposure', async () => {
  const { runner, byMode, blueprint, catalog, pools } = listeningAssessmentFixture();
  const first = value(await start(runner, byMode.assessment));
  assert.equal(first.selection.corpusPool.setId, 'A1');
  await completeCorpusSession(runner, first, blueprint);
  const second = value(await start(runner, byMode.assessment));
  assert.equal(second.selection.corpusPool.setId, 'A2');

  const passages = [];
  for (const session of [first, second]) {
    const items = session.selection.items;
    assert.equal(items.length, blueprint.itemCount);
    assert.equal(new Set(items.map(item => item.content.id)).size, blueprint.itemCount);
    const allowed = pools.assessment('ar.comp.listening').find(set => set.setId === session.selection.corpusPool.setId);
    assert.ok(items.every(item => [...allowed.contentIds, ...allowed.alternateContentIds].includes(item.content.id)));
    for (const requirement of blueprint.featureRequirements) {
      assert.ok(items.filter(item => item.featureTags.includes(requirement.feature)).length >= requirement.minCount);
    }
    assert.ok(items.every(item => item.stimulus === 'audio' && !Object.hasOwn(item, 'correctOptionIds')));
    const questions = items.map(item => value(catalog.get(item.content)));
    const types = new Set(questions.map(question => question.question.type));
    assert.ok(types.has('literal') && types.has('sequence'));
    passages.push(questions.map(question => value(catalog.get(question.question.source))));
  }
  const normalize = text => text?.normalize('NFC').trim();
  for (const firstSource of passages[0]) {
    for (const secondSource of passages[1]) {
      assert.notEqual(firstSource.id, secondSource.id);
      assert.notEqual(normalize(firstSource.displayText), normalize(secondSource.displayText));
      if (firstSource.pronunciationText && secondSource.pronunciationText) {
        assert.notEqual(normalize(firstSource.pronunciationText), normalize(secondSource.pronunciationText));
      }
    }
  }
});

test('real listening practice exposes passages and a second fresh assessment fails explicitly', async () => {
  const { database, runner, byMode, blueprint, catalog } = listeningAssessmentFixture();
  for (const mode of ['model', 'guided']) {
    const practice = value(await start(runner, byMode[mode]));
    await completeCorpusSession(runner, practice);
  }
  const practiced = new Set(database.list('sessions').flatMap(session =>
    session.mode === 'model' ? session.modelEvents.map(event => value(catalog.get(event.item)).question.source.id) : []));
  for (const attempt of database.list('attempts')) {
    practiced.add(value(catalog.get(attempt.item)).question.source.id);
  }
  const first = value(await start(runner, byMode.assessment));
  assert.equal(first.selection.corpusPool.setId, 'A2');
  assert.ok(first.selection.items.every(item =>
    !practiced.has(value(catalog.get(item.content)).question.source.id)));
  await completeCorpusSession(runner, first, blueprint);
  const before = database.snapshot();
  assert.equal((await start(runner, byMode.assessment)).error?.code, 'INSUFFICIENT_CONTENT');
  assert.deepEqual(database.snapshot(), before);
});

function rollbackPassageFixture({ construct, fresh = true, missing, history = 'guided' } = {}) {
  const fixture = evidenceFixture();
  const base = value(fixture.catalog.get({ id: 'item-0', version: 1 }));
  const reviewFor = version => Object.fromEntries(Object.entries(base.review).map(([dimension, decision]) =>
    [dimension, { ...decision, contentVersion: version }]));
  const story = (id, version, text) => ({
    ...structuredClone(base), id, version, kind: 'story', skillIds: [], features: [],
    displayText: text, exactGraphemes: [text], review: reviewFor(version)
  });
  const skill = { ...fixture.skill, construct };
  const rubric = { ...fixture.rubric, construct, evidence: { type: 'accuracy', itemsPerSession: 1, minimumCorrect: 1 } };
  const oldSource = story('retired-passage', 2, 'ث');
  const currentSource = story('current-passage', 1, 'ت');
  const reusedSource = story('reused-passage', 1, 'ث');
  const freshSource = story('fresh-passage', 1, 'ب');
  const prompt = story('reading-prompt', 1, 'ط');
  const question = (id, version, source) => ({
    ...structuredClone(base), id, version, kind: 'question', features: [], review: reviewFor(version),
    question: {
      type: 'literal', source: ref(source), sourceStart: 0, sourceEnd: 1,
      correctAnswerIds: ['yes'], acceptableText: [], distractorIds: ['no']
    }
  });
  const oldQuestion = question('previous-question', 2, oldSource);
  const currentQuestion = question('previous-question', 1, currentSource);
  const reusedQuestion = question('a-reused-question', 1, reusedSource);
  const freshQuestion = question('b-fresh-question', 1, freshSource);
  const entry = (item, source) => ({
    content: ref(item), prompt: ref(construct === 'listening-comprehension' ? source : prompt),
    optionIds: ['yes', 'no'], correctOptionIds: ['yes'],
    stimulus: construct === 'listening-comprehension' ? 'audio' : 'text', featureTags: []
  });
  const blueprint = {
    ...fixture.blueprint, construct, itemCount: 1, featureRequirements: [],
    allowedStimuli: [construct === 'listening-comprehension' ? 'audio' : 'text'],
    items: [entry(reusedQuestion, reusedSource), ...(fresh ? [entry(freshQuestion, freshSource)] : [])]
  };
  const activity = {
    id: 'passage-check', version: 1, primarySkillId: skill.id, mode: 'assessment', assessment: ref(blueprint)
  };
  const previousAt = '2026-11-30T10:00:00.000Z';
  const previous = {
    id: 'previous-session', profileId: profile.id, skillId: skill.id, mode: 'guided',
    activity: { id: 'previous-guided', version: 1 }, startedAt: previousAt, completedAt: previousAt,
    selection: { skill: ref(skill), items: [{
      content: ref(oldQuestion), prompt: ref(construct === 'listening-comprehension' ? oldSource : prompt)
    }] }
  };
  const attempt = {
    ...fixture.attempts[0], id: 'previous-attempt', sessionId: previous.id, activityId: previous.activity.id,
    mode: 'guided', construct, item: ref(oldQuestion), presentedAt: previousAt, respondedAt: previousAt,
    firstResponse: { value: 'acknowledged', outcome: 'unscored' }, independence: 'not-applicable'
  };
  delete attempt.assessment;
  let previousBlueprint;
  let previousActivity;
  if (['independent', 'assessment-reservation'].includes(history)) {
    const previousItem = entry(oldQuestion, oldSource);
    previousBlueprint = { ...blueprint, id: 'previous-check', items: [previousItem] };
    previousActivity = {
      id: 'previous-check-activity', version: 1, primarySkillId: skill.id,
      mode: 'assessment', assessment: ref(previousBlueprint)
    };
    const { correctOptionIds, ...savedItem } = previousItem;
    previous.mode = 'assessment';
    previous.activity = ref(previousActivity);
    previous.selection = { skill: ref(skill), assessment: ref(previousBlueprint), items: [savedItem] };
    attempt.mode = 'assessment';
    attempt.activityId = previousActivity.id;
    attempt.assessment = ref(previousBlueprint);
    attempt.firstResponse = { value: 'yes', outcome: 'correct' };
    attempt.independence = 'independent';
  }
  if (history === 'model') {
    previous.mode = 'model';
    previous.modelEvents = [{
      item: ref(oldQuestion), presentedAt: previousAt, completedAt: previousAt,
      help: { hints: 0, answerAudioReplays: 0, guidedHighlight: false }
    }];
  }
  if (history === 'current') {
    previous.current = {
      item: ref(oldQuestion), presentedAt: previousAt,
      helpBeforeFirst: { hints: 0, answerAudioReplays: 0, guidedHighlight: false }
    };
  }
  if (history === 'guided-reservation') previous.bypassPrerequisites = true;
  if (['current', 'guided-reservation', 'assessment-reservation'].includes(history)) delete previous.completedAt;
  const currentItems = [
    currentQuestion, reusedQuestion, ...(fresh ? [freshQuestion] : []),
    currentSource, reusedSource, freshSource, prompt
  ];
  const catalog = value(createContentCatalog({
    items: currentItems, languages: languages(), skills: { list: () => ok([skill]) }
  }));
  const database = new MemoryDatabase();
  database.seed('profiles', profile);
  database.seed('skills', skill);
  database.seed('rubrics', rubric);
  database.seed('assessments', blueprint);
  database.seed('activityDefinitions', activity);
  if (previousBlueprint) database.seed('assessments', previousBlueprint);
  if (previousActivity) database.seed('activityDefinitions', previousActivity);
  database.seed('sessions', previous);
  if (['guided', 'independent'].includes(history)) database.seed('attempts', attempt);
  database.seed('content', ...currentItems);
  if (missing !== 'question') database.seed('content', oldQuestion);
  if (missing !== 'source') database.seed('content', oldSource);
  return { database, catalog, activity, oldQuestion, oldSource, previous, attempt, runner: runnerFor(database, catalog) };
}

test('assessment freshness follows saved question and source revisions after rollback', async () => {
  for (const construct of ['reading-comprehension', 'listening-comprehension']) {
    const { database, activity, oldQuestion, oldSource, runner } = rollbackPassageFixture({ construct });
    const saved = database.list('content');
    assert.ok(saved.some(item => item.id === oldQuestion.id && item.version === oldQuestion.version));
    assert.ok(saved.some(item => item.id === oldSource.id && item.version === oldSource.version));
    const result = await start(runner, activity);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value.selection.items[0].content.id, 'b-fresh-question');
  }
});

test('assessment freshness fails closed when saved history or fresh passages are missing', async () => {
  for (const options of [{ fresh: false }, { missing: 'question' }, { missing: 'source' }]) {
    const { database, activity, runner } = rollbackPassageFixture({ construct: 'reading-comprehension', ...options });
    const before = database.snapshot();
    const result = await start(runner, activity);
    assert.equal(result.error?.code, 'INSUFFICIENT_CONTENT', JSON.stringify(result));
    assert.deepEqual(database.snapshot(), before);
  }
});

test('assessment freshness retains exact revisions from modeled, presented, reserved and independent items', async () => {
  for (const history of ['model', 'current', 'guided-reservation', 'assessment-reservation', 'independent']) {
    const { database, activity, previous, attempt, runner } =
      rollbackPassageFixture({ construct: 'reading-comprehension', history });
    const before = database.list('attempts');
    const result = await start(runner, activity);
    assert.equal(result.ok, true, `${history}: ${JSON.stringify(result)}`);
    assert.equal(result.value.selection.items[0].content.id, 'b-fresh-question', history);
    assert.deepEqual(database.list('attempts'), before, history);
    if (history === 'independent') {
      const saved = await runner.attempts({ profileId: profile.id, sessionId: previous.id });
      assert.equal(saved.ok, true, JSON.stringify(saved));
      assert.deepEqual(saved.value, [attempt]);
    }
  }
});

function unknownEngineState(skillId) {
  return {
    profileId: profile.id, skillId, skillVersion: 1, state: 'demonstrated', confidence: 'high',
    independentAttemptIds: ['other-attempt'], sessionIds: ['other-session'], reasonCodes: ['two-independent-sessions'],
    engineVersion: 'future-version', computedAt: '2026-01-03T00:00:00Z',
    demonstratedAt: '2026-01-02T00:00:00Z', lastEvidenceAt: '2026-01-02T00:00:00Z'
  };
}

test('repository display opt-in isolates future mastery while strict reads stay strict', async () => {
  const database = new MemoryDatabase();
  const supported = { ...unknownEngineState('supported'), engineVersion: '2' };
  const future = {
    profileId: profile.id, skillId: 'future', engineVersion: 'future-version',
    state: 'future-state', futureHistory: { evidence: ['keep-this'] }
  };
  database.seed('profiles', profile);
  database.seed('skillStates', supported, future);
  const original = database.snapshot();
  const scope = value(createRepositories({ database, registry: languages(), lockManager: locks() })
    .forProfile({ profileId: profile.id }));

  assert.equal((await scope.list({ store: 'skillStates' })).error.code, 'CORRUPT_RECORD');
  const display = value(await scope.list({ store: 'skillStates', allowUnsupportedForDisplay: true }));
  assert.deepEqual(display, [supported, {
    profileId: future.profileId, skillId: future.skillId, engineVersion: future.engineVersion
  }]);
  assert.equal((await scope.list({ store: 'sessions', allowUnsupportedForDisplay: true })).error.code,
    'INVALID_INPUT');
  assert.equal((await scope.list({ store: 'skillStates', allowUnsupportedForDisplay: 'true' })).error.code,
    'INVALID_INPUT');
  assert.deepEqual(database.snapshot(), original);

  database.seed('skillStates', { ...future, engineVersion: '1' });
  assert.equal((await scope.list({ store: 'skillStates', allowUnsupportedForDisplay: true })).error.code,
    'CORRUPT_RECORD');
});

test('repository writes and default reads reject a familiar-shaped future engine state', async () => {
  const database = new MemoryDatabase();
  const skill = { ...evidenceFixture().skill, id: 'future' };
  const future = {
    profileId: profile.id, skillId: skill.id, skillVersion: skill.version, state: 'practicing', confidence: 'low',
    independentAttemptIds: [], sessionIds: [], reasonCodes: ['practice-only'],
    engineVersion: 'future-version', computedAt: now
  };
  database.seed('profiles', profile);
  database.seed('skills', skill);
  const scope = value(createRepositories({ database, registry: languages(), lockManager: locks() })
    .forProfile({ profileId: profile.id }));
  const original = database.snapshot();
  const write = await scope.put({ store: 'skillStates', record: future, allowUnsupportedForDisplay: true });
  assert.equal(write.error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(database.snapshot(), original);

  database.seed('skillStates', future);
  const saved = database.snapshot();
  assert.equal((await scope.get({ store: 'skillStates', key: [profile.id, skill.id],
    allowUnsupportedForDisplay: true })).error?.code, 'VERSION_UNSUPPORTED');
  assert.equal((await scope.list({ store: 'skillStates' })).error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(value(await scope.list({ store: 'skillStates', allowUnsupportedForDisplay: true })), [{
    profileId: future.profileId, skillId: future.skillId, engineVersion: future.engineVersion
  }]);
  assert.deepEqual(database.snapshot(), saved);
});

test('repository does not overwrite unsupported or version-pinned mastery progress', async () => {
  const database = new MemoryDatabase();
  const skill = { ...evidenceFixture().skill, id: 'future' };
  const known = {
    profileId: profile.id, skillId: skill.id, skillVersion: skill.version, state: 'practicing', confidence: 'low',
    independentAttemptIds: [], sessionIds: [], reasonCodes: ['practice-only'], engineVersion: '1', computedAt: now
  };
  database.seed('profiles', profile);
  database.seed('skills', skill);
  database.seed('skillStates', { ...known, engineVersion: 'future-version', state: 'future-state', history: ['keep'] });
  const scope = value(createRepositories({ database, registry: languages(), lockManager: locks() })
    .forProfile({ profileId: profile.id }));
  const before = database.snapshot();
  assert.equal((await scope.put({ store: 'skillStates', record: known })).error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(database.snapshot(), before);

  database.seed('skillStates', known);
  const legacy = database.snapshot();
  assert.equal((await scope.put({ store: 'skillStates', record: { ...known, engineVersion: '2' } })).error?.code,
    'VERSION_UNSUPPORTED');
  assert.deepEqual(database.snapshot(), legacy);
  assert.equal((await scope.put({ store: 'skillStates', record: { ...known, state: 'learning' } })).ok, true);
});

test('future review schedules are display-only and cannot be replaced implicitly', async () => {
  const database = new MemoryDatabase();
  const skill = { ...evidenceFixture().skill, id: 'future' };
  const known = {
    profileId: profile.id, skillId: skill.id, skillVersion: skill.version, intervalIndex: 0,
    dueAt: '2026-12-03T10:00:00.000Z', lastSuccessfulAt: now, status: 'scheduled', ruleVersion: '1'
  };
  const future = { ...known, ruleVersion: 'future-rule', futureHistory: { keep: true } };
  database.seed('profiles', profile);
  database.seed('skills', skill);
  database.seed('reviewSchedules', future);
  const before = database.snapshot();
  const scope = value(createRepositories({ database, registry: languages(), lockManager: locks() })
    .forProfile({ profileId: profile.id }));
  assert.equal((await scope.list({ store: 'reviewSchedules' })).error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(value(await scope.list({ store: 'reviewSchedules', allowUnsupportedForDisplay: true })), [{
    profileId: profile.id, skillId: skill.id, ruleVersion: 'future-rule'
  }]);
  assert.equal((await scope.put({ store: 'reviewSchedules', record: future })).error?.code, 'VERSION_UNSUPPORTED');
  assert.equal((await scope.put({ store: 'reviewSchedules', record: known })).error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(database.snapshot(), before);

  database.seed('reviewSchedules', { ...future, status: 'future-state', intervalIndex: 'future-interval' });
  assert.deepEqual(value(await scope.list({ store: 'reviewSchedules', allowUnsupportedForDisplay: true })), [{
    profileId: profile.id, skillId: skill.id, ruleVersion: 'future-rule'
  }]);
  database.seed('reviewSchedules', { ...known, status: 'future-state' });
  assert.equal((await scope.list({ store: 'reviewSchedules', allowUnsupportedForDisplay: true })).error?.code,
    'CORRUPT_RECORD');
});

test('review-event display reads include opaque unindexed events without exposing other profiles', async () => {
  const database = new MemoryDatabase();
  const known = {
    id: 'a-known', profileId: profile.id, skillId: 'known', ruleVersion: '1',
    dueAt: now, completedAt: now, outcome: 'partial', attemptIds: [], previousIntervalIndex: 0, nextIntervalIndex: 0
  };
  const future = {
    id: 'b-future', profileId: profile.id, skillId: 'future', ruleVersion: 'future-rule',
    futureHistory: { untouched: true }
  };
  const foreign = { ...known, id: 'c-foreign', profileId: 'other-profile', ruleVersion: 'future-rule' };
  database.seed('profiles', profile, { ...profile, id: 'other-profile' });
  database.seed('reviewEvents', known, future, foreign);
  const original = database.snapshot();
  const scope = value(createRepositories({ database, registry: languages(), lockManager: locks() })
    .forProfile({ profileId: profile.id }));

  assert.equal((await scope.list({ store: 'reviewEvents' })).error?.code, 'CORRUPT_RECORD');
  const display = value(await scope.list({ store: 'reviewEvents', allowUnsupportedForDisplay: true }));
  assert.deepEqual(display, [
    known, { profileId: profile.id, skillId: future.skillId, ruleVersion: future.ruleVersion }
  ]);
  assert.equal((await scope.list({ store: 'reviewEvents' })).error?.code, 'CORRUPT_RECORD');

  const base = evidenceFixture().skill;
  const skills = ['known', 'future', 'dependent', 'safe'].map(id => ({
    ...base, id, prerequisiteSkillIds: id === 'dependent' ? ['future'] : []
  }));
  const activities = ['future', 'dependent', 'safe'].map(id => ({
    id: `${id}-guided`, version: 1, primarySkillId: id, mode: 'guided'
  }));
  const suggestions = recommendActivities({
    profileId: profile.id, now, skills, activities,
    states: [{ ...unknownEngineState('future'), engineVersion: '2' }], schedules: [], reviewEvents: display,
    sessions: [], attempts: [], dismissedActivityIds: [],
    catalog: { select: () => ok([{ prerequisiteSkillIds: [] }]) }
  });
  assert.equal(suggestions.ok, true, JSON.stringify(suggestions));
  assert.deepEqual(suggestions.value.map(entry => entry.skillId), ['safe']);
  assert.deepEqual(database.snapshot(), original);
});

test('profile-scoped event lookup does not reveal a foreign unsupported version', async () => {
  const database = new MemoryDatabase();
  const foreign = {
    id: 'foreign-event', profileId: 'other-profile', skillId: 'other', ruleVersion: 'future-rule',
    dueAt: now, completedAt: now, outcome: 'partial', attemptIds: [], previousIntervalIndex: 0, nextIntervalIndex: 0
  };
  database.seed('profiles', profile, { ...profile, id: 'other-profile' });
  database.seed('reviewEvents', foreign);
  const original = database.snapshot();
  const scope = value(createRepositories({ database, registry: languages(), lockManager: locks() })
    .forProfile({ profileId: profile.id }));
  assert.equal((await scope.get({ store: 'reviewEvents', key: foreign.id })).error?.code, 'NOT_FOUND');
  assert.deepEqual(value(await scope.list({ store: 'reviewEvents', allowUnsupportedForDisplay: true })), []);
  assert.deepEqual(database.snapshot(), original);
});

test('profile backup rejects unsupported mastery without changing stored history', async () => {
  const database = new MemoryDatabase('backup-source');
  database.records.set('pronunciationAssets', new Map());
  database.records.set('contentReleases', new Map());
  database.objectStoreNames = [...database.records.keys()];
  database.version = 1;
  const transaction = database.transaction.bind(database);
  database.transaction = (names, mode) => {
    const result = transaction(names, mode);
    result.oncomplete = () => {};
    const objectStore = result.objectStore;
    result.objectStore = name => {
      const paths = keyPaths[name] || ['id'];
      return {
        ...objectStore(name), keyPath: paths.length === 1 ? paths[0] : paths,
        autoIncrement: false, indexNames: []
      };
    };
    return result;
  };
  const skill = { ...evidenceFixture().skill, id: 'future' };
  const state = {
    profileId: profile.id, skillId: skill.id, skillVersion: skill.version, state: 'practicing', confidence: 'low',
    independentAttemptIds: [], sessionIds: [], reasonCodes: ['practice-only'], engineVersion: '1', computedAt: now
  };
  database.seed('profiles', profile);
  database.seed('skills', skill);
  database.seed('skillStates', state);
  const options = { database, profileId: profile.id, lockManager: locks(), clock: { now: () => now } };
  const valid = value(await exportProfile(options));
  const futureBackup = structuredClone(valid);
  futureBackup.stores.skillStates[0].engineVersion = 'future-version';
  const { checksum, ...payload } = futureBackup;
  futureBackup.checksum = await sha256Json(payload);
  database.seed('skillStates', { ...state, engineVersion: 'future-version' });
  const beforeExport = database.snapshot();
  assert.equal((await exportProfile(options)).error?.code, 'CORRUPT_RECORD');
  assert.deepEqual(database.snapshot(), beforeExport);

  database.seed('skillStates', state);
  const beforeRestore = database.snapshot();
  assert.equal((await restoreProfile({ database, backup: futureBackup, conflictPolicy: 'reject',
    lockManager: options.lockManager })).error?.code, 'INVALID_BACKUP');
  assert.deepEqual(database.snapshot(), beforeRestore);

  const schedule = {
    profileId: profile.id, skillId: skill.id, skillVersion: skill.version, intervalIndex: 0,
    dueAt: '2026-12-03T10:00:00.000Z', lastSuccessfulAt: now, status: 'scheduled', ruleVersion: '1'
  };
  database.seed('reviewSchedules', schedule);
  const scheduleBackup = value(await exportProfile(options));
  scheduleBackup.stores.reviewSchedules[0].ruleVersion = 'future-rule';
  const { checksum: scheduleChecksum, ...schedulePayload } = scheduleBackup;
  scheduleBackup.checksum = await sha256Json(schedulePayload);
  database.seed('reviewSchedules', { ...schedule, ruleVersion: 'future-rule' });
  const futureSchedule = database.snapshot();
  assert.equal((await exportProfile(options)).error?.code, 'CORRUPT_RECORD');
  assert.deepEqual(database.snapshot(), futureSchedule);
  database.seed('reviewSchedules', schedule);
  assert.equal((await restoreProfile({ database, backup: scheduleBackup, conflictPolicy: 'reject',
    lockManager: options.lockManager })).error?.code, 'INVALID_BACKUP');
});

test('session marker accepts only booleans and only enables bypass in practice modes', () => {
  const session = { id: 'session', profileId: profile.id, skillId: 'skill', mode: 'model', startedAt: now };
  for (const mode of ['model', 'guided']) {
    assert.doesNotThrow(() => validateStoredRecord('sessions', { ...session, mode, bypassPrerequisites: true }));
  }
  for (const mode of ['assessment', 'independent', 'review']) {
    assert.doesNotThrow(() => validateStoredRecord('sessions', { ...session, mode }));
    assert.doesNotThrow(() => validateStoredRecord('sessions', { ...session, mode, bypassPrerequisites: false }));
    assert.throws(() => validateStoredRecord('sessions', { ...session, mode, bypassPrerequisites: true }),
      { code: 'INVALID_INPUT' });
  }
  for (const bypassPrerequisites of ['true', 1, null, {}, []]) {
    assert.throws(() => validateStoredRecord('sessions', { ...session, bypassPrerequisites }),
      { code: 'INVALID_INPUT' });
  }
});

test('actual advanced corpus pools require opt-in and retain their real content and prompts', async () => {
  for (const skillId of ['ar.blend.cvv', 'ar.blend.cvc', 'ar.blend.cvvc', 'ar.decode.word.open']) {
    const { runner, pool, byMode } = corpusFixture(skillId);
    for (const mode of ['model', 'guided']) {
      assert.equal((await start(runner, byMode[mode])).error.code, 'INSUFFICIENT_CONTENT', `${skillId} ${mode}`);
      assert.equal((await start(runner, byMode[mode], { bypassPrerequisites: false })).error.code,
        'INSUFFICIENT_CONTENT', `${skillId} ${mode} false`);
      const session = value(await start(runner, byMode[mode], { bypassPrerequisites: true }));
      const expected = mode === 'model' ? pool.teachingSet : pool.practiceSet;
      assert.equal(session.mode, mode);
      assert.equal(session.bypassPrerequisites, true);
      assert.deepEqual(session.selection.items, expected.map(({ content, prompt }) => ({ content, prompt })));
      assert.deepEqual(value(await runner.resume({ profileId: profile.id, sessionId: session.id })), session);
    }
  }
});

test('real listening practice stays ungated and unscored without changing persisted selections', async () => {
  for (const mode of ['model', 'guided']) {
    const { runner, pool, pools, byMode, database } = corpusFixture('ar.comp.listening');
    const session = value(await start(runner, byMode[mode], { bypassPrerequisites: true }));
    const entries = mode === 'model' ? pool.teachingSet : pool.practiceSet;
    const selection = structuredClone(session.selection);
    assert.deepEqual(selection.items, entries.map(({ content, prompt }) => ({ content, prompt })));
    const request = { profileId: profile.id, sessionId: session.id };
    const first = value(await runner.presentNext(request));
    const firstItem = first.selection.items.find(item => item.content.id === first.current.item.id);
    const beforeLookup = database.snapshot();
    assert.deepEqual(corpusPracticeAudioPrompt(pools, first, firstItem), firstItem.prompt);
    assert.deepEqual(database.snapshot(), beforeLookup);
    if (mode === 'model') {
      value(await runner.advanceModel({ ...request, item: first.current.item }));
    } else {
      const result = value(await runner.submit({ ...request, item: first.current.item, response: 'acknowledged' }));
      assert.equal(result.attempt.firstResponse.outcome, 'unscored');
      assert.equal(result.attempt.independence, 'not-applicable');
    }

    const second = value(await runner.presentNext(request));
    const secondItem = second.selection.items.find(item => item.content.id === second.current.item.id);
    const beforeAudio = database.snapshot();
    assert.deepEqual(corpusPracticeAudioPrompt(pools, second, secondItem), secondItem.prompt);
    assert.equal((await runner.recordStimulus({ ...request, item: second.current.item })).error.code, 'CUE_FORBIDDEN');
    assert.deepEqual(database.snapshot(), beforeAudio);
    assert.equal(second.current.requiredStimulus, undefined);
    assert.deepEqual(second.selection, selection);
    assert.deepEqual(value(await runner.resume(request)), second);
    assert.equal(database.list('attempts').every(attempt => attempt.firstResponse.outcome === 'unscored'), true);
  }
});

test('corpus prompt prerequisites are bypassed only after checking real references and authorization', async () => {
  const { database, catalog, pool, byMode, pools } = corpusFixture('ar.blend.cvv');
  const promptId = pool.teachingSet[0].prompt.id;
  const withPromptPrerequisite = {
    ...catalog,
    get(reference) {
      const result = catalog.get(reference);
      if (!result.ok) return result;
      return ok({ ...result.value, prerequisiteSkillIds: reference.id === promptId ? ['ar.blend.cv'] : [] });
    }
  };
  const runner = runnerFor(database, withPromptPrerequisite, { corpusPools: pools });
  assert.equal((await start(runner, byMode.model)).error.code, 'INSUFFICIENT_CONTENT');
  const session = value(await start(runner, byMode.model, { bypassPrerequisites: true }));
  assert.deepEqual(session.selection.items, pool.teachingSet.map(({ content, prompt }) => ({ content, prompt })));
  const unavailablePrompt = {
    ...catalog,
    get(reference) {
      return reference.id === promptId
        ? { ok: false, error: { code: 'REVIEW_REQUIRED', message: 'Prompt no longer approved' } }
        : catalog.get(reference);
    }
  };
  const reopened = runnerFor(database, unavailablePrompt, { corpusPools: pools });
  assert.equal((await reopened.resume({ profileId: profile.id, sessionId: session.id })).error.code, 'REVIEW_REQUIRED');

  for (const failure of ['missing', 'incompatible']) {
    const fixture = corpusFixture('ar.blend.cvv');
    const prompt = fixture.pool.teachingSet[0].prompt.id;
    const broken = {
      ...fixture.catalog,
      get(reference) {
        const result = fixture.catalog.get(reference);
        if (reference.id !== prompt || !result.ok) return result;
        return failure === 'missing' ? { ok: false, error: { code: 'NOT_FOUND', message: 'Missing prompt' } }
          : ok({ ...result.value, languagePackId: 'other' });
      }
    };
    const guarded = runnerFor(fixture.database, broken, { corpusPools: fixture.pools });
    assert.equal((await start(guarded, fixture.byMode.model, { bypassPrerequisites: true })).error.code,
      failure === 'missing' ? 'NOT_FOUND' : 'INVALID_INPUT');
    assert.equal(fixture.database.list('sessions').length, 0);
  }
});

test('bypass preserves published approval, corpus isolation and unique selections', async () => {
  const published = publishedFixture();
  const item = value(published.fixture.catalog.get({ id: 'item-0', version: 1 }));
  item.review.spelling.status = 'pending';
  const catalog = value(createContentCatalog({
    items: [item], languages: languages(), skills: { list: () => ok([published.fixture.skill]) }
  }));
  const runner = runnerFor(published.database, catalog);
  assert.equal((await start(runner, published.model, { bypassPrerequisites: true })).error.code, 'INSUFFICIENT_CONTENT');
  assert.equal(published.database.list('sessions').length, 0);

  const preview = corpusFixture('ar.blend.cvv');
  assert.throws(() => runnerFor(new MemoryDatabase(), preview.catalog, { corpusPools: preview.pools }),
    { code: 'INVALID_INPUT' });
  const duplicatePools = {
    ...preview.pools,
    practice(skillId, mode) {
      const entries = preview.pools.practice(skillId, mode);
      return [...entries, entries[0]];
    }
  };
  const duplicateRunner = runnerFor(preview.database, preview.catalog, { corpusPools: duplicatePools });
  assert.equal((await start(duplicateRunner, preview.byMode.model, { bypassPrerequisites: true })).error.code,
    'CORRUPT_RECORD');
  assert.equal(preview.database.list('sessions').length, 0);
});

test('invalid flags and bypass in assessment, independent or review never change progress', async () => {
  const { database, runner, byMode } = corpusFixture('ar.blend.cvv');
  const before = database.snapshot();
  for (const bypassPrerequisites of ['true', 1, null, {}, []]) {
    assert.equal((await start(runner, byMode.model, { bypassPrerequisites })).error.code, 'INVALID_INPUT');
  }
  for (const mode of ['assessment', 'independent', 'review']) {
    assert.equal((await start(runner, byMode[mode], { bypassPrerequisites: true })).error.code, 'INVALID_INPUT', mode);
    assert.equal((await start(runner, byMode[mode], { bypassPrerequisites: false })).error.code,
      mode === 'review' ? 'INSUFFICIENT_EVIDENCE' : 'PREREQUISITE_UNMET', mode);
  }
  assert.deepEqual(database.snapshot(), before);
});

test('ordinary and exploratory sessions coexist and resume by their own marker in either start order', async () => {
  for (const bypassFirst of [false, true]) {
    const { database, runner, model } = publishedFixture({ gated: true });
    const first = value(await start(runner, model, { bypassPrerequisites: bypassFirst }));
    const second = value(await start(runner, model, { bypassPrerequisites: !bypassFirst }));
    const ordinary = bypassFirst ? second : first;
    const exploratory = bypassFirst ? first : second;
    assert.notEqual(ordinary.id, exploratory.id);
    assert.equal(ordinary.bypassPrerequisites, undefined);
    assert.equal(exploratory.bypassPrerequisites, true);
    assert.equal(ordinary.selection.items[0].content.id, 'item-1');
    assert.equal(exploratory.selection.items[0].content.id, 'item-0');
    const [normalAgain, freeAgain, freeConcurrently] = await Promise.all([
      start(runner, model), start(runner, model, { bypassPrerequisites: true }),
      start(runner, model, { bypassPrerequisites: true })
    ]);
    assert.equal(value(normalAgain).id, ordinary.id);
    assert.equal(value(freeAgain).id, exploratory.id);
    assert.equal(value(freeConcurrently).id, exploratory.id);
    for (const session of [ordinary, exploratory]) {
      const input = { profileId: profile.id, sessionId: session.id };
      const shown = value(await runner.presentNext(input));
      assert.deepEqual(value(await runner.resume(input)), shown);
      const completed = value(await runner.advanceModel({ ...input, item: shown.current.item }));
      assert.equal(completed.session.bypassPrerequisites, session.bypassPrerequisites);
      assert.equal(completed.state.independentAttemptIds.length, 0);
    }
    assert.equal(database.list('sessions').length, 2);
    assert.equal(database.list('attempts').length, 0);
    assert.equal(database.list('reviewSchedules').length, 0);
    assert.equal((await runner.resume({ profileId: 'other-profile', sessionId: exploratory.id })).error.code, 'NOT_FOUND');
  }
});

test('concurrent starts create at most one ordinary and one exploratory session', async () => {
  const { database, runner, guided } = publishedFixture({ gated: true });
  const results = await Promise.all([
    start(runner, guided), start(runner, guided, { bypassPrerequisites: true }),
    start(runner, guided, { bypassPrerequisites: true }), start(runner, guided, { bypassPrerequisites: false })
  ]);
  const [ordinary, exploratory, secondExploratory, secondOrdinary] = results.map(value);
  assert.equal(ordinary.id, secondOrdinary.id);
  assert.equal(exploratory.id, secondExploratory.id);
  assert.notEqual(ordinary.id, exploratory.id);
  assert.equal(database.list('sessions').length, 2);
});

test('guided exploration remains unscored and cannot forge mastery or review scheduling', async () => {
  const { database, runner, guided } = publishedFixture({ gated: true });
  const session = value(await start(runner, guided, { bypassPrerequisites: true }));
  const input = { profileId: profile.id, sessionId: session.id };
  const shown = value(await runner.presentNext(input));
  value(await runner.recordHelp({ ...input, item: shown.current.item, kind: 'hint' }));
  const completed = value(await runner.submit({ ...input, item: shown.current.item, response: 'acknowledged' }));
  assert.deepEqual(completed.attempt.firstResponse, { value: 'acknowledged', outcome: 'unscored' });
  assert.equal(completed.attempt.independence, 'not-applicable');
  assert.equal(completed.attempt.helpBeforeFirst.hints, 1);
  assert.equal(completed.session.bypassPrerequisites, true);
  assert.equal(completed.state.state, 'practicing');
  assert.deepEqual(completed.state.independentAttemptIds, []);
  assert.equal(database.list('reviewSchedules').length, 0);
  assert.equal(database.list('reviewEvents').length, 0);
  assert.equal(value(await runner.resume(input)).bypassPrerequisites, true);
});

test('real corpus exploration completes without scoring, mastery or assessment bypass', async () => {
  const { database, runner, byMode } = corpusFixture('ar.blend.cvv');
  for (const mode of ['model', 'guided']) {
    const session = value(await start(runner, byMode[mode], { bypassPrerequisites: true }));
    const request = { profileId: profile.id, sessionId: session.id };
    for (const selected of session.selection.items) {
      const shown = value(await runner.presentNext(request));
      assert.deepEqual(shown.current.item, selected.content);
      const result = mode === 'model'
        ? value(await runner.advanceModel({ ...request, item: shown.current.item }))
        : value(await runner.submit({ ...request, item: shown.current.item, response: 'acknowledged' }));
      assert.deepEqual(result.state.independentAttemptIds, []);
      if (mode === 'guided') {
        assert.equal(result.attempt.firstResponse.outcome, 'unscored');
        assert.equal(result.attempt.independence, 'not-applicable');
      }
    }
    const completed = value(await runner.resume(request));
    assert.ok(completed.completedAt);
    assert.equal(completed.bypassPrerequisites, true);
  }
  assert.equal(database.list('attempts').every(attempt => attempt.mode === 'guided'), true);
  assert.equal(database.list('skillStates')[0].state, 'practicing');
  assert.deepEqual(database.list('reviewSchedules'), []);
  assert.deepEqual(database.list('reviewEvents'), []);
  assert.equal((await start(runner, byMode.assessment)).error.code, 'PREREQUISITE_UNMET');
});

test('resume rejects corrupt bypass markers and sessions with a false activity mode', async () => {
  for (const edit of [
    session => { session.bypassPrerequisites = 'true'; },
    session => { session.mode = 'assessment'; },
    session => { session.mode = 'guided'; }
  ]) {
    const { database, runner, model } = publishedFixture({ gated: true });
    const session = value(await start(runner, model, { bypassPrerequisites: true }));
    const changed = structuredClone(session);
    edit(changed);
    database.seed('sessions', changed);
    assert.equal((await runner.resume({ profileId: profile.id, sessionId: session.id })).error.code, 'CORRUPT_RECORD');
    assert.equal((await start(runner, model, { bypassPrerequisites: true })).error.code, 'CORRUPT_RECORD');
  }
});

test('bypass cannot replace an active scored session or alter existing evidence', async () => {
  const { database, runner, assessment } = publishedFixture({ assessments: true });
  const session = value(await start(runner, assessment));
  const input = { profileId: profile.id, sessionId: session.id };
  const shown = value(await runner.presentNext(input));
  value(await runner.submit({ ...input, item: shown.current.item, response: 'yes' }));
  const before = database.snapshot();
  assert.equal((await start(runner, assessment, { bypassPrerequisites: true })).error.code, 'INVALID_INPUT');
  assert.deepEqual(database.snapshot(), before);
  assert.equal(value(await start(runner, assessment)).id, session.id);
});

test('exploration leaves established mastery evidence and its review schedule unchanged', async () => {
  const { database, fixture, runner, guided } = publishedFixture({ assessments: true });
  const input = { ...fixture, now };
  const demonstrated = value(deriveMastery(input));
  assert.equal(demonstrated.state, 'demonstrated');
  const schedule = value(createReviewSchedule({ ...input, state: demonstrated }));
  const scheduledState = value(deriveMastery({ ...input, state: demonstrated, reviewSchedule: schedule }));
  database.seed('sessions', ...fixture.sessions);
  database.seed('attempts', ...fixture.attempts);
  database.seed('skillStates', scheduledState);
  database.seed('reviewSchedules', schedule);
  const beforeAttempts = database.list('attempts');

  const session = value(await start(runner, guided, { bypassPrerequisites: true }));
  const request = { profileId: profile.id, sessionId: session.id };
  const shown = value(await runner.presentNext(request));
  const completed = value(await runner.submit({ ...request, item: shown.current.item, response: 'acknowledged' }));
  assert.equal(completed.state.state, scheduledState.state);
  assert.deepEqual(completed.state.independentAttemptIds, scheduledState.independentAttemptIds);
  assert.deepEqual(completed.state.sessionIds, scheduledState.sessionIds);
  assert.deepEqual(database.list('reviewSchedules'), [schedule]);
  assert.deepEqual(database.list('reviewEvents'), []);
  assert.deepEqual(database.list('attempts').filter(attempt => attempt.mode === 'assessment'), beforeAttempts);
});

test('exploration and an active assessment reserve distinct items in either start order', async () => {
  for (const explorationFirst of [false, true]) {
    const { database, catalog, model, assessment } = publishedFixture({ assessments: true });
    database.seed('activityDefinitions', { ...model, itemCount: 10 });
    const runner = runnerFor(database, catalog);
    const modelActivity = { ...model, itemCount: 10 };
    let exploration;
    let scored;
    if (explorationFirst) {
      exploration = value(await start(runner, modelActivity, { bypassPrerequisites: true }));
      scored = value(await start(runner, assessment));
    } else {
      scored = value(await start(runner, assessment));
      exploration = value(await start(runner, modelActivity, { bypassPrerequisites: true }));
    }
    const reserved = new Set(exploration.selection.items.map(item => item.content.id));
    assert.equal(scored.selection.items.some(item => reserved.has(item.content.id)), false);
  }
});

async function answerAll(runner, session, response) {
  const request = { profileId: profile.id, sessionId: session.id };
  let completed;
  for (const _ of session.selection.items) {
    const shown = value(await runner.presentNext(request));
    completed = value(await runner.submit({ ...request, item: shown.current.item, response }));
  }
  return completed;
}

test('exploration mode starts checks despite unmet skill, blueprint and item prerequisites and keeps evidence', async () => {
  const { database, fixture, catalog, assessment } = publishedFixture({ gated: true, assessments: true });
  database.seed('skills', { ...fixture.skill, prerequisiteSkillIds: ['prior-skill'] });
  database.seed('assessments', { ...fixture.blueprint, prerequisiteSkillIds: ['prior-skill'] });
  const before = database.snapshot();
  for (const options of [{}, { explorationMode: false }]) {
    assert.equal((await start(runnerFor(database, catalog, options), assessment)).error?.code, 'PREREQUISITE_UNMET');
  }
  assert.deepEqual(database.snapshot(), before);

  const runner = runnerFor(database, catalog, { explorationMode: true });
  const session = value(await start(runner, assessment));
  assert.equal(session.selection.items.length, 10);
  assert.ok(session.selection.items.some(item => item.content.id === 'item-0'));
  assert.equal(session.bypassPrerequisites, undefined);
  const completed = await answerAll(runner, session, 'yes');
  assert.equal(completed.state.state, 'learning');
  assert.deepEqual(completed.state.sessionIds, [session.id]);
  assert.equal(completed.state.independentAttemptIds.length, 10);
  const next = value(await start(runner, assessment));
  assert.equal(next.selection.items.some(item =>
    session.selection.items.some(used => sameTestRef(used.content, item.content))), false);
});

test('exploration mode starts a due review despite unmet prerequisites and still schedules it', async () => {
  const { database, fixture, catalog } = publishedFixture({ assessments: true });
  const input = { ...fixture, now };
  const demonstrated = value(deriveMastery(input));
  const schedule = value(createReviewSchedule({ ...input, state: demonstrated }));
  const scheduledState = value(deriveMastery({ ...input, state: demonstrated, reviewSchedule: schedule }));
  const review = {
    id: 'review-activity', version: 1, primarySkillId: fixture.skill.id, mode: 'review', assessment: ref(fixture.blueprint)
  };
  database.seed('skills', { ...fixture.skill, prerequisiteSkillIds: ['prior-skill'] });
  database.seed('activityDefinitions', review);
  database.seed('sessions', ...fixture.sessions);
  database.seed('attempts', ...fixture.attempts);
  database.seed('skillStates', scheduledState);
  database.seed('reviewSchedules', schedule);
  const before = database.snapshot();
  assert.equal((await start(runnerFor(database, catalog), review)).error?.code, 'PREREQUISITE_UNMET');
  assert.deepEqual(database.snapshot(), before);

  const runner = runnerFor(database, catalog, { explorationMode: true });
  const session = value(await start(runner, review));
  const used = new Set(fixture.attempts.map(attempt => attempt.item.id));
  assert.equal(session.selection.items.some(item => used.has(item.content.id)), false);
  await answerAll(runner, session, 'yes');
  const events = database.list('reviewEvents');
  assert.equal(events.length, 1);
  assert.equal(events[0].sessionId, session.id);
  assert.equal(events[0].outcome, 'success');
  assert.equal(database.list('reviewSchedules')[0].intervalIndex, 1);
});

test('exploration mode validates its flag and keeps unsupported prerequisite versions explicit', async () => {
  const { database, fixture, catalog, assessment } = publishedFixture({ assessments: true });
  for (const explorationMode of ['true', 1, null]) {
    assert.throws(() => runnerFor(database, catalog, { explorationMode }), { code: 'INVALID_INPUT' });
  }
  database.seed('skills', { ...fixture.skill, prerequisiteSkillIds: ['prior-skill'] });
  database.seed('skillStates', { ...unknownEngineState('prior-skill'), state: 'future-state' });
  const before = database.snapshot();
  const runner = runnerFor(database, catalog, { explorationMode: true });
  assert.equal((await start(runner, assessment)).error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(database.snapshot(), before);
});

test('new practice-only states use the current engine while existing states stay pinned', async () => {
  for (const assessments of [false, true]) {
    for (const mode of ['model', 'guided']) {
      for (const previousVersion of [undefined, '1', '2']) {
        const { database, runner, model, guided } = publishedFixture({ assessments });
        if (previousVersion) {
          database.seed('skillStates', {
            profileId: profile.id, skillId: 'skill', skillVersion: 1, state: 'not-introduced', confidence: 'low',
            independentAttemptIds: [], sessionIds: [], reasonCodes: ['not-introduced'],
            engineVersion: previousVersion, computedAt: '2026-01-02T00:00:00Z'
          });
        }
        const session = value(await start(runner, mode === 'model' ? model : guided));
        const request = { profileId: profile.id, sessionId: session.id };
        const shown = value(await runner.presentNext(request));
        const completed = mode === 'model'
          ? value(await runner.advanceModel({ ...request, item: shown.current.item }))
          : value(await runner.submit({ ...request, item: shown.current.item, response: 'acknowledged' }));
        assert.equal(completed.state.engineVersion, previousVersion || '2');
        assert.equal(database.list('skillStates')[0].engineVersion, previousVersion || '2');
      }
    }
  }
});

test('runner refuses an unknown saved mastery engine without changing records', async () => {
  for (const state of ['demonstrated', 'future-state']) {
    const { database, runner, model } = publishedFixture();
    database.seed('skillStates', { ...unknownEngineState('skill'), state });
    const before = database.snapshot();
    const result = await start(runner, model);
    assert.equal(result.error?.code, 'VERSION_UNSUPPORTED');
    assert.deepEqual(database.snapshot(), before);
  }
});

test('active sessions reject an unknown engine for their own skill without writing', async () => {
  for (const mode of ['model', 'guided']) {
    const { database, runner, model, guided } = publishedFixture();
    const session = value(await start(runner, mode === 'model' ? model : guided));
    const request = { profileId: profile.id, sessionId: session.id };
    const shown = value(await runner.presentNext(request));
    database.seed('skillStates', unknownEngineState('skill'));
    const before = database.snapshot();
    assert.equal((await runner.resume(request)).error?.code, 'VERSION_UNSUPPORTED');
    assert.equal((await runner.presentNext(request)).error?.code, 'VERSION_UNSUPPORTED');
    const completed = mode === 'model'
      ? await runner.advanceModel({ ...request, item: shown.current.item })
      : await runner.submit({ ...request, item: shown.current.item, response: 'acknowledged' });
    assert.equal(completed.error?.code, 'VERSION_UNSUPPORTED');
    assert.deepEqual(database.snapshot(), before);
  }
});

test('unrelated unknown engine history does not block or change free practice', async () => {
  for (const gated of [false, true]) {
    const { database, fixture, runner, model, guided } = publishedFixture({ gated });
    const state = {
      ...unknownEngineState('prior-skill'),
      computedAt: gated ? '2027-01-03T00:00:00Z' : '2026-01-03T00:00:00Z',
      state: gated ? 'future-state' : 'demonstrated'
    };
    const otherSession = {
      ...fixture.sessions[0], id: 'other-session', skillId: 'prior-skill',
      selection: { ...fixture.sessions[0].selection, skill: { id: 'prior-skill', version: 1 } }
    };
    const otherAttempt = {
      ...fixture.attempts[0], id: 'other-attempt', sessionId: otherSession.id,
      skill: { id: 'prior-skill', version: 1 }
    };
    const schedule = {
      profileId: profile.id, skillId: 'prior-skill', skillVersion: 1, intervalIndex: 0,
      dueAt: '2026-01-03T00:00:00Z', lastSuccessfulAt: state.demonstratedAt,
      status: 'scheduled', ruleVersion: 'future-rule'
    };
    const event = {
      id: 'review:other-session', profileId: profile.id, skillId: 'prior-skill', sessionId: otherSession.id,
      dueAt: schedule.dueAt, completedAt: schedule.dueAt, outcome: 'partial',
      attemptIds: [otherAttempt.id], previousIntervalIndex: 0, nextIntervalIndex: 0, ruleVersion: 'future-rule'
    };
    database.seed('skillStates', state);
    database.seed('sessions', otherSession);
    database.seed('attempts', otherAttempt);
    database.seed('reviewSchedules', schedule);
    database.seed('reviewEvents', event);

    for (const activity of [model, guided]) {
      const session = value(await start(runner, activity, { bypassPrerequisites: true }));
      const request = { profileId: profile.id, sessionId: session.id };
      assert.equal(value(await runner.resume(request)).id, session.id);
      const shown = value(await runner.presentNext(request));
      const finished = activity.mode === 'model'
        ? value(await runner.advanceModel({ ...request, item: shown.current.item }))
        : value(await runner.submit({ ...request, item: shown.current.item, response: 'acknowledged' }));
      assert.equal(finished.state.engineVersion, '2');
    }

    assert.deepEqual(database.list('skillStates').find(record => record.skillId === 'prior-skill'), state);
    assert.deepEqual(database.list('sessions').find(record => record.id === otherSession.id), otherSession);
    assert.deepEqual(database.list('attempts').find(record => record.id === otherAttempt.id), otherAttempt);
    assert.deepEqual(database.list('reviewSchedules'), [schedule]);
    assert.deepEqual(database.list('reviewEvents'), [event]);
  }
});

test('unknown content prerequisites are not trusted and fail explicitly when needed', async () => {
  const alternative = publishedFixture({ gated: true });
  alternative.database.seed('skillStates', unknownEngineState('prior-skill'));
  const normal = value(await start(alternative.runner, alternative.model));
  assert.equal(normal.selection.items[0].content.id, 'item-1');
  const exploratory = value(await start(alternative.runner, alternative.model, { bypassPrerequisites: true }));
  assert.equal(exploratory.selection.items[0].content.id, 'item-0');
  assert.deepEqual(alternative.database.list('skillStates'), [unknownEngineState('prior-skill')]);

  const required = publishedFixture({ gated: true });
  const allItems = { ...required.model, itemCount: 80 };
  required.database.seed('activityDefinitions', allItems);
  required.database.seed('skillStates', unknownEngineState('prior-skill'));
  const before = required.database.snapshot();
  assert.equal((await start(required.runner, allItems)).error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(required.database.snapshot(), before);
});

test('future review rules do not unlock prerequisites or change their saved evidence', async () => {
  const savedState = { ...unknownEngineState('prior-skill'), engineVersion: '2' };
  const savedSchedule = {
    profileId: profile.id, skillId: 'prior-skill', skillVersion: 1, intervalIndex: 0,
    dueAt: '2026-01-03T00:00:00Z', lastSuccessfulAt: savedState.demonstratedAt,
    status: 'scheduled', ruleVersion: 'future-rule', futureHistory: { keep: true }
  };
  const required = publishedFixture({ assessments: true });
  required.database.seed('skills', { ...required.fixture.skill, prerequisiteSkillIds: ['prior-skill'] });
  required.database.seed('skillStates', savedState);
  required.database.seed('reviewSchedules', savedSchedule);
  const before = required.database.snapshot();
  assert.equal((await start(required.runner, required.assessment)).error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(required.database.snapshot(), before);

  const alternative = publishedFixture({ gated: true });
  alternative.database.seed('skillStates', savedState);
  alternative.database.seed('reviewSchedules', savedSchedule);
  const normal = value(await start(alternative.runner, alternative.model));
  assert.equal(normal.selection.items[0].content.id, 'item-1');
  const exploratory = value(await start(alternative.runner, alternative.model, { bypassPrerequisites: true }));
  assert.equal(exploratory.selection.items[0].content.id, 'item-0');
  assert.deepEqual(alternative.database.list('skillStates'), [savedState]);
  assert.deepEqual(alternative.database.list('reviewSchedules'), [savedSchedule]);
});

test('future review rules on the target skill fail closed without blocking unrelated activities', async () => {
  for (const related of [true, false]) {
    const { database, runner, model } = publishedFixture();
    const skillId = related ? 'skill' : 'prior-skill';
    const savedState = { ...unknownEngineState(skillId), engineVersion: '2' };
    const savedSchedule = {
      profileId: profile.id, skillId, skillVersion: 1, intervalIndex: 0,
      dueAt: '2026-01-03T00:00:00Z', lastSuccessfulAt: savedState.demonstratedAt,
      status: 'scheduled', ruleVersion: 'future-rule', futureHistory: { keep: true }
    };
    database.seed('skillStates', savedState);
    database.seed('reviewSchedules', savedSchedule);
    const before = database.snapshot();
    const result = await start(runner, model);
    if (related) {
      assert.equal(result.error?.code, 'VERSION_UNSUPPORTED');
      assert.deepEqual(database.snapshot(), before);
    } else {
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.deepEqual(database.list('skillStates'), [savedState]);
      assert.deepEqual(database.list('reviewSchedules'), [savedSchedule]);
    }
  }
});

test('future review events cannot unlock the target skill or a prerequisite', async () => {
  for (const related of ['target', 'prerequisite']) {
    const { database, fixture, runner, model, assessment } = publishedFixture({ assessments: true });
    const skillId = related === 'target' ? 'skill' : 'prior-skill';
    const savedState = { ...unknownEngineState(skillId), engineVersion: '2' };
    const schedule = {
      profileId: profile.id, skillId, skillVersion: 1, intervalIndex: 0,
      dueAt: '2026-01-03T00:00:00Z', lastSuccessfulAt: savedState.demonstratedAt,
      status: 'scheduled', ruleVersion: '1'
    };
    const event = {
      id: 'future-review-event', profileId: profile.id, skillId, sessionId: 'earlier-review',
      dueAt: schedule.dueAt, completedAt: '2026-01-04T00:00:00Z', outcome: 'partial',
      attemptIds: [], previousIntervalIndex: 0, nextIntervalIndex: 0, ruleVersion: 'future-rule'
    };
    if (related === 'prerequisite') {
      database.seed('skills', { ...fixture.skill, prerequisiteSkillIds: [skillId] });
    }
    database.seed('skillStates', savedState);
    database.seed('reviewSchedules', schedule);
    database.seed('reviewEvents', event);
    const before = database.snapshot();
    const result = await start(runner, related === 'target' ? model : assessment);
    assert.equal(result.error?.code, 'VERSION_UNSUPPORTED', related);
    assert.deepEqual(database.snapshot(), before);
  }
});

test('opaque future review events omitted from the time index still block their skill', async () => {
  for (const related of ['target', 'prerequisite']) {
    for (const completedAt of [undefined, { futureClock: true }]) {
      const { database, fixture, runner, model, assessment } = publishedFixture({ assessments: true });
      const skillId = related === 'target' ? 'skill' : 'prior-skill';
      const state = { ...unknownEngineState(skillId), engineVersion: '2' };
      const event = {
        id: 'opaque-future-event', profileId: profile.id, skillId, ruleVersion: 'future-rule', futureData: { keep: true }
      };
      if (completedAt !== undefined) event.completedAt = completedAt;
      if (related === 'prerequisite') {
        database.seed('skills', { ...fixture.skill, prerequisiteSkillIds: [skillId] });
      }
      database.seed('skillStates', state);
      database.seed('reviewEvents', event);
      const indexed = await runTransaction(database, ['reviewEvents'], 'readonly', transaction => requestValue(
        transaction.objectStore('reviewEvents').index('profileId_skillId_completedAt').getAll(
          IDBKeyRange.bound([profile.id, skillId], [profile.id, skillId, []]))
      ));
      assert.deepEqual(indexed, []);
      const before = database.snapshot();
      const result = await start(runner, related === 'target' ? model : assessment);
      assert.equal(result.error?.code, 'VERSION_UNSUPPORTED', `${related}: ${JSON.stringify(event)}`);
      assert.deepEqual(database.snapshot(), before);
    }
  }
});

test('review events with no attributable skill block new activities without changing evidence', async () => {
  for (const [skillId, ruleVersion] of [[undefined, 'future-rule'], ['', '1'], [{ future: true }, 'future-rule']]) {
    const { database, fixture, runner, model, assessment } = publishedFixture({ assessments: true });
    database.seed('skills', { ...fixture.skill, prerequisiteSkillIds: ['prior-skill'] });
    database.seed('skillStates', { ...unknownEngineState('prior-skill'), engineVersion: '2' });
    const event = {
      id: 'unattributable-review', profileId: profile.id, sessionId: 'earlier-review',
      completedAt: now, dueAt: now, outcome: 'partial', attemptIds: [], previousIntervalIndex: 0,
      nextIntervalIndex: 0, ruleVersion
    };
    if (skillId !== undefined) event.skillId = skillId;
    database.seed('reviewEvents', event);
    const before = database.snapshot();

    for (const activity of [model, assessment]) {
      assert.equal((await start(runner, activity)).error?.code, 'CORRUPT_RECORD');
      assert.deepEqual(database.snapshot(), before);
    }
  }
});

test('unattributable review events block active sessions before progress changes', async () => {
  const { database, runner, model, guided } = publishedFixture();
  const modeled = value(await start(runner, model));
  const practiced = value(await start(runner, guided));
  const modelRequest = { profileId: profile.id, sessionId: modeled.id };
  const guidedRequest = { profileId: profile.id, sessionId: practiced.id };
  const modelItem = value(await runner.presentNext(modelRequest)).current.item;
  const guidedItem = value(await runner.presentNext(guidedRequest)).current.item;
  database.seed('reviewEvents', {
    id: 'unattributable-review', profileId: profile.id, ruleVersion: 'future-rule', futureData: { keep: true }
  });
  const before = database.snapshot();

  const results = [
    () => runner.resume(modelRequest),
    () => runner.presentNext(modelRequest),
    () => runner.advanceModel({ ...modelRequest, item: modelItem }),
    () => runner.submit({ ...guidedRequest, item: guidedItem, response: 'acknowledged' })
  ];
  for (const action of results) {
    assert.equal((await action()).error?.code, 'CORRUPT_RECORD');
    assert.deepEqual(database.snapshot(), before);
  }
});

test('unattributable review events of another profile do not block progress', async () => {
  const { database, runner, model } = publishedFixture();
  const foreign = {
    id: 'foreign-unattributable-review', profileId: 'other-profile',
    ruleVersion: 'future-rule', futureData: { keep: true }
  };
  database.seed('reviewEvents', foreign);
  const session = value(await start(runner, model));
  const request = { profileId: profile.id, sessionId: session.id };
  const item = value(await runner.presentNext(request)).current.item;
  assert.equal((await runner.advanceModel({ ...request, item })).ok, true);
  assert.deepEqual(database.list('reviewEvents'), [foreign]);
});

test('an unrelated future review event remains untouched and does not block practice', async () => {
  const { database, runner, model } = publishedFixture();
  const state = { ...unknownEngineState('prior-skill'), engineVersion: '2' };
  const event = {
    id: 'future-review-event', profileId: profile.id, skillId: 'prior-skill', sessionId: 'earlier-review',
    dueAt: '2026-01-03T00:00:00Z', completedAt: '2026-01-04T00:00:00Z', outcome: 'partial',
    attemptIds: [], previousIntervalIndex: 0, nextIntervalIndex: 0, ruleVersion: 'future-rule'
  };
  const otherProfileEvent = {
    id: 'other-profile-future-event', profileId: 'other-profile', skillId: 'skill',
    ruleVersion: 'future-rule', futureData: { keep: true }
  };
  database.seed('skillStates', state);
  database.seed('reviewEvents', event, otherProfileEvent);
  assert.equal((await start(runner, model)).ok, true);
  assert.deepEqual(database.list('skillStates'), [state]);
  assert.deepEqual(database.list('reviewEvents'), [event, otherProfileEvent]);
});

test('unknown mandatory assessment prerequisites fail explicitly without writes', async () => {
  for (const source of ['skill', 'blueprint']) {
    const { database, fixture, runner, assessment } = publishedFixture({ assessments: true });
    if (source === 'skill') {
      database.seed('skills', { ...fixture.skill, prerequisiteSkillIds: ['prior-skill'] });
    } else {
      database.seed('assessments', { ...fixture.blueprint, prerequisiteSkillIds: ['prior-skill'] });
    }
    database.seed('skillStates', { ...unknownEngineState('prior-skill'), state: 'future-state' });
    const before = database.snapshot();
    assert.equal((await start(runner, assessment)).error?.code, 'VERSION_UNSUPPORTED', source);
    assert.deepEqual(database.snapshot(), before);
  }
});

test('assessment selections exclude unknown prerequisites and report them when indispensable', async () => {
  for (const eligibleCount of [10, 9]) {
    const { database, fixture, assessment } = publishedFixture({ assessments: true });
    const prerequisite = { ...fixture.skill, id: 'prior-skill', assessmentBlueprintIds: [] };
    const items = fixture.blueprint.items.map((entry, index) => {
      const item = value(fixture.catalog.get(entry.content));
      return index < eligibleCount ? item : { ...item, prerequisiteSkillIds: [prerequisite.id] };
    });
    const catalog = value(createContentCatalog({
      items, languages: languages(), skills: { list: () => ok([fixture.skill, prerequisite]) }
    }));
    const runner = runnerFor(database, catalog);
    database.seed('skillStates', unknownEngineState(prerequisite.id));
    const before = database.snapshot();
    const result = await start(runner, assessment);
    if (eligibleCount === 10) {
      const session = value(result);
      assert.equal(session.selection.items.length, 10);
      assert.equal(session.selection.items.every(item =>
        Number(item.content.id.replace('item-', '')) < eligibleCount), true);
    } else {
      assert.equal(result.error?.code, 'VERSION_UNSUPPORTED');
      assert.deepEqual(database.snapshot(), before);
    }
  }
});

test('unknown prompt prerequisites remain explicit while free practice bypasses them', async () => {
  const { database, catalog, model } = publishedFixture();
  database.name = `${PREVIEW_DATABASE_PREFIX}${'a'.repeat(64)}`;
  const previewCatalog = {
    ...catalog, unreviewedPreview: true,
    get(reference) {
      const result = catalog.get(reference);
      if (!result.ok || reference.id !== 'item-1') return result;
      return ok({ ...result.value, prerequisiteSkillIds: ['prior-skill'] });
    }
  };
  const entry = { content: { id: 'item-0', version: 1 }, prompt: { id: 'item-1', version: 1 } };
  const pools = { practice: () => [entry], assessment: () => [], review: () => ({}) };
  const runner = runnerFor(database, previewCatalog, { corpusPools: pools });
  database.seed('skillStates', unknownEngineState('prior-skill'));
  const before = database.snapshot();
  assert.equal((await start(runner, model)).error?.code, 'VERSION_UNSUPPORTED');
  assert.deepEqual(database.snapshot(), before);
  const session = value(await start(runner, model, { bypassPrerequisites: true }));
  assert.deepEqual(session.selection.items, [entry]);
  assert.deepEqual(database.list('skillStates'), [unknownEngineState('prior-skill')]);
});

test('runner refuses orphaned review history without changing records', async () => {
  for (const orphan of ['schedule', 'event']) {
    const { database, runner, guided } = publishedFixture({ assessments: true });
    if (orphan === 'schedule') {
      database.seed('reviewSchedules', {
        profileId: profile.id, skillId: 'skill', skillVersion: 1, intervalIndex: 0,
        dueAt: '2026-01-03T00:00:00Z', lastSuccessfulAt: '2026-01-02T00:00:00Z',
        status: 'scheduled', ruleVersion: '1'
      });
    } else {
      database.seed('reviewEvents', {
        id: 'review:earlier', profileId: profile.id, skillId: 'skill', sessionId: 'earlier',
        dueAt: '2026-01-03T00:00:00Z', completedAt: '2026-01-03T00:00:00Z',
        outcome: 'partial', attemptIds: [], previousIntervalIndex: 0, nextIntervalIndex: 0, ruleVersion: '1'
      });
    }
    const before = database.snapshot();
    assert.equal((await start(runner, guided)).error?.code, 'VERSION_UNSUPPORTED');
    assert.deepEqual(database.snapshot(), before);
  }
});

test('runner refuses to recreate a missing schedule referenced by saved progress', async () => {
  const { database, fixture, runner, guided } = publishedFixture({ assessments: true });
  const input = { ...fixture, now: '2026-01-02T00:00:00Z' };
  const state = value(deriveMastery(input));
  const schedule = value(createReviewSchedule({ ...input, state }));
  const saved = value(deriveMastery({ ...input, state, reviewSchedule: schedule }));
  database.seed('sessions', ...fixture.sessions);
  database.seed('attempts', ...fixture.attempts);
  database.seed('skillStates', saved);
  const before = database.snapshot();
  const result = await start(runner, guided);
  assert.equal(result.error?.code, 'INSUFFICIENT_EVIDENCE');
  assert.deepEqual(database.snapshot(), before);
});

test('runner does not overwrite persisted mastery when earlier evidence is missing', async () => {
  const { database, fixture, runner, guided } = publishedFixture({ assessments: true });
  const state = { ...value(deriveMastery({ ...fixture, now })), engineVersion: '1' };
  database.seed('sessions', ...fixture.sessions);
  database.seed('attempts', ...fixture.attempts.filter(attempt => attempt.id !== 'session-0-attempt-0'));
  database.seed('skillStates', state);
  const session = value(await start(runner, guided));
  const request = { profileId: profile.id, sessionId: session.id };
  const shown = value(await runner.presentNext(request));
  const before = database.snapshot();
  const result = await runner.submit({ ...request, item: shown.current.item, response: 'acknowledged' });
  assert.equal(result.error?.code, 'INSUFFICIENT_EVIDENCE');
  assert.deepEqual(database.snapshot(), before);
});

test('runner applies the v2 spacing boundary before creating the first review schedule', async () => {
  const { database, catalog, assessment } = publishedFixture({ assessments: true });
  let currentTime = now;
  const runner = runnerFor(database, catalog, { clock: { now: () => currentTime } });
  const completeAssessment = async finalTime => {
    const session = value(await start(runner, assessment));
    const request = { profileId: profile.id, sessionId: session.id };
    let completed;
    for (const [index] of session.selection.items.entries()) {
      const shown = value(await runner.presentNext(request));
      if (index === session.selection.items.length - 1 && finalTime) currentTime = finalTime;
      completed = value(await runner.submit({ ...request, item: shown.current.item, response: 'yes' }));
    }
    return completed;
  };

  const first = await completeAssessment('2026-12-02T09:59:00.000Z');
  assert.equal(first.state.state, 'learning');
  assert.equal(first.state.engineVersion, '2');
  currentTime = '2026-12-02T10:00:00.000Z';
  const second = await completeAssessment();
  assert.equal(second.state.state, 'learning');
  assert.deepEqual(database.list('reviewSchedules'), []);
  const earlierSessions = database.list('sessions');
  const earlierAttempts = database.list('attempts');

  currentTime = '2026-12-03T09:59:00.000Z';
  const third = await completeAssessment();
  assert.equal(third.state.state, 'demonstrated');
  assert.equal(third.state.engineVersion, '2');
  assert.equal(database.list('reviewSchedules')[0].dueAt, '2026-12-04T09:59:00.000Z');
  assert.deepEqual(database.list('sessions').filter(session => earlierSessions.some(saved => saved.id === session.id)),
    earlierSessions);
  assert.deepEqual(database.list('attempts').filter(attempt => earlierAttempts.some(saved => saved.id === attempt.id)),
    earlierAttempts);
});

test('runner resumes a legacy v1 skill and completes review without losing its history', async () => {
  const { database, fixture, runner, guided } = publishedFixture({ assessments: true });
  const first = fixture.sessions[0];
  first.completedAt = '2026-01-01T23:59:00Z';
  for (const attempt of fixture.attempts.filter(item => item.sessionId === first.id)) {
    attempt.presentedAt = first.completedAt;
    attempt.respondedAt = first.completedAt;
  }
  const legacyState = {
    profileId: profile.id, skillId: fixture.skill.id, skillVersion: fixture.skill.version,
    state: 'demonstrated', confidence: 'high', independentAttemptIds: fixture.attempts.map(attempt => attempt.id),
    sessionIds: fixture.sessions.map(session => session.id), reasonCodes: ['two-independent-sessions'],
    engineVersion: '1', computedAt: '2026-01-02T00:00:00Z',
    demonstratedAt: '2026-01-02T00:00:00Z', lastEvidenceAt: '2026-01-02T00:00:00Z'
  };
  const schedule = {
    profileId: profile.id, skillId: fixture.skill.id, skillVersion: fixture.skill.version, intervalIndex: 1,
    dueAt: '2026-01-06T00:00:00.000Z', lastSuccessfulAt: '2026-01-03T00:00:00Z',
    status: 'scheduled', ruleVersion: '1'
  };
  const history = addReviewSession(fixture, { id: 'legacy-history', at: schedule.lastSuccessfulAt });
  const previousEvent = {
    id: 'review:legacy-history', profileId: profile.id, skillId: fixture.skill.id, sessionId: 'legacy-history',
    dueAt: '2026-01-03T00:00:00.000Z', completedAt: schedule.lastSuccessfulAt, outcome: 'success',
    attemptIds: history.attempts.filter(attempt => attempt.sessionId === 'legacy-history').map(attempt => attempt.id),
    previousIntervalIndex: 0, nextIntervalIndex: 1, ruleVersion: '1'
  };
  const retained = {
    ...legacyState, state: 'retain', sessionIds: [...legacyState.sessionIds, previousEvent.sessionId],
    independentAttemptIds: [...legacyState.independentAttemptIds, ...previousEvent.attemptIds],
    reasonCodes: ['review-success'], lastEvidenceAt: previousEvent.completedAt,
    reviewDueAt: schedule.dueAt, computedAt: previousEvent.completedAt
  };
  const review = { id: 'legacy-review-activity', version: 1, primarySkillId: fixture.skill.id,
    mode: 'review', assessment: ref(fixture.blueprint) };
  database.seed('sessions', ...history.sessions);
  database.seed('attempts', ...history.attempts);
  database.seed('skillStates', retained);
  database.seed('reviewSchedules', schedule);
  database.seed('reviewEvents', previousEvent);
  database.seed('activityDefinitions', review);
  const originalSessions = database.list('sessions');
  const originalAttempts = database.list('attempts');

  const practice = value(await start(runner, guided));
  const practiceRequest = { profileId: profile.id, sessionId: practice.id };
  const shown = value(await runner.presentNext(practiceRequest));
  const practiced = value(await runner.submit({ ...practiceRequest, item: shown.current.item, response: 'acknowledged' }));
  assert.equal(practiced.state.engineVersion, '1');
  assert.equal(practiced.state.state, 'review-needed');
  assert.deepEqual(database.list('reviewSchedules'), [schedule]);
  assert.deepEqual(database.list('reviewEvents'), [previousEvent]);
  assert.deepEqual(database.list('attempts').filter(attempt => originalAttempts.some(saved => saved.id === attempt.id)),
    originalAttempts);

  const reviewSession = value(await start(runner, review));
  const reviewRequest = { profileId: profile.id, sessionId: reviewSession.id };
  let completed;
  for (const _ of reviewSession.selection.items) {
    const presented = value(await runner.presentNext(reviewRequest));
    completed = value(await runner.submit({ ...reviewRequest, item: presented.current.item, response: 'yes' }));
  }
  assert.equal(completed.state.engineVersion, '1');
  assert.equal(completed.state.state, 'retain');
  assert.equal(database.list('reviewEvents').length, 2);
  assert.deepEqual(database.list('reviewEvents').find(event => event.id === previousEvent.id), previousEvent);
  assert.equal(database.list('reviewEvents').find(event => event.id !== previousEvent.id).outcome, 'success');
  assert.deepEqual(database.list('sessions').filter(session => originalSessions.some(saved => saved.id === session.id)),
    originalSessions);
  assert.deepEqual(database.list('attempts').filter(attempt => originalAttempts.some(saved => saved.id === attempt.id)),
    originalAttempts);
});
