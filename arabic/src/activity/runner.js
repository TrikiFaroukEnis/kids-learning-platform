import { scoreChoice, selectAssessment } from '../assessment/assessment.js';
import { systemClock } from '../core/clock.js';
import { isPreviewDatabase } from '../content/corpus-preview.js';
import { canonicalJson } from '../core/json.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isCount, isId, isInstant, isObject, isRef, requireValid } from '../core/validation.js';
import {
  assertMasteryEngineVersion, deriveMastery, isSupportedMasteryEngineVersion, MASTERY_ENGINE_VERSION
} from '../mastery/mastery.js';
import { completeReview, createReviewSchedule } from '../review/review.js';
import { REVIEW_RULE_VERSION } from '../review/scheduling.js';
import { requestValue, runTransaction, withWriteLock } from '../storage/transactions.js';
import { validateStoredRecord } from '../storage/validate-record.js';

const stores = [
  'profiles', 'activityDefinitions', 'assessments', 'skills', 'rubrics', 'content',
  'sessions', 'attempts', 'skillStates', 'reviewSchedules', 'reviewEvents'
];
const independentModes = ['independent', 'assessment', 'review'];
const practiceModes = ['model', 'guided'];

function value(result) {
  if (!result.ok) throw new FoundationError(result.error.code, result.error.message);
  return result.value;
}

function validateSaved(store, record, registry) {
  try {
    validateStoredRecord(store, record, registry);
  } catch (error) {
    if (error instanceof FoundationError && error.code === 'INVALID_INPUT') {
      throw new FoundationError('CORRUPT_RECORD', `Invalid saved ${store}: ${error.message}`);
    }
    throw error;
  }
  return record;
}

function validateContextState(record, registry) {
  if (isObject(record) && isId(record.profileId) && isId(record.skillId) && isId(record.engineVersion)
    && !isSupportedMasteryEngineVersion(record.engineVersion)) return;
  validateSaved('skillStates', record, registry);
}

function validateContextSchedule(record, registry) {
  if (isObject(record) && isId(record.profileId) && isId(record.skillId) && isId(record.ruleVersion)
    && record.ruleVersion !== REVIEW_RULE_VERSION) return;
  validateSaved('reviewSchedules', record, registry);
}

function validateContextReviewEvent(record, registry) {
  if (isObject(record) && isId(record.profileId) && isId(record.skillId) && isId(record.ruleVersion)
    && record.ruleVersion !== REVIEW_RULE_VERSION) return record;
  return validateSaved('reviewEvents', record, registry);
}

async function getRecord(transaction, store, key, registry) {
  const record = await requestValue(transaction.objectStore(store).get(key));
  if (record === undefined) throw new FoundationError('NOT_FOUND', `Record not found in ${store}`);
  return validateSaved(store, record, registry);
}

async function listByPrefix(transaction, store, indexName, prefix, registry) {
  const range = IDBKeyRange.bound(prefix, [...prefix, []]);
  const records = await requestValue(transaction.objectStore(store).index(indexName).getAll(range));
  return records.map(record => validateSaved(store, record, registry));
}

function instant(clock) {
  if (!clock || typeof clock.now !== 'function') throw new FoundationError('STORAGE_UNAVAILABLE', 'Clock is unavailable');
  const now = clock.now();
  if (!isInstant(now)) throw new FoundationError('CLOCK_ANOMALY', 'Clock returned an invalid instant');
  return now;
}

function nextId(crypto) {
  if (!crypto || typeof crypto.randomUUID !== 'function') {
    throw new FoundationError('STORAGE_UNAVAILABLE', 'Secure IDs are unavailable');
  }
  const id = crypto.randomUUID();
  requireValid(isId(id), 'Secure ID is invalid');
  return id;
}

function requireSessionInput(input) {
  requireValid(isObject(input) && isId(input.profileId) && isId(input.sessionId),
    'A profile and session are required');
}

function sameReference(left, right) {
  return isRef(left) && isRef(right) && left.id === right.id && left.version === right.version;
}

function validHelp(help) {
  return isObject(help) && isCount(help.hints) && isCount(help.answerAudioReplays)
    && typeof help.guidedHighlight === 'boolean';
}

