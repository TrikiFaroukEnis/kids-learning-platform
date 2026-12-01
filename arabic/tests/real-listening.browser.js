import { contextForContent } from '../src/audio/pronunciation.js';
import { isPreviewDatabase } from '../src/content/corpus-preview.js';

const listeningSkillId = 'ar.comp.listening';

export function registerRealListeningTests(helpers) {
  helpers.it('uses real listening assessment material and requires completed playback', async () => {
    const context = await helpers.getFixture();
    assertTestDatabase(context);
    const data = helpers.skillData(context, listeningSkillId);
    if (!data.skill || !data.assessmentPool || !data.check || !data.activities.assessment) {
      throw new Error('The real listening assessment is incomplete');
    }
    helpers.expect(data.skill.construct, 'Real listening construct').toBe('listening-comprehension');
    helpers.expect(data.check.review.status, 'Listening assessment remains unreviewed').toBe('pending');
    helpers.expect(context.bundle.manifest.publicationReady, 'The corpus remains unpublished').toBe(false);

    const frame = context.previewFrame;
    const app = frame?.contentDocument;
    const speech = frame?.contentWindow?.__testCorpusSpeech;
    if (!app || !speech || !Array.isArray(speech.calls)) {
      throw new Error('The corpus preview must be open with its simulated local voice');
    }
    const previousSpeech = {
      available: speech.available, fail: speech.fail, hold: speech.hold,
      calls: [...speech.calls], cancelled: speech.cancelled
    };
    let learner;
    try {
      await showProfiles(frame, helpers);
      speech.available = true;
      speech.fail = false;
      speech.hold = false;
      speech.calls.length = 0;
      const opened = await createTestLearner(context, frame, helpers);
      learner = opened.learner;
      await verifyPrerequisiteGate(context, learner, data, helpers);
      await seedRealPrerequisites(context, learner, data, helpers);
      await openAssessment(frame, opened.profileButton, data, helpers);
      const material = await readAssessment(context, learner, data, helpers);
      await exerciseListening({ context, frame, learner, material, data, helpers });
      await helpers.note('Real listening UI used an unreviewed corpus and simulated local speech. '
        + 'Seeded prerequisite states are test setup, not evidence of mastery or pedagogical validation.');
    } finally {
      try {
        await cleanupTestProfile(context, frame, learner, helpers);
      } finally {
        restoreSpeech(speech, previousSpeech);
      }
    }
  });
}

function assertTestDatabase(context) {
  if (location.hostname !== '127.0.0.1' || !new URLSearchParams(location.search).has('automated')
    || !isPreviewDatabase(context.database.name) || context.database.name !== context.bundle.databaseName
    || context.database.name === context.production.name) {
    throw new Error('Listening prerequisite fixtures require the isolated automated corpus browser database');
  }
}

async function cleanupTestProfile(context, frame, learner, helpers) {
  frame.contentDocument.getElementById('activity-stop-audio')?.click();
  try {
    await showProfiles(frame, helpers);
  } finally {
    if (learner) {
      helpers.value(await context.repositories.profiles.delete({ profileId: learner.profile.id, confirmed: true }),
        'Delete isolated listening test profile');
      await showProfiles(frame, helpers);
    }
  }
}

function restoreSpeech(speech, previous) {
  speech.available = previous.available;
  speech.fail = previous.fail;
  speech.hold = previous.hold;
  speech.cancelled = previous.cancelled;
  speech.calls.splice(0, speech.calls.length, ...previous.calls);
}

async function showProfiles(frame, helpers) {
  const app = frame.contentDocument;
  const button = app.getElementById('switch-profile');
  button.click();
  await helpers.waitForFrame(frame, 'Return to preview profiles', document =>
    !button.disabled && !document.getElementById('profiles-page').hidden
      && document.getElementById('workspace').hidden, 30000, true);
}

