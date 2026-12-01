import { selectAssessment } from '../assessment/assessment.js';
import { assertAdultObservationRubric } from '../assessment/observation.js';
import { contextForContent, isCompatibleLocale, reviewedAudioContexts } from '../audio/pronunciation.js';
import { FoundationError } from '../core/result.js';
import { isId, isObject, isRef, requireValid } from '../core/validation.js';
import { assertMasteryRubric } from '../mastery/mastery.js';
import { validateStoredRecord } from '../storage/validate-record.js';

function value(result) {
  if (!result.ok) throw new FoundationError(result.error.code, result.error.message);
  return result.value;
}

function validateQuestions(items) {
  const contents = new Map(items.map(item => [item.id, item]));
  requireValid(contents.size === items.length, 'Release may contain only one current revision per content ID');
  for (const item of items) {
    if (!item.question) continue;
    const options = [...item.question.correctAnswerIds, ...item.question.distractorIds];
    const choices = options.map(id => contents.get(id));
    requireValid(choices.every(Boolean), 'Question references missing answer content');
    const texts = choices.map(choice => choice.displayText.normalize('NFC').trim());
    requireValid(new Set(texts).size === texts.length, 'Question options are textually ambiguous');
    const distractors = new Set(item.question.distractorIds.map(id => contents.get(id).displayText.normalize('NFC').trim()));
    requireValid(item.question.acceptableText.every(answer => !distractors.has(answer.normalize('NFC').trim())),
      'Question distractor matches an acceptable answer');
  }
}

function validateAudioStimulus(release, item, content, prompt, skill) {
  if (skill.construct === 'listening-comprehension') {
    requireValid(content.kind === 'question' && isRef(content.question?.source)
      && content.question.source.id === item.prompt.id && content.question.source.version === item.prompt.version,
    'Listening questions require the reviewed audio source');
  }
  const contexts = reviewedAudioContexts(prompt, contextForContent(prompt));
  const available = release.pronunciationAssets.some(asset => isObject(asset)
    && prompt.mediaIds.includes(asset.id) && asset.contentId === prompt.id && asset.contentVersion === prompt.version
    && asset.status === 'reviewed' && contexts.includes(asset.context)
    && isCompatibleLocale(asset.locale, release.languagePackId)
    && (asset.source === 'browser-tts' || (asset.source === 'human-recording' && asset.educationallyCritical)));
  requireValid(isId(prompt.pronunciationText) && prompt.review.pronunciation.status === 'approved' && available,
    'Listening assessment requires linked reviewed audio for the exact prompt and context');
}

function validateAssessments(release, skills, rubrics, catalog) {
  const assessments = new Map();
  const contents = new Map(release.items.map(item => [item.id, item]));
  for (const blueprint of release.assessments) {
    requireValid(!assessments.has(blueprint.id), 'Duplicate assessment ID');
    const skill = skills.get(blueprint.primarySkill.id);
    const rubric = rubrics.get(JSON.stringify([blueprint.rubricId, blueprint.rubricVersion]));
    requireValid(skill && rubric, 'Assessment references a missing skill or rubric');
    assertMasteryRubric(skill, rubric, blueprint);
    if (blueprint.responseMode === 'adult-observed') assertAdultObservationRubric(rubric);
    const selectionInput = {
      blueprint, skill, rubric, catalog, demonstratedSkillIds: [...skills.keys()], usedItemIds: []
    };
    const first = value(selectAssessment(selectionInput));
    if (rubric.evidence.itemsPerSession >= 10) {
      const usedItemRefs = first.items.map(item => item.content);
      value(selectAssessment({
        ...selectionInput, usedItemIds: usedItemRefs.map(item => item.id), usedItemRefs
      }));
    }
    for (const item of blueprint.items) {
      const content = value(catalog.get(item.content));
      const prompt = value(catalog.get(item.prompt));
      if (item.stimulus === 'audio') validateAudioStimulus(release, item, content, prompt, skill);
      if (blueprint.responseMode === 'choice') {
        const options = item.optionIds.map(id => contents.get(id));
        requireValid(options.every(option => option && option.languagePackId === skill.languagePackId
          && option.languagePackVersion === skill.languagePackVersion), 'Assessment option is missing or incompatible');
        const texts = options.map(option => option.displayText.normalize('NFC').trim());
        requireValid(new Set(texts).size === texts.length, 'Assessment options are textually ambiguous');
        if (content.kind === 'question') {
          const answers = new Set(content.question.correctAnswerIds);
          const distractors = new Set(content.question.distractorIds);
          requireValid(item.optionIds.every(id => answers.has(id) || distractors.has(id))
            && item.optionIds.filter(id => answers.has(id)).every(id => item.correctOptionIds.includes(id))
            && item.correctOptionIds.every(id => answers.has(id)), 'Assessment answer key must match its question');
        }
      }
    }
    assessments.set(blueprint.id, blueprint);
  }
  return assessments;
}

function validateActivities(release, skills, assessments, catalog) {
  const ids = new Set();
  for (const activity of release.activityDefinitions) {
    validateStoredRecord('activityDefinitions', activity);
    requireValid(!ids.has(activity.id) && skills.has(activity.primarySkillId), 'Invalid or duplicate activity');
    ids.add(activity.id);
    if (['independent', 'assessment', 'review'].includes(activity.mode) || activity.assessment !== undefined) {
      const blueprint = activity.assessment && assessments.get(activity.assessment.id);
      requireValid(isRef(activity.assessment) && blueprint && blueprint.version === activity.assessment.version
        && blueprint.primarySkill.id === activity.primarySkillId, 'Activity requires a matching assessment revision');
      if (['independent', 'assessment', 'review'].includes(activity.mode) && activity.itemCount !== undefined) {
        requireValid(activity.itemCount === blueprint.itemCount, 'Activity item count must match the assessment');
      }
    }
    if (['model', 'guided'].includes(activity.mode)) {
      const query = { skillId: activity.primarySkillId };
      if (activity.contentKind !== undefined) query.kind = activity.contentKind;
      const available = value(catalog.select(query));
      requireValid(activity.itemCount === undefined || available.length >= activity.itemCount,
        'Practice requires enough reviewed content');
    }
  }
}

export function validateReleaseGraph(release, catalog) {
  validateQuestions(release.items);
  const skills = new Map(release.skills.map(skill => [skill.id, skill]));
  const rubrics = new Map(release.rubrics.map(rubric => [JSON.stringify([rubric.id, rubric.version]), rubric]));
  const assessments = validateAssessments(release, skills, rubrics, catalog);
  validateActivities(release, skills, assessments, catalog);
}
