import { fail, ok } from '../../core/result.js';
import { normalizeArabic } from './normalization.js';

const mark = /^\p{Mark}$/u;
const letter = /^(?=\p{Letter}$)(?:\p{Script=Arabic}|\p{Script=Latin})$/u;
const safeCommon = /^[\p{Number}\p{Punctuation}\p{Space_Separator}\x20-\x7E]$/u;

function fallbackSegments(text) {
  const segments = [];
  for (const character of text) {
    const previous = segments.at(-1);
    if (mark.test(character)) {
      if (previous && !/[\r\n\t]$/u.test(previous)) segments[segments.length - 1] += character;
      else segments.push(character);
    } else if (character === '\n' && previous === '\r') {
      segments[segments.length - 1] += character;
    } else if (letter.test(character) || safeCommon.test(character) || /^[\r\n\t]$/u.test(character)) {
      segments.push(character);
    } else {
      return fail('UNSUPPORTED_FEATURE', 'Fallback cannot safely segment this character');
    }
  }
  return ok(segments);
}

export function segmentFallback(text) {
  const normalized = normalizeArabic(text);
  return normalized.ok ? fallbackSegments(normalized.value) : normalized;
}

export function segmentGraphemes(text) {
  const normalized = normalizeArabic(text);
  if (!normalized.ok) return normalized;
  if (typeof Intl.Segmenter !== 'function') return fallbackSegments(normalized.value);
  const segmenter = new Intl.Segmenter('ar', { granularity: 'grapheme' });
  return ok(Array.from(segmenter.segment(normalized.value), item => item.segment));
}
