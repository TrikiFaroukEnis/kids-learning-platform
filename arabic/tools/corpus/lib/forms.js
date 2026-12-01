import { LETTER_BY_CHAR, MARK, PROCLITICS } from './arabic.js';
import { parseGraphemes } from './phonology.js';

const hasMarks = grapheme => grapheme.text.length > 1;

export function rebuildGrapheme(grapheme) {
  let text = grapheme.base;
  if (grapheme.tanwin) text += { a: MARK.FATHATAN, i: MARK.KASRATAN, u: MARK.DAMMATAN }[grapheme.tanwin];
  else if (grapheme.vowel) text += { a: MARK.FATHA, i: MARK.KASRA, u: MARK.DAMMA }[grapheme.vowel];
  if (grapheme.shadda) text += MARK.SHADDA;
  if (grapheme.sukun) text += MARK.SUKUN;
  if (grapheme.dagger) text += MARK.DAGGER_ALIF;
  return text.normalize('NFC');
}

const joinGraphemes = graphemes => graphemes.map(rebuildGrapheme).join('').normalize('NFC');

function isArticleStart(graphemes) {
  return graphemes.length > 2 && graphemes[0].base === 'ا' && graphemes[1].base === 'ل'
    && (graphemes[1].sukun || (!hasMarks(graphemes[1]) && graphemes[2].shadda));
}

function stripArticle(graphemes) {
  const sun = !graphemes[1].sukun;
  const rest = graphemes.slice(2).map(grapheme => ({ ...grapheme }));
  if (sun) rest[0].shadda = false;
  return rest;
}

function stripEnding(graphemes) {
  const result = graphemes.map(grapheme => ({ ...grapheme }));
  const last = result.at(-1);
  if (['ا', 'ى'].includes(last.base) && !hasMarks(last) && result.at(-2)?.tanwin) result.pop();
  else if (last.base === 'ى' && result.at(-2)?.vowel === 'a') result.pop();
  const final = result.at(-1);
  final.vowel = null;
  final.tanwin = null;
  final.sukun = false;
  return result;
}

/** Lemma-matching key: removes the article and the final case/mood marking, keeps internal vowels. */
export function stemKey(token) {
  let graphemes = parseGraphemes(token);
  if (isArticleStart(graphemes)) graphemes = stripArticle(graphemes);
  else if (graphemes[0].base === 'ا') graphemes[0] = { ...graphemes[0], vowel: null };
  if (graphemes.length > 1) graphemes = stripEnding(graphemes);
  return joinGraphemes(graphemes);
}

/** Candidate keys for a surface token, trying the bare token first and then one proclitic. */
export function candidateKeys(token) {
  const keys = [stemKey(token)];
  const graphemes = parseGraphemes(token);
  const first = graphemes[0];
  if (graphemes.length > 2 && PROCLITICS.includes(first.base) && ['a', 'i'].includes(first.vowel)
    && !first.tanwin && !first.shadda) {
    let rest = graphemes.slice(1);
    if (rest[0].base === 'ل' && first.base === 'ل' && (rest[0].sukun || rest[1]?.shadda)) {
      rest = [{ text: 'ا', base: 'ا', vowel: null, tanwin: null, shadda: false, sukun: false, dagger: false }, ...rest];
    }
    keys.push(stemKey(joinGraphemes(rest)));
  }
  return keys;
}

export function genitiveForm(citation) {
  return replaceFinalTanwin(citation, MARK.KASRATAN);
}

export function accusativeForm(citation) {
  const graphemes = parseGraphemes(citation);
  const last = graphemes.at(-1);
  const previous = graphemes.at(-2);
  const withTanwin = replaceFinalTanwin(citation, MARK.FATHATAN);
  if (!withTanwin) return null;
  const needsNoAlif = last.base === 'ة' || (last.base === 'ء' && previous?.base === 'ا');
  return needsNoAlif ? withTanwin : `${withTanwin}ا`;
}

function replaceFinalTanwin(citation, mark) {
  const graphemes = parseGraphemes(citation);
  const last = graphemes.at(-1);
  if (last.tanwin !== 'u') return null;
  return `${graphemes.slice(0, -1).map(grapheme => grapheme.text).join('')}${last.text.replace(MARK.DAMMATAN, mark)}`
    .normalize('NFC');
}

/** Definite form with the article: shadda on a sun letter, sukun on the lam before a moon letter. */
export function definiteForm(citation, caseVowel = 'u') {
  const graphemes = parseGraphemes(citation).map(grapheme => ({ ...grapheme }));
  const first = graphemes[0];
  const last = graphemes.at(-1);
  if (first.base === 'ا' || first.shadda || last.tanwin !== 'u') return null;
  const letter = LETTER_BY_CHAR.get(first.base);
  last.tanwin = null;
  last.vowel = caseVowel;
  if (letter.sun) {
    first.shadda = true;
    return `ال${joinGraphemes(graphemes)}`.normalize('NFC');
  }
  return `الْ${joinGraphemes(graphemes)}`.normalize('NFC');
}
