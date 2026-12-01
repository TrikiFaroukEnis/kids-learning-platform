import {
  isCount, isId, isIdArray, isInstant, isJsonData, isObject, isRef, isVersion, requireValid
} from '../core/validation.js';
import { validateContentRecord } from '../content/validate-content.js';

const modes = ['model', 'guided', 'independent', 'assessment', 'review'];
const constructs = ['print-awareness', 'recognition', 'sound-mapping', 'decoding', 'connected-reading',
  'fluency', 'reading-comprehension', 'listening-comprehension'];
const states = ['not-introduced', 'introduced', 'practicing', 'learning', 'demonstrated', 'retain', 'review-needed'];
const outcomes = ['correct', 'incorrect', 'unscored'];

export function normalizeProfileDisplayName(value) {
  requireValid(typeof value === 'string', 'Profile display name must be a string');
  requireValid(!/\p{Cc}/u.test(value), 'Profile display name cannot contain control characters');
  const displayName = value.trim();
  requireValid(displayName.length <= 80, 'Profile display name cannot exceed 80 UTF-16 code units');
  return displayName;
}

function requireFields(record, fields) {
  for (const field of fields) requireValid(isId(record[field]), `Invalid ${field}`);
}

function requireVersions(record, fields) {
  for (const field of fields) requireValid(isVersion(record[field]), `Invalid ${field}`);
}

function requireArrays(record, fields) {
  for (const field of fields) requireValid(isIdArray(record[field]), `Invalid ${field}`);
}

function requireInstants(record, required, optional = []) {
  for (const field of required) requireValid(isInstant(record[field]), `Invalid ${field}`);
  for (const field of optional) {
    if (record[field] !== undefined) requireValid(isInstant(record[field]), `Invalid ${field}`);
  }
}

function validateProfile(record) {
  requireFields(record, ['id', 'languagePackId']);
  requireVersions(record, ['schemaVersion', 'languagePackVersion']);
  requireInstants(record, ['createdAt', 'updatedAt']);
  requireValid(Date.parse(record.updatedAt) >= Date.parse(record.createdAt), 'Profile timestamps are out of order');
  if (record.displayName !== undefined) {
    requireValid(record.displayName === normalizeProfileDisplayName(record.displayName)
      && record.displayName.length > 0, 'Invalid profile display name');
  }
  const preferences = record.preferences;
  requireValid(isObject(preferences) && typeof preferences.textScale === 'number'
    && Number.isFinite(preferences.textScale) && preferences.textScale > 0
    && ['reducedMotion', 'highContrast', 'audioEnabled'].every(key => typeof preferences[key] === 'boolean')
    && (preferences.voiceId === undefined || isId(preferences.voiceId)), 'Invalid profile preferences');
}

function validateSkill(record) {
  requireFields(record, ['id', 'languagePackId', 'objective', 'masteryRuleId']);
  requireVersions(record, ['version', 'languagePackVersion']);
  requireValid(Number.isInteger(record.level) && record.level >= 0 && record.level <= 13
    && constructs.includes(record.construct), 'Invalid skill level or construct');
  requireArrays(record, ['prerequisiteSkillIds', 'teachingRuleIds', 'datasetIds', 'assessmentBlueprintIds', 'nextSkillIds']);
}

function validateAssessment(record) {
  requireFields(record, ['id', 'languagePackId', 'rubricId']);
  requireVersions(record, ['version', 'rubricVersion']);
  requireValid(isRef(record.primarySkill) && constructs.includes(record.construct)
    && ['choice', 'adult-observed'].includes(record.responseMode) && isVersion(record.itemCount)
    && record.hintPolicy === 'no-answer-cues-before-response', 'Invalid assessment blueprint');
  requireArrays(record, ['prerequisiteSkillIds', 'datasetIds', 'allowedStimuli']);
  requireValid(record.allowedStimuli.every(value => ['text', 'image', 'audio'].includes(value))
    && Array.isArray(record.featureRequirements) && record.featureRequirements.every(feature =>
      isObject(feature) && isId(feature.feature) && isCount(feature.minCount)), 'Invalid assessment features');
  requireValid(Array.isArray(record.items) && record.items.every(item =>
    isObject(item) && isRef(item.content) && isRef(item.prompt) && isIdArray(item.optionIds)
    && isIdArray(item.correctOptionIds) && isIdArray(item.featureTags)
    && ['text', 'image', 'audio'].includes(item.stimulus)
    && item.correctOptionIds.every(id => item.optionIds.includes(id))
    && new Set(item.optionIds).size === item.optionIds.length), 'Invalid assessment items');
}