function checkSelection(session, context, catalog) {
  const { blueprint, skill } = context;
  const selection = session.selection;
  requireValid(isObject(selection) && sameReference(selection.skill, skill) && Array.isArray(selection.items)
    && selection.items.length > 0, 'Saved activity selection is invalid');
  if (independentModes.includes(session.mode)) {
    requireValid(blueprint && sameReference(selection.assessment, blueprint)
      && selection.items.length === blueprint.itemCount, 'Saved assessment selection is invalid');
  }
  let corpusSet;
  if (context.corpusPools && independentModes.includes(session.mode)) {
    const savedPool = selection.corpusPool;
    requireValid(isObject(savedPool) && isId(savedPool.setId), 'Saved corpus pool is missing');
    if (session.mode === 'review') {
      corpusSet = context.corpusPools.review(skill.id, savedPool.intervalIndex);
      requireValid(corpusSet.setId === savedPool.setId
        && (session.completedAt || context.schedule?.intervalIndex === savedPool.intervalIndex),
      'Saved review interval does not match the corpus');
    } else {
      corpusSet = context.corpusPools.assessment(skill.id).find(set => set.setId === savedPool.setId);
      requireValid(corpusSet, 'Saved assessment set is unavailable');
    }
  }
  const practiceSet = context.corpusPools && practiceModes.includes(session.mode)
    ? context.corpusPools.practice(skill.id, session.mode) : undefined;
  const ids = new Set();
  for (const selected of selection.items) {
    if (!isObject(selected) || !isRef(selected.content)) {
      throw new FoundationError('CORRUPT_RECORD', 'Saved assessment item is invalid');
    }
    if (ids.has(selected.content.id)) throw new FoundationError('CORRUPT_RECORD', 'Saved activity items are duplicated');
    if (independentModes.includes(session.mode)) {
      const item = blueprint.items.find(candidate => sameReference(candidate.content, selected.content));
      if (!item) throw new FoundationError('CORRUPT_RECORD', 'Saved assessment item is invalid');
      const { correctOptionIds, ...expected } = item;
      if (canonicalJson(expected) !== canonicalJson(selected)) {
        throw new FoundationError('CORRUPT_RECORD', 'Saved assessment item was changed');
      }
      if (corpusSet && ![...corpusSet.contentIds, ...corpusSet.alternateContentIds].includes(selected.content.id)) {
        throw new FoundationError('CORRUPT_RECORD', 'Saved item is outside its corpus set');
      }
    } else {
      const item = value(catalog.get(selected.content));
      if (!item.skillIds.includes(skill.id) || item.languagePackId !== skill.languagePackId
        || item.languagePackVersion !== skill.languagePackVersion
        || (!practiceSet && context.activity.contentKind && item.kind !== context.activity.contentKind)) {
        throw new FoundationError('CORRUPT_RECORD', 'Saved practice item is incompatible');
      }
      if (practiceSet && !practiceSet.some(entry => sameReference(entry.content, selected.content)
        && sameReference(entry.prompt, selected.prompt))) {
        throw new FoundationError('CORRUPT_RECORD', 'Saved practice item is outside its corpus set');
      }
      if (practiceSet && session.bypassPrerequisites === true) {
        const prompt = value(catalog.get(selected.prompt));
        if (prompt.languagePackId !== skill.languagePackId || prompt.languagePackVersion !== skill.languagePackVersion) {
          throw new FoundationError('CORRUPT_RECORD', 'Saved practice prompt is incompatible');
        }
      }
    }
    ids.add(selected.content.id);
  }
  if (session.modelEvents !== undefined && (session.mode !== 'model' || !Array.isArray(session.modelEvents))) {
    throw new FoundationError('CORRUPT_RECORD', 'Invalid modeled item history');
  }
  if (session.mode === 'model') {
    const modeled = session.modelEvents === undefined ? [] : session.modelEvents;
    if (!Array.isArray(modeled)) throw new FoundationError('CORRUPT_RECORD', 'Invalid modeled item history');
    let previousAt = session.startedAt;
    const seen = new Set();
    for (const event of modeled) {
      if (!isObject(event) || !isRef(event.item) || seen.has(event.item.id)
        || !selection.items.some(item => sameReference(item.content, event.item))
        || !isInstant(event.presentedAt) || !isInstant(event.completedAt) || !validHelp(event.help)
        || Date.parse(event.presentedAt) < Date.parse(previousAt)
        || Date.parse(event.completedAt) < Date.parse(event.presentedAt)) {
        throw new FoundationError('CORRUPT_RECORD', 'Invalid modeled item history');
      }
      seen.add(event.item.id);
      previousAt = event.completedAt;
    }
    if (session.completedAt && (modeled.length !== selection.items.length
      || Date.parse(session.completedAt) !== Date.parse(previousAt))) {
      throw new FoundationError('CORRUPT_RECORD', 'Invalid modeled session completion');
    }
  }
  if (session.current !== undefined) {
    const { current } = session;
    const help = current?.helpBeforeFirst;
    const selected = selection.items.find(item => sameReference(item.content, current?.item));
    if (!isObject(current) || !isRef(current.item) || !isInstant(current.presentedAt)
      || Date.parse(current.presentedAt) < Date.parse(session.startedAt)
      || !validHelp(help) || session.completedAt || session.abandonedAt
      || !selected
      || context.attempts.some(attempt => attempt.sessionId === session.id && sameReference(attempt.item, current.item))
      || (session.modelEvents || []).some(event => sameReference(event.item, current.item))) {
      throw new FoundationError('CORRUPT_RECORD', 'Saved item presentation is invalid');
    }
    if (current.requiredStimulus !== undefined) {
      const stimulus = current.requiredStimulus;
      if (!independentModes.includes(session.mode) || selected.stimulus !== 'audio' || !isObject(stimulus)
        || stimulus.type !== 'audio' || !Number.isSafeInteger(stimulus.presentations) || stimulus.presentations < 1
        || !isInstant(stimulus.lastPresentedAt) || Date.parse(stimulus.lastPresentedAt) < Date.parse(current.presentedAt)) {
        throw new FoundationError('CORRUPT_RECORD', 'Saved audio stimulus is invalid');
      }
    }
  }
  if (session.followUps !== undefined) {
    if (!Array.isArray(session.followUps)) throw new FoundationError('CORRUPT_RECORD', 'Invalid response follow-ups');
    let previousAt = session.startedAt;
    const corrections = new Set();
    for (const followUp of session.followUps) {
      const attempt = context.attempts.find(record => record.sessionId === session.id && record.id === followUp?.attemptId);
      if (!isObject(followUp) || !attempt || !isInstant(followUp.at)
        || Date.parse(followUp.at) < Date.parse(attempt.respondedAt)
        || Date.parse(followUp.at) < Date.parse(previousAt)
        || !['hint', 'audio', 'highlight', 'correction'].includes(followUp.kind)
        || (followUp.kind === 'correction' && (!isObject(followUp.response)
          || typeof followUp.response.value !== 'string'
          || !['correct', 'incorrect'].includes(followUp.response.outcome)))) {
        throw new FoundationError('CORRUPT_RECORD', 'Invalid response follow-up');
      }
      if (followUp.kind === 'correction') {
        if (corrections.has(attempt.id)) throw new FoundationError('CORRUPT_RECORD', 'Duplicate response correction');
        corrections.add(attempt.id);
      }
      previousAt = followUp.at;
    }
  }
}

async function latestRecord(transaction, store, id, registry, predicate = () => true) {
  const range = IDBKeyRange.bound([id, 1], [id, Number.MAX_SAFE_INTEGER]);
  const records = await requestValue(transaction.objectStore(store).getAll(range));
  const record = records.filter(predicate).sort((left, right) => right.version - left.version)[0];
  if (!record) throw new FoundationError('NOT_FOUND', `Record not found in ${store}`);
  return validateSaved(store, record, registry);
}

async function retainedEvidenceCatalog(transaction, catalog, sessions, attempts, registry) {
  const sessionsById = new Map(sessions.map(session => [session.id, session]));
  const references = new Map();
  for (const attempt of attempts.filter(record => independentModes.includes(record.mode))) {
    const session = sessionsById.get(attempt.sessionId);
    if (!Array.isArray(session?.selection?.items)) {
      throw new FoundationError('CORRUPT_RECORD', 'Evidence selection is missing');
    }
    const selected = session.selection.items.find(item => sameReference(item?.content, attempt.item));
    if (!selected || !isRef(selected.prompt)) {
      throw new FoundationError('CORRUPT_RECORD', 'Evidence selection is missing');
    }
    for (const reference of [selected.content, selected.prompt]) {
      references.set(JSON.stringify([reference.id, reference.version]), reference);
    }
  }
  const retained = new Map();
  for (const [key, reference] of references) {
    const current = catalog.get(reference);
    if (current.ok) continue;
    if (current.error.code !== 'NOT_FOUND') throw new FoundationError(current.error.code, current.error.message);
    const record = await requestValue(transaction.objectStore('content').get([reference.id, reference.version]));
    if (record === undefined) throw new FoundationError('CORRUPT_RECORD', 'Historical content revision is missing');
    validateSaved('content', record, registry);
    if (Object.values(record.review).some(decision => !['approved', 'not-applicable'].includes(decision.status))) {
      throw new FoundationError('CORRUPT_RECORD', 'Historical evidence content is not approved');
    }
    retained.set(key, record);
  }
  return Object.freeze({
    unreviewedPreview: catalog.unreviewedPreview === true,
    get(reference) {
      const current = catalog.get(reference);
      if (current.ok || current.error.code !== 'NOT_FOUND' || !isRef(reference)) return current;
      const record = retained.get(JSON.stringify([reference.id, reference.version]));
      return record ? ok(structuredClone(record)) : current;
    },
    select: query => catalog.select(query)
  });
}

