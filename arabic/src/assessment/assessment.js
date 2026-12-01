import { canonicalJson } from '../core/json.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isIdArray, isInstant, isObject, isRef, requireValid } from '../core/validation.js';
import { validateStoredRecord } from '../storage/validate-record.js';

const visualReading = new Set(['decoding', 'connected-reading', 'fluency', 'reading-comprehension']);
const pictureSensitive = new Set(['recognition', 'sound-mapping', ...visualReading]);
const listening = new Set(['sound-mapping', 'listening-comprehension']);
const comprehension = new Set(['reading-comprehension', 'listening-comprehension']);
const passageKinds = new Set(['phrase', 'sentence', 'story']);
const itemFields = new Set(['content', 'prompt', 'optionIds', 'correctOptionIds', 'stimulus', 'featureTags']);
const referenceFields = new Set(['id', 'version']);
const reviewDimensions = ['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'];
const retiredSource = Symbol('retiredSource');

function assertApprovedReview(review, unreviewedPreview, label) {
  if (unreviewedPreview === true && isObject(review) && review.status === 'pending') return;
  if (!isObject(review) || review.status !== 'approved'
    || !isId(review.reviewerId) || !isInstant(review.reviewedAt)) {
    throw new FoundationError('REVIEW_REQUIRED', `The assessment ${label} has not been approved`);
  }
}

function previewMatchesCatalog(input) {
  return (input.unreviewedPreview === true) === (input.catalog.unreviewedPreview === true);
}

export function assertAssessmentBlueprint(blueprint, skill, rubric, unreviewedPreview = false) {
  validateStoredRecord('assessments', blueprint);
  validateStoredRecord('skills', skill);
  validateStoredRecord('rubrics', rubric);
  requireValid(blueprint.primarySkill.id === skill.id && blueprint.primarySkill.version === skill.version
    && blueprint.languagePackId === skill.languagePackId && blueprint.construct === skill.construct
    && blueprint.rubricId === rubric.id && blueprint.rubricVersion === rubric.version
    && rubric.construct === skill.construct && skill.masteryRuleId === rubric.id,
  'Assessment, skill and rubric do not match');
  assertApprovedReview(rubric.review, unreviewedPreview, 'rubric');
  if (blueprint.review !== undefined) assertApprovedReview(blueprint.review, unreviewedPreview, 'blueprint');
  const features = blueprint.featureRequirements.map(requirement => requirement.feature);
  requireValid(new Set(features).size === features.length
    && blueprint.featureRequirements.every(requirement => requirement.minCount <= blueprint.itemCount),
  'Assessment feature requirements are invalid');
  const ids = blueprint.items.map(item => item.content.id);
  requireValid(new Set(ids).size === ids.length, 'Assessment item IDs must be distinct');
  for (const item of blueprint.items) {
    requireValid(Object.keys(item).every(key => itemFields.has(key))
      && [item.content, item.prompt].every(reference =>
        Object.keys(reference).every(key => referenceFields.has(key))),
    'Unexpected assessment item fields may reveal the answer');
    requireValid(blueprint.allowedStimuli.includes(item.stimulus), 'Stimulus is not allowed by the blueprint');
    requireValid(!(item.stimulus === 'audio' && visualReading.has(skill.construct))
      && !(item.stimulus === 'image' && pictureSensitive.has(skill.construct))
      && (item.stimulus !== 'audio' || listening.has(skill.construct))
      && (skill.construct !== 'listening-comprehension' || item.stimulus === 'audio'),
    'Stimulus may reveal the assessed answer');
    if (blueprint.responseMode === 'choice') {
      requireValid(item.optionIds.length >= 2 && item.correctOptionIds.length > 0
        && item.correctOptionIds.length < item.optionIds.length
        && new Set(item.correctOptionIds).size === item.correctOptionIds.length,
      'Choice items require distinct answers and distractors');
    }
    requireValid(new Set(item.featureTags).size === item.featureTags.length, 'Feature tags must be unique');
  }
}

function approvedItem(catalog, reference, unreviewedPreview, allowRetired) {
  const result = catalog.get(reference);
  if (result.ok) {
    const content = result.value;
    validateStoredRecord('content', content);
    requireValid(content.id === reference.id && content.version === reference.version,
      'Catalog returned a different content revision');
    const statuses = unreviewedPreview === true ? ['approved', 'not-applicable', 'pending'] : ['approved', 'not-applicable'];
    return reviewDimensions.every(dimension => statuses.includes(content.review[dimension].status)) ? content : undefined;
  }
  if (result.error.code === 'REVIEW_REQUIRED') return undefined;
  if (result.error.code === 'NOT_FOUND') {
    if (allowRetired?.()) return retiredSource;
    throw new FoundationError('INVALID_INPUT', 'Assessment references missing content');
  }
  throw new FoundationError(result.error.code, result.error.message);
}