function validateResponse(response) {
  return isObject(response) && typeof response.value === 'string' && outcomes.includes(response.outcome);
}

function validateAttempt(record) {
  requireFields(record, ['id', 'profileId', 'sessionId', 'activityId', 'rubricId', 'languagePackId']);
  requireVersions(record, ['rubricVersion', 'languagePackVersion']);
  requireInstants(record, ['presentedAt', 'respondedAt']);
  requireValid(Date.parse(record.respondedAt) >= Date.parse(record.presentedAt), 'Attempt timestamps are out of order');
  requireValid(modes.includes(record.mode) && constructs.includes(record.construct)
    && isRef(record.skill) && isRef(record.item)
    && (record.assessment === undefined || isRef(record.assessment))
    && validateResponse(record.firstResponse)
    && (record.correction === undefined || validateResponse(record.correction)), 'Invalid attempt response or references');
  const before = record.helpBeforeFirst;
  const after = record.helpAfterFirst;
  requireValid(isObject(before) && isCount(before.hints) && isCount(before.answerAudioReplays)
    && typeof before.guidedHighlight === 'boolean' && isObject(after)
    && isCount(after.hints) && isCount(after.answerAudioReplays), 'Invalid attempt support metadata');
  requireValid(['independent', 'supported', 'not-applicable'].includes(record.independence)
    && ['automatic', 'adult-observed'].includes(record.scoringSource), 'Invalid attempt independence or scoring');
  if (record.independence === 'independent') {
    requireValid(!['model', 'guided'].includes(record.mode) && before.hints === 0
      && before.answerAudioReplays === 0 && !before.guidedHighlight, 'Supported attempts cannot be independent');
  }
  if (record.rubricDimensions !== undefined) {
    requireValid(Array.isArray(record.rubricDimensions) && record.rubricDimensions.every(dimension =>
      isObject(dimension) && isId(dimension.id) && typeof dimension.value === 'string'), 'Invalid rubric dimensions');
  }
  if (record.requiredStimulus !== undefined) {
    requireValid(isObject(record.requiredStimulus) && record.requiredStimulus.type === 'audio'
      && isVersion(record.requiredStimulus.presentations), 'Invalid required stimulus');
  }
}

function validateSkillState(record) {
  requireFields(record, ['profileId', 'skillId', 'engineVersion']);
  requireVersions(record, ['skillVersion']);
  requireArrays(record, ['independentAttemptIds', 'sessionIds', 'reasonCodes']);
  requireInstants(record, ['computedAt'], ['introducedAt', 'demonstratedAt', 'lastEvidenceAt', 'reviewDueAt']);
  requireValid(states.includes(record.state) && ['low', 'moderate', 'high'].includes(record.confidence),
    'Invalid skill state or confidence');
}

function validateReviewSchedule(record) {
  requireFields(record, ['profileId', 'skillId', 'ruleVersion']);
  requireVersions(record, ['skillVersion']);
  requireInstants(record, ['dueAt', 'lastSuccessfulAt']);
  requireValid(isCount(record.intervalIndex) && record.intervalIndex <= 4
    && ['scheduled', 'due'].includes(record.status)
    && Date.parse(record.dueAt) >= Date.parse(record.lastSuccessfulAt), 'Invalid review schedule');
}

function validateReviewEvent(record) {
  requireFields(record, ['id', 'profileId', 'skillId', 'ruleVersion']);
  requireInstants(record, ['dueAt', 'completedAt']);
  requireArrays(record, ['attemptIds']);
  requireValid(['success', 'partial', 'failure'].includes(record.outcome)
    && isCount(record.previousIntervalIndex) && record.previousIntervalIndex <= 4
    && isCount(record.nextIntervalIndex) && record.nextIntervalIndex <= 4, 'Invalid review event');
}

