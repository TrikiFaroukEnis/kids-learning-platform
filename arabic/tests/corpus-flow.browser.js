import { describe, expect, it, run } from './browser-harness.js';
import { createActivityRunner } from '../src/activity/runner.js';
import { selectAssessment } from '../src/assessment/assessment.js';
import { contextForContent, createPronunciationService } from '../src/audio/pronunciation.js';
import { createContentCatalog } from '../src/content/catalog.js';
import { createCorpusPools, isPreviewDatabase, loadCorpusPreview } from '../src/content/corpus-preview.js';
import { createCurriculumRegistry } from '../src/curriculum/registry.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { MASTERY_ENGINE_VERSION } from '../src/mastery/mastery.js';
import { installCorpusPreview } from '../src/storage/corpus-preview.js';
import { DEFAULT_DATABASE_NAME, openDatabase } from '../src/storage/database.js';
import { createRepositories } from '../src/storage/repositories.js';
import { registerRealListeningTests } from './real-listening.browser.js';

const printSkillId = 'ar.print.text-vs-picture';
const bookSkillId = 'ar.print.book-orientation';
const directionSkillId = 'ar.print.line-direction';
const letterSkillId = 'ar.recognize.ba';
const blendSkills = [
  { skillId: 'ar.blend.cv', pattern: 'CV' },
  { skillId: 'ar.blend.cvv', pattern: 'CVV' },
  { skillId: 'ar.blend.cvc', pattern: 'CVC' },
  { skillId: 'ar.blend.cvvc', pattern: 'CVVC' },
  { skillId: 'ar.blend.cvcc', pattern: 'CVCC' },
  { skillId: 'ar.sukun.diphthong', pattern: ['CVC', 'CVCC'], features: ['diphthong:aw', 'diphthong:ay'] }
];
const readingSkills = [
  { skillId: 'ar.word.recognize-familiar', kind: 'word' },
  { skillId: 'ar.sentence.read-nominal', kind: 'sentence' },
  { skillId: 'ar.fluency.familiar-passage', kind: 'story' },
  { skillId: 'ar.comp.word-meaning', kind: 'question', sourceKind: 'word' },
  { skillId: 'ar.comp.sentence-meaning', kind: 'question', sourceKind: 'sentence' },
  { skillId: 'ar.comp.story-sequence', kind: 'question', sourceKind: 'story' }
];
const listeningSkillId = 'ar.comp.listening';
// The service worker ignores queries on index.html; this uncached alias retains test injections after navigation.
const simulatedPreviewUrl = '../__test_corpus_app__.html?preview=corpus';
const day = 24 * 60 * 60 * 1000;
const preferences = { textScale: 1, reducedMotion: false, highContrast: false, audioEnabled: true };
let now = '2026-12-01T10:00:00.000Z';
const clock = { now: () => now };
let fixturePromise;
let fixture;

function value(result, action) {
  if (!result.ok) throw new Error(`${action}: ${result.error.code}: ${result.error.message}`);
  return result.value;
}

function errorCode(result, code, action) {
  expect(result.ok, action).toBe(false);
  expect(result.error.code, action).toBe(code);
}

function at(instant) {
  now = new Date(instant).toISOString();
}

function advanceDay() {
  at(Date.parse(now) + day);
}

async function note(message) {
  document.getElementById('results').textContent += `INFO ${message}\n`;
  await fetch('/__test_progress__', { method: 'POST', body: message });
}

function reference(record) {
  return { id: record.id, version: record.version };
}

function selectedIds(session) {
  return session.selection.items.map(item => item.content.id).sort();
}

function expectSet(session, set, message) {
  expect(session.selection.corpusPool.setId, message).toBe(set.setId);
  expect(selectedIds(session), message).toEqual([...set.contentIds].sort());
}

function expectPractice(session, entries, message) {
  const pairs = entries.map(({ content, prompt }) => ({ content, prompt }));
  expect(session.selection.items, message).toEqual(pairs);
}

function unavailable(control) {
  return control.disabled || control.hidden || Boolean(control.closest('[hidden]'));
}

async function snapshot(database, names = [...database.objectStoreNames]) {
  const transaction = database.transaction(names, 'readonly');
  const records = await Promise.all(names.map(name => new Promise((resolve, reject) => {
    const request = transaction.objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  })));
  return Object.fromEntries(names.map((name, index) => [name, records[index]]));
}

async function rawProfileProgress(database, profileId) {
  const names = ['sessions', 'attempts', 'skillStates', 'reviewSchedules', 'reviewEvents'];
  const records = await snapshot(database, names);
  return Object.fromEntries(names.map(name => [name, records[name].filter(record => record.profileId === profileId)]));
}

async function putRawProgress(database, records) {
  const transaction = database.transaction(Object.keys(records), 'readwrite');
  const completion = new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
  for (const [store, record] of Object.entries(records)) transaction.objectStore(store).put(record);
  await completion;
}

async function initialize() {
  const languages = createLanguageRegistry();
  value(languages.register(arabicPack), 'Register Arabic');
  await note('Loading and validating the generated corpus.');
  const bundle = await loadCorpusPreview({
    baseUrl: new URL('../', import.meta.url).href, fetch: globalThis.fetch, caches: globalThis.caches
  });
  const curriculum = value(createCurriculumRegistry({ skills: bundle.skills, rubrics: bundle.rubrics }), 'Curriculum');
  const catalog = value(createContentCatalog({
    items: bundle.items, languages, skills: curriculum, unreviewedPreview: true
  }), 'Preview catalog');
  const pools = createCorpusPools({ sets: bundle.sets, reviewPools: bundle.reviewPools });
  const production = value(await openDatabase({ clock }), 'Open isolated production-name database');
  const database = value(await openDatabase({ name: bundle.databaseName, clock }), 'Open preview database');
  const productionRepositories = createRepositories({ database: production, registry: languages, clock });
  const repositories = createRepositories({ database, registry: languages, clock });
  const productionProfile = value(await productionRepositories.profiles.create({
    languagePackId: 'ar', languagePackVersion: 1, preferences
  }), 'Create production sentinel profile');
  const productionBefore = await snapshot(production);
  const installed = value(await installCorpusPreview({ database, registry: languages, bundle }), 'Install real corpus');
  expect(installed.installed, 'First preview install').toBe(true);
  const runner = createActivityRunner({ database, registry: languages, catalog, corpusPools: pools, clock });
  return {
    languages, bundle, curriculum, catalog, pools, production, database, productionRepositories,
    repositories, productionProfile, productionBefore, runner,
    itemsById: new Map(bundle.items.map(item => [item.id, item]))
  };
}

async function getFixture() {
  if (!fixturePromise) fixturePromise = initialize();
  fixture = await fixturePromise;
  return fixture;
}

function skillData(context, skillId) {
  const skill = context.bundle.skills.find(item => item.id === skillId);
  const assessmentPool = context.bundle.sets.find(item => item.skillId === skillId);
  const reviewPool = context.bundle.reviewPools.find(item => item.skillId === skillId);
  const activities = Object.fromEntries(context.bundle.activityDefinitions
    .filter(item => item.primarySkillId === skillId).map(item => [item.mode, item]));
  const checkRef = activities.assessment?.assessment;
  const reviewRef = activities.review?.assessment;
  const check = context.bundle.assessments.find(item =>
    checkRef && item.id === checkRef.id && item.version === checkRef.version);
  const review = context.bundle.assessments.find(item =>
    reviewRef && item.id === reviewRef.id && item.version === reviewRef.version);
  return { skill, assessmentPool, reviewPool, activities, check, review };
}

function blendData(context, skillId, mode) {
  const data = skillData(context, skillId);
  if (!data.skill) throw new Error(`Missing real corpus skill: ${skillId}`);
  if (!data.assessmentPool) throw new Error(`Missing real corpus sets: ${skillId}`);
  if (!data.activities[mode]) throw new Error(`Missing real ${mode} activity: ${skillId}`);
  if (mode === 'assessment' && !data.check) throw new Error(`Missing real assessment blueprint: ${skillId}`);
  if (mode === 'review' && !data.review) throw new Error(`Missing real review blueprint: ${skillId}`);
  return data;
}

function blendPool(context, data, skillId, pattern, mode, features) {
  const name = mode === 'model' ? 'teachingSet' : 'practiceSet';
  const entries = data.assessmentPool[name];
  if (!Array.isArray(entries) || !entries.length) throw new Error(`Missing real ${name}: ${skillId}`);
  const selected = context.pools.practice(skillId, mode);
  expect(selected, `${skillId} ${mode} uses the real ${name}`).toEqual(entries);
  const patterns = Array.isArray(pattern) ? pattern : [pattern];
  const records = selected.map(entry => {
    const item = value(context.catalog.get(entry.content), `${skillId} ${mode} item ${entry.content.id}`);
    const prompt = value(context.catalog.get(entry.prompt), `${skillId} ${mode} prompt ${entry.prompt.id}`);
    expect(item.kind, `${skillId} ${mode} item ${item.id} kind`).toBe('syllable');
    expect(patterns.includes(item.authoring?.pattern), `${skillId} ${mode} item ${item.id} pattern`).toBe(true);
    expect(item.skillIds.includes(skillId), `${skillId} ${mode} item ${item.id} skill`).toBe(true);
    if (features) {
      expect(entry.featureTags.some(tag => features.includes(tag)), `${skillId} ${mode} item ${item.id} feature`)
        .toBe(true);
    }
    return { entry, item, prompt };
  });
  if (features) {
    for (const feature of features) {
      expect(selected.some(entry => entry.featureTags.includes(feature)), `${skillId} ${mode} includes ${feature}`)
        .toBe(true);
    }
  }
  return records;
}

function missingItemPrerequisites(record, ready) {
  return [...new Set([...record.item.prerequisiteSkillIds, ...record.prompt.prerequisiteSkillIds])]
    .filter(id => !ready.has(id));
}

function realItem(context, reference, { skillId, kind, sourceKind }) {
  const item = value(context.catalog.get(reference), `${skillId} item ${reference.id}`);
  expect(item.kind, `${skillId} ${item.id} kind`).toBe(kind);
  expect(item.skillIds.includes(skillId), `${skillId} ${item.id} skill`).toBe(true);
  if (sourceKind) {
    const source = value(context.catalog.get(item.question.source), `${item.id} source`);
    expect(source.kind, `${item.id} source kind`).toBe(sourceKind);
    expect(item.question.sourceStart < item.question.sourceEnd
      && item.question.sourceEnd <= source.exactGraphemes.length, `${item.id} source span`).toBe(true);
    for (const id of [...item.question.correctAnswerIds, ...item.question.distractorIds]) {
      expect(context.itemsById.has(id), `${item.id} references real answer ${id}`).toBe(true);
    }
  }
  return item;
}

function realPracticeItems(context, data, target, mode) {
  const name = mode === 'model' ? 'teachingSet' : 'practiceSet';
  const entries = data.assessmentPool[name];
  if (!Array.isArray(entries) || !entries.length) throw new Error(`Missing real ${name}: ${target.skillId}`);
  expect(context.pools.practice(target.skillId, mode), `${target.skillId} ${mode} authoritative pool`).toEqual(entries);
  return entries.map(entry => ({
    entry, item: realItem(context, entry.content, target),
    prompt: value(context.catalog.get(entry.prompt), `${target.skillId} ${mode} prompt ${entry.prompt.id}`)
  }));
}

async function newLearner(context, overrides = {}) {
  const profile = value(await context.repositories.profiles.create({
    languagePackId: 'ar', languagePackVersion: 1, preferences: { ...preferences, ...overrides }
  }), 'Create preview learner');
  const scope = value(context.repositories.forProfile({ profileId: profile.id }), 'Open learner scope');
  return { profile, scope };
}

async function start(context, learner, activity, label) {
  return value(await context.runner.start({
    profileId: learner.profile.id, activity: reference(activity)
  }), `Start ${label}`);
}

async function complete(context, learner, session, blueprint, label) {
  let saved;
  for (const [index, selected] of session.selection.items.entries()) {
    const request = { profileId: learner.profile.id, sessionId: session.id };
    const shown = value(await context.runner.presentNext(request), `${label} present ${index + 1}`);
    expect(shown.current.item, `${label} presentation ${index + 1}`).toEqual(selected.content);
    if (session.mode === 'model') {
      saved = value(await context.runner.advanceModel({ ...request, item: shown.current.item }),
        `${label} advance ${index + 1}`);
      continue;
    }
    let response = 'acknowledged';
    if (session.mode !== 'guided') {
      const item = blueprint.items.find(candidate =>
        candidate.content.id === shown.current.item.id && candidate.content.version === shown.current.item.version);
      response = blueprint.responseMode === 'choice' ? item.correctOptionIds[0] : 'correct';
      if (selected.stimulus === 'audio') {
        value(await context.runner.recordStimulus({ ...request, item: shown.current.item }), `${label} stimulus`);
      }
    }
    saved = value(await context.runner.submit({ ...request, item: shown.current.item, response }),
      `${label} response ${index + 1}`);
    expect(saved.attempt.firstResponse.outcome, `${label} scoring`).toBe(session.mode === 'guided' ? 'unscored' : 'correct');
    expect(saved.attempt.independence, `${label} independence`)
      .toBe(session.mode === 'guided' ? 'not-applicable' : 'independent');
  }
  expect(saved.session.completedAt, `${label} completion`).toBe(now);
  return saved;
}

async function savedState(learner, skillId) {
  return value(await learner.scope.get({
    store: 'skillStates', key: [learner.profile.id, skillId]
  }), 'Read saved skill state');
}

async function savedSchedule(learner, skillId) {
  return value(await learner.scope.get({
    store: 'reviewSchedules', key: [learner.profile.id, skillId]
  }), 'Read saved review schedule');
}

async function scopedRecords(learner, store) {
  return value(await learner.scope.list({ store }), `Read ${store}`);
}

async function progressRecords(learner) {
  const stores = ['sessions', 'attempts', 'skillStates', 'reviewSchedules', 'reviewEvents'];
  return Object.fromEntries(await Promise.all(stores.map(async store => [store, await scopedRecords(learner, store)])));
}

async function progressSnapshot(learner, skillId) {
  return {
    state: await savedState(learner, skillId), schedule: await savedSchedule(learner, skillId),
    sessions: await scopedRecords(learner, 'sessions'), attempts: await scopedRecords(learner, 'attempts'),
    events: await scopedRecords(learner, 'reviewEvents')
  };
}

async function waitForFrame(frame, description, predicate, timeout = 30000, allowNotice = false) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    const document = frame.contentDocument;
    const notice = document?.getElementById('notice');
    if (!allowNotice && notice && !notice.hidden) throw new Error(`${description}: app notice: ${notice.textContent}`);
    const result = document && predicate(document);
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`${description}: timed out`);
}

async function copyLegacySnapshot(snapshot, legacy) {
  for (const request of await snapshot.keys()) {
    const response = await snapshot.match(request);
    if (new URL(request.url).pathname.endsWith('/content/publication/manifest.json')) {
      await legacy.put(request, new Response(await response.arrayBuffer(), {
        headers: { 'Content-Type': 'application/json' }
      }));
    } else {
      await legacy.put(request, response);
    }
  }
}

async function choosePreviewSkill(frame, skillId) {
  const app = frame.contentDocument;
  const select = app.getElementById('preview-skill');
  const option = [...select.options].find(candidate => candidate.value === skillId);
  if (!option) throw new Error(`Preview skill is unavailable: ${skillId}`);
  const category = app.getElementById('preview-category');
  category.value = option.dataset.group;
  category.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
  select.value = skillId;
  select.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
}

