import { fail, ok } from '../../core/result.js';
import { segmentGraphemes } from './graphemes.js';
import { matchArabic } from './matching.js';
import { normalizeArabic } from './normalization.js';

const features = new Set(['nfc', 'graphemes', 'exact', 'alif-family', 'ta-family']);

function validateContent(item) {
  if (!item || item.languagePackId !== 'ar' || item.languagePackVersion !== 1) {
    return fail('UNSUPPORTED_FEATURE', 'Content must use the registered Arabic pack version');
  }
  for (const field of ['displayText', 'vocalizedText', 'pronunciationText']) {
    const text = item[field];
    if (field !== 'displayText' && text === undefined) continue;
    const normalized = normalizeArabic(text);
    if (!normalized.ok || !text.trim() || normalized.value !== text || /[\uFB50-\uFDFF\uFE70-\uFEFF]/u.test(text)) {
      return fail('INVALID_TEXT', `${field} must be nonempty NFC text without presentation forms`);
    }
  }
  if (item.exactGraphemes !== undefined) {
    const expected = segmentGraphemes(item.displayText);
    if (!expected.ok) return expected;
    if (!Array.isArray(item.exactGraphemes)
      || item.exactGraphemes.length !== expected.value.length
      || item.exactGraphemes.some((part, index) => part !== expected.value[index])) {
      return fail('INVALID_TEXT', 'Exact graphemes must preserve the display text boundaries');
    }
  }
  return ok(undefined);
}

/** @type {import('../../core/contracts.js').LanguagePack} */
export const arabicPack = Object.freeze({
  id: 'ar',
  version: 1,
  locale: 'ar',
  direction: 'rtl',
  supportedMatchModes: Object.freeze(['exact', 'alif-family', 'ta-family']),
  normalizeForStorage: normalizeArabic,
  segmentGraphemes,
  match: matchArabic,
  validateContent,
  supportsFeature: featureId => features.has(featureId)
});
