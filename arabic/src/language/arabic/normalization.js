import { fail, ok } from '../../core/result.js';

export function normalizeArabic(text) {
  if (typeof text !== 'string') return fail('INVALID_TEXT', 'Text must be a string');
  for (const character of text) {
    const point = character.codePointAt(0);
    if (point >= 0xD800 && point <= 0xDFFF) {
      return fail('INVALID_TEXT', 'Text contains an unpaired surrogate');
    }
  }
  return ok(text.normalize('NFC'));
}

export function matchingKey(text) {
  const normalized = normalizeArabic(text);
  return normalized.ok
    ? ok(normalized.value.replace(/[\u064B-\u0652]/gu, '').normalize('NFC'))
    : normalized;
}