function validateQuestion(content, item, skill, responseMode) {
  if (content.kind !== 'question') return;
  const question = content.question;
  if (skill.construct === 'listening-comprehension') {
    requireValid(question.source.id === item.prompt.id && question.source.version === item.prompt.version,
      'Listening assessment must use the question source as its audio stimulus');
  }
  if (responseMode !== 'choice') return;
  const answers = new Set(question.correctAnswerIds);
  const distractors = new Set(question.distractorIds);
  const correct = new Set(item.correctOptionIds);
  requireValid(item.optionIds.every(id => correct.has(id) ? answers.has(id) : distractors.has(id)),
    'Assessment answer key must match its question');
}

function validateItem(content, prompt, item, skill, responseMode) {
  requireValid(content.languagePackId === skill.languagePackId
    && content.languagePackVersion === skill.languagePackVersion
    && prompt.languagePackId === skill.languagePackId
    && prompt.languagePackVersion === skill.languagePackVersion
    && content.skillIds.includes(skill.id), 'Assessment item does not match the skill and language');
  requireValid(item.featureTags.every(feature => content.features.includes(feature)),
    'Assessment features must be present in reviewed content');
  validateQuestion(content, item, skill, responseMode);
}

function sameReference(left, right) {
  return left.id === right.id && left.version === right.version;
}

function matchesCompletedSession(input, session) {
  return isObject(session) && isId(session.id) && session.profileId === input.profileId
    && session.skillId === input.skill.id && ['independent', 'assessment', 'review'].includes(session.mode)
    && isInstant(session.startedAt) && isInstant(session.completedAt)
    && Date.parse(session.startedAt) <= Date.parse(session.completedAt)
    && Date.parse(session.completedAt) <= Date.parse(input.now)
    && isObject(session.selection) && canonicalJson(session.selection) === canonicalJson(input.selection);
}

function matchesRecordedResponse(input, session, attempt) {
  return isObject(attempt) && attempt.profileId === input.profileId && attempt.sessionId === session.id
    && attempt.mode === session.mode && attempt.scoringSource === 'automatic'
    && isRef(attempt.skill) && sameReference(attempt.skill, input.selection.skill)
    && isRef(attempt.assessment) && sameReference(attempt.assessment, input.selection.assessment)
    && isRef(attempt.item) && sameReference(attempt.item, input.item)
    && isInstant(attempt.presentedAt) && isInstant(attempt.respondedAt)
    && Date.parse(attempt.presentedAt) >= Date.parse(session.startedAt)
    && Date.parse(attempt.respondedAt) >= Date.parse(attempt.presentedAt)
    && Date.parse(attempt.respondedAt) <= Date.parse(session.completedAt)
    && isObject(attempt.firstResponse) && attempt.firstResponse.value === input.response
    && ['correct', 'incorrect'].includes(attempt.firstResponse.outcome);
}

function hasRecordedFirstResponse(input) {
  if (!isId(input.profileId) || !isInstant(input.now)
    || !Array.isArray(input.sessions) || !Array.isArray(input.attempts)) return false;
  return input.sessions.some(session => matchesCompletedSession(input, session)
    && input.attempts.some(attempt => matchesRecordedResponse(input, session, attempt)));
}

function assessmentMaterials(input, item, allowRetiredSource) {
  const content = approvedItem(input.catalog, item.content, input.unreviewedPreview);
  const prompt = approvedItem(input.catalog, item.prompt, input.unreviewedPreview);
  if (!content || !prompt) return undefined;
  validateItem(content, prompt, item, input.skill, input.blueprint.responseMode);
  if (content.kind !== 'question') return [content, prompt];
  const reference = content.question.source;
  const source = sameReference(reference, item.content) ? content
    : sameReference(reference, item.prompt) ? prompt
      : approvedItem(input.catalog, reference, input.unreviewedPreview, allowRetiredSource);
  if (source === retiredSource) return [content, prompt];
  if (!source) return undefined;
  requireValid(source.languagePackId === content.languagePackId
    && source.languagePackVersion === content.languagePackVersion
    && content.question.sourceEnd <= source.exactGraphemes.length,
  'Assessment question source is incompatible');
  return [content, prompt, source];
}