async function retainedPassageCatalog(transaction, catalog, references, registry) {
  const retained = new Map();
  const store = transaction.objectStore('content');
  const remember = async reference => {
    const key = JSON.stringify([reference.id, reference.version]);
    if (retained.has(key)) return retained.get(key);
    const record = await requestValue(store.get([reference.id, reference.version]));
    if (record !== undefined) {
      validateSaved('content', record, registry);
      if (!sameReference(record, reference)) throw new FoundationError('CORRUPT_RECORD', 'Historical content does not match');
      retained.set(key, record);
      return record;
    }
    const current = catalog.get(reference);
    if (current.ok) return current.value;
    if (!['NOT_FOUND', 'REVIEW_REQUIRED'].includes(current.error.code)) {
      throw new FoundationError(current.error.code, current.error.message);
    }
    return undefined;
  };
  const contents = await Promise.all(references.map(remember));
  const sources = contents.map(content => content?.question?.source).filter(isRef);
  await Promise.all(sources.map(remember));
  return Object.freeze({
    get(reference) {
      const record = retained.get(JSON.stringify([reference.id, reference.version]));
      return record ? ok(structuredClone(record)) : catalog.get(reference);
    }
  });
}

async function loadContext(transaction, profileId, activityRef, registry, catalog, selectedSkill, corpusPools) {
  const profile = await getRecord(transaction, 'profiles', profileId, registry);
  const activity = await getRecord(transaction, 'activityDefinitions', [activityRef.id, activityRef.version], registry);
  const practice = practiceModes.includes(activity.mode);
  requireValid(practice || (independentModes.includes(activity.mode) && isRef(activity.assessment)),
    'Activity requires a supported assessment');
  let blueprint = isRef(activity.assessment) ? await getRecord(transaction, 'assessments',
    [activity.assessment.id, activity.assessment.version], registry) : undefined;
  const skillRef = selectedSkill || blueprint?.primarySkill;
  const skill = skillRef ? await getRecord(transaction, 'skills', [skillRef.id, skillRef.version], registry)
    : await latestRecord(transaction, 'skills', activity.primarySkillId, registry, record =>
      record.languagePackId === profile.languagePackId && record.languagePackVersion === profile.languagePackVersion);
  requireValid(activity.primarySkillId === skill.id && profile.languagePackId === skill.languagePackId
    && profile.languagePackVersion === skill.languagePackVersion, 'Activity is not compatible with this profile');
  if (blueprint) requireValid(sameReference(blueprint.primarySkill, skill), 'Assessment skill does not match the activity');
  if (!blueprint && skill.assessmentBlueprintIds.length) {
    const candidates = await requestValue(transaction.objectStore('assessments').index('primarySkill.id').getAll(skill.id));
    blueprint = candidates.filter(record => skill.assessmentBlueprintIds.includes(record.id)
      && sameReference(record.primarySkill, skill) && record.rubricId === skill.masteryRuleId)
      .sort((left, right) => right.version - left.version || left.id.localeCompare(right.id))[0];
    if (blueprint) validateSaved('assessments', blueprint, registry);
  }
  let rubric = blueprint
    ? await getRecord(transaction, 'rubrics', [blueprint.rubricId, blueprint.rubricVersion], registry)
    : await latestRecord(transaction, 'rubrics', skill.masteryRuleId, registry, record => record.construct === skill.construct);
  const [sessions, attempts, savedReviewEvents, states, schedules] = await Promise.all([
    listByPrefix(transaction, 'sessions', 'profileId_skillId', [profileId, skill.id], registry),
    listByPrefix(transaction, 'attempts', 'profileId_skillId_respondedAt', [profileId, skill.id], registry),
    // Future records may not have an indexable completion time.
    requestValue(transaction.objectStore('reviewEvents').getAll()),
    requestValue(transaction.objectStore('skillStates').index('profileId').getAll(profileId)),
    requestValue(transaction.objectStore('reviewSchedules').getAll(IDBKeyRange.bound([profileId], [profileId, []])))
  ]);
  states.forEach(record => validateContextState(record, registry));
  const reviewEvents = savedReviewEvents.filter(record => record?.profileId === profileId);
  if (reviewEvents.some(record => !isId(record.skillId))) {
    throw new FoundationError('CORRUPT_RECORD', 'Saved review event has no valid skill');
  }
  const events = reviewEvents.filter(record => record.skillId === skill.id)
    .map(record => validateContextReviewEvent(record, registry));
  const schedule = schedules.find(record => record.skillId === skill.id);
  if (schedule !== undefined) validateContextSchedule(schedule, registry);
  const blueprints = blueprint ? [blueprint] : [];
  for (const session of sessions) {
    if (!independentModes.includes(session.mode)) continue;
    const reference = session.selection?.assessment;
    if (!isRef(reference)) throw new FoundationError('CORRUPT_RECORD', 'Session assessment is missing');
    if (!blueprints.some(saved => sameReference(saved, reference))) {
      blueprints.push(await getRecord(transaction, 'assessments', [reference.id, reference.version], registry));
    }
  }
  if (!blueprint && blueprints.length) {
    [blueprint] = blueprints;
    rubric = await getRecord(transaction, 'rubrics', [blueprint.rubricId, blueprint.rubricVersion], registry);
  }
  const evidenceCatalog = await retainedEvidenceCatalog(transaction, catalog, sessions, attempts, registry);
  return {
    profileId, profile, activity, blueprint, blueprints, skill, rubric, sessions, attempts, events, states,
    schedule, schedules, reviewEvents,
    evidenceCatalog, corpusPools, unreviewedPreview: Boolean(corpusPools)
  };
}

function evidenceInput(context, catalog, now) {
  return {
    profileId: context.profileId, skill: context.skill, rubric: context.rubric, blueprint: context.blueprint,
    blueprints: context.blueprints,
    catalog, sessions: context.sessions, attempts: context.attempts, now,
    state: context.states.find(state => state.skillId === context.skill.id),
    reviewSchedule: context.schedule, reviewEvents: context.events, unreviewedPreview: context.unreviewedPreview
  };
}

function ensureDue(context, now) {
  if (!context.schedule || !context.states.some(state => state.skillId === context.skill.id
    && ['demonstrated', 'retain', 'review-needed'].includes(state.state))) {
    throw new FoundationError('INSUFFICIENT_EVIDENCE', 'A demonstrated skill is required for review');
  }
  if (Date.parse(now) < Date.parse(context.schedule.lastSuccessfulAt)) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before the last successful review');
  }
  if (Date.parse(now) < Date.parse(context.schedule.dueAt)) throw new FoundationError('NOT_DUE', 'Review is not yet due');
}

function selectedItemReferences(session) {
  if (!Array.isArray(session.selection?.items)
    || !session.selection.items.every(item => isObject(item) && isRef(item.content))) {
    throw new FoundationError('CORRUPT_RECORD', 'Session has no valid selection');
  }
  return session.selection.items.map(item => item.content);
}

function selectedItemIds(session) {
  return selectedItemReferences(session).map(reference => reference.id);
}

function activeSession(session) {
  return !session.completedAt && !session.abandonedAt;
}

function reservedAssessmentItems(context) {
  return new Set(context.sessions.filter(session => activeSession(session) && independentModes.includes(session.mode))
    .flatMap(selectedItemIds));
}

