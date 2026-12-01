import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isObject, isRef, requireValid } from '../core/validation.js';
import { validateStoredRecord } from '../storage/validate-record.js';

const dimensions = ['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'];

function isAvailableContent(item, unreviewedPreview) {
  return dimensions.every(dimension => ['approved', 'not-applicable'].includes(item.review[dimension].status)
    || (unreviewedPreview && item.review[dimension].status === 'pending'));
}

export function createContentCatalog(input) {
  try {
    requireValid(isObject(input) && Array.isArray(input.items)
      && input.languages && typeof input.languages.get === 'function'
      && input.skills && typeof input.skills.list === 'function'
      && (input.unreviewedPreview === undefined || typeof input.unreviewedPreview === 'boolean'),
    'Content, languages and curriculum are required');
    const unreviewedPreview = input.unreviewedPreview === true;
    const skillResult = input.skills.list();
    if (!skillResult.ok) throw new FoundationError(skillResult.error.code, skillResult.error.message);
    const skills = new Map(skillResult.value.map(skill => [skill.id, skill]));
    const items = structuredClone(input.items);
    const revisions = new Map();
    for (const item of items) {
      validateStoredRecord('content', item, input.languages);
      const key = JSON.stringify([item.id, item.version]);
      if (revisions.has(key)) throw new FoundationError('CONFLICT', 'Duplicate content revision');
      revisions.set(key, item);
      const sameLanguage = id => {
        const skill = skills.get(id);
        return skill && skill.languagePackId === item.languagePackId
          && skill.languagePackVersion === item.languagePackVersion;
      };
      requireValid(item.skillIds.every(sameLanguage) && item.prerequisiteSkillIds.every(sameLanguage),
        'Content references an unknown or incompatible skill');
    }
    for (const item of items) {
      if (!item.question) continue;
      const { source, sourceEnd } = item.question;
      const sourceItem = revisions.get(JSON.stringify([source.id, source.version]));
      requireValid(sourceItem && isAvailableContent(sourceItem, unreviewedPreview)
        && sourceEnd <= sourceItem.exactGraphemes.length
        && sourceItem.languagePackId === item.languagePackId && sourceItem.languagePackVersion === item.languagePackVersion,
      'Question requires an approved source and valid grapheme span');
    }
    return ok(Object.freeze({
      unreviewedPreview,
      get(reference) {
        if (!isRef(reference)) return errorResult(new FoundationError('INVALID_INPUT', 'A content revision is required'));
        const item = revisions.get(JSON.stringify([reference.id, reference.version]));
        if (!item) return errorResult(new FoundationError('NOT_FOUND', 'Content revision is not registered'));
        if (!isAvailableContent(item, unreviewedPreview)) {
          return errorResult(new FoundationError('REVIEW_REQUIRED', 'Content is not approved'));
        }
        return ok(structuredClone(item));
      },
      select(query) {
        if (!isObject(query) || !isId(query.skillId) || (query.kind !== undefined && !isId(query.kind))) {
          return errorResult(new FoundationError('INVALID_INPUT', 'A skill and optional content kind are required'));
        }
        if (!skills.has(query.skillId)) return errorResult(new FoundationError('NOT_FOUND', 'Skill is not registered'));
        const selected = items.filter(item => item.skillIds.includes(query.skillId)
          && (query.kind === undefined || item.kind === query.kind) && isAvailableContent(item, unreviewedPreview));
        if (selected.length === 0) {
          return errorResult(new FoundationError('INSUFFICIENT_CONTENT', 'No reviewed content is available'));
        }
        return ok(structuredClone(selected));
      }
    }));
  } catch (error) {
    return errorResult(error);
  }
}
