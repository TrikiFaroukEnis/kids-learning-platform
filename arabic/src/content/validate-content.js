import { FoundationError } from '../core/result.js';
import { isCount, isId, isIdArray, isInstant, isObject, isRef, isVersion, requireValid } from '../core/validation.js';

const kinds = ['letter', 'syllable', 'word', 'phrase', 'sentence', 'story', 'question', 'print-example'];
const themes = ['family', 'home', 'school', 'food', 'animals', 'nature', 'daily-life'];
const dimensions = ['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'];
const statuses = ['pending', 'approved', 'needs-correction', 'not-applicable'];

function validateReview(review, version) {
  requireValid(isObject(review), 'Content review metadata is required');
  for (const dimension of dimensions) {
    const decision = review[dimension];
    requireValid(isObject(decision) && statuses.includes(decision.status) && decision.contentVersion === version,
      `Invalid ${dimension} review decision`);
    if (decision.status === 'approved') {
      requireValid(isId(decision.reviewerId) && isInstant(decision.reviewedAt), `Missing ${dimension} reviewer or date`);
    }
    if (decision.status === 'not-applicable') {
      requireValid(isId(decision.note), `Missing ${dimension} non-applicability reason`);
    }
  }
}

function validateQuestion(question) {
  requireValid(isObject(question) && ['word-meaning', 'sentence-meaning', 'literal', 'sequence'].includes(question.type)
    && isRef(question.source) && isCount(question.sourceStart) && isCount(question.sourceEnd)
    && question.sourceStart < question.sourceEnd, 'Invalid question source or span');
  requireValid(isIdArray(question.correctAnswerIds) && isIdArray(question.acceptableText)
    && isIdArray(question.distractorIds)
    && (question.correctAnswerIds.length > 0 || question.acceptableText.length > 0),
  'Question must have an answer and valid distractors');
  const options = [...question.correctAnswerIds, ...question.distractorIds];
  requireValid(new Set(options).size === options.length, 'Question option IDs must be unique');
}

export function validateContentRecord(item, registry) {
  requireValid(isObject(item) && isId(item.id) && isVersion(item.version) && kinds.includes(item.kind),
    'Invalid content identity or kind');
  requireValid(isId(item.languagePackId) && isVersion(item.languagePackVersion) && themes.includes(item.theme),
    'Invalid content language or theme');
  for (const field of ['displayText', 'vocalizedText', 'pronunciationText']) {
    const text = item[field];
    if (field !== 'displayText' && text === undefined) continue;
    requireValid(isId(text) && text.normalize('NFC') === text, `${field} must be nonempty NFC text`);
  }
  requireValid(Array.isArray(item.exactGraphemes) && item.exactGraphemes.every(
    grapheme => typeof grapheme === 'string' && grapheme.length > 0), 'Invalid content exactGraphemes');
  for (const field of ['skillIds', 'datasetIds', 'features', 'prerequisiteSkillIds', 'mediaIds']) {
    requireValid(isIdArray(item[field]), `Invalid content ${field}`);
  }
  requireValid(item.exactGraphemes.join('') === item.displayText, 'Graphemes must reconstruct display text');
  requireValid(isObject(item.source) && isId(item.source.authorId) && isId(item.source.provenance),
    'Content provenance is required');
  validateReview(item.review, item.version);
  if (item.kind === 'question' || item.question !== undefined) validateQuestion(item.question);
  if (registry) {
    const pack = registry.get({ id: item.languagePackId, version: item.languagePackVersion });
    if (!pack.ok) throw new FoundationError('PACK_UNAVAILABLE', 'Content language pack is not registered');
    const result = pack.value.validateContent(item);
    if (!result.ok) throw new FoundationError('INVALID_INPUT', result.error.message);
  }
}