function usedItemReferences(context) {
  const used = context.attempts.map(attempt => attempt.item);
  for (const session of context.sessions) {
    if (session.modelEvents !== undefined && (session.mode !== 'model' || !Array.isArray(session.modelEvents))) {
      throw new FoundationError('CORRUPT_RECORD', 'Invalid modeled item history');
    }
    for (const event of session.modelEvents || []) {
      if (!isRef(event?.item)) throw new FoundationError('CORRUPT_RECORD', 'Invalid modeled item');
      used.push(event.item);
    }
    if (session.current) {
      if (!isRef(session.current.item)) throw new FoundationError('CORRUPT_RECORD', 'Invalid presented item');
      used.push(session.current.item);
    }
    if (activeSession(session) && (independentModes.includes(session.mode) || session.bypassPrerequisites === true)) {
      used.push(...selectedItemReferences(session));
    }
  }
  return [...new Map(used.map(reference => [JSON.stringify([reference.id, reference.version]), reference])).values()];
}

function ensureEvidenceVersion(context) {
  const skill = context.skill;
  const previous = context.states.find(state => state.skillId === skill.id);
  if (previous) assertMasteryEngineVersion(previous.engineVersion);
  if (context.schedule && context.schedule.ruleVersion !== REVIEW_RULE_VERSION) {
    throw new FoundationError('VERSION_UNSUPPORTED', 'Unsupported review rule version');
  }
  if (context.events.some(event => event.ruleVersion !== REVIEW_RULE_VERSION)) {
    throw new FoundationError('VERSION_UNSUPPORTED', 'Unsupported review event rule version');
  }
  if ((context.schedule || context.events.length) && !previous) {
    throw new FoundationError('VERSION_UNSUPPORTED', 'Saved mastery state is required to replay review history');
  }
  if ((previous?.reviewDueAt || context.events.length) && !context.schedule) {
    throw new FoundationError('INSUFFICIENT_EVIDENCE', 'Saved review schedule is required to retain progress');
  }
  const incompatibleSession = context.sessions.some(session =>
    isRef(session.selection?.skill) && !sameReference(session.selection.skill, skill));
  const incompatibleState = context.states.some(state => state.skillId === skill.id && state.skillVersion !== skill.version)
    || (context.schedule && context.schedule.skillVersion !== skill.version);
  const incompatibleAttempt = context.attempts.some(attempt => !sameReference(attempt.skill, skill)
    || attempt.rubricId !== context.rubric.id
    || (independentModes.includes(attempt.mode) && attempt.rubricVersion !== context.rubric.version));
  if (incompatibleSession || incompatibleState || incompatibleAttempt) {
    throw new FoundationError('VERSION_UNSUPPORTED', 'Saved evidence uses a different skill or rubric revision');
  }
}

function prerequisiteEvidence(context) {
  const ready = new Set();
  const unsupported = new Set([...context.schedules, ...context.reviewEvents].filter(record => isId(record?.skillId)
    && isId(record?.ruleVersion) && record.ruleVersion !== REVIEW_RULE_VERSION).map(record => record.skillId));
  for (const state of context.states) {
    if (!isSupportedMasteryEngineVersion(state.engineVersion) || unsupported.has(state.skillId)) {
      unsupported.add(state.skillId);
    } else if (['demonstrated', 'retain'].includes(state.state)
      || (state.state === 'review-needed' && isInstant(state.demonstratedAt))) {
      ready.add(state.skillId);
    }
  }
  return { ready, unsupported };
}

function unsupportedPrerequisite(ids, unsupported) {
  return ids.find(id => unsupported.has(id));
}

function unsupportedPrerequisiteError(skillId) {
  return new FoundationError('VERSION_UNSUPPORTED', `Prerequisite ${skillId} uses an unsupported mastery engine version`);
}

function corpusPracticeSelection(context, catalog, ready, unsupported, bypassPrerequisites, reserved) {
  const entries = context.corpusPools.practice(context.skill.id, context.activity.mode);
  let blockedPrerequisite;
  const items = entries.filter(entry => {
    const content = value(catalog.get(entry.content));
    const prompt = value(catalog.get(entry.prompt));
    requireValid(content.skillIds.includes(context.skill.id)
      && content.languagePackId === context.skill.languagePackId
      && content.languagePackVersion === context.skill.languagePackVersion
      && prompt.languagePackId === context.skill.languagePackId
      && prompt.languagePackVersion === context.skill.languagePackVersion, 'Practice pool references incompatible content');
    const prerequisites = [...content.prerequisiteSkillIds, ...prompt.prerequisiteSkillIds];
    if (!bypassPrerequisites && !reserved.has(content.id)) {
      blockedPrerequisite ||= unsupportedPrerequisite(prerequisites, unsupported);
    }
    return !reserved.has(content.id) && (bypassPrerequisites || prerequisites.every(id => ready.has(id)));
  });
  if (!items.length) {
    if (blockedPrerequisite) throw unsupportedPrerequisiteError(blockedPrerequisite);
    throw new FoundationError('INSUFFICIENT_CONTENT', 'No eligible corpus practice items are available');
  }
  return {
    skill: { id: context.skill.id, version: context.skill.version },
    items: items.map(item => ({ content: item.content, prompt: item.prompt }))
  };
}

function selectWithKnownPrerequisites(input, unsupported) {
  if (!unsupported.size) return { result: selectAssessment(input) };
  let blockedPrerequisite;
  const questionIds = input.skill.construct === 'listening-comprehension'
    ? new Set(input.blueprint.items.map(item => item.content.id)) : undefined;
  const catalog = {
    unreviewedPreview: input.catalog.unreviewedPreview,
    get(reference) {
      const result = input.catalog.get(reference);
      if (result.ok && Array.isArray(result.value?.prerequisiteSkillIds)
        && (!questionIds || questionIds.has(reference.id))) {
        blockedPrerequisite ||= unsupportedPrerequisite(result.value.prerequisiteSkillIds, unsupported);
      }
      return result;
    }
  };
  if (typeof input.catalog.select === 'function') catalog.select = query => input.catalog.select(query);
  const result = selectAssessment({ ...input, catalog });
  return { result, blockedPrerequisite: result.error?.code === 'INSUFFICIENT_CONTENT' ? blockedPrerequisite : undefined };
}

function assessmentPassageSources(catalog, blueprint, ids) {
  const sources = new Map();
  for (const item of blueprint.items) {
    if (!ids.has(item.content.id)) continue;
    const content = catalog.get(item.content);
    const question = content.ok && content.value.kind === 'question' ? content.value.question : undefined;
    if (!isObject(question) || !isRef(question.source)
      || (blueprint.construct === 'reading-comprehension' && question.type === 'word-meaning')) continue;
    const source = catalog.get(question.source);
    if (source.ok && ['phrase', 'sentence', 'story'].includes(source.value.kind)) {
      sources.set(item.content.id, source.value.id);
    }
  }
  return sources;
}

function historyAfterSelection(history, selection) {
  const usedItemRefs = [...history.usedItemRefs, ...selection.items.map(item => item.content)];
  return { ...history, usedItemRefs, usedItemIds: [...new Set(usedItemRefs.map(item => item.id))] };
}

