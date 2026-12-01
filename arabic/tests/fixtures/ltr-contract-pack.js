import { fail, ok } from '../../src/core/result.js';

// Test-only adapter: real packs define their own rules; this is not a curriculum.
function normalizeForStorage(text) {
  if (typeof text !== 'string' || /[\uD800-\uDFFF]/u.test(text)) {
    return fail('INVALID_TEXT', 'A well-formed string is required');
  }
  return ok(text);
}

function segmentGraphemes(text) {
  const checked = normalizeForStorage(text);
  if (!checked.ok) return checked;
  if (typeof Intl.Segmenter !== 'function') {
    return fail('UNSUPPORTED_FEATURE', 'This fixture requires grapheme segmentation');
  }
  const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
  return ok(Array.from(segmenter.segment(checked.value), part => part.segment));
}

function match(input) {
  if (!input || typeof input !== 'object') return fail('INVALID_TEXT', 'Matching input is required');
  const { text, target, mode, position } = input;
  if (!['exact', 'phonics'].includes(mode)) return fail('UNSUPPORTED_MODE', 'Unknown fixture matching mode');
  if (!['start', 'contains'].includes(position)) return fail('UNSUPPORTED_FEATURE', 'Unknown matching position');
  const segments = segmentGraphemes(text);
  if (!segments.ok) return segments;
  if (mode === 'phonics') {
    if (target !== 'ʃ') return fail('INVALID_TARGET', 'Unknown fixture sound');
    return ok(segments.value.some((part, index) => part === 's' && segments.value[index + 1] === 'h'
      && (position === 'contains' || index === 0)));
  }
  const targetSegments = segmentGraphemes(target);
  if (!targetSegments.ok || targetSegments.value.length !== 1) {
    return fail('INVALID_TARGET', 'Target must be one grapheme');
  }
  return ok(position === 'start' ? segments.value[0] === target : segments.value.includes(target));
}

function validateContent(item) {
  if (!item || item.languagePackId !== 'en' || item.languagePackVersion !== 1) {
    return fail('UNSUPPORTED_FEATURE', 'Content must use this fixture pack version');
  }
  if (typeof item.displayText !== 'string' || !item.displayText.trim()) {
    return fail('INVALID_TEXT', 'Display text is required');
  }
  const segments = segmentGraphemes(item.displayText);
  if (!segments.ok) return segments;
  if (!Array.isArray(item.exactGraphemes) || item.exactGraphemes.length !== segments.value.length
    || segments.value.some((part, index) => part !== item.exactGraphemes[index])) {
    return fail('INVALID_TEXT', 'Exact grapheme boundaries do not match');
  }
  return ok(undefined);
}

const features = new Set(['graphemes', 'phonics', 'exact']);

export const ltrContractPack = Object.freeze({
  id: 'en',
  version: 1,
  locale: 'en',
  direction: 'ltr',
  supportedMatchModes: Object.freeze(['exact', 'phonics']),
  normalizeForStorage,
  segmentGraphemes,
  match,
  validateContent,
  supportsFeature: feature => features.has(feature)
});

export function readerContractItem(pack, displayText, exactGraphemes) {
  const dimensions = ['spelling', 'vocalization', 'grammar', 'ageSuitability',
    'decodability', 'illustration', 'pronunciation'];
  return {
    id: `reader-contract-${pack.id}`, version: 1, kind: 'print-example',
    languagePackId: pack.id, languagePackVersion: pack.version, displayText, exactGraphemes,
    skillIds: [], datasetIds: [], theme: 'school', features: [], prerequisiteSkillIds: [], mediaIds: [],
    source: { authorId: 'test', provenance: 'contract' },
    review: Object.fromEntries(dimensions.map(dimension => [dimension, { status: 'pending', contentVersion: 1 }]))
  };
}