function validateSession(record) {
  requireFields(record, ['id', 'profileId', 'skillId']);
  requireInstants(record, ['startedAt'], ['completedAt']);
  requireValid(modes.includes(record.mode), 'Invalid session mode');
  if (record.bypassPrerequisites !== undefined) {
    requireValid(typeof record.bypassPrerequisites === 'boolean'
      && (!record.bypassPrerequisites || ['model', 'guided'].includes(record.mode)), 'Invalid session prerequisite bypass');
  }
  if (record.completedAt !== undefined) {
    requireValid(Date.parse(record.completedAt) >= Date.parse(record.startedAt), 'Session timestamps are out of order');
  }
}

function isPackagedAssetUri(value) {
  if (!isId(value) || /^[\\/]/u.test(value) || value.includes('\\')) return false;
  try {
    const url = new URL(value, 'https://asset.invalid/v2/');
    return url.origin === 'https://asset.invalid' && url.pathname.startsWith('/v2/')
      && !url.pathname.endsWith('/');
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}

function validateAsset(record) {
  requireFields(record, ['id', 'contentId', 'locale']);
  requireVersions(record, ['version', 'contentVersion', 'transcriptVersion']);
  requireValid(['isolated', 'connected', 'phrase', 'syllable'].includes(record.context)
    && ['human-recording', 'browser-tts'].includes(record.source)
    && ['draft', 'reviewed', 'rejected'].includes(record.status), 'Invalid pronunciation asset');
  if (record.status === 'reviewed') {
    requireValid(isId(record.reviewerId) && isInstant(record.reviewedAt)
      && (record.source === 'human-recording' ? isPackagedAssetUri(record.uri) : isId(record.voiceId)),
    'Reviewed audio requires a reviewer and recording or voice');
    if (record.source === 'human-recording') {
      requireValid(isObject(record.rights) && isId(record.rights.license) && isId(record.rights.consentReference)
        && typeof record.checksum === 'string' && /^sha256:[a-f0-9]{64}$/u.test(record.checksum)
        && typeof record.educationallyCritical === 'boolean', 'Reviewed recordings require rights, consent and checksum');
    }
  }
  if (record.segmentTimings !== undefined) {
    requireValid(Array.isArray(record.segmentTimings) && record.segmentTimings.every((timing, index, all) =>
      isObject(timing) && isId(timing.segmentId) && isCount(timing.startMs) && isCount(timing.endMs)
      && timing.startMs < timing.endMs && (index === 0 || all[index - 1].endMs <= timing.startMs)),
    'Invalid reviewed audio timings');
  }
}

export function validateStoredRecord(store, record, registry) {
  requireValid(isObject(record) && isJsonData(record), 'Record must contain JSON-compatible data');
  switch (store) {
    case 'profiles': validateProfile(record); break;
    case 'skills': validateSkill(record); break;
    case 'assessments': validateAssessment(record); break;
    case 'content': validateContentRecord(record, registry); break;
    case 'attempts': validateAttempt(record); break;
    case 'skillStates': validateSkillState(record); break;
    case 'reviewSchedules': validateReviewSchedule(record); break;
    case 'reviewEvents': validateReviewEvent(record); break;
    case 'sessions': validateSession(record); break;
    case 'activityDefinitions':
      requireFields(record, ['id', 'primarySkillId']);
      requireVersions(record, ['version']);
      requireValid(modes.includes(record.mode)
        && (record.itemCount === undefined || isVersion(record.itemCount))
        && (record.contentKind === undefined || isId(record.contentKind))
        && (record.assessment === undefined || isRef(record.assessment)), 'Invalid activity definition');
      break;
    case 'rubrics':
      requireFields(record, ['id']);
      requireVersions(record, ['version']);
      requireValid(constructs.includes(record.construct), 'Invalid rubric construct');
      break;
    case 'pronunciationAssets': validateAsset(record); break;
    case 'contentReleases': requireFields(record, ['id', 'languagePackId']); break;
    default: requireValid(false, `Unsupported store: ${store}`);
  }
}