function passageFor(input, materials) {
  const [content, , source] = materials;
  if (!comprehension.has(input.skill.construct) || content.kind !== 'question' || !source
    || !passageKinds.has(source.kind)
    || (input.skill.construct === 'reading-comprehension' && content.question.type === 'word-meaning')) return undefined;
  return source;
}

function normalizedText(text) {
  return text.normalize('NFC').trim();
}

function rememberPassage(input, seen, content) {
  if (!passageKinds.has(content.kind)) return;
  seen.ids.add(content.id);
  seen.texts.add(normalizedText(content.displayText));
  if (input.skill.construct === 'listening-comprehension' && isId(content.pronunciationText)) {
    seen.spoken.add(normalizedText(content.pronunciationText));
  }
}

function previouslySeenPassages(input, used) {
  const references = input.usedItemRefs;
  if (!references || [...used].some(id => !references.some(reference => reference.id === id))) {
    throw new FoundationError('INSUFFICIENT_CONTENT', 'Earlier passage exposure cannot be verified');
  }
  const historyCatalog = input.historyCatalog || input.catalog;
  const seen = { ids: new Set(used), texts: new Set(), spoken: new Set() };
  for (const reference of references) {
    const content = approvedItem(historyCatalog, reference, input.unreviewedPreview, () => true);
    if (!content || content === retiredSource) {
      throw new FoundationError('INSUFFICIENT_CONTENT', 'Earlier passage exposure cannot be verified');
    }
    if (content.kind !== 'question') {
      if (!passageKinds.has(content.kind)) {
        throw new FoundationError('INSUFFICIENT_CONTENT', 'Earlier passage exposure cannot be verified');
      }
      rememberPassage(input, seen, content);
      continue;
    }
    if (input.skill.construct === 'reading-comprehension' && content.question.type === 'word-meaning') continue;
    const source = approvedItem(historyCatalog, content.question.source, input.unreviewedPreview, () => true);
    if (!source || source === retiredSource) {
      throw new FoundationError('INSUFFICIENT_CONTENT', 'Earlier passage exposure cannot be verified');
    }
    requireValid(source.languagePackId === content.languagePackId
      && source.languagePackVersion === content.languagePackVersion
      && content.question.sourceEnd <= source.exactGraphemes.length, 'Earlier question source is incompatible');
    rememberPassage(input, seen, source);
  }
  return seen;
}

// Listening passages are heard, not decoded, so only the question's own prerequisites gate the learner.
function gatedMaterials(input, materials) {
  return input.skill.construct === 'listening-comprehension' ? materials.slice(0, 1) : materials;
}

function hasUnmetMaterialPrerequisites(input, materials, demonstrated) {
  return input.ignorePrerequisites !== true && gatedMaterials(input, materials)
    .some(content => !content.prerequisiteSkillIds.every(id => demonstrated.has(id)));
}

function hasUnmetAssessmentPrerequisites(input) {
  const demonstrated = new Set(input.demonstratedSkillIds);
  return input.ignorePrerequisites !== true
    && ![...input.skill.prerequisiteSkillIds, ...input.blueprint.prerequisiteSkillIds].every(id => demonstrated.has(id));
}

function candidatesFor(input) {
  const demonstrated = new Set(input.demonstratedSkillIds);
  const used = new Set(input.usedItemIds);
  const allowed = input.allowedItemIds === undefined ? undefined : new Set(input.allowedItemIds);
  const candidates = [];
  for (const item of input.blueprint.items) {
    if (used.has(item.content.id) || (allowed && !allowed.has(item.content.id))) continue;
    const materials = assessmentMaterials(input, item);
    if (!materials || hasUnmetMaterialPrerequisites(input, materials, demonstrated)) continue;
    candidates.push({ item, passage: passageFor(input, materials) });
  }
  const hasPassages = candidates.some(candidate => candidate.passage);
  const seen = hasPassages && used.size ? previouslySeenPassages(input, used)
    : { ids: new Set(), texts: new Set(), spoken: new Set() };
  return candidates.filter(candidate => !candidate.passage || (!seen.ids.has(candidate.passage.id)
    && !seen.texts.has(normalizedText(candidate.passage.displayText))
    && !(isId(candidate.passage.pronunciationText)
      && seen.spoken.has(normalizedText(candidate.passage.pronunciationText)))))
    .map(candidate => candidate.item).sort((left, right) => left.content.id < right.content.id ? -1
    : left.content.id > right.content.id ? 1 : left.content.version - right.content.version);
}