async function createTestLearner(context, frame, helpers) {
  const { expect, value, waitForFrame } = helpers;
  const app = await waitForFrame(frame, 'Open listening preview',
    document => document.getElementById('app')?.hidden === false && document, 120000);
  expect(app.getElementById('preview-banner').hidden, 'Unreviewed preview banner').toBe(false);
  const speech = frame.contentWindow.__testCorpusSpeech;
  if (!speech || !Array.isArray(speech.calls)) throw new Error('The simulated corpus voice is unavailable');
  expect(frame.contentWindow.speechSynthesis.getVoices().some(voice => voice.localService && voice.lang.startsWith('ar')),
    'The harness supplies a local Arabic voice').toBe(true);

  const existing = value(await context.repositories.profiles.list(), 'Read existing preview profiles');
  const existingIds = new Set(existing.map(profile => profile.id));
  app.getElementById('create-profile').click();
  const buttons = await waitForFrame(frame, 'Create isolated listening profile', document => {
    const candidates = [...document.querySelectorAll('#profiles-list button')];
    return candidates.length === existing.length + 1 && candidates;
  });
  const profiles = value(await context.repositories.profiles.list(), 'Read listening test profile');
  const added = profiles.filter(profile => !existingIds.has(profile.id));
  expect(added.length, 'Exactly one new test profile').toBe(1);
  const profile = added[0];
  expect(profile.preferences.audioEnabled, 'Audio is enabled for the test profile').toBe(true);
  const scope = value(context.repositories.forProfile({ profileId: profile.id }), 'Open listening profile scope');
  return { app, learner: { profile, scope }, profileButton: buttons[profiles.indexOf(profile)] };
}

async function verifyPrerequisiteGate(context, learner, data, helpers) {
  const before = await helpers.progressRecords(learner);
  for (const [store, records] of Object.entries(before)) {
    helpers.expect(records, `New profile has no ${store}`).toEqual([]);
  }
  helpers.errorCode(await context.runner.start({
    profileId: learner.profile.id, activity: helpers.reference(data.activities.assessment)
  }), 'PREREQUISITE_UNMET', 'Real listening assessment without prerequisite states');
  helpers.expect(await helpers.progressRecords(learner), 'Rejected assessment changes no test progress').toEqual(before);
}

function prerequisiteIds(context, data, entries, helpers) {
  const ids = new Set([...data.skill.prerequisiteSkillIds, ...data.check.prerequisiteSkillIds]);
  for (const entry of entries) {
    for (const reference of [entry.content, entry.prompt]) {
      const item = helpers.value(context.catalog.get(reference), `Read real prerequisite source ${reference.id}`);
      for (const id of item.prerequisiteSkillIds) ids.add(id);
    }
  }
  return ids;
}

async function seedRealPrerequisites(context, learner, data, helpers) {
  const required = prerequisiteIds(context, data, data.check.items, helpers);
  const all = prerequisiteIds(context, data, [...data.check.items, ...data.assessmentPool.practiceSet], helpers);
  const excludedSkillIds = [...all].filter(id => !required.has(id));
  helpers.expect(required.size > 0, 'The assessment has real prerequisites').toBe(true);
  helpers.expect(required.has(data.skill.id), 'The assessed skill is not seeded').toBe(false);
  await helpers.seedAssessmentPrerequisites(context, learner, data, { excludedSkillIds });

  const progress = await helpers.progressRecords(learner);
  helpers.expect(progress.skillStates.map(state => state.skillId).sort(), 'Only assessment prerequisites are seeded')
    .toEqual([...required].sort());
  for (const state of progress.skillStates) {
    const skill = context.bundle.skills.find(candidate => candidate.id === state.skillId);
    if (!skill) throw new Error(`Missing real prerequisite skill: ${state.skillId}`);
    helpers.expect(state.profileId, `${skill.id} belongs to the test profile`).toBe(learner.profile.id);
    helpers.expect(state.skillVersion, `${skill.id} uses the corpus skill revision`).toBe(skill.version);
    helpers.expect(state.state, `${skill.id} fixture state`).toBe('demonstrated');
    helpers.expect(state.reasonCodes, `${skill.id} is explicitly a test fixture`).toContain('test-fixture');
    helpers.expect(state.independentAttemptIds, `${skill.id} has no claimed attempts`).toEqual([]);
    helpers.expect(state.sessionIds, `${skill.id} has no claimed sessions`).toEqual([]);
  }
  for (const store of ['sessions', 'attempts', 'reviewSchedules', 'reviewEvents']) {
    helpers.expect(progress[store], `Prerequisite setup does not create ${store}`).toEqual([]);
  }
}