function pairedCorpusSelection(context, catalog, prerequisiteInput, unsupported, history, sets) {
  if (sets.length !== 2 || !['reading-comprehension', 'listening-comprehension'].includes(context.skill.construct)
    || context.sessions.some(session => independentModes.includes(session.mode))) return undefined;
  const allowed = sets.map(set => [...new Set([...set.contentIds, ...set.alternateContentIds])]);
  const sources = assessmentPassageSources(catalog, context.blueprint, new Set(allowed.flat()));
  const setSources = allowed.map(ids => new Set(ids.map(id => sources.get(id)).filter(Boolean)));
  const shared = [...setSources[0]].filter(source => setSources[1].has(source)).sort();
  if (shared.length > 10) return undefined;
  const base = {
    blueprint: context.blueprint, skill: context.skill, rubric: context.rubric,
    catalog, ...prerequisiteInput, unreviewedPreview: true
  };
  for (let first = 0; first < sets.length; first++) {
    const second = 1 - first;
    for (let mask = 0; mask < 2 ** shared.length; mask++) {
      const firstPassages = new Set(shared.filter((_, index) => (mask & (1 << index)) !== 0));
      const assigned = (id, firstSet) => {
        const source = sources.get(id);
        return !shared.includes(source) || firstPassages.has(source) === firstSet;
      };
      const firstIds = allowed[first].filter(id => assigned(id, true));
      const secondIds = allowed[second].filter(id => assigned(id, false));
      if (firstIds.length < context.blueprint.itemCount || secondIds.length < context.blueprint.itemCount) continue;
      const selected = selectWithKnownPrerequisites({ ...base, ...history, allowedItemIds: firstIds }, unsupported).result;
      if (!selected.ok) continue;
      const next = selectWithKnownPrerequisites({
        ...base, ...historyAfterSelection(history, selected.value), allowedItemIds: secondIds
      }, unsupported).result;
      if (!next.ok) continue;
      selected.value.corpusPool = { setId: sets[first].setId };
      return selected.value;
    }
  }
  return undefined;
}

function corpusAssessmentSelection(context, catalog, prerequisiteInput, unsupported, history) {
  const review = context.activity.mode === 'review';
  const sets = review ? [context.corpusPools.review(context.skill.id, context.schedule.intervalIndex)]
    : context.corpusPools.assessment(context.skill.id);
  if (!review) {
    const paired = pairedCorpusSelection(context, catalog, prerequisiteInput, unsupported, history, sets);
    if (paired) return paired;
  }
  let shortage;
  let blockedPrerequisite;
  const choices = [
    ...sets.map(set => ({ set, allowedItemIds: set.contentIds })),
    ...sets.filter(set => set.alternateContentIds.length).map(set => ({
      set, allowedItemIds: [...new Set([...set.contentIds, ...set.alternateContentIds])]
    }))
  ];
  for (const { set, allowedItemIds } of choices) {
    const selection = selectWithKnownPrerequisites({
      blueprint: context.blueprint, skill: context.skill, rubric: context.rubric,
      catalog, ...prerequisiteInput, ...history, allowedItemIds, unreviewedPreview: true
    }, unsupported);
    const { result } = selection;
    if (result.ok) {
      result.value.corpusPool = review
        ? { setId: set.setId, intervalIndex: context.schedule.intervalIndex } : { setId: set.setId };
      return result.value;
    }
    if (result.error.code !== 'INSUFFICIENT_CONTENT') throw new FoundationError(result.error.code, result.error.message);
    shortage = result.error;
    blockedPrerequisite ||= selection.blockedPrerequisite;
  }
  if (blockedPrerequisite) throw unsupportedPrerequisiteError(blockedPrerequisite);
  throw new FoundationError(shortage.code, shortage.message);
}

function matchingActiveSession(context, bypassPrerequisites) {
  return context.sessions.find(session => sameReference(session.activity, context.activity) && activeSession(session)
    && (session.bypassPrerequisites === true) === bypassPrerequisites);
}

async function startSession(context, catalog, now, crypto, bypassPrerequisites, transaction, registry) {
  ensureEvidenceVersion(context);
  const active = matchingActiveSession(context, bypassPrerequisites);
  if (active) {
    if (active.mode !== context.activity.mode || active.skillId !== context.skill.id) {
      throw new FoundationError('CORRUPT_RECORD', 'Session does not match its activity');
    }
    checkSelection(active, context, catalog);
    ensureSessionClock(active, context, now);
    return { session: active, existing: true };
  }
  if (context.activity.mode === 'review') ensureDue(context, now);
  const { ready, unsupported } = prerequisiteEvidence(context);
  if (independentModes.includes(context.activity.mode)) {
    const required = [...context.skill.prerequisiteSkillIds, ...(context.blueprint?.prerequisiteSkillIds || [])];
    const blockedPrerequisite = unsupportedPrerequisite(required, unsupported);
    if (blockedPrerequisite) throw unsupportedPrerequisiteError(blockedPrerequisite);
  }
  if (context.states.some(state => !unsupported.has(state.skillId) && isSupportedMasteryEngineVersion(state.engineVersion)
    && Date.parse(state.computedAt) > Date.parse(now))) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before saved progress');
  }
  const demonstratedSkillIds = [...ready];
  const exploring = context.explorationMode === true && independentModes.includes(context.activity.mode);
  const prerequisiteInput = exploring ? { demonstratedSkillIds, ignorePrerequisites: true } : { demonstratedSkillIds };
  // Exploration never filters items by prerequisites, so no shortage can stem from an unsupported prerequisite version.
  const unsupportedItemPrerequisites = exploring ? new Set() : unsupported;
  const reserved = bypassPrerequisites ? reservedAssessmentItems(context) : new Set();
  let history;
  if (independentModes.includes(context.activity.mode)) {
    const usedItemRefs = usedItemReferences(context);
    const usedItemIds = [...new Set(usedItemRefs.map(reference => reference.id))];
    const passageAssessment = ['reading-comprehension', 'listening-comprehension'].includes(context.skill.construct);
    const historyCatalog = passageAssessment && usedItemRefs.length
      ? await retainedPassageCatalog(transaction, catalog, usedItemRefs, registry) : undefined;
    history = { usedItemIds, usedItemRefs, historyCatalog };
  }
  let selection;
  if (context.corpusPools && practiceModes.includes(context.activity.mode)) {
    selection = corpusPracticeSelection(context, catalog, ready, unsupported, bypassPrerequisites, reserved);
  } else if (context.corpusPools) {
    selection = corpusAssessmentSelection(context, catalog, prerequisiteInput, unsupportedItemPrerequisites, history);
  } else if (practiceModes.includes(context.activity.mode)) {
    const query = { skillId: context.skill.id };
    if (context.activity.contentKind !== undefined) query.kind = context.activity.contentKind;
    const candidates = value(catalog.select(query)).filter(item => !reserved.has(item.id));
    const items = candidates.filter(item => bypassPrerequisites || item.prerequisiteSkillIds.every(id => ready.has(id)))
      .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : left.version - right.version);
    const count = context.activity.itemCount || items.length;
    if (items.length < count || count === 0) {
      const blockedPrerequisite = !bypassPrerequisites && candidates
        .map(item => unsupportedPrerequisite(item.prerequisiteSkillIds, unsupported)).find(Boolean);
      if (blockedPrerequisite) throw unsupportedPrerequisiteError(blockedPrerequisite);
      throw new FoundationError('INSUFFICIENT_CONTENT', 'Not enough reviewed practice content is available');
    }
    selection = {
      skill: { id: context.skill.id, version: context.skill.version },
      items: items.slice(0, count).map(item => ({ content: { id: item.id, version: item.version } }))
    };
  } else {
    const assessment = selectWithKnownPrerequisites({
      blueprint: context.blueprint, skill: context.skill, rubric: context.rubric,
      catalog, ...prerequisiteInput, ...history
    }, unsupportedItemPrerequisites);
    if (assessment.blockedPrerequisite) throw unsupportedPrerequisiteError(assessment.blockedPrerequisite);
    selection = value(assessment.result);
  }
  const session = {
    id: nextId(crypto), profileId: context.profileId, skillId: context.skill.id, mode: context.activity.mode,
    activity: { id: context.activity.id, version: context.activity.version }, startedAt: now, selection
  };
  if (bypassPrerequisites) {
    session.bypassPrerequisites = true;
    checkSelection(session, context, catalog);
  }
  validateStoredRecord('sessions', session);
  return { session, existing: false };
}