function chooseBalanced(candidates, count, requirements) {
  const target = requirements.map(requirement => requirement.minCount);
  let states = new Map([[`0|${target.map(() => 0).join(',')}`, { counts: target.map(() => 0), items: [] }]]);
  for (const candidate of candidates) {
    const next = new Map(states);
    for (const state of states.values()) {
      if (state.items.length === count) continue;
      const counts = state.counts.map((value, index) => Math.min(target[index],
        value + Number(candidate.featureTags.includes(requirements[index].feature))));
      const items = [...state.items, candidate];
      const key = `${items.length}|${counts.join(',')}`;
      if (!next.has(key)) next.set(key, { counts, items });
    }
    states = next;
  }
  return states.get(`${count}|${target.join(',')}`)?.items;
}

export function selectAssessment(input) {
  try {
    requireValid(isObject(input) && isObject(input.catalog) && typeof input.catalog.get === 'function'
      && isIdArray(input.demonstratedSkillIds) && isIdArray(input.usedItemIds)
      && (input.allowedItemIds === undefined || isIdArray(input.allowedItemIds))
      && (input.usedItemRefs === undefined || (Array.isArray(input.usedItemRefs)
        && input.usedItemRefs.every(reference => isRef(reference) && input.usedItemIds.includes(reference.id))))
      && (input.historyCatalog === undefined || (isObject(input.historyCatalog)
        && typeof input.historyCatalog.get === 'function'))
      && (input.unreviewedPreview !== true || input.catalog.unreviewedPreview === true)
      && (input.ignorePrerequisites === undefined || typeof input.ignorePrerequisites === 'boolean'),
    'Assessment inputs are required');
    assertAssessmentBlueprint(input.blueprint, input.skill, input.rubric, input.unreviewedPreview);
    requireValid(previewMatchesCatalog(input), 'A preview catalog requires explicit preview mode');
    if (hasUnmetAssessmentPrerequisites(input)) {
      throw new FoundationError('PREREQUISITE_UNMET', 'A prerequisite requires practice or review');
    }
    const selected = chooseBalanced(candidatesFor(input), input.blueprint.itemCount, input.blueprint.featureRequirements);
    if (!selected) throw new FoundationError('INSUFFICIENT_CONTENT', 'Not enough fresh approved items meet the blueprint');
    return ok({
      assessment: { id: input.blueprint.id, version: input.blueprint.version },
      skill: { id: input.skill.id, version: input.skill.version },
      items: selected.map(({ correctOptionIds, ...item }) => structuredClone(item))
    });
  } catch (error) {
    return errorResult(error);
  }
}

export function scoreChoice(input) {
  try {
    requireValid(isObject(input) && isRef(input.item) && isId(input.response)
      && isObject(input.catalog) && typeof input.catalog.get === 'function'
      && isObject(input.selection) && isRef(input.selection.assessment) && isRef(input.selection.skill)
      && Array.isArray(input.selection.items)
      && (input.unreviewedPreview !== true || input.catalog.unreviewedPreview === true),
    'A selected assessment item and response are required');
    assertAssessmentBlueprint(input.blueprint, input.skill, input.rubric, input.unreviewedPreview);
    requireValid(previewMatchesCatalog(input), 'A preview catalog requires explicit preview mode');
    requireValid(input.blueprint.responseMode === 'choice', 'This assessment does not use choice scoring');
    const selected = input.selection.items.filter(candidate => isObject(candidate) && isRef(candidate.content)
      && candidate.content.id === input.item.id && candidate.content.version === input.item.version);
    requireValid(input.selection.assessment.id === input.blueprint.id
      && input.selection.assessment.version === input.blueprint.version
      && input.selection.skill.id === input.skill.id && input.selection.skill.version === input.skill.version
      && selected.length === 1, 'Item was not selected for this assessment');
    const item = input.blueprint.items.find(candidate =>
      candidate.content.id === input.item.id && candidate.content.version === input.item.version);
    requireValid(item && item.optionIds.includes(input.response) && item.correctOptionIds.length > 0,
      'Response is not an allowed option for the assessment item');
    const { correctOptionIds, ...expected } = item;
    requireValid(canonicalJson(selected[0]) === canonicalJson(expected), 'Selected assessment item was changed');
    if (!assessmentMaterials(input, item, () => hasRecordedFirstResponse(input))) {
      throw new FoundationError('REVIEW_REQUIRED', 'Assessment content is not approved');
    }
    return ok(item.correctOptionIds.includes(input.response) ? 'correct' : 'incorrect');
  } catch (error) {
    return errorResult(error);
  }
}