async function openProfilePreview(context, learner, frame, label, instant) {
  frame.src = '../index.html?preview=corpus';
  document.body.append(frame);
  const app = await waitForFrame(frame, `Open ${label} preview`, document =>
    document.getElementById('app')?.hidden === false && document, 120000);
  if (instant !== undefined) {
    const NativeDate = frame.contentWindow.Date;
    const time = Date.parse(instant);
    frame.contentWindow.Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [time])); }
      static now() { return time; }
    };
  }
  const profiles = value(await context.repositories.profiles.list(), `Read ${label} profiles`);
  const index = profiles.findIndex(profile => profile.id === learner.profile.id);
  if (index < 0) throw new Error(`${label} profile is missing`);
  const buttons = await waitForFrame(frame, `Find ${label} profile`, document => {
    const matches = [...document.querySelectorAll('#profiles-list button')];
    return matches.length === profiles.length && matches;
  });
  buttons[index].click();
  await waitForFrame(frame, `Open ${label} workspace`, document => !document.getElementById('workspace').hidden);
  return app;
}

async function withFreeUiActivity(context, skillId, mode, check) {
  const frame = context.previewFrame;
  if (!frame || !context.uiProfileId) throw new Error('The preview UI flow must complete first');
  const app = frame.contentDocument;
  if (app.getElementById('activity-chooser').hidden || !app.getElementById('free-practice').checked) {
    app.getElementById('choose-free').click();
    await waitForFrame(frame, 'Open free practice chooser', document =>
      !document.getElementById('activity-chooser').hidden && document.getElementById('free-practice').checked);
  }
  await choosePreviewSkill(frame, skillId);
  const data = skillData(context, skillId);
  const button = await waitForFrame(frame, `Find ${skillId} ${mode}`, document => {
    const candidate = document.querySelector(`[data-activity-id="${data.activities[mode].id}"]`);
    return candidate && !unavailable(candidate) && candidate;
  });
  button.click();
  try {
    await waitForFrame(frame, `Present ${skillId} ${mode}`, document =>
      !document.getElementById('activity-page').hidden
        && document.getElementById('activity-progress').dataset.index === '1');
    const learner = {
      profile: { id: context.uiProfileId },
      scope: value(context.repositories.forProfile({ profileId: context.uiProfileId }), 'Open UI learner scope')
    };
    const sessions = await scopedRecords(learner, 'sessions');
    const session = sessions.find(record => record.activity.id === data.activities[mode].id
      && record.bypassPrerequisites === true && !record.completedAt && !record.abandonedAt);
    if (!session?.current) throw new Error(`Missing active free ${skillId} ${mode} session`);
    const item = value(context.catalog.get(session.current.item), `Read shown ${skillId} item`);
    await check({ app, frame, learner, data, session, item });
  } finally {
    if (!app.getElementById('activity-page').hidden) {
      app.getElementById('activity-leave').click();
      await waitForFrame(frame, `Leave ${skillId} ${mode}`, document => !document.getElementById('home-page').hidden,
        30000, true);
    }
  }
}

function selectedPracticeEntry(data, session, item) {
  const selected = session.selection.items.find(entry =>
    entry.content.id === item.id && entry.content.version === item.version);
  const entries = session.mode === 'model' ? data.assessmentPool.teachingSet : data.assessmentPool.practiceSet;
  const matches = entries.filter(entry =>
    entry.content.id === selected?.content.id && entry.content.version === selected?.content.version
      && entry.prompt.id === selected?.prompt.id && entry.prompt.version === selected?.prompt.version);
  if (matches.length !== 1) throw new Error(`Missing or ambiguous practice entry: ${item.id}`);
  return matches[0];
}

async function expectPracticeAudio(context, { app, frame, learner, data, session, item }, exerciseFallback = false) {
  const entry = selectedPracticeEntry(data, session, item);
  expect(entry.stimulus, `${item.id} real practice stimulus`).toBe('audio');
  const prompt = value(context.catalog.get(entry.prompt), `${item.id} real audio prompt`);
  const asset = context.bundle.pronunciationAssets.find(candidate =>
    candidate.contentId === prompt.id && candidate.contentVersion === prompt.version
      && candidate.context === contextForContent(prompt));
  if (!asset) throw new Error(`Missing actual audio asset for ${prompt.id}`);
  expect(asset.status, `${prompt.id} audio remains draft`).toBe('draft');
  const rendered = app.getElementById('activity-prompt').textContent
    + app.getElementById('activity-reader').textContent;
  expect(rendered.includes(prompt.displayText), `${prompt.id} remains visible in practice`).toBe(true);
  const speech = frame.contentWindow.__testCorpusSpeech;
  if (!speech) throw new Error('The corpus-flow launcher did not install its simulated local voice');
  const play = app.getElementById('activity-audio');
  const stop = app.getElementById('activity-stop-audio');
  const continueButton = app.getElementById(session.mode === 'model' ? 'activity-next' : 'activity-acknowledge');
  expect(play.hidden, `${prompt.id} audio control`).toBe(false);
  expect(stop.hidden, `${prompt.id} stop control`).toBe(false);
  expect(continueButton.disabled, `${prompt.id} does not gate practice`).toBe(false);
  const before = await progressRecords(learner);
  speech.available = true;
  speech.fail = false;
  speech.hold = false;
  speech.calls.length = 0;
  try {
    play.click();
    await waitForFrame(frame, `Play ${prompt.id}`, document =>
      !play.disabled && document.getElementById('activity-audio-status').textContent.includes('تجريبي'));
    expect(speech.calls, `${prompt.id} speaks the exact pool prompt`).toEqual([prompt.pronunciationText]);
    if (exerciseFallback) {
      speech.available = false;
      play.click();
      await waitForFrame(frame, `Missing voice for ${prompt.id}`, document =>
        !play.disabled && document.getElementById('activity-audio-status').textContent.includes('غير متاح'));
      expect(speech.calls.length, 'Unavailable voice does not invent playback').toBe(1);
      expect(continueButton.disabled, 'Unavailable voice does not gate practice').toBe(false);
      speech.available = true;
      speech.fail = true;
      play.click();
      await waitForFrame(frame, `Playback error for ${prompt.id}`, document =>
        !play.disabled && !document.getElementById('notice').hidden, 30000, true);
      expect(app.getElementById('activity-audio-status').textContent.includes('تعذر'),
        'Playback failure explicitly permits text fallback').toBe(true);
      expect(continueButton.disabled, 'Playback failure does not gate practice').toBe(false);
      speech.fail = false;
      speech.hold = true;
      const callsBeforeStop = speech.calls.length;
      const cancellations = speech.cancelled;
      play.click();
      await waitForFrame(frame, `Start held ${prompt.id}`, () => play.disabled && speech.calls.length > callsBeforeStop);
      stop.click();
      await waitForFrame(frame, `Stop ${prompt.id}`, () => !play.disabled);
      expect(speech.cancelled, 'Stop cancels the local voice').toBe(cancellations + 1);
      speech.hold = false;
      play.click();
      await waitForFrame(frame, `Replay ${prompt.id}`, document =>
        !play.disabled && document.getElementById('activity-audio-status').textContent.includes('تجريبي'));
      expect(speech.calls, 'Failure, stop and replay use the same actual prompt')
        .toEqual(Array(4).fill(prompt.pronunciationText));
    }
    expect(await progressRecords(learner), 'Listening does not change saved sessions or progress').toEqual(before);
    expect(asset.status, 'Listening does not approve draft audio').toBe('draft');
    await note(`Practice ${session.mode}: ${item.id} plays real prompt ${prompt.id}, asset ${asset.id}.`);
  } finally {
    speech.available = true;
    speech.fail = false;
    speech.hold = false;
    if (play.disabled) stop.click();
  }
}

function expectQuestionContext(context, app, session, item) {
  const selected = session.selection.items.find(entry => entry.content.id === item.id
    && entry.content.version === item.version);
  const source = value(context.catalog.get(item.question.source), `${item.id} source`);
  const prompt = value(context.catalog.get(selected.prompt), `${item.id} prompt`);
  const paragraphs = [...app.querySelectorAll('#activity-prompt p')];
  if (item.question.type === 'word-meaning') {
    expect(paragraphs.map(element => element.textContent), `${item.id} shows only its instruction`)
      .toEqual([prompt.displayText]);
    expect(app.getElementById('activity-prompt').textContent.includes(source.displayText),
      `${item.id} does not expose its answer source`).toBe(false);
  } else {
    const sameSource = prompt.id === source.id && prompt.version === source.version;
    expect(paragraphs.map(element => element.textContent), `${item.id} instruction and full source`)
      .toEqual(sameSource ? [source.displayText] : [prompt.displayText, source.displayText]);
    expect(paragraphs.at(-1).classList.contains('reader-text'), `${item.id} source is readable`).toBe(true);
  }
  expect(app.getElementById('activity-reader').textContent, `${item.id} question`).toBe(item.displayText);
  return source;
}

function expectPracticeOptions(context, app, entry) {
  const buttons = [...app.querySelectorAll('#activity-options [data-practice-option-id]')];
  expect(buttons.map(button => button.dataset.practiceOptionId), `${entry.content.id} real option IDs`)
    .toEqual(entry.optionIds);
  const labels = entry.optionIds.map(id => {
    const matches = context.bundle.items.filter(item => item.id === id);
    expect(matches.length, `${id} has an unambiguous content revision`).toBe(1);
    return value(context.catalog.get(reference(matches[0])), `Read option ${id}`).displayText;
  });
  expect(buttons.map(button => button.textContent), `${entry.content.id} real option labels`).toEqual(labels);
  return buttons;
}

async function seedAssessmentPrerequisites(context, learner, data, {
  excludedSkillIds = [], timestamp = new Date(Date.now() - day).toISOString()
} = {}) {
  const entries = [...data.assessmentPool.practiceSet, ...data.check.items];
  const required = new Set([...data.skill.prerequisiteSkillIds, ...data.check.prerequisiteSkillIds]);
  for (const entry of entries) {
    const item = value(context.catalog.get(entry.content), `Read prerequisite item ${entry.content.id}`);
    const prompt = value(context.catalog.get(entry.prompt), `Read prerequisite prompt ${entry.prompt.id}`);
    for (const id of [...item.prerequisiteSkillIds, ...prompt.prerequisiteSkillIds]) required.add(id);
  }
  if (required.has(data.skill.id)) throw new Error('The tested skill cannot be its own prerequisite');
  const excluded = new Set(excludedSkillIds);
  const operations = [...required].filter(id => !excluded.has(id)).map(id => {
    const skill = context.bundle.skills.find(candidate => candidate.id === id);
    if (!skill) throw new Error(`Missing actual prerequisite skill: ${id}`);
    return {
      store: 'skillStates', operation: 'put', record: {
        profileId: learner.profile.id, skillId: skill.id, skillVersion: skill.version,
        state: 'demonstrated', confidence: 'high', independentAttemptIds: [], sessionIds: [],
        reasonCodes: ['test-fixture'], engineVersion: MASTERY_ENGINE_VERSION,
        computedAt: timestamp, demonstratedAt: timestamp
      }
    };
  });
  value(await learner.scope.commit({ operations }), 'Seed isolated assessment prerequisite fixtures');
  return required;
}

function realAssessmentChoices(context, data, progress) {
  const ready = new Set(progress.skillStates.filter(state =>
    ['demonstrated', 'retain', 'review-needed'].includes(state.state) && state.demonstratedAt)
    .map(state => state.skillId));
  const usedItemIds = progress.attempts.filter(attempt => attempt.skill.id === data.skill.id)
    .map(attempt => attempt.item.id);
  const rubric = context.bundle.rubrics.find(item =>
    item.id === data.check.rubricId && item.version === data.check.rubricVersion);
  if (!rubric) throw new Error(`Missing assessment rubric: ${data.check.rubricId}`);
  return context.pools.assessment(data.skill.id).map(set => {
    const allowedItemIds = [...set.contentIds, ...set.alternateContentIds];
    const eligible = data.check.items.filter(entry => {
      if (!allowedItemIds.includes(entry.content.id) || usedItemIds.includes(entry.content.id)) return false;
      const item = value(context.catalog.get(entry.content), `Read assessment item ${entry.content.id}`);
      const prompt = value(context.catalog.get(entry.prompt), `Read assessment prompt ${entry.prompt.id}`);
      return !missingItemPrerequisites({ item, prompt }, ready).length;
    });
    const selection = selectAssessment({
      blueprint: data.check, skill: data.skill, rubric, catalog: context.catalog,
      demonstratedSkillIds: [...ready], usedItemIds, allowedItemIds, unreviewedPreview: true
    });
    return { set, eligible, selection };
  });
}