function presentedSession(session, context, catalog, now) {
  checkSelection(session, context, catalog);
  if (session.completedAt || session.abandonedAt) throw new FoundationError('CONFLICT', 'Session is no longer active');
  ensureSessionClock(session, context, now);
  if (session.current) return session;
  const answered = new Set(context.attempts.filter(attempt => attempt.sessionId === session.id)
    .map(attempt => attempt.item.id));
  for (const event of session.modelEvents || []) answered.add(event.item.id);
  const selected = session.selection.items.find(item => !answered.has(item.content.id));
  if (!selected) throw new FoundationError('CONFLICT', 'There is no unanswered item in this session');
  return {
    ...session, current: {
      item: selected.content, presentedAt: now,
      helpBeforeFirst: { hints: 0, answerAudioReplays: 0, guidedHighlight: false }
    }
  };
}

function ensureSessionClock(session, context, now) {
  const times = [
    session.startedAt, session.current?.presentedAt, session.current?.requiredStimulus?.lastPresentedAt,
    ...context.attempts.filter(attempt => attempt.sessionId === session.id).map(attempt => attempt.respondedAt),
    ...(session.modelEvents || []).map(event => event.completedAt),
    ...(session.followUps || []).map(event => event.at),
    ...context.states.filter(state => state.skillId === session.skillId).map(state => state.computedAt)
  ].filter(Boolean);
  if (times.some(time => Date.parse(now) < Date.parse(time))) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before saved activity progress');
  }
}

function observedResponse(input, rubric) {
  if (rubric.evidence.type === 'dimensions') {
    requireValid(Array.isArray(input.dimensions) && input.dimensions.length === rubric.evidence.dimensions.length
      && input.dimensions.every(dimension => isObject(dimension) && isId(dimension.id) && isId(dimension.value)),
      'Every reviewed rubric dimension must be observed');
    const observations = rubric.evidence.dimensions.map(required => {
      const matches = input.dimensions.filter(dimension => dimension.id === required.id && isId(dimension.value));
      requireValid(matches.length === 1, 'Every reviewed rubric dimension must be observed once');
      if (required.options !== undefined) {
        requireValid(Array.isArray(required.options)
          && required.options.some(option => isObject(option) && option.value === matches[0].value),
        'Observation must use a reviewed rubric choice');
      }
      return required.passingValues.includes(matches[0].value);
    });
    return { value: 'adult-observed', outcome: observations.every(Boolean) ? 'correct' : 'incorrect' };
  }
  requireValid(['correct', 'incorrect'].includes(input.response), 'An adult observation is required');
  return { value: 'adult-observed', outcome: input.response };
}

function buildAttempt(input, context, session, catalog, now, crypto) {
  if (!session.current || !sameReference(session.current.item, input.item)) {
    throw new FoundationError('CONFLICT', 'The item is not awaiting a first response');
  }
  if (Date.parse(now) < Date.parse(session.current.presentedAt)) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before item presentation');
  }
  const selected = session.selection.items.find(item => sameReference(item.content, input.item));
  if (selected.stimulus === 'audio' && !session.current.requiredStimulus) {
    throw new FoundationError('STIMULUS_REQUIRED', 'The required listening stimulus has not played');
  }
  const guided = session.mode === 'guided';
  const automatic = guided || context.blueprint.responseMode === 'choice';
  requireValid(input.reportedSupport === undefined || (!automatic && Array.isArray(input.reportedSupport)
    && input.reportedSupport.every(kind => ['hint', 'audio'].includes(kind))
    && new Set(input.reportedSupport).size === input.reportedSupport.length),
  'Reported support is only available for adult-observed first responses');
  let response;
  if (guided) {
    requireValid(input.response === 'acknowledged', 'Guided practice requires a learner acknowledgement');
    response = { value: input.response, outcome: 'unscored' };
  } else if (automatic) {
    response = { value: input.response, outcome: value(scoreChoice({
      ...context, catalog, selection: session.selection, item: input.item, response: input.response
    })) };
  } else response = observedResponse(input, context.rubric);
  const before = { ...session.current.helpBeforeFirst };
  if (input.reportedSupport?.includes('hint')) before.hints++;
  if (input.reportedSupport?.includes('audio')) before.answerAudioReplays++;
  const attempt = {
    id: nextId(crypto), profileId: context.profileId, sessionId: session.id, activityId: context.activity.id,
    mode: session.mode, skill: { id: context.skill.id, version: context.skill.version }, construct: context.skill.construct,
    item: structuredClone(input.item),
    rubricId: context.rubric.id, rubricVersion: context.rubric.version, presentedAt: session.current.presentedAt,
    respondedAt: now, firstResponse: response, helpBeforeFirst: before,
    helpAfterFirst: { hints: 0, answerAudioReplays: 0 },
    independence: guided ? 'not-applicable'
      : before.hints || before.answerAudioReplays || before.guidedHighlight ? 'supported' : 'independent',
    scoringSource: automatic ? 'automatic' : 'adult-observed',
    languagePackId: context.skill.languagePackId, languagePackVersion: context.skill.languagePackVersion
  };
  if (!guided) attempt.assessment = { id: context.blueprint.id, version: context.blueprint.version };
  if (!automatic && context.rubric.evidence.type === 'dimensions') attempt.rubricDimensions = structuredClone(input.dimensions);
  if (selected.stimulus === 'audio') {
    attempt.requiredStimulus = { type: 'audio', presentations: session.current.requiredStimulus.presentations };
  }
  validateStoredRecord('attempts', attempt);
  return attempt;
}