async function openAssessment(frame, profileButton, data, helpers) {
  const { waitForFrame, choosePreviewSkill, unavailable, expect } = helpers;
  if (!profileButton) throw new Error('The isolated listening profile button is missing');
  const app = frame.contentDocument;
  profileButton.click();
  await waitForFrame(frame, 'Open listening profile', document => !document.getElementById('workspace').hidden);
  app.getElementById('choose-free').click();
  await waitForFrame(frame, 'Open listening skill chooser', document =>
    !document.getElementById('activity-chooser').hidden && document.getElementById('free-practice').checked);
  const freePractice = app.getElementById('free-practice');
  freePractice.checked = false;
  freePractice.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
  await choosePreviewSkill(frame, data.skill.id);
  app.getElementById('checks-disclosure').open = true;
  const button = await waitForFrame(frame, 'Find real listening assessment', document => {
    const candidate = document.querySelector(`[data-activity-id="${data.activities.assessment.id}"]`);
    return candidate && !unavailable(candidate) && candidate;
  });
  expect(freePractice.checked, 'Assessment does not use free practice').toBe(false);
  button.click();
  await waitForFrame(frame, 'Present real listening question', document =>
    !document.getElementById('activity-page').hidden
      && document.getElementById('activity-progress').dataset.index === '1'
      && document.querySelector('#activity-options [data-option-id]'));
}

async function readAssessment(context, learner, data, helpers) {
  const progress = await helpers.progressRecords(learner);
  const sessions = progress.sessions.filter(session =>
    session.activity.id === data.activities.assessment.id && !session.completedAt && !session.abandonedAt);
  helpers.expect(sessions.length, 'One active listening assessment').toBe(1);
  const session = sessions[0];
  helpers.expect(session.mode, 'Independent assessment mode').toBe('assessment');
  helpers.expect(session.bypassPrerequisites, 'No prerequisite bypass').toBe(undefined);
  helpers.expect(session.selection.assessment, 'Real assessment blueprint').toEqual(helpers.reference(data.check));
  const set = context.pools.assessment(data.skill.id).find(candidate =>
    candidate.setId === session.selection.corpusPool.setId);
  if (!set || !session.current) throw new Error('The real assessment set or current question is missing');
  const allowed = new Set([...set.contentIds, ...set.alternateContentIds]);
  const materials = session.selection.items.map(selected =>
    realMaterial(context, data, selected, allowed, helpers));
  const current = materials.find(material =>
    material.selected.content.id === session.current.item.id
      && material.selected.content.version === session.current.item.version);
  if (!current) throw new Error('The presented question is not in the real assessment');
  return { ...current, session, progress };
}

function realMaterial(context, data, selected, allowed, helpers) {
  const { expect, value } = helpers;
  const blueprintItem = data.check.items.find(item => item.content.id === selected.content.id
    && item.content.version === selected.content.version);
  if (!blueprintItem) throw new Error(`Question is not in the real blueprint: ${selected.content.id}`);
  expect(allowed.has(selected.content.id), `${selected.content.id} belongs to the real set`).toBe(true);
  expect(selected.stimulus, `${selected.content.id} requires audio`).toBe('audio');
  expect(selected.prompt, `${selected.content.id} uses the blueprint source`).toEqual(blueprintItem.prompt);
  expect(selected.optionIds, `${selected.content.id} uses the blueprint choices`).toEqual(blueprintItem.optionIds);
  expect(Object.hasOwn(selected, 'correctOptionIds'), `${selected.content.id} hides its answer key`).toBe(false);
  expect(selected.optionIds.every(id => context.itemsById.has(id)), `${selected.content.id} choices are real`).toBe(true);

  const question = value(context.catalog.get(selected.content), `Read real question ${selected.content.id}`);
  const source = value(context.catalog.get(selected.prompt), `Read real source ${selected.prompt.id}`);
  expect(question.kind, `${question.id} is a question`).toBe('question');
  expect(question.skillIds.includes(data.skill.id), `${question.id} assesses listening`).toBe(true);
  expect(question.question.source, `${question.id} speaks its own source`).toEqual(selected.prompt);
  expect(source.kind, `${question.id} uses a real story`).toBe('story');
  const asset = context.bundle.pronunciationAssets.find(candidate => source.mediaIds.includes(candidate.id)
    && candidate.contentId === source.id && candidate.contentVersion === source.version
    && candidate.context === contextForContent(source));
  if (!asset) throw new Error(`Missing real audio asset for ${source.id}`);
  expect(asset.source, `${source.id} audio source`).toBe('browser-tts');
  expect(asset.status, `${source.id} audio remains a draft`).toBe('draft');
  expect(asset.authoring.transcript, `${source.id} asset has the real transcript`).toBe(source.pronunciationText);
  return { selected, question, source };
}

