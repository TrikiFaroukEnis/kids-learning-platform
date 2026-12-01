import { fail, ok } from '../../core/result.js';
import { matchingKey } from './normalization.js';

const alifForms = Object.freeze(['ا', 'أ', 'إ', 'آ']);
const taForms = Object.freeze(['ت', 'ة']);
const arabicLetter = /^(?=\p{Script=Arabic}$)\p{Letter}$/u;

export function matchArabic(input) {
  if (!input || typeof input !== 'object') return fail('INVALID_TEXT', 'Matching input is required');
  const { text, target, mode, position } = input;
  if (!['exact', 'alif-family', 'ta-family'].includes(mode)) {
    return fail('UNSUPPORTED_MODE', 'Unknown Arabic matching mode');
  }
  if (!['start', 'contains'].includes(position)) {
    return fail('UNSUPPORTED_FEATURE', 'Unknown matching position');
  }
  const candidateResult = matchingKey(text);
  if (!candidateResult.ok) return candidateResult;
  const targetResult = matchingKey(target);
  if (!targetResult.ok || !arabicLetter.test(targetResult.value)) {
    return fail('INVALID_TARGET', 'Target must be one Arabic written letter');
  }
  let candidate = candidateResult.value;
  let letter = targetResult.value;
  if (mode === 'alif-family') {
    if (!alifForms.includes(letter)) return fail('INVALID_TARGET', 'Alif family requires an alif form');
    candidate = candidate.replace(/[أإآ]/gu, 'ا');
    letter = 'ا';
  } else if (mode === 'ta-family') {
    if (!taForms.includes(letter)) return fail('INVALID_TARGET', 'Ta family requires ت or ة');
    candidate = candidate.replace(/ة/gu, 'ت');
    letter = 'ت';
  }
  return ok(position === 'start' ? candidate.startsWith(letter) : candidate.includes(letter));
}