describe('real generated corpus preview', () => {
  it('installs only in preview storage and retains real pending review decisions', async () => {
    const context = await getFixture();
    const { bundle, production, database, languages, curriculum, catalog, repositories, pools } = context;
    expect(bundle.offline, 'Initial corpus load').toBe(false);
    expect(bundle.manifest.status, 'Manifest status').toBe('draft-pending-human-review');
    expect(bundle.manifest.publicationReady, 'Manifest publication status').toBe(false);
    expect(isPreviewDatabase(database.name), 'Digest-named preview database').toBe(true);
    expect(database.name.endsWith(bundle.digest), 'Preview database bound to corpus digest').toBe(true);
    expect(production.name, 'Production database name').toBe(DEFAULT_DATABASE_NAME);
    errorCode(await installCorpusPreview({ database: production, registry: languages, bundle }),
      'INVALID_INPUT', 'Install into production');
    let runnerError;
    try {
      createActivityRunner({ database: production, registry: languages, catalog, corpusPools: pools, clock });
    } catch (error) {
      runnerError = error;
    }
    expect(runnerError?.code, 'Preview runner in production').toBe('INVALID_INPUT');
    const repeated = value(await installCorpusPreview({ database, registry: languages, bundle }), 'Reinstall corpus');
    expect(repeated.installed, 'Corpus reinstall is idempotent').toBe(false);
    const marker = value(await repositories.shared.get({
      store: 'contentReleases', key: `unreviewed-preview:${bundle.digest}`
    }), 'Read preview marker');
    expect(marker.status, 'Preview marker').toBe('unreviewed-preview');
    expect(marker.corpusId, 'Preview marker corpus').toBe(bundle.manifest.corpusId);

    const data = skillData(context, printSkillId);
    const source = context.itemsById.get(data.assessmentPool.teachingSet[0].content.id);
    const rubric = bundle.rubrics.find(item => item.id === data.skill.masteryRuleId);
    expect(Object.values(source.review).every(decision => decision.status === 'pending'), 'Draft content').toBe(true);
    expect(rubric.review.status, 'Draft rubric').toBe('pending');
    expect(data.check.review.status, 'Draft assessment').toBe('pending');
    expect(data.activities.model.review.status, 'Draft activity').toBe('pending');
    for (const [store, original] of [
      ['content', source], ['rubrics', rubric], ['assessments', data.check], ['activityDefinitions', data.activities.model]
    ]) {
      const saved = value(await repositories.shared.get({ store, key: [original.id, original.version] }), `Read ${store}`);
      expect(saved.review, `Unchanged ${store} review`).toEqual(original.review);
    }
    const normal = value(createContentCatalog({ items: [source], languages, skills: curriculum }), 'Normal catalog');
    errorCode(normal.get(reference(source)), 'REVIEW_REQUIRED', 'Normal catalog rejects draft');
    expect(value(catalog.get(reference(source)), 'Preview reads draft').review, 'Preview does not approve content')
      .toEqual(source.review);
    errorCode(selectAssessment({
      blueprint: data.check, skill: data.skill, rubric, catalog, demonstratedSkillIds: [], usedItemIds: []
    }), 'REVIEW_REQUIRED', 'Normal assessment rejects draft rubric');
    expect(await snapshot(production), 'Production after rejected preview install').toEqual(context.productionBefore);
    await note(`Loaded ${bundle.items.length} real content records into the isolated, unreviewed preview.`);
  });

  it('warns when an offline preview uses a legacy manifest without integrity metadata', async () => {
    await getFixture();
    const base = new URL('../content/', import.meta.url);
    const suffix = encodeURIComponent(base.pathname);
    const legacyName = `arabic-reading-v2-corpus-${suffix}`;
    const snapshotName = `arabic-reading-v2-corpus-snapshot-v1-${suffix}`;
    expect(await caches.has(legacyName), 'The isolated browser has no existing legacy snapshot').toBe(false);
    const snapshot = await caches.open(snapshotName);
    const requests = await snapshot.keys();
    expect(requests.length > 1, 'The real corpus snapshot is cached').toBe(true);
    const legacy = await caches.open(legacyName);
    const frame = document.createElement('iframe');
    try {
      await copyLegacySnapshot(snapshot, legacy);
      frame.src = `${simulatedPreviewUrl}&legacy-offline=1`;
      document.body.append(frame);
      const app = await waitForFrame(frame, 'Open the legacy offline preview',
        document => document.getElementById('app')?.hidden === false && document, 120000);
      expect(app.getElementById('preview-cache-status').textContent
        .includes('لم يتم التحقق من سلامة فهرس المحتوى'), 'Legacy manifest warning').toBe(true);
      expect(app.getElementById('preview-banner').textContent.includes('نسخة تجريبية للاستكشاف')
        && app.getElementById('preview-banner').textContent.includes('قيد المراجعة'),
      'Legacy content remains visibly unreviewed').toBe(true);
    } finally {
      frame.remove();
      await caches.delete(legacyName);
    }
  });

  it('offers explicit recovery after a cached manifest is corrupted', async () => {
    const context = await getFixture();
    const base = new URL('../content/', import.meta.url);
    const manifestUrl = new URL('publication/manifest.json', base);
    const suffix = encodeURIComponent(base.pathname);
    const legacyName = `arabic-reading-v2-corpus-${suffix}`;
    const snapshot = await caches.open(`arabic-reading-v2-corpus-snapshot-v1-${suffix}`);
    const original = await snapshot.match(manifestUrl.href);
    if (!original) throw new Error('The isolated corpus manifest is missing');
    const originalKeys = new Set((await snapshot.keys()).map(request => request.url));
    const profiles = value(await context.repositories.profiles.list(), 'Read profiles before recovery');
    expect(await caches.has(legacyName), 'No preexisting legacy snapshot in the isolated browser').toBe(false);
    const legacy = await caches.open(legacyName);
    const frame = document.createElement('iframe');
    try {
      await copyLegacySnapshot(snapshot, legacy);
      const corruptedHeaders = new Headers(original.headers);
      corruptedHeaders.set('x-corpus-preview-manifest-sha256', `sha256:${'0'.repeat(64)}`);
      await snapshot.put(manifestUrl.href, new Response(await original.clone().arrayBuffer(), {
        headers: corruptedHeaders
      }));
      frame.src = `${simulatedPreviewUrl}&manifest-offline=1`;
      document.body.append(frame);
      const recovery = await waitForFrame(frame, 'Show explicit preview recovery', document => {
        const panel = document.getElementById('preview-recovery');
        return panel && !panel.hidden && document;
      }, 120000, true);
      expect(recovery.defaultView.__testCorpusManifestOffline?.blockedRequests > 0,
        'The simulated offline manifest is active on startup').toBe(true);
      expect(recovery.getElementById('notice').hidden, 'The corrupted manifest is reported').toBe(false);
      recovery.getElementById('preview-recover-network').click();
      const offlineRecovery = await waitForFrame(frame, 'Report unavailable network recovery', document => {
        const panel = document.getElementById('preview-recovery');
        return document !== recovery && panel && !panel.hidden && document;
      }, 120000, true);
      expect(offlineRecovery.defaultView.__testCorpusManifestOffline?.blockedRequests > 0,
        'The simulated offline manifest survives the recovery navigation').toBe(true);
      expect(offlineRecovery.getElementById('notice').textContent.includes('تعذر الاتصال'),
        'An offline recovery attempt reports the network failure').toBe(true);
      const legacyLink = offlineRecovery.getElementById('preview-recover-legacy');
      expect(legacyLink.hidden, 'The existing older snapshot can be selected explicitly').toBe(false);
      legacyLink.click();
      const oldApp = await waitForFrame(frame, 'Open the older snapshot explicitly', document =>
        document.getElementById('app')?.hidden === false && document, 120000, true);
      expect(Boolean(oldApp.defaultView.__testCorpusManifestOffline),
        'The simulated offline manifest survives the legacy navigation').toBe(true);
      expect(oldApp.getElementById('preview-cache-status').textContent
        .includes('لم يتم التحقق من سلامة فهرس المحتوى'), 'The older snapshot is not presented as verified').toBe(true);

      frame.src = '../index.html?preview=corpus';
      const recoveryAgain = await waitForFrame(frame, 'Offer network recovery', document => {
        const panel = document.getElementById('preview-recovery');
        return panel && !panel.hidden && document;
      }, 120000, true);
      recoveryAgain.getElementById('preview-recover-network').click();
      const recovered = await waitForFrame(frame, 'Recover the preview from the network', document =>
        document.getElementById('app')?.hidden === false && document, 120000, true);
      expect(recovered.getElementById('preview-cache-status').textContent.includes('تم استرداد نسخة المعاينة'),
        'The recovery is disclosed').toBe(true);
      expect(frame.contentWindow.location.search.includes('snapshot='), 'Recovery is not repeated on reload').toBe(false);
      expect((await snapshot.match(manifestUrl.href)).headers.get('x-corpus-preview-manifest-sha256'),
        'The corrupted snapshot is preserved').toBe(`sha256:${'0'.repeat(64)}`);
      expect(await caches.has(legacyName), 'The older snapshot is preserved').toBe(true);
      expect(value(await context.repositories.profiles.list(), 'Read profiles after recovery'),
        'Recovery does not alter profiles').toEqual(profiles);
    } finally {
      frame.remove();
      await snapshot.put(manifestUrl.href, original);
      for (const request of await snapshot.keys()) {
        if (new URL(request.url).pathname === manifestUrl.pathname && !originalKeys.has(request.url)) {
          await snapshot.delete(request);
        }
      }
      await caches.delete(legacyName);
    }
  });

  it('uses the real model and guided pools through the preview UI', async () => {
    const context = await getFixture();
    const data = skillData(context, directionSkillId);
    const frame = document.createElement('iframe');
    frame.src = `${simulatedPreviewUrl}&simulated-speech=1`;
    document.body.append(frame);
    let completed = false;
    try {
      const app = await waitForFrame(frame, 'Preview app startup',
        document => document.getElementById('app')?.hidden === false && document, 120000);
      expect(Boolean(frame.contentWindow.__testCorpusSpeech), 'The simulated voice is installed at startup').toBe(true);
      expect(frame.contentWindow.speechSynthesis.getVoices()
        .some(voice => voice.localService && voice.lang.startsWith('ar')), 'The startup voice is local and Arabic')
        .toBe(true);
      expect(app.getElementById('preview-banner').hidden, 'Visible unreviewed banner').toBe(false);
      expect(app.getElementById('preview-banner').textContent.includes('نسخة تجريبية للاستكشاف'), 'Preview label').toBe(true);
      expect(app.getElementById('preview-banner').textContent.includes('قيد المراجعة'), 'Unreviewed content notice').toBe(true);
      expect(app.querySelectorAll('#profiles-list button').length, 'Production profile is not listed').toBe(0);
      expect(app.getElementById('restore-file').disabled, 'Production import disabled').toBe(true);
      app.getElementById('create-profile').click();
      const profileButton = await waitForFrame(frame, 'Preview profile creation',
        document => document.querySelector('#profiles-list button'));
      const profiles = value(await context.repositories.profiles.list(), 'Read preview profiles');
      expect(profiles.length, 'One UI preview profile').toBe(1);
      profileButton.click();
      const skillSelect = await waitForFrame(frame, 'Open preview workspace', document =>
        !document.getElementById('workspace').hidden && document.getElementById('preview-skill'));
      skillSelect.value = directionSkillId;
      skillSelect.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      const modelButton = await waitForFrame(frame, 'Find actual print model activity', document =>
        document.querySelector(`[data-activity-id="${data.activities.model.id}"]`));
      modelButton.click();
      for (const [index, entry] of data.assessmentPool.teachingSet.entries()) {
        await waitForFrame(frame, `Render real model item ${index + 1}`, document =>
          document.getElementById('activity-progress').dataset.index === String(index + 1)
            && document.querySelector('#activity-reader .reader-text'));
        expect(app.querySelector('#activity-reader .reader-text').textContent, `Model content ${index + 1}`)
          .toBe(context.itemsById.get(entry.content.id).displayText);
        expect(app.getElementById('activity-prompt').textContent, `Model prompt ${index + 1}`)
          .toBe(context.itemsById.get(entry.prompt.id).displayText);
        expect(context.itemsById.get(entry.content.id).authoring.printType, `Model line ${index + 1}`).toBe('line');
        app.getElementById('activity-next').click();
      }
      await waitForFrame(frame, 'Complete model activity',
        document => document.getElementById('activity-feedback').dataset.status === 'completed');
      const scope = value(context.repositories.forProfile({ profileId: profiles[0].id }), 'Open UI learner scope');
      const sessions = value(await scope.list({ store: 'sessions' }), 'Read UI model session');
      expect(sessions.length, 'UI model session count').toBe(1);
      expect(sessions[0].bypassPrerequisites, 'The default UI model uses free exploration').toBe(true);
      expectPractice(sessions[0], data.assessmentPool.teachingSet, 'UI model pool');
      expect(sessions[0].modelEvents.length, 'Saved UI model completions').toBe(data.assessmentPool.teachingSet.length);
      const state = value(await scope.get({
        store: 'skillStates', key: [profiles[0].id, directionSkillId]
      }), 'Read UI progress');
      expect(state.state, 'UI model progress').toBe('introduced');
      app.getElementById('activity-leave').click();
      const guidedButton = await waitForFrame(frame, 'Find actual print guided activity', document =>
        document.querySelector(`[data-activity-id="${data.activities.guided.id}"]`));
      guidedButton.click();
      await waitForFrame(frame, 'Render real guided item', document =>
        document.getElementById('activity-progress').dataset.index === '1'
          && document.getElementById('activity-acknowledge'));
      const entry = data.assessmentPool.practiceSet[0];
      expect(app.querySelector('#activity-reader .reader-text').textContent, 'Guided content')
        .toBe(context.itemsById.get(entry.content.id).displayText);
      expect(app.getElementById('activity-prompt').textContent, 'Guided prompt')
        .toBe(context.itemsById.get(entry.prompt.id).displayText);
      expect(context.itemsById.get(entry.content.id).authoring.printType, 'Guided line').toBe('line');
      app.getElementById('activity-acknowledge').click();
      await waitForFrame(frame, 'Save guided acknowledgement', document =>
        document.getElementById('activity-feedback').dataset.status === 'answered');
      const attempts = value(await scope.list({ store: 'attempts' }), 'Read UI guided attempt');
      expect(attempts.length, 'One UI guided attempt').toBe(1);
      expect(attempts[0].item, 'Saved guided item').toEqual(entry.content);
      expect(attempts[0].firstResponse.outcome, 'Guided response remains unscored').toBe('unscored');
      expect(value(await scope.get({
        store: 'skillStates', key: [profiles[0].id, directionSkillId]
      }), 'Read UI practice progress').state, 'UI guided progress').toBe('practicing');
      context.previewFrame = frame;
      context.uiProfileId = profiles[0].id;
      completed = true;
      await note('The preview UI used real line model and guided content and saved unscored practice.');
    } finally {
      if (!completed) frame.remove();
    }
  });

  it('opens the real prerequisite from a blocked letter check and explores syllables without scoring', async () => {
    const context = await getFixture();
    const frame = document.createElement('iframe');
    const learner = await newLearner(context);
    try {
      const app = await openProfilePreview(context, learner, frame, 'prerequisite navigation');
      const before = await rawProfileProgress(context.database, learner.profile.id);
      app.getElementById('choose-letters').click();
      const letter = skillData(context, letterSkillId);
      const direction = skillData(context, directionSkillId);
      const check = await waitForFrame(frame, 'Find the blocked letter check', document => {
        const button = document.querySelector(`[data-activity-id="${letter.activities.assessment.id}"]`);
        return button?.disabled && button;
      });
      app.getElementById('checks-disclosure').open = true;
      const prerequisite = check.closest('li').querySelector(`[data-prerequisite-skill-id="${directionSkillId}"]`);
      expect(Boolean(prerequisite), 'The real direction prerequisite has a direct action').toBe(true);
      prerequisite.click();
      const directionCheck = await waitForFrame(frame, 'Open the real direction prerequisite', document => {
        const button = document.querySelector(`[data-activity-id="${direction.activities.assessment.id}"]`);
        return document.getElementById('preview-skill').value === directionSkillId && button;
      });
      expect(app.getElementById('preview-category').value, 'The prerequisite category follows the skill').toBe('print');
      expect(app.getElementById('checks-disclosure').open, 'Independent checks are visible').toBe(true);
      expect(directionCheck.disabled, 'The direction check remains subject to its own requirements').toBe(false);
      expect(await rawProfileProgress(context.database, learner.profile.id), 'Navigation does not create evidence')
        .toEqual(before);
      app.getElementById('return-to-skill').click();
      await waitForFrame(frame, 'Return to the blocked letter check', document => {
        const button = document.querySelector(`[data-activity-id="${letter.activities.assessment.id}"]`);
        return document.getElementById('preview-skill').value === letterSkillId && button?.disabled;
      });
      app.getElementById('chooser-back').click();
      await waitForFrame(frame, 'Return to home choices', document => !document.getElementById('home-choices').hidden);
      app.getElementById('choose-decoding').click();
      const syllable = skillData(context, 'ar.blend.cv');
      const model = await waitForFrame(frame, 'Open free syllable practice', document => {
        const button = document.querySelector(`[data-activity-id="${syllable.activities.model.id}"]`);
        return document.getElementById('preview-skill').value === syllable.skill.id
          && document.getElementById('free-practice').checked && button && !button.disabled && button;
      });
      model.click();
      await waitForFrame(frame, 'Present a real syllable', document =>
        document.getElementById('activity-progress').dataset.index === '1');
      const after = await rawProfileProgress(context.database, learner.profile.id);
      const session = after.sessions.find(record => record.activity.id === syllable.activities.model.id);
      expect(session?.bypassPrerequisites, 'The discovery session is explicitly free practice').toBe(true);
      expect(after.attempts.length, 'Opening discovery does not record a score').toBe(0);
      expect(after.skillStates.length, 'Opening discovery does not invent mastery').toBe(0);
    } finally {
      frame.remove();
      value(await context.repositories.profiles.delete({ profileId: learner.profile.id, confirmed: true }),
        'Delete prerequisite navigation profile');
    }
  });

  it('illustrates real page, cover and spread activities offline', async () => {
    const context = await getFixture();
    const frame = context.previewFrame;
    if (!frame || !context.uiProfileId) throw new Error('The preview UI flow must complete first');
    const app = frame.contentDocument;
    const learner = {
      profile: { id: context.uiProfileId },
      scope: value(context.repositories.forProfile({ profileId: context.uiProfileId }), 'Open UI learner scope')
    };
    const progressStores = ['attempts', 'skillStates', 'reviewSchedules', 'reviewEvents'];
    const progress = await Promise.all(progressStores.map(store => scopedRecords(learner, store)));
    app.getElementById('activity-leave').click();
    await waitForFrame(frame, 'Return to preview home', document => !document.getElementById('home-page').hidden);
    const skillSelect = app.getElementById('preview-skill');

    const cases = [
      { skillId: printSkillId, mode: 'model', type: 'page' },
      { skillId: printSkillId, mode: 'guided', type: 'page' },
      { skillId: printSkillId, mode: 'assessment', type: 'page' },
      { skillId: bookSkillId, mode: 'model', type: 'cover' },
      { skillId: bookSkillId, mode: 'guided', type: 'spread' }
    ];
    for (const { skillId, mode, type } of cases) {
      const label = `${skillId} ${mode} ${type}`;
      const data = skillData(context, skillId);
      const sourceId = mode === 'assessment'
        ? data.assessmentPool.assessmentSets.find(set => set.setId === 'A1').contentIds[0]
        : data.assessmentPool[mode === 'model' ? 'teachingSet' : 'practiceSet'][0].content.id;
      expect(context.itemsById.get(sourceId)?.authoring?.printType, `${label} source ${sourceId}`).toBe(type);
      if (skillSelect.value !== skillId) {
        skillSelect.value = skillId;
        skillSelect.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      }
      const activity = data.activities[mode];
      const button = await waitForFrame(frame, `Find ${label} activity`, document =>
        document.querySelector(`[data-activity-id="${activity.id}"]`));
      button.click();
      const book = await waitForFrame(frame, `Show illustrated ${label}`, document =>
        document.querySelector('#activity-reader .print-book'));
      expect(app.getElementById('activity-media-missing').hidden, `${label} needs no missing-media warning`).toBe(true);
      const regions = [...book.querySelectorAll('[data-print-target]')];
      expect(regions.length > 1, `${label} shows picture and text regions`).toBe(true);
      expect(regions.every(region => region.tagName === (mode === 'assessment' ? 'DIV' : 'BUTTON')),
        `${label} regions are tappable only in practice`).toBe(true);
      const returnButton = app.getElementById('activity-leave');
      expect(unavailable(returnButton), `${label} offers a return`).toBe(false);
      const sessions = await scopedRecords(learner, 'sessions');
      const session = sessions.find(item => item.skillId === skillId && item.mode === mode);
      if (session) {
        const selected = session.current?.item || session.selection.items[0].content;
        expect(context.itemsById.get(selected.id).authoring.printType, `${label} uses real corpus content`).toBe(type);
        expect(Boolean(session.completedAt), `${label} session is incomplete`).toBe(false);
      }
      if (mode !== 'assessment') {
        regions[0].click();
        expect(app.getElementById('activity-feedback').textContent.trim().length > 0, `${label} region feedback`)
          .toBe(true);
      }
      await navigator.locks.request(`${context.database.name}:write`, { mode: 'exclusive' }, () => {});
      for (const [index, store] of progressStores.entries()) {
        expect(await scopedRecords(learner, store), `${label} viewing leaves ${store} unchanged`).toEqual(progress[index]);
      }
      returnButton.click();
      await waitForFrame(frame, `Return from ${label} activity`,
        document => !document.getElementById('home-page').hidden);
    }
    await note('Book pages, covers and spreads render offline pictogram illustrations without recording evidence.');
  });

  it('opens real word, sentence and story practice through the family UI', async () => {
    const context = await getFixture();
    const cases = [
      { skillId: 'ar.word.recognize-familiar', mode: 'model', kind: 'word' },
      { skillId: 'ar.sentence.read-nominal', mode: 'guided', kind: 'sentence' },
      { skillId: 'ar.fluency.familiar-passage', mode: 'model', kind: 'story' }
    ];
    for (const target of cases) {
      await withFreeUiActivity(context, target.skillId, target.mode, async ({ app, frame, learner, data, session, item }) => {
        expect(item.kind, `${target.skillId} actual UI item`).toBe(target.kind);
        const pool = data.assessmentPool[target.mode === 'model' ? 'teachingSet' : 'practiceSet'];
        expectPractice(session, pool, `${target.skillId} actual UI pool`);
        expect(app.querySelector('#activity-reader .reader-text').textContent, `${item.id} rendered text`)
          .toBe(item.displayText);
        expect(item.mediaIds, `${item.id} has no required media`).toEqual([]);
        expect(app.getElementById('activity-media-missing').hidden, `${item.id} does not need a missing image`).toBe(true);
        if (target.mode === 'model') {
          app.getElementById('activity-next').click();
          await waitForFrame(frame, `Advance ${item.id}`, document =>
            document.getElementById('activity-progress').dataset.index === '2');
          const saved = (await scopedRecords(learner, 'sessions')).find(record => record.id === session.id);
          expect(saved.modelEvents[0].item, `${item.id} saved model event`).toEqual(reference(item));
        } else {
          app.getElementById('activity-acknowledge').click();
          await waitForFrame(frame, `Acknowledge ${item.id}`, document =>
            document.getElementById('activity-feedback').dataset.status === 'answered');
          const attempt = (await scopedRecords(learner, 'attempts')).find(record => record.sessionId === session.id);
          expect(attempt.item, `${item.id} saved guided attempt`).toEqual(reference(item));
          expect(attempt.firstResponse.outcome, `${item.id} remains unscored`).toBe('unscored');
          expect(attempt.independence, `${item.id} is not independent evidence`).toBe('not-applicable');
        }
        await note(`UI displayed ${target.kind} ${item.id} from ${target.skillId} ${target.mode}.`);
      });
    }
  });

  for (const skillId of ['ar.comp.sentence-meaning', 'ar.comp.text-literal']) {
    it(`plays real ${skillId} guided choices without saving them`, async () => {
      const context = await getFixture();
      await withFreeUiActivity(context, skillId, 'guided', async ({ app, frame, learner, data, session, item }) => {
        const entry = selectedPracticeEntry(data, session, item);
        expect(data.skill.construct, `${skillId} construct`).toBe('reading-comprehension');
        expect(entry.stimulus, `${item.id} actual stimulus`).toBe('text');
        expectPractice(session, data.assessmentPool.practiceSet, `${skillId} actual practice pool`);
        expectQuestionContext(context, app, session, item);
        const buttons = expectPracticeOptions(context, app, entry);
        const wrongId = entry.optionIds.find(id => !entry.correctOptionIds.includes(id));
        const rightId = entry.correctOptionIds[0];
        if (!wrongId || !rightId) throw new Error(`Missing real correct or incorrect choice: ${item.id}`);
        const wrong = buttons.find(button => button.dataset.practiceOptionId === wrongId);
        const right = buttons.find(button => button.dataset.practiceOptionId === rightId);
        const acknowledge = app.getElementById('activity-acknowledge');
        const retry = app.getElementById('activity-practice-retry');
        const feedback = app.getElementById('activity-feedback');
        expect(unavailable(acknowledge), `${item.id} parent can skip or validate`).toBe(false);
        expect(acknowledge.textContent.includes('تخط'), `${item.id} skip is explicit`).toBe(true);
        expect(retry.hidden, `${item.id} retry initially hidden`).toBe(true);
        expect(app.getElementById('activity-options').textContent.includes('لا تُحفظ الاختيارات'),
          `${item.id} choices are explicitly unsaved`).toBe(true);
        const before = await progressRecords(learner);

        wrong.click();
        expect(feedback.dataset.status, `${item.id} gentle incorrect feedback`).toBe('practice-incorrect');
        expect(retry.hidden, `${item.id} offers another attempt`).toBe(false);
        expect(unavailable(acknowledge), `${item.id} can be skipped after a wrong choice`).toBe(false);
        expect(await progressRecords(learner), `${item.id} incorrect choice writes nothing`).toEqual(before);
        retry.click();
        expect(feedback.dataset.status, `${item.id} retry clears feedback`).toBe('');
        expect(retry.hidden, `${item.id} retry resets`).toBe(true);
        expect(await progressRecords(learner), `${item.id} retry writes nothing`).toEqual(before);
        right.click();
        expect(feedback.dataset.status, `${item.id} positive correct feedback`).toBe('practice-correct');
        expect(unavailable(acknowledge), `${item.id} can be validated after a correct choice`).toBe(false);
        expect(await progressRecords(learner), `${item.id} correct choice writes nothing`).toEqual(before);

        acknowledge.click();
        await waitForFrame(frame, `Validate ${item.id}`, document =>
          document.getElementById('activity-feedback').dataset.status === 'answered');
        expect(feedback.textContent.includes('لم تُحفظ الاختيارات'), `${item.id} saved only acknowledgement`).toBe(true);
        const after = await progressRecords(learner);
        const attempts = after.attempts.filter(attempt => attempt.sessionId === session.id);
        expect(attempts.length, `${item.id} one saved acknowledgement`).toBe(1);
        expect(attempts[0].item, `${item.id} acknowledgement item`).toEqual(reference(item));
        expect(attempts[0].firstResponse, `${item.id} no choice saved`)
          .toEqual({ value: 'acknowledged', outcome: 'unscored' });
        expect(attempts[0].independence, `${item.id} is not evidence`).toBe('not-applicable');
        expect(Object.hasOwn(attempts[0], 'assessment'), `${item.id} is not an assessment`).toBe(false);
        expect((after.sessions.find(record => record.id === session.id).followUps || []),
          `${item.id} has no saved retry`).toEqual([]);
        const state = after.skillStates.find(record => record.skillId === skillId);
        expect(state.state, `${item.id} only records practice`).toBe('practicing');
        expect(state.independentAttemptIds, `${item.id} adds no independent evidence`).toEqual([]);
        expect(state.demonstratedAt, `${item.id} adds no mastery`).toBe(undefined);
        expect(after.reviewSchedules, `${item.id} adds no review schedule`).toEqual(before.reviewSchedules);
        expect(after.reviewEvents, `${item.id} adds no review event`).toEqual(before.reviewEvents);

        app.getElementById('activity-next').click();
        await waitForFrame(frame, `Present the next ${skillId} question`, document =>
          document.getElementById('activity-progress').dataset.index === '2');
        const second = data.assessmentPool.practiceSet[1];
        expectPracticeOptions(context, app, second);
        app.getElementById('activity-acknowledge').click();
        await waitForFrame(frame, `Skip the next ${skillId} question`, document =>
          document.getElementById('activity-feedback').dataset.status === 'answered');
        const skipped = (await scopedRecords(learner, 'attempts'))
          .find(attempt => attempt.sessionId === session.id && attempt.item.id === second.content.id);
        expect(skipped.firstResponse, `${second.content.id} can be skipped without a choice`)
          .toEqual({ value: 'acknowledged', outcome: 'unscored' });
        expect(skipped.independence, `${second.content.id} skip is not evidence`).toBe('not-applicable');
        await note(`Played and retried real ${item.id}; only guided acknowledgements were saved.`);
      });
    });
  }

  it('keeps acknowledgement available when real practice choices are incomplete or inconsistent', async () => {
    const context = await getFixture();
    const frame = context.previewFrame;
    const skillId = 'ar.comp.story-sequence';
    const entries = skillData(context, skillId).assessmentPool.practiceSet;
    const unreadableOptionId = entries[2].optionIds[0];
    const nativeClone = frame.contentWindow.structuredClone;
    frame.contentWindow.structuredClone = function (...args) {
      const copy = nativeClone.apply(this, args);
      if (Array.isArray(copy)) {
        for (const entry of copy) {
          if (!Array.isArray(entry?.optionIds)) continue;
          if (entry.content.id === entries[0].content.id) delete entry.correctOptionIds;
          if (entry.content.id === entries[1].content.id) {
            entry.correctOptionIds = [entry.optionIds.find(id => !entry.correctOptionIds.includes(id))];
          }
          if (entry.content.id === entries[3].content.id) entry.stimulus = 'audio';
        }
      } else if (copy?.id === unreadableOptionId) {
        copy.displayText = '';
      }
      return copy;
    };
    try {
      await withFreeUiActivity(context, skillId, 'guided', async ({ app, learner, session }) => {
        for (const [index, entry] of entries.slice(0, 4).entries()) {
          expect(app.querySelectorAll('[data-practice-option-id]').length, `${entry.content.id} hides invalid choices`)
            .toBe(0);
          const warning = app.getElementById('activity-practice-unavailable');
          if (index < 3) {
            expect(Boolean(warning), `${entry.content.id} explains unavailable choices`).toBe(true);
            expect(warning.textContent.includes('ناقصة أو غير متسقة'), `${entry.content.id} explicit data warning`)
              .toBe(true);
          } else {
            expect(warning, `${entry.content.id} audio is outside reading-choice scope`).toBe(null);
          }
          const acknowledge = app.getElementById('activity-acknowledge');
          expect(unavailable(acknowledge), `${entry.content.id} can still be skipped`).toBe(false);
          acknowledge.click();
          await waitForFrame(frame, `Acknowledge unavailable ${entry.content.id}`, document =>
            document.getElementById('activity-feedback').dataset.status === 'answered');
          const saved = (await scopedRecords(learner, 'attempts'))
            .find(attempt => attempt.sessionId === session.id && attempt.item.id === entry.content.id);
          expect(saved.firstResponse, `${entry.content.id} stores only acknowledgement`)
            .toEqual({ value: 'acknowledged', outcome: 'unscored' });
          app.getElementById('activity-next').click();
          await waitForFrame(frame, `Present item ${index + 2} after unavailable choices`, document =>
            document.getElementById('activity-progress').dataset.index === String(index + 2));
        }
        expectPracticeOptions(context, app, entries[4]);
        expect(app.getElementById('activity-practice-unavailable'), 'Next valid question recovers normally').toBe(null);
        const { FoundationError } = await frame.contentWindow.eval('import("../src/core/result.js")');
        const cloneWithIncompleteChoices = frame.contentWindow.structuredClone;
        const injected = [
          { index: 6, error: new FoundationError('INVALID_INPUT', 'Practice pool is unavailable'), hit: false },
          { index: 7, error: new frame.contentWindow.TypeError('Unexpected pool failure'), hit: false }
        ];
        frame.contentWindow.structuredClone = function (...args) {
          const copy = cloneWithIncompleteChoices.apply(this, args);
          const failure = injected.find(candidate =>
            !candidate.hit && app.getElementById('activity-progress').dataset.index === String(candidate.index)
              && Array.isArray(copy)
              && copy.some(entry => entry?.content?.id === entries[candidate.index - 1].content.id));
          if (failure) {
            failure.hit = true;
            throw failure.error;
          }
          return copy;
        };
        app.getElementById('activity-acknowledge').click();
        await waitForFrame(frame, 'Acknowledge valid question', document =>
          document.getElementById('activity-feedback').dataset.status === 'answered');
        app.getElementById('activity-next').click();
        await waitForFrame(frame, 'Present unavailable practice pool', document =>
          document.getElementById('activity-progress').dataset.index === '6');
        expect(injected[0].hit, 'Expected pool error was exercised').toBe(true);
        expect(Boolean(app.getElementById('activity-practice-unavailable')), 'Missing pool remains explicit').toBe(true);
        app.getElementById('activity-acknowledge').click();
        await waitForFrame(frame, 'Acknowledge unavailable pool', document =>
          document.getElementById('activity-feedback').dataset.status === 'answered');
        app.getElementById('activity-next').click();
        await waitForFrame(frame, 'Report unexpected pool error', document =>
          !document.getElementById('notice').hidden, 30000, true);
        expect(injected[1].hit, 'Unexpected pool error was exercised').toBe(true);
        expect(app.getElementById('notice').textContent.includes('UNEXPECTED_ERROR'),
          'Programming errors reach the standard error interface').toBe(true);
        await note('Missing answers, inconsistent answers, missing labels and non-text stimuli failed closed.');
      });
    } finally {
      frame.contentWindow.structuredClone = nativeClone;
    }
  });

  it('does not add the reading-choice game to guided listening', async () => {
    const context = await getFixture();
    await withFreeUiActivity(context, listeningSkillId, 'guided', async ({ app, data, session, item }) => {
      const entry = selectedPracticeEntry(data, session, item);
      expect(data.skill.construct, 'Listening construct').toBe('listening-comprehension');
      expect(entry.stimulus, 'Real listening practice stimulus').toBe('audio');
      expect(app.querySelectorAll('[data-practice-option-id]').length, 'No reading-choice buttons').toBe(0);
      expect(app.getElementById('activity-practice-retry'), 'No reading-choice retry').toBe(null);
      expect(unavailable(app.getElementById('activity-acknowledge')), 'Listening acknowledgement remains').toBe(false);
    });
  });

  it('keeps ordinary guided word practice unscored and hides its answer source in assessment', async () => {
    const context = await getFixture();
    const previousTime = now;
    const frame = document.createElement('iframe');
    try {
      at(Date.now() - day);
      const learner = await newLearner(context);
      const data = skillData(context, 'ar.comp.word-meaning');
      await seedAssessmentPrerequisites(context, learner, data);
      frame.src = '../index.html?preview=corpus';
      document.body.append(frame);
      const app = await waitForFrame(frame, 'Open isolated assessment preview', document =>
        document.getElementById('app')?.hidden === false && document, 120000);
      const profiles = value(await context.repositories.profiles.list(), 'Read assessment fixture profiles');
      const profileIndex = profiles.findIndex(profile => profile.id === learner.profile.id);
      if (profileIndex < 0) throw new Error('Assessment fixture profile is missing');
      const profileButtons = await waitForFrame(frame, 'Find assessment fixture profile', document => {
        const buttons = [...document.querySelectorAll('#profiles-list button')];
        return buttons.length === profiles.length && buttons;
      });
      profileButtons[profileIndex].click();
      await waitForFrame(frame, 'Open assessment fixture workspace', document =>
        !document.getElementById('workspace').hidden);
      app.getElementById('choose-free').click();
      await waitForFrame(frame, 'Open assessment fixture chooser', document =>
        !document.getElementById('activity-chooser').hidden && document.getElementById('free-practice').checked);
      const freePractice = app.getElementById('free-practice');
      freePractice.checked = false;
      freePractice.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      await choosePreviewSkill(frame, data.skill.id);
      const guidedButton = await waitForFrame(frame, 'Find ordinary word-meaning practice', document => {
        const button = document.querySelector(`[data-activity-id="${data.activities.guided.id}"]`);
        return button && !unavailable(button) && button;
      });
      guidedButton.click();
      await waitForFrame(frame, 'Present ordinary word-meaning practice', document =>
        document.getElementById('activity-progress').dataset.index === '1'
          && document.getElementById('activity-acknowledge'));
      const guided = (await scopedRecords(learner, 'sessions'))
        .find(session => session.activity.id === data.activities.guided.id && !session.bypassPrerequisites);
      if (!guided?.current) throw new Error('Missing ordinary guided session');
      expectPractice(guided, data.assessmentPool.practiceSet, 'Ordinary real guided pool');
      const item = value(context.catalog.get(guided.current.item), 'Read guided word question');
      const entry = selectedPracticeEntry(data, guided, item);
      const source = expectQuestionContext(context, app, guided, item);
      expect(entry.stimulus, 'Real word question is written').toBe('text');
      expect(entry.correctOptionIds.includes(source.id), 'Word source is a real correct option').toBe(true);
      const buttons = expectPracticeOptions(context, app, entry);
      expect(buttons.some(button => button.textContent === source.displayText),
        'The answer remains among the real options').toBe(true);
      const beforeChoices = await progressRecords(learner);
      buttons.find(button => !entry.correctOptionIds.includes(button.dataset.practiceOptionId)).click();
      expect(app.getElementById('activity-feedback').dataset.status, 'Ordinary wrong choice feedback')
        .toBe('practice-incorrect');
      app.getElementById('activity-practice-retry').click();
      buttons.find(button => entry.correctOptionIds.includes(button.dataset.practiceOptionId)).click();
      expect(app.getElementById('activity-feedback').dataset.status, 'Ordinary correct choice feedback')
        .toBe('practice-correct');
      expect(await progressRecords(learner), 'Ordinary guided UI choices write nothing').toEqual(beforeChoices);

      for (let index = 0; index < guided.selection.items.length; index++) {
        await waitForFrame(frame, `Present ordinary guided item ${index + 1}`, document =>
          document.getElementById('activity-progress').dataset.index === String(index + 1)
            && document.getElementById('activity-acknowledge'));
        app.getElementById('activity-acknowledge').click();
        await waitForFrame(frame, `Validate ordinary guided item ${index + 1}`, document =>
          document.getElementById('activity-feedback').dataset.status === 'answered');
        expect(app.getElementById('activity-feedback').textContent.includes('لم تُحفظ الاختيارات'),
          `Ordinary guided item ${index + 1} records no choices`).toBe(true);
        app.getElementById('activity-next').click();
      }
      await waitForFrame(frame, 'Complete ordinary guided practice', document =>
        document.getElementById('activity-feedback').dataset.status === 'completed');
      expect(app.getElementById('activity-feedback').textContent.includes('لم تُحفظ الاختيارات'),
        'Guided completion does not claim choices were saved').toBe(true);
      const afterGuided = await progressRecords(learner);
      const guidedAttempts = afterGuided.attempts.filter(attempt => attempt.sessionId === guided.id);
      expect(guidedAttempts.length, 'One acknowledgement per ordinary guided item').toBe(guided.selection.items.length);
      expect(guidedAttempts.every(attempt => attempt.firstResponse.value === 'acknowledged'
        && attempt.firstResponse.outcome === 'unscored' && attempt.independence === 'not-applicable'),
      'Ordinary guided responses remain unscored and non-independent').toBe(true);
      const state = afterGuided.skillStates.find(record => record.skillId === data.skill.id);
      expect(state.state, 'Ordinary guided progress').toBe('practicing');
      expect(state.independentAttemptIds, 'Ordinary guided practice adds no evidence').toEqual([]);
      expect(state.demonstratedAt, 'Ordinary guided practice adds no mastery').toBe(undefined);
      expect(afterGuided.reviewSchedules, 'Ordinary guided practice adds no review schedule').toEqual([]);
      expect(afterGuided.reviewEvents, 'Ordinary guided practice adds no review event').toEqual([]);

      app.getElementById('activity-leave').click();
      await waitForFrame(frame, 'Return to assessment fixture chooser', document =>
        !document.getElementById('home-page').hidden);
      await choosePreviewSkill(frame, data.skill.id);
      app.getElementById('checks-disclosure').open = true;
      const assessmentButton = await waitForFrame(frame, 'Find real word-meaning assessment', document => {
        const button = document.querySelector(`[data-activity-id="${data.activities.assessment.id}"]`);
        return button && !unavailable(button) && button;
      });
      assessmentButton.click();
      await waitForFrame(frame, 'Present real word-meaning assessment', document =>
        document.getElementById('activity-progress').dataset.index === '1'
          && document.querySelector('#activity-options [data-option-id]'));
      const assessment = (await scopedRecords(learner, 'sessions'))
        .find(session => session.activity.id === data.activities.assessment.id && !session.completedAt);
      if (!assessment?.current) throw new Error('Missing real assessment session');
      const assessedItem = value(context.catalog.get(assessment.current.item), 'Read assessment word question');
      const assessedSource = expectQuestionContext(context, app, assessment, assessedItem);
      const selected = assessment.selection.items.find(candidate =>
        candidate.content.id === assessedItem.id && candidate.content.version === assessedItem.version);
      const blueprintItem = data.check.items.find(candidate =>
        candidate.content.id === assessedItem.id && candidate.content.version === assessedItem.version);
      expect(blueprintItem.correctOptionIds.includes(assessedSource.id), 'Assessment source is an answer').toBe(true);
      expect(Object.hasOwn(selected, 'correctOptionIds'), 'Assessment selection contains no answer key').toBe(false);
      expect(app.querySelectorAll('[data-practice-option-id]').length, 'Assessment has no practice choices').toBe(0);
      expect(app.getElementById('activity-practice-retry'), 'Assessment has no practice retry').toBe(null);
      expect(app.getElementById('activity-acknowledge'), 'Assessment has no guided acknowledgement').toBe(null);
      expect(app.getElementById('activity-feedback').dataset.status, 'Assessment gives no early feedback').toBe('');
      const options = [...app.querySelectorAll('#activity-options [data-option-id]')];
      expect(options.map(button => button.dataset.optionId), 'Assessment keeps the real selected options')
        .toEqual(selected.optionIds);
      expect(options.some(button => button.textContent === assessedSource.displayText),
        'Assessment keeps the answer among its options').toBe(true);

      app.getElementById('activity-leave').click();
      await waitForFrame(frame, 'Return before testing an answer-source prompt', document =>
        !document.getElementById('home-page').hidden);
      const resume = await waitForFrame(frame, 'Find resumable word assessment', document => {
        const button = document.querySelector(`[data-activity-id="${data.activities.assessment.id}"]`);
        return button && !unavailable(button) && button;
      });
      const nativeClone = frame.contentWindow.structuredClone;
      frame.contentWindow.structuredClone = function (...args) {
        const copy = nativeClone.apply(this, args);
        if (copy?.id === selected.prompt.id && copy.version === selected.prompt.version) {
          return nativeClone.call(this, assessedSource);
        }
        return copy;
      };
      try {
        resume.click();
        await waitForFrame(frame, 'Render an answer-source prompt', document =>
          document.getElementById('activity-progress').dataset.index === '1'
            && document.querySelector('#activity-options [data-option-id]'));
        expect(app.getElementById('activity-prompt').textContent, 'A prompt resolving to the answer source is hidden')
          .toBe('');
        expect(app.querySelectorAll('#activity-options [data-option-id]').length,
          'Suppressing that prompt keeps assessment options').toBe(selected.optionIds.length);
      } finally {
        frame.contentWindow.structuredClone = nativeClone;
      }

      const wrong = [...app.querySelectorAll('#activity-options [data-option-id]')]
        .find(button => !blueprintItem.correctOptionIds.includes(button.dataset.optionId));
      if (!wrong) throw new Error(`Missing real assessment distractor: ${assessedItem.id}`);
      wrong.click();
      await waitForFrame(frame, 'Save independent assessment response', document =>
        document.getElementById('activity-feedback').dataset.status === 'answered');
      expect(app.getElementById('activity-feedback').textContent.includes('حُفظت الإجابة الأولى'),
        'Assessment keeps its existing neutral response').toBe(true);
      const assessed = (await scopedRecords(learner, 'attempts')).find(attempt => attempt.sessionId === assessment.id);
      expect(assessed.firstResponse, 'Assessment still saves and scores the selected answer')
        .toEqual({ value: wrong.dataset.optionId, outcome: 'incorrect' });
      expect(assessed.independence, 'Assessment remains independent').toBe('independent');

      const sentence = skillData(context, 'ar.comp.sentence-meaning');
      await seedAssessmentPrerequisites(context, learner, sentence);
      app.getElementById('activity-leave').click();
      await waitForFrame(frame, 'Return before sentence assessment', document =>
        !document.getElementById('home-page').hidden);
      await choosePreviewSkill(frame, sentence.skill.id);
      app.getElementById('checks-disclosure').open = true;
      const sentenceButton = await waitForFrame(frame, 'Find real sentence assessment', document => {
        const button = document.querySelector(`[data-activity-id="${sentence.activities.assessment.id}"]`);
        return button && !unavailable(button) && button;
      });
      sentenceButton.click();
      await waitForFrame(frame, 'Present real sentence assessment', document =>
        document.getElementById('activity-progress').dataset.index === '1'
          && document.querySelector('#activity-options [data-option-id]'));
      const sentenceSession = (await scopedRecords(learner, 'sessions'))
        .find(session => session.activity.id === sentence.activities.assessment.id && !session.completedAt);
      if (!sentenceSession?.current) throw new Error('Missing real sentence assessment session');
      const sentenceItem = value(context.catalog.get(sentenceSession.current.item), 'Read sentence assessment question');
      expect(expectQuestionContext(context, app, sentenceSession, sentenceItem).kind,
        'Sentence assessment keeps its full real source').toBe('sentence');
      expect(app.querySelectorAll('[data-practice-option-id]').length,
        'Sentence assessment has no guided answer game').toBe(0);
      expect(app.getElementById('activity-practice-retry'), 'Sentence assessment has no guided retry').toBe(null);
      await note('Ordinary word practice stayed unscored; word and sentence assessments kept their proper sources.');
    } finally {
      frame.remove();
      at(previousTime);
    }
  });

  it('recommends a real diphthong assessment only after its content prerequisites are demonstrated', async () => {
    const context = await getFixture();
    const previousTime = now;
    const frame = document.createElement('iframe');
    let learner;
    try {
      const fixtureTime = Date.now() - 3 * day;
      at(fixtureTime);
      learner = await newLearner(context);
      const data = skillData(context, 'ar.sukun.diphthong');
      const waw = skillData(context, 'ar.sound.waw');
      const fixtureOptions = {
        excludedSkillIds: [waw.skill.id], timestamp: new Date(fixtureTime).toISOString()
      };
      const required = await seedAssessmentPrerequisites(context, learner, data, fixtureOptions);
      await seedAssessmentPrerequisites(context, learner, waw, fixtureOptions);
      expect(required.has(waw.skill.id), 'Real diphthong content requires waw').toBe(true);
      expect(data.activities.independent, 'The corpus has one independent assessment activity').toBe(undefined);

      at(fixtureTime + day);
      const firstWaw = await start(context, learner, waw.activities.assessment, 'First waw assessment');
      const firstWawResult = await complete(context, learner, firstWaw, waw.check, 'First waw assessment');
      expect(firstWawResult.state.state, 'One waw assessment is not mastery').toBe('learning');
      expect(firstWawResult.state.demonstratedAt, 'Waw is not yet demonstrated').toBe(undefined);

      const app = await openProfilePreview(context, learner, frame, 'isolated diphthong fixture');
      app.getElementById('choose-free').click();
      await waitForFrame(frame, 'Open diphthong chooser', document =>
        !document.getElementById('activity-chooser').hidden && document.getElementById('free-practice').checked);
      const freePractice = app.getElementById('free-practice');
      freePractice.checked = false;
      freePractice.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      await choosePreviewSkill(frame, data.skill.id);
      const guidedButton = await waitForFrame(frame, 'Find ordinary diphthong practice', document => {
        const button = document.querySelector(`[data-activity-id="${data.activities.guided.id}"]`);
        return button && !unavailable(button) && button;
      });
      guidedButton.click();
      await waitForFrame(frame, 'Present ordinary diphthong practice', document =>
        document.getElementById('activity-progress').dataset.index === '1'
          && document.getElementById('activity-acknowledge'));
      const guided = (await scopedRecords(learner, 'sessions'))
        .find(session => session.activity.id === data.activities.guided.id && !session.bypassPrerequisites);
      if (!guided?.current) throw new Error('Missing ordinary diphthong session');
      const beforeGuided = await progressRecords(learner);
      const ready = new Set(beforeGuided.skillStates.filter(state => state.state === 'demonstrated')
        .map(state => state.skillId));
      expect([...required].filter(id => id !== waw.skill.id).every(id => ready.has(id)),
        'Other real diphthong prerequisites are demonstrated').toBe(true);
      expect(ready.has(waw.skill.id), 'Waw remains unavailable to the guided pool').toBe(false);
      const practice = blendPool(context, data, data.skill.id, ['CVC', 'CVCC'], 'guided',
        ['diphthong:aw', 'diphthong:ay']);
      const eligible = practice.filter(record => !missingItemPrerequisites(record, ready).length);
      expect(eligible.length > 0 && eligible.length < practice.length, 'Part of the real guided pool is usable')
        .toBe(true);
      expectPractice(guided, eligible.map(record => record.entry), 'Ordinary eligible diphthong pool');

      for (let index = 0; index < guided.selection.items.length; index++) {
        await waitForFrame(frame, `Present diphthong practice item ${index + 1}`, document =>
          document.getElementById('activity-progress').dataset.index === String(index + 1)
            && document.getElementById('activity-acknowledge'));
        app.getElementById('activity-acknowledge').click();
        await waitForFrame(frame, `Acknowledge diphthong item ${index + 1}`, document =>
          document.getElementById('activity-feedback').dataset.status === 'answered');
        app.getElementById('activity-next').click();
      }
      await waitForFrame(frame, 'Complete ordinary diphthong practice', document =>
        document.getElementById('activity-feedback').dataset.status === 'completed');
      const afterGuided = await progressRecords(learner);
      const completed = afterGuided.sessions.find(session => session.id === guided.id);
      expect(Boolean(completed.completedAt), 'The guided session is complete').toBe(true);
      const guidedAttempts = afterGuided.attempts.filter(attempt => attempt.sessionId === guided.id);
      expect(guidedAttempts.length, 'Every guided item was acknowledged').toBe(guided.selection.items.length);
      expect(guidedAttempts.every(attempt => attempt.firstResponse.outcome === 'unscored'
        && attempt.independence === 'not-applicable'), 'Guided responses are not independent evidence').toBe(true);
      const state = afterGuided.skillStates.find(record => record.skillId === data.skill.id);
      expect(state.state, 'Guided diphthong state').toBe('practicing');
      expect(state.independentAttemptIds, 'Guided practice creates no independent evidence').toEqual([]);
      expect(state.demonstratedAt, 'Guided practice does not demonstrate mastery').toBe(undefined);

      const choices = realAssessmentChoices(context, data, afterGuided);
      expect(choices.length, 'Both real assessment sets are checked').toBe(2);
      const awRequirement = data.check.featureRequirements.find(requirement => requirement.feature === 'diphthong:aw');
      if (!awRequirement) throw new Error('The real assessment does not require the aw feature');
      for (const { set, eligible: candidates, selection } of choices) {
        expect(candidates.length >= data.check.itemCount, `${set.setId} has enough individual candidates`).toBe(true);
        expect(candidates.filter(entry => entry.featureTags.includes('diphthong:aw')).length < awRequirement.minCount,
          `${set.setId} cannot satisfy the aw balance`).toBe(true);
        errorCode(selection, 'INSUFFICIENT_CONTENT', `${set.setId} cannot select a balanced assessment`);
      }
      app.getElementById('activity-leave').click();
      const evidenceWording = 'بعد التدريب، يمكن تجربة نشاط مستقل.';
      const supportWording = 'نحتاج إلى مزيد من التدريب أو الأدلة.';
      const blockedRecommendations = await waitForFrame(frame, 'Render recommendations with waw unavailable', document => {
        const recommendations = document.getElementById('recommendations');
        const button = document.querySelector(`[data-activity-id="${data.activities.guided.id}"]`);
        return !document.getElementById('home-page').hidden && button
          && recommendations.textContent.includes(supportWording) && recommendations;
      });
      expect(blockedRecommendations.textContent.includes(evidenceWording),
        'An impossible diphthong assessment is not recommended').toBe(false);
      expect(blockedRecommendations.querySelector(
        `[data-recommendation-activity-id="${data.activities.assessment.id}"]`
      ), 'An impossible assessment has no recommendation action').toBe(null);

      at(Date.now());
      const secondWaw = await start(context, learner, waw.activities.assessment, 'Second waw assessment');
      expect(Date.parse(secondWaw.startedAt) - Date.parse(firstWawResult.session.completedAt) >= day,
        'Waw assessments are separated by at least one day').toBe(true);
      expect(secondWaw.selection.items.every(item => !selectedIds(firstWaw).includes(item.content.id)),
        'Waw assessments use fresh items').toBe(true);
      const secondWawResult = await complete(context, learner, secondWaw, waw.check, 'Second waw assessment');
      expect(secondWawResult.state.state, 'Two independent waw assessments demonstrate the prerequisite')
        .toBe('demonstrated');
      expect(secondWawResult.state.sessionIds.length, 'Both waw assessments support mastery').toBe(2);
      const afterWaw = await progressRecords(learner);
      expect(realAssessmentChoices(context, data, afterWaw).some(choice => choice.selection.ok),
        'The real diphthong assessment can now be selected').toBe(true);

      await choosePreviewSkill(frame, data.skill.id);
      await waitForFrame(frame, 'Render the now-available independent recommendation', document =>
        document.getElementById('recommendations').textContent.includes(evidenceWording));
      app.getElementById('checks-disclosure').open = true;
      const assessmentButton = await waitForFrame(frame, 'Find available diphthong assessment', document => {
        const button = document.querySelector(`[data-activity-id="${data.activities.assessment.id}"]`);
        return button && !unavailable(button) && button;
      });
      expect(assessmentButton.disabled, 'The ordinary assessment control remains available').toBe(false);
      const recommendedButton = await waitForFrame(frame, 'Find the recommended assessment action', document => {
        const button = document.querySelector(`[data-recommendation-activity-id="${data.activities.assessment.id}"]`);
        return button && !unavailable(button) && button;
      });
      expect(recommendedButton.textContent.includes('نتحقق من التقدم'),
        'The recommended action identifies the assessment').toBe(true);
      recommendedButton.click();
      await waitForFrame(frame, 'Present the recommended diphthong assessment', document =>
        !document.getElementById('activity-page').hidden
          && document.getElementById('activity-progress').dataset.index === '1');
      const assessment = (await scopedRecords(learner, 'sessions'))
        .find(session => session.activity.id === data.activities.assessment.id && !session.completedAt);
      if (!assessment?.current) throw new Error('Missing recommended diphthong assessment session');
      expect(assessment.selection.items.length, 'Recommended assessment has the required item count')
        .toBe(data.check.itemCount);
      for (const requirement of data.check.featureRequirements) {
        expect(assessment.selection.items.filter(item => item.featureTags.includes(requirement.feature)).length
          >= requirement.minCount, `Recommended assessment balances ${requirement.feature}`).toBe(true);
      }
      await note('Diphthong assessment became recommendable and playable only after genuine waw mastery.');
    } finally {
      frame.remove();
      at(previousTime);
      if (learner) value(await context.repositories.profiles.delete({
        profileId: learner.profile.id, confirmed: true
      }), 'Delete isolated diphthong fixture profile');
    }
  });

  for (const variant of [
    { name: 'mastery engine', futureSchedule: false },
    { name: 'review rule', futureSchedule: true },
    { name: 'review event', futureEvent: true }
  ]) {
    it(`preserves a future ${variant.name} while isolating its incompatible skill in the UI`, async () => {
      const context = await getFixture();
      const previousTime = now;
      const frame = document.createElement('iframe');
      let learner;
      try {
        const fixtureTime = Date.now() - 3 * day;
        at(fixtureTime);
        learner = await newLearner(context);
        const unknown = skillData(context, 'ar.recognize.waw');
        const dependent = skillData(context, 'ar.sound.waw');
        const unrelated = skillData(context, letterSkillId);
        expect(dependent.skill.prerequisiteSkillIds.includes(unknown.skill.id),
          'The future skill is a real prerequisite of waw sound').toBe(true);
        let protectedState;
        let protectedSchedule;
        let futureEvent;
        if (variant.futureSchedule || variant.futureEvent) {
          await seedAssessmentPrerequisites(context, learner, unknown, { timestamp: now });
          at(fixtureTime + 60000);
          const first = await start(context, learner, unknown.activities.assessment, 'First waw recognition assessment');
          await complete(context, learner, first, unknown.check, 'First waw recognition assessment');
          at(fixtureTime + day + 60000);
          const second = await start(context, learner, unknown.activities.assessment, 'Second waw recognition assessment');
          const demonstrated = await complete(context, learner, second, unknown.check, 'Second waw recognition assessment');
          protectedState = demonstrated.state;
          expect(protectedState.state, 'Recognition prerequisite is genuinely demonstrated').toBe('demonstrated');
          expect(protectedState.sessionIds.length, 'Two independent assessments support recognition mastery').toBe(2);
          protectedSchedule = await savedSchedule(learner, unknown.skill.id);
          expect(Date.parse(protectedSchedule.dueAt) < Date.now(), 'The review would otherwise be due').toBe(true);
          if (variant.futureSchedule) {
            protectedSchedule = { ...protectedSchedule, ruleVersion: 'future-rule' };
            await putRawProgress(context.database, { reviewSchedules: protectedSchedule });
          } else {
            futureEvent = {
              id: `opaque-review-${learner.profile.id}`, profileId: learner.profile.id,
              skillId: unknown.skill.id, ruleVersion: 'future-rule', futurePayload: 'opaque-private-review-data'
            };
            await putRawProgress(context.database, { reviewEvents: futureEvent });
            const indexed = await new Promise((resolve, reject) => {
              const request = context.database.transaction('reviewEvents').objectStore('reviewEvents')
                .index('profileId_skillId_completedAt').getAll(IDBKeyRange.bound(
                  [learner.profile.id, unknown.skill.id], [learner.profile.id, unknown.skill.id, []]
                ));
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            expect(indexed.some(event => event.id === futureEvent.id), 'The opaque event has no temporal index entry')
              .toBe(false);
          }
        } else {
          protectedState = {
            profileId: learner.profile.id, skillId: unknown.skill.id, skillVersion: unknown.skill.version,
            state: 'future-state', confidence: 'high', independentAttemptIds: [], sessionIds: [],
            reasonCodes: ['future-rule'], engineVersion: '999', computedAt: now, demonstratedAt: now
          };
          await putRawProgress(context.database, { skillStates: protectedState });
        }
        const before = await rawProfileProgress(context.database, learner.profile.id);
        expect(before.skillStates.find(state => state.skillId === unknown.skill.id),
          'The saved state is preserved without conversion').toEqual(protectedState);
        expect(before.reviewSchedules.find(schedule => schedule.skillId === unknown.skill.id),
          'The schedule is stored without conversion').toEqual(protectedSchedule);
        if (futureEvent) {
          expect(before.reviewEvents.find(event => event.id === futureEvent.id), 'The opaque event is stored intact')
            .toEqual(futureEvent);
        }

        const app = await openProfilePreview(context, learner, frame, `future ${variant.name} fixture`);
        await waitForFrame(frame, 'Report incompatible evidence on home', document =>
          document.getElementById('content-status').textContent.includes('إصدار مختلف'));
        if (protectedSchedule) {
          expect(app.querySelector(`[data-due-activity-id="${unknown.activities.review.id}"]`),
            'An unsupported review is not presented as due').toBe(null);
        }
        if (futureEvent) {
          expect(app.body.textContent.includes(futureEvent.futurePayload), 'Opaque event data is not displayed').toBe(false);
        }
        app.getElementById('choose-free').click();
        await waitForFrame(frame, 'Open the future version chooser', document =>
          !document.getElementById('activity-chooser').hidden && document.getElementById('free-practice').checked);
        await choosePreviewSkill(frame, unknown.skill.id);
        await waitForFrame(frame, 'Hide activities for the incompatible skill', document =>
          document.getElementById('preview-skill').value === unknown.skill.id
            && !document.getElementById('activity-empty').hidden
            && document.getElementById('content-status').textContent.includes('إصدار مختلف'));
        expect(app.querySelector(`[data-activity-id="${unknown.activities.guided.id}"]`),
          'The unsupported skill is not presented as playable').toBe(null);
        const skillName = [...app.getElementById('preview-skill').options]
          .find(option => option.value === unknown.skill.id).textContent;
        app.querySelector('[data-page="dashboard"]').click();
        await waitForFrame(frame, 'Report the specific incompatible skill in the dashboard', document =>
          [...document.querySelectorAll('#dashboard-summary li')].some(item =>
            item.textContent.includes(skillName) && item.textContent.includes('إصدار مختلف')));
        expect(await rawProfileProgress(context.database, learner.profile.id),
          'Opening home and dashboard does not change saved progress').toEqual(before);

        app.querySelector('[data-page="home"]').click();
        await waitForFrame(frame, 'Return to future version home', document =>
          !document.getElementById('home-page').hidden);
        app.getElementById('choose-free').click();
        await waitForFrame(frame, 'Reopen the chooser', document =>
          !document.getElementById('activity-chooser').hidden && document.getElementById('free-practice').checked);
        await choosePreviewSkill(frame, dependent.skill.id);
        app.getElementById('checks-disclosure').open = true;
        await waitForFrame(frame, 'Block assessment depending on the future version', document => {
          const button = document.querySelector(`[data-activity-id="${dependent.activities.assessment.id}"]`);
          return button?.disabled && button;
        });
        errorCode(await context.runner.start({
          profileId: learner.profile.id, activity: reference(dependent.activities.assessment)
        }), 'VERSION_UNSUPPORTED', 'The runner also blocks the incompatible prerequisite');
        expect(await rawProfileProgress(context.database, learner.profile.id),
          'A blocked dependent assessment does not change progress').toEqual(before);

        await choosePreviewSkill(frame, unrelated.skill.id);
        const guidedButton = await waitForFrame(frame, 'Find unrelated practice', document => {
          const button = document.querySelector(`[data-activity-id="${unrelated.activities.guided.id}"]`);
          return button && !unavailable(button) && button;
        });
        guidedButton.click();
        await waitForFrame(frame, 'Present unrelated practice', document =>
          !document.getElementById('activity-page').hidden
            && document.getElementById('activity-progress').dataset.index === '1'
            && document.getElementById('activity-acknowledge'));
        app.getElementById('activity-acknowledge').click();
        await waitForFrame(frame, 'Acknowledge unrelated practice', document =>
          document.getElementById('activity-feedback').dataset.status === 'answered');
        const afterPractice = await rawProfileProgress(context.database, learner.profile.id);
        expect(afterPractice.skillStates.find(state => state.skillId === unknown.skill.id),
          'Unrelated practice preserves the affected state').toEqual(protectedState);
        expect(afterPractice.reviewSchedules, 'Unrelated practice preserves the future schedule')
          .toEqual(before.reviewSchedules);
        expect(afterPractice.reviewEvents, 'Unrelated practice preserves opaque review events')
          .toEqual(before.reviewEvents);
        const newAttempts = afterPractice.attempts.filter(attempt =>
          !before.attempts.some(previous => previous.id === attempt.id));
        expect(newAttempts.length, 'Only the unrelated acknowledgement is added').toBe(1);
        expect(newAttempts[0].skill.id, 'The new acknowledgement belongs to the unrelated skill')
          .toBe(unrelated.skill.id);
        expect(newAttempts[0].firstResponse.outcome, 'Unrelated guided practice remains unscored')
          .toBe('unscored');
        await note(`A future ${variant.name} remained intact while its skill was isolated.`);
      } finally {
        frame.remove();
        at(previousTime);
        if (learner) value(await context.repositories.profiles.delete({
          profileId: learner.profile.id, confirmed: true
        }), 'Delete isolated future version fixture profile');
      }
    });
  }

  for (const { skillId, sourceKind, mode } of [
    { skillId: 'ar.comp.word-meaning', sourceKind: 'word', mode: 'model' },
    { skillId: 'ar.comp.word-meaning', sourceKind: 'word', mode: 'guided' },
    { skillId: 'ar.comp.sentence-meaning', sourceKind: 'sentence', mode: 'model' },
    { skillId: 'ar.comp.story-sequence', sourceKind: 'story', mode: 'model' },
    { skillId: 'ar.comp.listening', sourceKind: 'story', mode: 'model' },
    { skillId: 'ar.comp.listening', sourceKind: 'story', mode: 'guided' }
  ]) {
    it(`renders the real ${skillId} question context safely in ${mode}`, async () => {
      const context = await getFixture();
      await withFreeUiActivity(context, skillId, mode, async details => {
        const { app, frame, learner, session, item } = details;
        const source = expectQuestionContext(context, app, session, item);
        expect(source.kind, `${item.id} source kind`).toBe(sourceKind);
        if (skillId === listeningSkillId) await expectPracticeAudio(context, details, mode === 'model');
        if (mode === 'model') {
          expect(app.querySelectorAll('[data-practice-option-id]').length, `${item.id} model has no answer game`).toBe(0);
        }
        expect(app.getElementById('activity-media-missing').hidden, `${item.id} context is available`).toBe(true);
        expect(session.current.item, `${skillId} actual question`).toEqual(reference(item));
        if (mode === 'guided') {
          app.getElementById('activity-acknowledge').click();
          await waitForFrame(frame, `Acknowledge ${item.id}`, document =>
            document.getElementById('activity-feedback').dataset.status === 'answered');
          const attempt = (await scopedRecords(learner, 'attempts')).find(record => record.sessionId === session.id);
          expect(attempt.item, `${item.id} saved guided attempt`).toEqual(reference(item));
          expect(attempt.firstResponse.outcome, `${item.id} remains unscored`).toBe('unscored');
        } else {
          app.getElementById('activity-next').click();
          await waitForFrame(frame, `Advance ${item.id}`, document =>
            document.getElementById('activity-progress').dataset.index === '2');
          const saved = (await scopedRecords(learner, 'sessions')).find(record => record.id === session.id);
          expect(saved.modelEvents[0].item, `${item.id} saved model event`).toEqual(reference(item));
        }
        await note(`UI safely displayed ${item.id} from ${skillId} ${mode}, with source ${source.id} as appropriate.`);
      });
    });
  }

  it('plays the real sound-mapping guided prompt instead of its answer item', async () => {
    const context = await getFixture();
    await withFreeUiActivity(context, 'ar.sound.ba', 'guided', async details => {
      const entry = selectedPracticeEntry(details.data, details.session, details.item);
      expect(entry.prompt.id === entry.content.id, 'Sound stimulus differs from the answer').toBe(false);
      await expectPracticeAudio(context, details);
      details.app.getElementById('activity-acknowledge').click();
      await waitForFrame(details.frame, 'Acknowledge sound practice', document =>
        document.getElementById('activity-feedback').dataset.status === 'answered');
      const attempt = (await scopedRecords(details.learner, 'attempts'))
        .find(record => record.sessionId === details.session.id);
      expect(attempt.firstResponse.outcome, 'Sound practice remains unscored').toBe('unscored');
    });
  });

  it('reports an unavailable voice for a real draft question without inventing audio', async () => {
    const context = await getFixture();
    const data = skillData(context, 'ar.comp.sentence-meaning');
    const item = value(context.catalog.get(data.assessmentPool.teachingSet[0].content), 'Real question');
    const asset = context.bundle.pronunciationAssets.find(candidate =>
      candidate.contentId === item.id && candidate.context === contextForContent(item));
    if (!asset) throw new Error(`Missing actual question audio asset: ${item.id}`);
    expect(asset.status, `${item.id} audio remains draft`).toBe('draft');
    const pronunciation = createPronunciationService({
      catalog: context.catalog, assets: [asset], unreviewedPreview: true,
      baseUrl: new URL('../', import.meta.url).href, synthesis: { getVoices: () => [] }
    });
    const playback = value(await pronunciation.speak({
      content: reference(item), text: item.pronunciationText, context: contextForContent(item),
      mode: 'model', construct: data.skill.construct, responded: false, audioEnabled: true,
      allowedStimuli: ['text'], locale: arabicPack.locale
    }), `${item.id} unavailable playback`);
    expect(playback, 'Missing voice is explicitly unavailable').toBe('unavailable');
    expect(asset.status, 'Missing playback does not approve the asset').toBe('draft');
    await note(`Missing local voice reported for draft ${asset.id}, without recording playback.`);
  });

  it('runs real teaching, practice, A1/A2 and interval reviews through a missing R5', async () => {
    const context = await getFixture();
    at('2026-12-01T10:00:00.000Z');
    const learner = await newLearner(context);
    const data = skillData(context, printSkillId);
    const model = await start(context, learner, data.activities.model, 'model');
    expectPractice(model, data.assessmentPool.teachingSet, 'Teaching set');
    const modeled = await complete(context, learner, model, undefined, 'model');
    expect(modeled.state.state, 'After model').toBe('introduced');
    const guided = await start(context, learner, data.activities.guided, 'guided');
    expectPractice(guided, data.assessmentPool.practiceSet, 'Practice set');
    const practiced = await complete(context, learner, guided, undefined, 'guided');
    expect(practiced.state.state, 'After guided practice').toBe('practicing');
    expect(practiced.state.independentAttemptIds.length, 'Practice is not mastery evidence').toBe(0);
    await note('Real teaching and guided sets completed; practice remained unscored.');

    const beforeAssessmentBypass = await progressRecords(learner);
    errorCode(await context.runner.start({
      profileId: learner.profile.id, activity: reference(data.activities.assessment), bypassPrerequisites: true
    }), 'INVALID_INPUT', 'Bypass is forbidden for an otherwise eligible assessment');
    expect(await progressRecords(learner), 'Rejected assessment bypass changes no progress').toEqual(beforeAssessmentBypass);

    const assessments = [];
    for (const setId of ['A1', 'A2']) {
      if (assessments.length) advanceDay();
      const session = await start(context, learner, data.activities.assessment, setId);
      const expected = data.assessmentPool.assessmentSets.find(set => set.setId === setId);
      expectSet(session, expected, `Actual ${setId} assessment set`);
      const result = await complete(context, learner, session, data.check, setId);
      assessments.push(session);
      expect(result.state.state, `${setId} progress`).toBe(setId === 'A1' ? 'learning' : 'demonstrated');
    }
    const firstIds = new Set(selectedIds(assessments[0]));
    expect(selectedIds(assessments[1]).some(id => firstIds.has(id)), 'A1 and A2 are disjoint').toBe(false);
    let schedule = await savedSchedule(learner, printSkillId);
    expect(schedule.intervalIndex, 'Initial review interval').toBe(0);
    expect(Date.parse(schedule.dueAt) - Date.parse(now), 'Initial review is due after one day').toBe(day);
    errorCode(await context.runner.start({
      profileId: learner.profile.id, activity: reference(data.activities.review)
    }), 'NOT_DUE', 'Review before its due date');
    await note('Separate real A1/A2 assessments produced demonstrated progress and a due review.');

    const beforeDashboard = await progressSnapshot(learner, printSkillId);
    const reviewFrame = document.createElement('iframe');
    try {
      const app = await openProfilePreview(context, learner, reviewFrame, 'upcoming review', now);
      app.querySelector('[data-page="dashboard"]').click();
      const upcomingDate = await waitForFrame(reviewFrame, 'Show the upcoming review date', document =>
        [...document.querySelectorAll('#dashboard-summary time')].find(item => item.dateTime === schedule.dueAt));
      expect(upcomingDate.textContent.length > 0, 'The review date has a readable label').toBe(true);
      const details = upcomingDate.closest('details');
      details.querySelector('summary').click();
      expect(details.open, 'The parent can expand upcoming reviews').toBe(true);

      const NativeDate = reviewFrame.contentWindow.Date;
      const dueTime = Date.parse(schedule.dueAt);
      reviewFrame.contentWindow.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [dueTime])); }
        static now() { return dueTime; }
      };
      app.querySelector('[data-page="dashboard"]').click();
      const openReviews = await waitForFrame(reviewFrame, 'Open due reviews from the family summary', document =>
        [...document.querySelectorAll('#dashboard-summary button')]
          .find(button => button.textContent === 'عرض المراجعات'));
      openReviews.click();
      await waitForFrame(reviewFrame, 'Show the due review', document =>
        !document.getElementById('review-panel').hidden
          && document.querySelector(`[data-due-activity-id="${data.activities.review.id}"]`));
      expect(await progressSnapshot(learner, printSkillId), 'Viewing reviews does not change progress')
        .toEqual(beforeDashboard);
    } finally {
      reviewFrame.remove();
    }

    for (const cycle of data.reviewPool.cycles.filter(item => item.setId !== null)) {
      expect(schedule.intervalIndex, `Scheduled interval ${cycle.intervalIndex}`).toBe(cycle.intervalIndex);
      at(schedule.dueAt);
      if (cycle.intervalIndex === 0) {
        const beforeReviewBypass = await progressRecords(learner);
        errorCode(await context.runner.start({
          profileId: learner.profile.id, activity: reference(data.activities.review), bypassPrerequisites: true
        }), 'INVALID_INPUT', 'Bypass is forbidden for an otherwise eligible, due review');
        expect(await progressRecords(learner), 'Rejected review bypass changes no progress').toEqual(beforeReviewBypass);
      }
      const session = await start(context, learner, data.activities.review, cycle.setId);
      const expected = data.reviewPool.sets.find(set => set.setId === cycle.setId);
      expectSet(session, expected, `Actual ${cycle.setId} review set`);
      expect(session.selection.corpusPool.intervalIndex, 'Saved review interval').toBe(cycle.intervalIndex);
      const result = await complete(context, learner, session, data.review, cycle.setId);
      expect(result.state.state, `${cycle.setId} progress`).toBe('retain');
      schedule = await savedSchedule(learner, printSkillId);
      expect(schedule.intervalIndex, `${cycle.setId} advances interval`).toBe(cycle.intervalIndex + 1);
      const events = await scopedRecords(learner, 'reviewEvents');
      expect(events.length, `${cycle.setId} review event count`).toBe(cycle.intervalIndex + 1);
      const event = events.find(item => item.sessionId === session.id);
      expect(event.outcome, `${cycle.setId} review outcome`).toBe('success');
      expect(event.previousIntervalIndex, `${cycle.setId} previous interval`).toBe(cycle.intervalIndex);
      await note(`Completed real review ${cycle.setId}; next interval ${schedule.intervalIndex + 1}.`);
    }
    const missing = data.reviewPool.cycles[schedule.intervalIndex];
    expect(missing.setId, 'The next real corpus review set is missing').toBe(null);
    at(schedule.dueAt);
    const before = await progressSnapshot(learner, printSkillId);
    const unavailable = await context.runner.start({
      profileId: learner.profile.id, activity: reference(data.activities.review)
    });
    errorCode(unavailable, 'INSUFFICIENT_CONTENT', 'Missing review set');
    expect(unavailable.error.message, 'Explicit missing interval')
      .toBe(`Corpus review set is missing for interval ${missing.intervalIndex + 1}`);
    const after = await progressSnapshot(learner, printSkillId);
    expect(after, 'Missing review does not modify progress').toEqual(before);
    context.missingReview = { learner, schedule, progress: before };
    await note(`Missing review interval ${missing.intervalIndex + 1} was reported without changing progress.`);
  });

  it('explains the missing review set in the preview UI without changing progress', async () => {
    const context = await getFixture();
    const frame = context.previewFrame;
    const missing = context.missingReview;
    if (!frame || !missing) throw new Error('The preview UI and missing-review flow must complete first');
    const NativeDate = frame.contentWindow.Date;
    const instant = Date.parse(missing.schedule.dueAt);
    frame.contentWindow.Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [instant])); }
      static now() { return instant; }
    };
    frame.contentDocument.getElementById('switch-profile').click();
    const profiles = value(await context.repositories.profiles.list(), 'Read preview profile order');
    const profileButtons = await waitForFrame(frame, 'Return to preview profiles', document => {
      const buttons = [...document.querySelectorAll('#profiles-list button')];
      return !document.getElementById('profiles-page').hidden && buttons.length === profiles.length && buttons;
    });
    const index = profiles.findIndex(profile => profile.id === missing.learner.profile.id);
    expect(index >= 0, 'Review learner appears in preview profiles').toBe(true);
    profileButtons[index].click();
    const skillSelect = await waitForFrame(frame, 'Open review learner', document =>
      !document.getElementById('workspace').hidden && document.getElementById('preview-skill'));
    skillSelect.value = printSkillId;
    skillSelect.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
    const activity = skillData(context, printSkillId).activities.review;
    const reviewButton = await waitForFrame(frame, 'Find due review activity', document =>
      document.querySelector(`[data-activity-id="${activity.id}"]`));
    reviewButton.click();
    const notice = await waitForFrame(frame, 'Display missing review message', document => {
      const element = document.getElementById('notice');
      return !element.hidden && element;
    }, 30000, true);
    expect(notice.textContent.includes('مجموعة مراجعة لهذه الفترة'), 'Specific missing-set notice').toBe(true);
    expect(await progressSnapshot(missing.learner, printSkillId), 'UI failure leaves review progress unchanged')
      .toEqual(missing.progress);
    const practiceReview = await waitForFrame(frame, 'Offer an unscored practice review', document =>
      document.querySelector('#due-review-list [data-practice-review-activity-id]'));
    expect(practiceReview.disabled, 'Practice review can start').toBe(false);
    await note('The preview UI explained the missing review set without changing progress.');
  });

  it('uses the real letter recognition pools and both fresh choice assessment sets', async () => {
    const context = await getFixture();
    at('2026-12-01T10:00:00.000Z');
    const learner = await newLearner(context);
    const direction = skillData(context, directionSkillId);
    const letter = skillData(context, letterSkillId);
    const model = await start(context, learner, letter.activities.model, 'letter model');
    expectPractice(model, letter.assessmentPool.teachingSet, 'Mixed letter/word teaching set');
    const kinds = new Set(model.selection.items.map(item => context.itemsById.get(item.content.id).kind));
    expect(kinds.has('letter') && kinds.has('word'), 'Actual teaching set includes letters and words').toBe(true);
    const guided = await start(context, learner, letter.activities.guided, 'letter guided');
    expectPractice(guided, letter.assessmentPool.practiceSet, 'Actual letter practice set');
    errorCode(await context.runner.start({
      profileId: learner.profile.id, activity: reference(letter.activities.assessment)
    }), 'PREREQUISITE_UNMET', 'Recognition assessment prerequisite');

    for (let index = 0; index < 2; index++) {
      if (index) advanceDay();
      const session = await start(context, learner, direction.activities.assessment, 'direction prerequisite');
      await complete(context, learner, session, direction.check, `direction prerequisite ${index + 1}`);
    }
    expect((await savedState(learner, directionSkillId)).state, 'Real prerequisite demonstrated').toBe('demonstrated');
    await note('The real line-direction prerequisite was demonstrated with two independent assessments.');
    for (const setId of ['A1', 'A2']) {
      if (setId === 'A2') advanceDay();
      const session = await start(context, learner, letter.activities.assessment, `letter ${setId}`);
      expectSet(session, letter.assessmentPool.assessmentSets.find(set => set.setId === setId),
        `Actual letter ${setId} set before alternates`);
      const result = await complete(context, learner, session, letter.check, `letter ${setId}`);
      expect(result.attempt.scoringSource, `Letter ${setId} choice scoring`).toBe('automatic');
      expect(result.state.state, `Letter ${setId} progress`).toBe(setId === 'A1' ? 'learning' : 'demonstrated');
    }
    await note('Real letter A1 and A2 choices were scored and demonstrated.');
  });

  it('uses real listening assessment sources and blocks responses without audio', async () => {
    const context = await getFixture();
    at('2026-12-01T10:00:00.000Z');
    const learner = await newLearner(context, { audioEnabled: false });
    const book = skillData(context, bookSkillId);
    const data = skillData(context, listeningSkillId);
    errorCode(await context.runner.start({
      profileId: learner.profile.id, activity: reference(data.activities.assessment)
    }), 'PREREQUISITE_UNMET', 'Listening requires the real book-orientation prerequisite');
    for (const setId of ['A1', 'A2']) {
      if (setId === 'A2') advanceDay();
      const session = await start(context, learner, book.activities.assessment, `book prerequisite ${setId}`);
      expectSet(session, book.assessmentPool.assessmentSets.find(set => set.setId === setId), `Book ${setId}`);
      await complete(context, learner, session, book.check, `book prerequisite ${setId}`);
    }
    expect((await savedState(learner, bookSkillId)).state, 'Actual book-orientation prerequisite').toBe('demonstrated');
    const beforeStart = await progressRecords(learner);
    const started = await context.runner.start({
      profileId: learner.profile.id, activity: reference(data.activities.assessment)
    });
    if (!started.ok && started.error.code === 'INSUFFICIENT_CONTENT') {
      const demonstrated = new Set(beforeStart.skillStates.filter(state =>
        ['demonstrated', 'retain'].includes(state.state)).map(state => state.skillId));
      const missing = data.check.items.map(entry => {
        const source = value(context.catalog.get(entry.prompt), `${entry.content.id} audio source`);
        return source.prerequisiteSkillIds.filter(id => !demonstrated.has(id));
      });
      expect(missing.every(ids => ids.length > 0), 'Every real listening source has unmet prerequisites').toBe(true);
      const required = new Set(missing.flat());
      expect(await progressRecords(learner), 'Unavailable listening assessment does not change progress').toEqual(beforeStart);
      await note(`BLOCKER ${listeningSkillId}: all ${missing.length} real audio sources require decoding prerequisites `
        + `(${required.size} distinct skills) beyond demonstrated ${bookSkillId}.`);
      return;
    }
    const session = value(started, 'Start real listening assessment');
    expectSet(session, data.assessmentPool.assessmentSets.find(set => set.setId === 'A1'), 'Listening A1 set');
    const selected = session.selection.items[0];
    expect(selected.stimulus, 'Listening assessment requires audio').toBe('audio');
    const question = realItem(context, selected.content,
      { skillId: listeningSkillId, kind: 'question', sourceKind: 'story' });
    expect(selected.prompt, `${question.id} uses its actual audio source`).toEqual(question.question.source);
    const source = value(context.catalog.get(selected.prompt), `${question.id} audio source`);
    const asset = context.bundle.pronunciationAssets.find(candidate =>
      source.mediaIds.includes(candidate.id) && candidate.contentId === source.id);
    if (!asset) throw new Error(`Missing actual audio asset for ${source.id}`);
    expect(asset.status, `${source.id} audio is still a draft`).toBe('draft');

    const pronunciation = createPronunciationService({
      catalog: context.catalog, assets: context.bundle.pronunciationAssets, unreviewedPreview: true,
      baseUrl: new URL('../', import.meta.url).href, synthesis: { getVoices: () => [] }
    });
    const playback = value(await pronunciation.speak({
      content: reference(source), text: source.pronunciationText, context: contextForContent(source),
      mode: 'assessment', construct: data.skill.construct, responded: false, audioEnabled: true,
      allowedStimuli: data.check.allowedStimuli, locale: arabicPack.locale
    }), `${source.id} unavailable playback`);
    expect(playback, 'No local voice means no fabricated playback').toBe('unavailable');
    const request = { profileId: learner.profile.id, sessionId: session.id };
    const shown = value(await context.runner.presentNext(request), 'Present listening question');
    const before = await progressRecords(learner);
    errorCode(await context.runner.submit({
      ...request, item: shown.current.item, response: selected.optionIds[0]
    }), 'STIMULUS_REQUIRED', 'Listening answer without audio');
    expect(await progressRecords(learner), 'Missing audio does not record a response').toEqual(before);
    await note(`Listening ${question.id} uses ${source.id} and draft ${asset.id}; missing voice blocks responses.`);
  });

  for (const target of readingSkills) {
    it(`uses real ${target.skillId} practice and preserves assessment prerequisites`, async () => {
      const context = await getFixture();
      at('2026-12-01T10:00:00.000Z');
      const learner = await newLearner(context);
      const data = skillData(context, target.skillId);
      if (!data.skill || !data.assessmentPool || !data.reviewPool || !data.check) {
        throw new Error(`Missing real skill, pool or assessment: ${target.skillId}`);
      }
      expect(data.check.review.status, `${target.skillId} assessment stays unreviewed`).toBe('pending');
      for (const set of context.pools.assessment(target.skillId)) {
        expect(set.contentIds.length, `${target.skillId} ${set.setId} actual assessment size`).toBe(data.check.itemCount);
        for (const id of set.contentIds) {
          const entry = data.check.items.find(item => item.content.id === id);
          if (!entry) throw new Error(`${target.skillId} ${set.setId} is missing blueprint item ${id}`);
          realItem(context, entry.content, target);
        }
      }
      const cycle = data.reviewPool.cycles.find(entry => entry.setId !== null);
      if (!cycle) throw new Error(`Missing real review set: ${target.skillId}`);
      const review = context.pools.review(target.skillId, cycle.intervalIndex);
      expect(review.setId, `${target.skillId} actual review set`).toBe(cycle.setId);
      for (const id of review.contentIds) realItem(context, reference(context.itemsById.get(id)), target);

      for (const mode of ['model', 'guided']) {
        const records = realPracticeItems(context, data, target, mode);
        const eligible = records.filter(record => !missingItemPrerequisites(record, new Set()).length);
        const before = await progressRecords(learner);
        const normal = await context.runner.start({
          profileId: learner.profile.id, activity: reference(data.activities[mode])
        });
        if (eligible.length) {
          expectPractice(value(normal, `Start normal ${target.skillId} ${mode}`),
            eligible.map(record => record.entry), `${target.skillId} eligible ${mode} pool`);
        } else {
          errorCode(normal, 'INSUFFICIENT_CONTENT', `${target.skillId} ${mode} missing item prerequisites`);
          expect(await progressRecords(learner), `${target.skillId} ${mode} standard refusal preserves progress`)
            .toEqual(before);
        }
        const session = value(await context.runner.start({
          profileId: learner.profile.id, activity: reference(data.activities[mode]), bypassPrerequisites: true
        }), `Start free ${target.skillId} ${mode}`);
        expectPractice(session, records.map(record => record.entry), `${target.skillId} full real ${mode} pool`);
        const result = await complete(context, learner, session, data.check, `${target.skillId} ${mode}`);
        expect(result.state.state, `${target.skillId} ${mode} progress`).toBe(mode === 'model' ? 'introduced' : 'practicing');
        expect(result.state.independentAttemptIds, `${target.skillId} ${mode} has no independent evidence`).toEqual([]);
        expect(result.state.demonstratedAt, `${target.skillId} ${mode} has no demonstration`).toBe(undefined);
        await note(`Completed ${target.skillId} ${mode}: ${records.length} real ${target.kind} items, first ${records[0].item.id}.`);
      }

      const before = await progressRecords(learner);
      expect(before.skillStates.length, `${target.skillId} only its own skill has progress`).toBe(1);
      expect(before.skillStates[0].skillId, `${target.skillId} saved skill`).toBe(target.skillId);
      expect(before.attempts.every(attempt => attempt.mode === 'guided'
        && attempt.firstResponse.outcome === 'unscored' && attempt.independence === 'not-applicable'),
        `${target.skillId} has no independent attempts`).toBe(true);
      expect(before.reviewSchedules, `${target.skillId} free practice creates no schedule`).toEqual([]);
      expect(before.reviewEvents, `${target.skillId} free practice creates no review evidence`).toEqual([]);
      errorCode(await context.runner.start({
        profileId: learner.profile.id, activity: reference(data.activities.assessment)
      }), 'PREREQUISITE_UNMET', `${target.skillId} assessment stays gated`);
      errorCode(await context.runner.start({
        profileId: learner.profile.id, activity: reference(data.activities.review)
      }), 'INSUFFICIENT_EVIDENCE', `${target.skillId} review stays gated`);
      expect(await progressRecords(learner), `${target.skillId} gated modes preserve progress`).toEqual(before);
    });
  }

  for (const { skillId, pattern, features } of blendSkills) {
    for (const mode of ['model', 'guided']) {
      it(`runs real ${skillId} ${mode} ${pattern} activities with explicit free practice`, async () => {
        const context = await getFixture();
        at('2026-12-01T10:00:00.000Z');
        const data = blendData(context, skillId, mode);
        const records = blendPool(context, data, skillId, pattern, mode, features);
        const standardLearner = await newLearner(context);
        const beforeStandard = await progressRecords(standardLearner);
        expect(beforeStandard.skillStates, `${skillId} ${mode} starts without demonstrated skills`).toEqual([]);
        expect(beforeStandard.attempts, `${skillId} ${mode} starts without independent evidence`).toEqual([]);
        const ready = new Set();
        const eligible = records.filter(record => !missingItemPrerequisites(record, ready).length);
        const standard = await context.runner.start({
          profileId: standardLearner.profile.id, activity: reference(data.activities[mode])
        });
        let learner = standardLearner;
        if (!eligible.length) {
          errorCode(standard, 'INSUFFICIENT_CONTENT', `${skillId} ${mode} missing item prerequisites`);
          expect(standard.error.message, `${skillId} ${mode} unavailable message`)
            .toBe('No eligible corpus practice items are available');
          expect(await progressRecords(standardLearner), `${skillId} ${mode} standard refusal changes no progress`)
            .toEqual(beforeStandard);
          const missing = [...new Set(records.flatMap(record => missingItemPrerequisites(record, ready)))].sort();
          await note(`Standard ${skillId} ${mode} blocked: real items require ${missing.join(', ')}.`);
        } else {
          const session = value(standard, `Start standard ${skillId} ${mode}`);
          expectPractice(session, eligible.map(record => record.entry), `${skillId} ${mode} eligible real set`);
          learner = await newLearner(context);
        }

        const beforeFreePractice = await progressRecords(learner);
        expect(beforeFreePractice, `${skillId} ${mode} free practice starts with no progress`).toEqual({
          sessions: [], attempts: [], skillStates: [], reviewSchedules: [], reviewEvents: []
        });
        const session = value(await context.runner.start({
          profileId: learner.profile.id, activity: reference(data.activities[mode]), bypassPrerequisites: true
        }), `Start free ${skillId} ${mode}`);
        expect(session.mode, `${skillId} free practice mode`).toBe(mode);
        expectPractice(session, records.map(record => record.entry), `${skillId} ${mode} complete real pool`);
        const finished = await complete(context, learner, session, data.check, `${skillId} ${mode}`);
        const expectedState = mode === 'model' ? 'introduced' : 'practicing';
        expect(finished.state.state, `${skillId} ${mode} progress`).toBe(expectedState);
        const progress = await progressRecords(learner);
        expect(progress.sessions.length, `${skillId} ${mode} saved session`).toBe(1);
        expect(progress.sessions[0].completedAt, `${skillId} ${mode} saved completion`).toBe(now);
        expect(progress.skillStates.length, `${skillId} ${mode} only updates its own skill`).toBe(1);
        const state = progress.skillStates[0];
        expect(state.skillId, `${skillId} ${mode} saved skill`).toBe(skillId);
        expect(state.state, `${skillId} ${mode} saved progress`).toBe(expectedState);
        expect(state.independentAttemptIds, `${skillId} ${mode} has no independent evidence`).toEqual([]);
        expect(state.sessionIds, `${skillId} ${mode} has no independent evidence sessions`).toEqual([]);
        expect(state.demonstratedAt, `${skillId} ${mode} does not demonstrate mastery`).toBe(undefined);
        expect(progress.attempts.length, `${skillId} ${mode} practice responses`)
          .toBe(mode === 'guided' ? records.length : 0);
        expect(progress.attempts.every(attempt => attempt.mode === 'guided'
          && attempt.firstResponse.outcome === 'unscored' && attempt.independence === 'not-applicable'),
          `${skillId} ${mode} responses are not independent evidence`).toBe(true);
        expect(progress.reviewSchedules, `${skillId} ${mode} creates no review schedule`).toEqual([]);
        expect(progress.reviewEvents, `${skillId} ${mode} creates no review evidence`).toEqual([]);

        errorCode(await context.runner.start({
          profileId: learner.profile.id, activity: reference(data.activities.assessment)
        }), 'PREREQUISITE_UNMET', `${skillId} assessment stays gated after free practice`);
        errorCode(await context.runner.start({
          profileId: learner.profile.id, activity: reference(data.activities.review)
        }), 'INSUFFICIENT_EVIDENCE', `${skillId} review stays gated after free practice`);
        expect(await progressRecords(learner), `${skillId} ${mode} rejected independent activities change no progress`)
          .toEqual(progress);
        await note(`Completed free ${skillId} ${mode} using all ${records.length} real ${pattern} items without evidence.`);
      });
    }

    it(`refuses ${skillId} assessment prerequisites and assessment/review bypass`, async () => {
      const context = await getFixture();
      at('2026-12-01T10:00:00.000Z');
      const learner = await newLearner(context);
      const data = blendData(context, skillId, 'assessment');
      blendData(context, skillId, 'review');
      const required = [...new Set([...data.skill.prerequisiteSkillIds, ...data.check.prerequisiteSkillIds])];
      expect(required.length > 0, `${skillId} has real assessment prerequisites`).toBe(true);
      const before = await progressRecords(learner);
      expect(before.skillStates, `${skillId} prerequisites are not demonstrated`).toEqual([]);
      const result = await context.runner.start({
        profileId: learner.profile.id, activity: reference(data.activities.assessment)
      });
      errorCode(result, 'PREREQUISITE_UNMET', `${skillId} assessment requires ${required.join(', ')}`);
      expect(result.error.message.includes('prerequisite'), `${skillId} assessment explains the prerequisite`).toBe(true);
      for (const mode of ['assessment', 'review']) {
        errorCode(await context.runner.start({
          profileId: learner.profile.id, activity: reference(data.activities[mode]), bypassPrerequisites: true
        }), 'INVALID_INPUT', `${skillId} ${mode} rejects the bypass flag`);
      }
      expect(await progressRecords(learner), `${skillId} rejected activities change no progress`).toEqual(before);
      await note(`${skillId} assessment requires ${required.join(', ')}; assessment/review reject free practice.`);
    });
  }

  registerRealListeningTests({
    it, expect, getFixture, skillData, value, errorCode, reference,
    seedAssessmentPrerequisites, progressRecords, waitForFrame,
    choosePreviewSkill, unavailable, note
  });

  it('leaves the production-name database and profile unchanged', async () => {
    const context = await getFixture();
    expect(await snapshot(context.production), 'Production database after preview use').toEqual(context.productionBefore);
    const saved = value(await context.productionRepositories.profiles.get({
      profileId: context.productionProfile.id
    }), 'Read production profile');
    expect(saved, 'Production profile remains intact').toEqual(context.productionProfile);
    expect((await context.repositories.profiles.get({ profileId: context.productionProfile.id })).error.code,
      'Production profile is absent from preview').toBe('NOT_FOUND');
    await note('The production-name database and sentinel profile remained unchanged.');
  });
});

try {
  await run();
} finally {
  fixture?.previewFrame?.remove();
  fixture?.database.close();
  fixture?.production.close();
}