function practiceOnlyState(context, sessions, attempts, now) {
  const previous = context.states.find(state => state.skillId === context.skill.id);
  if (previous && (previous.skillVersion !== context.skill.version
    || !['not-introduced', 'introduced', 'practicing'].includes(previous.state))) {
    throw new FoundationError('INSUFFICIENT_EVIDENCE', 'A reviewed assessment is required to preserve existing evidence');
  }
  const models = sessions.filter(session => session.mode === 'model' && session.completedAt)
    .sort((left, right) => Date.parse(left.completedAt) - Date.parse(right.completedAt));
  const practiced = attempts.some(attempt => attempt.mode === 'guided');
  const state = {
    profileId: context.profileId, skillId: context.skill.id, skillVersion: context.skill.version,
    state: practiced ? 'practicing' : models.length ? 'introduced' : 'not-introduced',
    confidence: 'low', independentAttemptIds: [], sessionIds: [],
    reasonCodes: [practiced ? 'practice-only' : models.length ? 'introduced' : 'not-introduced'],
    engineVersion: previous ? previous.engineVersion : MASTERY_ENGINE_VERSION, computedAt: now
  };
  if (models.length) state.introducedAt = models[0].completedAt;
  return state;
}

function updateProgress(context, session, attempt, now) {
  const sessions = context.sessions.map(saved => saved.id === session.id ? session : saved);
  const attempts = attempt ? [...context.attempts, attempt] : context.attempts;
  const input = evidenceInput({ ...context, sessions, attempts }, context.evidenceCatalog, now);
  let state = context.blueprint ? value(deriveMastery(input)) : practiceOnlyState(context, sessions, attempts, now);
  let schedule = context.schedule;
  let event;
  if (session.completedAt && session.mode === 'review') {
    const previousState = context.states.find(item => item.skillId === context.skill.id);
    const completed = value(completeReview({
      ...input, state: previousState, schedule, events: context.events, sessionId: session.id
    }));
    ({ state, schedule, event } = completed);
  } else if (state.state === 'demonstrated' && !schedule) {
    schedule = value(createReviewSchedule({ ...input, state }));
    state = value(deriveMastery({ ...input, state, reviewSchedule: schedule }));
  }
  validateStoredRecord('skillStates', state);
  if (schedule) validateStoredRecord('reviewSchedules', schedule);
  if (event) validateStoredRecord('reviewEvents', event);
  return { state, schedule, event };
}

function answeredItem(context, session, item) {
  const attempt = context.attempts.find(saved => saved.sessionId === session.id && sameReference(saved.item, item));
  if (!attempt) throw new FoundationError('NOT_FOUND', 'No first response exists for this item');
  return attempt;
}

function appendFollowUp(session, attempt, kind, now, details = {}) {
  const followUps = session.followUps || [];
  const previous = followUps.at(-1)?.at || attempt.respondedAt;
  if (Date.parse(now) < Date.parse(attempt.respondedAt) || Date.parse(now) < Date.parse(previous)
    || (session.completedAt && Date.parse(now) < Date.parse(session.completedAt))) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before the recorded response');
  }
  return { ...session, followUps: [...followUps, { attemptId: attempt.id, kind, at: now, ...details }] };
}

function attemptsWithFollowUps(session, context) {
  return context.attempts.filter(attempt => attempt.sessionId === session.id).map(attempt => {
    const result = structuredClone(attempt);
    for (const followUp of session.followUps || []) {
      if (followUp.attemptId !== attempt.id) continue;
      if (followUp.kind === 'hint') result.helpAfterFirst.hints++;
      if (followUp.kind === 'audio') result.helpAfterFirst.answerAudioReplays++;
      if (followUp.kind === 'correction') result.correction = structuredClone(followUp.response);
    }
    return result;
  });
}