function expectSourceHidden(app, material, helpers) {
  const { question, source } = material;
  const text = app.getElementById('activity-page').textContent;
  helpers.expect(source.displayText.length > 0 && source.pronunciationText.length > 0, 'Real source is not empty')
    .toBe(true);
  helpers.expect(app.getElementById('activity-prompt').textContent, 'Audio source is not shown as a prompt').toBe('');
  helpers.expect(app.getElementById('activity-reader').textContent, 'Only the actual question is shown')
    .toBe(question.displayText);
  helpers.expect(text.includes(source.displayText), 'The story is not displayed').toBe(false);
  helpers.expect(text.includes(source.pronunciationText), 'The spoken source is not displayed').toBe(false);
}

async function forceBlockedResponse({ frame, learner, material, options, helpers }) {
  options[0].disabled = false;
  options[0].click();
  await helpers.waitForFrame(frame, 'Reject response before complete playback', document =>
    !document.getElementById('notice').hidden
      && document.getElementById('notice').textContent.includes('قبل تسجيل الإجابة')
      && options.every(option => option.disabled), 30000, true);
  helpers.expect(await helpers.progressRecords(learner), 'Early response records no progress').toEqual(material.progress);
}

function listeningFlow(input) {
  const app = input.frame.contentDocument;
  return {
    ...input, app, speech: input.frame.contentWindow.__testCorpusSpeech,
    play: app.getElementById('activity-audio'), stop: app.getElementById('activity-stop-audio'),
    options: [...app.querySelectorAll('#activity-options [data-option-id]')]
  };
}

async function exerciseListening(input) {
  const flow = listeningFlow(input);
  await checkInitialGate(flow);
  await checkMissingVoice(flow);
  await checkInterruptedPlayback(flow);
  await checkCompletedPlayback(flow);
  await saveListeningAnswer(flow);
  await checkNextQuestion(flow);
}

async function expectWaiting({ app, learner, material, options, helpers }, label) {
  helpers.expect(options.every(option => option.disabled), `${label}: answers stay disabled`).toBe(true);
  helpers.expect(await helpers.progressRecords(learner), `${label}: no progress is recorded`).toEqual(material.progress);
  expectSourceHidden(app, material, helpers);
}

async function checkInitialGate(flow) {
  const { app, context, material, options, play, speech, stop, helpers } = flow;
  const { expect } = helpers;
  expect(options.map(option => option.dataset.optionId), 'The UI displays the real answer options')
    .toEqual(material.selected.optionIds);
  expect(options.map(option => option.textContent), 'The UI displays the real option text')
    .toEqual(material.selected.optionIds.map(id => context.itemsById.get(id).displayText));
  expect(play.hidden || stop.hidden, 'Listening and stop controls are visible').toBe(false);
  expect(speech.calls, 'No audio was played automatically').toEqual([]);
  expect(options.every(option => option.disabled), 'Answers initially require listening').toBe(true);
  options[0].click();
  await expectWaiting(flow, 'Clicking a disabled option');
  await forceBlockedResponse(flow);
  expectSourceHidden(app, material, helpers);
}

async function checkMissingVoice(flow) {
  const { frame, play, speech, helpers } = flow;
  speech.available = false;
  play.click();
  await helpers.waitForFrame(frame, 'Report missing local voice', document =>
    !play.disabled && document.getElementById('activity-audio-status').textContent.includes('غير متاح'));
  helpers.expect(speech.calls, 'No speech occurs without a local voice').toEqual([]);
  await expectWaiting(flow, 'Missing voice');
}

async function checkInterruptedPlayback(flow) {
  const { frame, material, play, speech, stop, helpers } = flow;
  speech.available = true;
  speech.hold = true;
  play.click();
  await helpers.waitForFrame(frame, 'Start held real-source playback', () => play.disabled && speech.calls.length === 1);
  helpers.expect(speech.calls, 'The simulated voice speaks the real source').toEqual([material.source.pronunciationText]);
  await expectWaiting(flow, 'Incomplete playback');
  await forceBlockedResponse(flow);

  const cancellations = speech.cancelled;
  stop.click();
  await helpers.waitForFrame(frame, 'Stop incomplete playback', document =>
    !play.disabled && document.getElementById('activity-audio-status').textContent.includes('غير متاح'), 30000, true);
  helpers.expect(speech.cancelled, 'Stopping cancels simulated speech').toBe(cancellations + 1);
  await expectWaiting(flow, 'Interrupted playback');
}

async function checkCompletedPlayback(flow) {
  const { app, frame, learner, material, options, play, speech, helpers } = flow;
  speech.hold = false;
  play.click();
  await helpers.waitForFrame(frame, 'Complete real-source playback', document =>
    !play.disabled && options.every(option => !option.disabled)
      && document.getElementById('activity-audio-status').textContent.includes('تجريبي'));
  helpers.expect(speech.calls, 'The completed replay uses the same real source')
    .toEqual([material.source.pronunciationText, material.source.pronunciationText]);
  const heard = await helpers.progressRecords(learner);
  const saved = heard.sessions.find(session => session.id === material.session.id);
  helpers.expect(saved.current.item, 'Playback keeps the presented question').toEqual(material.session.current.item);
  helpers.expect(saved.current.requiredStimulus.type, 'Completed playback records an audio stimulus').toBe('audio');
  helpers.expect(saved.current.requiredStimulus.presentations, 'Only completed playback is counted').toBe(1);
  helpers.expect(heard.attempts, 'Listening alone records no answer').toEqual([]);
  expectSourceHidden(app, material, helpers);
}

async function saveListeningAnswer({ app, frame, learner, material, options, helpers }) {
  const answer = options[0];
  answer.click();
  await helpers.waitForFrame(frame, 'Save listening response', document =>
    document.getElementById('activity-feedback').dataset.status === 'answered');
  const after = await helpers.progressRecords(learner);
  const { expect } = helpers;
  expect(after.attempts.length, 'One answer is saved after playback').toBe(1);
  const attempt = after.attempts[0];
  expect(attempt.profileId, 'Answer belongs to the test profile').toBe(learner.profile.id);
  expect(attempt.sessionId, 'Answer belongs to the listening session').toBe(material.session.id);
  expect(attempt.item, 'Answer belongs to the real question').toEqual(material.session.current.item);
  expect(attempt.firstResponse.value, 'The selected real answer is saved').toBe(answer.dataset.optionId);
  expect(attempt.requiredStimulus, 'The saved answer records the completed listening stimulus')
    .toEqual({ type: 'audio', presentations: 1 });
  expect(attempt.independence, 'The response uses assessment scoring').toBe('independent');
  expectSourceHidden(app, material, helpers);
}

async function checkNextQuestion(flow) {
  const { app, context, data, frame, learner, material, helpers } = flow;
  app.getElementById('activity-next').click();
  await helpers.waitForFrame(frame, 'Present the next listening question', document =>
    document.getElementById('activity-progress').dataset.index === '2'
      && document.querySelector('#activity-options [data-option-id]'));
  const next = await readAssessment(context, learner, data, helpers);
  helpers.expect(next.session.current.item.id, 'The next question is different')
    .not.toBe(material.session.current.item.id);
  helpers.expect(next.session.current.requiredStimulus, 'The previous audio does not unlock the next question')
    .toBe(undefined);
  helpers.expect(next.progress.attempts.length, 'Only the first response is saved').toBe(1);
  const nextFlow = listeningFlow({ context, frame, learner, material: next, data, helpers });
  helpers.expect(nextFlow.options.map(option => option.dataset.optionId), 'Next question uses its real options')
    .toEqual(next.selected.optionIds);
  await expectWaiting(nextFlow, 'Next question before listening');
  await forceBlockedResponse(nextFlow);
}