export function createActivityRunner(options) {
  requireValid(isObject(options) && options.database && isId(options.database.name) && options.database.name !== 'jh'
    && options.registry && options.catalog && typeof options.catalog.get === 'function'
    && typeof options.catalog.select === 'function'
    && (options.explorationMode === undefined || typeof options.explorationMode === 'boolean'),
  'Runner dependencies are required');
  const { database, registry, catalog, clock = systemClock, crypto = globalThis.crypto,
    lockManager = globalThis.navigator?.locks, corpusPools, explorationMode = false } = options;
  requireValid(Boolean(corpusPools) === (catalog.unreviewedPreview === true)
    && (!corpusPools || (isPreviewDatabase(database.name) && typeof corpusPools.practice === 'function'
      && typeof corpusPools.assessment === 'function' && typeof corpusPools.review === 'function')),
  'Unreviewed corpus activities require isolated preview storage');
  const write = action => withWriteLock(database.name, lockManager, () => runTransaction(database, stores, 'readwrite', action));
  const read = action => runTransaction(database, stores, 'readonly', action);
  const result = async action => {
    try { return ok(await action()); } catch (error) { return errorResult(error); }
  };

  async function contextForSession(transaction, input) {
    const session = await getRecord(transaction, 'sessions', input.sessionId, registry);
    if (session.profileId !== input.profileId) throw new FoundationError('NOT_FOUND', 'Session not found');
    if (!isRef(session.activity)) throw new FoundationError('CORRUPT_RECORD', 'Session activity is missing');
    const context = await loadContext(
      transaction, input.profileId, session.activity, registry, catalog, session.selection?.skill, corpusPools
    );
    if (session.skillId !== context.skill.id || session.mode !== context.activity.mode) {
      throw new FoundationError('CORRUPT_RECORD', 'Session does not match its activity');
    }
    ensureEvidenceVersion(context);
    checkSelection(session, context, catalog);
    return { session, context };
  }

  return Object.freeze({
    start(request) {
      return result(async () => {
        requireValid(isObject(request) && isId(request.profileId) && isRef(request.activity), 'Profile and activity are required');
        requireValid(request.bypassPrerequisites === undefined || typeof request.bypassPrerequisites === 'boolean',
          'Prerequisite bypass must be a boolean');
        const input = structuredClone(request);
        const bypassPrerequisites = input.bypassPrerequisites === true;
        const now = instant(clock);
        return write(async transaction => {
          if (bypassPrerequisites) {
            const activity = await getRecord(transaction, 'activityDefinitions',
              [input.activity.id, input.activity.version], registry);
            requireValid(practiceModes.includes(activity.mode), 'Prerequisite bypass is only available for model and guided practice');
          }
          let context = await loadContext(transaction, input.profileId, input.activity, registry, catalog, undefined, corpusPools);
          const active = matchingActiveSession(context, bypassPrerequisites);
          if (active && practiceModes.includes(active.mode) && !sameReference(active.selection?.skill, context.skill)) {
            if (!isRef(active.selection?.skill)) throw new FoundationError('CORRUPT_RECORD', 'Session skill is missing');
            context = await loadContext(
              transaction, input.profileId, input.activity, registry, catalog, active.selection.skill, corpusPools
            );
          }
          const started = await startSession(
            { ...context, explorationMode }, catalog, now, crypto, bypassPrerequisites, transaction, registry
          );
          if (!started.existing) await requestValue(transaction.objectStore('sessions').add(started.session));
          return started.session;
        });
      });
    },
    resume(request) {
      return result(async () => {
        requireSessionInput(request);
        const input = structuredClone(request);
        return read(async transaction => (await contextForSession(transaction, input)).session);
      });
    },
    attempts(request) {
      return result(async () => {
        requireSessionInput(request);
        const input = structuredClone(request);
        return read(async transaction => {
          const { session, context } = await contextForSession(transaction, input);
          return attemptsWithFollowUps(session, context);
        });
      });
    },
    presentNext(request) {
      return result(async () => {
        requireSessionInput(request);
        const input = structuredClone(request);
        const now = instant(clock);
        return write(async transaction => {
          const { session, context } = await contextForSession(transaction, input);
          const presented = presentedSession(session, context, catalog, now);
          validateStoredRecord('sessions', presented, registry);
          if (presented !== session) await requestValue(transaction.objectStore('sessions').put(presented));
          return presented;
        });
      });
    },
    recordStimulus(request) {
      return result(async () => {
        requireSessionInput(request);
        requireValid(isRef(request.item), 'An item revision is required');
        const input = structuredClone(request);
        const now = instant(clock);
        return write(async transaction => {
          const { session, context } = await contextForSession(transaction, input);
          if (!session.current || !sameReference(session.current.item, input.item)) {
            throw new FoundationError('CONFLICT', 'The item is not awaiting a first response');
          }
          const selected = session.selection.items.find(item => sameReference(item.content, input.item));
          if (!independentModes.includes(session.mode) || selected.stimulus !== 'audio') {
            throw new FoundationError('CUE_FORBIDDEN', 'This activity has no required audio stimulus');
          }
          ensureSessionClock(session, context, now);
          const previous = session.current.requiredStimulus?.presentations || 0;
          const updated = {
            ...session, current: { ...session.current, requiredStimulus: {
              type: 'audio', presentations: previous + 1, lastPresentedAt: now
            } }
          };
          checkSelection(updated, context, catalog);
          validateStoredRecord('sessions', updated, registry);
          await requestValue(transaction.objectStore('sessions').put(updated));
          return updated;
        });
      });
    },
    submit(request) {
      return result(async () => {
        requireSessionInput(request);
        requireValid(isRef(request.item), 'An item revision is required');
        const input = structuredClone(request);
        const now = instant(clock);
        return write(async transaction => {
          const { session, context } = await contextForSession(transaction, input);
          if (session.completedAt || session.abandonedAt || session.mode === 'model') {
            throw new FoundationError('CONFLICT', 'Session is not accepting a response');
          }
          ensureSessionClock(session, context, now);
          const attempt = buildAttempt(input, context, session, catalog, now, crypto);
          if (context.attempts.some(saved => saved.id === attempt.id)) {
            throw new FoundationError('CONFLICT', 'Attempt ID already exists');
          }
          const { current, ...updated } = session;
          if (context.attempts.filter(item => item.sessionId === session.id).length + 1 === session.selection.items.length) {
            updated.completedAt = now;
          }
          validateStoredRecord('sessions', updated, registry);
          const progress = updateProgress(context, updated, attempt, now);
          await requestValue(transaction.objectStore('attempts').add(attempt));
          await requestValue(transaction.objectStore('sessions').put(updated));
          await requestValue(transaction.objectStore('skillStates').put(progress.state));
          if (progress.schedule) await requestValue(transaction.objectStore('reviewSchedules').put(progress.schedule));
          if (progress.event) await requestValue(transaction.objectStore('reviewEvents').add(progress.event));
          return { session: updated, attempt, state: progress.state };
        });
      });
    },
    recordHelp(request) {
      return result(async () => {
        requireSessionInput(request);
        requireValid(isRef(request.item) && ['hint', 'audio', 'highlight'].includes(request.kind),
          'An item and help type are required');
        const input = structuredClone(request);
        const now = instant(clock);
        return write(async transaction => {
          const { session, context } = await contextForSession(transaction, input);
          ensureSessionClock(session, context, now);
          if (session.current && sameReference(session.current.item, input.item)) {
            if (!practiceModes.includes(session.mode)) {
              throw new FoundationError('CUE_FORBIDDEN', 'Answer-revealing help is unavailable before the first response');
            }
            const before = { ...session.current.helpBeforeFirst };
            if (input.kind === 'hint') before.hints++;
            if (input.kind === 'audio') before.answerAudioReplays++;
            if (input.kind === 'highlight') before.guidedHighlight = true;
            const updated = { ...session, current: { ...session.current, helpBeforeFirst: before } };
            validateStoredRecord('sessions', updated, registry);
            await requestValue(transaction.objectStore('sessions').put(updated));
            return updated;
          }
          const attempt = answeredItem(context, session, input.item);
          const updated = appendFollowUp(session, attempt, input.kind, now);
          validateStoredRecord('sessions', updated, registry);
          await requestValue(transaction.objectStore('sessions').put(updated));
          return updated;
        });
      });
    },
    advanceModel(request) {
      return result(async () => {
        requireSessionInput(request);
        requireValid(isRef(request.item), 'An item revision is required');
        const input = structuredClone(request);
        const now = instant(clock);
        return write(async transaction => {
          const { session, context } = await contextForSession(transaction, input);
          if (session.mode !== 'model' || !session.current || !sameReference(session.current.item, input.item)) {
            throw new FoundationError('CONFLICT', 'No model item is awaiting completion');
          }
          ensureSessionClock(session, context, now);
          const { current, ...updated } = session;
          updated.modelEvents = [...(session.modelEvents || []), {
            item: current.item, presentedAt: current.presentedAt, completedAt: now, help: current.helpBeforeFirst
          }];
          if (updated.modelEvents.length === session.selection.items.length) updated.completedAt = now;
          validateStoredRecord('sessions', updated, registry);
          const progress = updateProgress(context, updated, undefined, now);
          await requestValue(transaction.objectStore('sessions').put(updated));
          await requestValue(transaction.objectStore('skillStates').put(progress.state));
          if (progress.schedule) await requestValue(transaction.objectStore('reviewSchedules').put(progress.schedule));
          return { session: updated, state: progress.state };
        });
      });
    },
    correct(request) {
      return result(async () => {
        requireSessionInput(request);
        requireValid(isRef(request.item), 'An item revision is required');
        const input = structuredClone(request);
        const now = instant(clock);
        return write(async transaction => {
          const { session, context } = await contextForSession(transaction, input);
          if (!independentModes.includes(session.mode)) {
            throw new FoundationError('INVALID_INPUT', 'Corrections require a scored assessment');
          }
          ensureSessionClock(session, context, now);
          const attempt = answeredItem(context, session, input.item);
          if ((session.followUps || []).some(followUp => followUp.attemptId === attempt.id
            && followUp.kind === 'correction')) throw new FoundationError('CONFLICT', 'Correction already recorded');
          const response = context.blueprint.responseMode === 'choice'
            ? { value: input.response, outcome: value(scoreChoice({
              ...context, catalog, selection: session.selection, item: input.item, response: input.response
            })) }
            : observedResponse(input, context.rubric);
          const details = { response };
          if (context.rubric.evidence.type === 'dimensions') details.dimensions = structuredClone(input.dimensions);
          const updated = appendFollowUp(session, attempt, 'correction', now, details);
          validateStoredRecord('sessions', updated, registry);
          await requestValue(transaction.objectStore('sessions').put(updated));
          return updated;
        });
      });
    }
  });
}
