import { LETTER_BY_CHAR, MARK, PROCLITICS, TANWIN_BY_MARK, VOWEL_BY_MARK } from './arabic.js';

const MARK_CHARS = new Set(Object.values(MARK));
const LONG_VOWEL_CARRIERS = { a: 'ا', u: 'و', i: 'ي' };

export class PhonologyError extends Error {
  constructor(text, reason) {
    super(`${reason}: ${text}`);
    this.text = text;
    this.reason = reason;
  }
}

/** Splits a vocalized Arabic word into base letters with their decoded marks. */
export function parseGraphemes(word) {
  const graphemes = [];
  for (const character of word.normalize('NFC')) {
    if (MARK_CHARS.has(character)) {
      const current = graphemes.at(-1);
      if (!current) throw new PhonologyError(word, 'mark-without-base');
      current.text += character;
      applyMark(current, character, word);
    } else if (LETTER_BY_CHAR.has(character)) {
      graphemes.push({ text: character, base: character, vowel: null, tanwin: null, shadda: false, sukun: false, dagger: false });
    } else {
      throw new PhonologyError(word, `unsupported-character U+${character.codePointAt(0).toString(16)}`);
    }
  }
  if (graphemes.length === 0) throw new PhonologyError(word, 'empty-word');
  return graphemes;
}

function applyMark(grapheme, character, word) {
  if (character === MARK.SHADDA) grapheme.shadda = true;
  else if (character === MARK.SUKUN) grapheme.sukun = true;
  else if (character === MARK.DAGGER_ALIF) grapheme.dagger = true;
  else {
    if (grapheme.vowel) throw new PhonologyError(word, 'conflicting-vowel-marks');
    grapheme.vowel = VOWEL_BY_MARK[character] || TANWIN_BY_MARK[character];
    grapheme.tanwin = TANWIN_BY_MARK[character] || null;
  }
  if (grapheme.sukun && (grapheme.vowel || grapheme.shadda)) throw new PhonologyError(word, 'sukun-with-vowel-or-shadda');
}

const hasMarks = grapheme => grapheme.text.length > 1;

function articleLamFollows(graphemes, index) {
  const lam = graphemes[index + 1];
  if (!lam || lam.base !== 'ل') return false;
  return lam.sukun || (!hasMarks(lam) && Boolean(graphemes[index + 2]?.shadda));
}

function isProcliticArticleAlif(graphemes, index) {
  const prefix = graphemes[0];
  return index === 1 && PROCLITICS.includes(prefix.base) && ['a', 'i'].includes(prefix.vowel)
    && !prefix.tanwin && !prefix.shadda && articleLamFollows(graphemes, index);
}

/** وَاشْتَرَى: a one-letter proclitic before a wasl verb/noun whose first consonant carries sukun. */
function isProcliticWaslAlif(graphemes, index) {
  const prefix = graphemes[0];
  return index === 1 && graphemes.length >= 4 && PROCLITICS.includes(prefix.base) && ['a', 'i'].includes(prefix.vowel)
    && !prefix.tanwin && !prefix.shadda && !hasMarks(graphemes[1]) && graphemes[2].sukun;
}

function isLamLamArticle(graphemes, index) {
  return index === 1 && graphemes[0].base === 'ل' && graphemes[0].vowel === 'i'
    && graphemes[1].base === 'ل' && (graphemes[1].sukun || (!hasMarks(graphemes[1]) && graphemes[2]?.shadda));
}

class WordAnalysis {
  constructor(word, graphemes, connected) {
    this.word = word;
    this.graphemes = graphemes;
    this.connected = connected;
    this.segments = [];
    this.features = new Set();
    this.assimilatedIndex = -1;
  }

  fail(reason) {
    throw new PhonologyError(this.word, reason);
  }

  pushConsonant(ipa, index, extra = {}) {
    this.segments.push({ kind: 'C', ipa, g: index, ...extra });
  }

  pushVowel(quality, index, extra = {}) {
    this.segments.push({ kind: 'V', quality, long: false, g: index, ...extra });
  }

  previousShortVowel(quality) {
    const previous = this.segments.at(-1);
    return previous?.kind === 'V' && !previous.long && previous.quality === quality ? previous : null;
  }

  lengthen(quality, index, carrier, feature) {
    const vowel = this.previousShortVowel(quality);
    if (!vowel) return false;
    vowel.long = true;
    vowel.carrier = carrier;
    vowel.carrierIndex = index;
    this.features.add(feature);
    return true;
  }
}

function analyzeAlif(analysis, index) {
  const { graphemes } = analysis;
  const grapheme = graphemes[index];
  if (index === 0) {
    analysis.features.add('hamzat-wasl');
    if (articleLamFollows(graphemes, 0)) analysis.features.add('article');
    if (analysis.connected) return;
    const vowel = grapheme.vowel || (articleLamFollows(graphemes, 0) ? 'a' : null);
    if (!vowel || grapheme.tanwin || grapheme.shadda) analysis.fail('unvocalized-initial-hamzat-wasl');
    analysis.pushConsonant('ʔ', index, { wasl: true });
    analysis.pushVowel(vowel, index, { wasl: true });
    return;
  }
  if (isProcliticArticleAlif(graphemes, index)) {
    analysis.features.add('hamzat-wasl');
    analysis.features.add('article');
    return;
  }
  if (isProcliticWaslAlif(graphemes, index)) {
    analysis.features.add('hamzat-wasl');
    return;
  }
  if (hasMarks(grapheme)) analysis.fail('marked-alif-carrier');
  if (graphemes[index - 1].tanwin === 'a') {
    analysis.features.add('tanwin-fath-support-alif');
    return;
  }
  if (!analysis.lengthen('a', index, 'ا', 'long-a')) analysis.fail('alif-without-preceding-fatha');
}

function analyzeMaqsura(analysis, index) {
  const previous = analysis.graphemes[index - 1];
  if (hasMarks(analysis.graphemes[index])) analysis.fail('marked-alif-maqsura');
  analysis.features.add('alif-maqsura');
  if (previous?.tanwin === 'a') return;
  if (!analysis.lengthen('a', index, 'ى', 'long-a-maqsura')) analysis.fail('alif-maqsura-without-fatha');
}

function analyzeUnmarkedGlide(analysis, index) {
  const base = analysis.graphemes[index].base;
  const quality = base === 'و' ? 'u' : 'i';
  if (!analysis.lengthen(quality, index, base, `long-${quality}`)) analysis.fail('unvocalized-waw-or-ya');
}

function isArticleLam(analysis, index) {
  const { graphemes } = analysis;
  return (index === 1 && graphemes[0].base === 'ا') || isProcliticArticleAlif(graphemes, index - 1)
    || isLamLamArticle(graphemes, index);
}

function addLetterFeatures(analysis, letter, index) {
  analysis.features.add(`letter:${letter.id}`);
  if (letter.role !== 'base') analysis.features.add(letter.role);
  if (letter.role.startsWith('hamza') || letter.role === 'alif-madda') {
    analysis.features.add('hamza');
    const position = index === 0 ? 'initial' : index === analysis.graphemes.length - 1 ? 'final' : 'medial';
    analysis.features.add(`${letter.role}:${position}`);
    if (letter.role === 'hamza-alif-above' && index === 0) analysis.features.add('hamzat-qat');
    if (letter.role === 'hamza-alif-below') analysis.features.add('hamzat-qat');
  }
}

function analyzeConsonant(analysis, index) {
  const grapheme = analysis.graphemes[index];
  const letter = LETTER_BY_CHAR.get(grapheme.base);
  const isLast = index === analysis.graphemes.length - 1;
  if (grapheme.tanwin && !isLast && !(index === analysis.graphemes.length - 2
    && ['ا', 'ى'].includes(analysis.graphemes.at(-1).base))) analysis.fail('tanwin-before-word-end');
  addLetterFeatures(analysis, letter, index);
  if (grapheme.dagger) {
    analysis.pushConsonant(letter.ipa, index);
    analysis.pushVowel('a', index, { long: true, carrier: 'ٰ' });
    analysis.features.add('dagger-alif');
    return;
  }
  if (grapheme.shadda) {
    analyzeShadda(analysis, index, letter, isLast);
    return;
  }
  if (grapheme.sukun) {
    analyzeSukun(analysis, index, letter);
    return;
  }
  if (!grapheme.vowel) analysis.fail(`unvocalized-consonant ${grapheme.base}`);
  analysis.pushConsonant(letter.ipa, index);
  analysis.pushVowel(grapheme.vowel, index);
  if (grapheme.tanwin) {
    analysis.pushConsonant('n', index, { tanwin: true });
    analysis.features.add(`tanwin-${grapheme.tanwin}`);
  }
}

function analyzeShadda(analysis, index, letter, isLast) {
  const grapheme = analysis.graphemes[index];
  if (analysis.assimilatedIndex === index) analysis.features.add('sun-letter-assimilation');
  else {
    analysis.features.add('shadda');
    analysis.features.add(isLast ? 'shadda:final' : 'shadda:medial');
  }
  analysis.pushConsonant(letter.ipa, index, { geminate: true });
  if (!grapheme.vowel) {
    if (!isLast) analysis.fail('shadda-without-vowel-before-word-end');
    analysis.pushConsonant(letter.ipa, index, { geminate: true });
    return;
  }
  analysis.pushConsonant(letter.ipa, index);
  analysis.pushVowel(grapheme.vowel, index);
  if (grapheme.tanwin) {
    analysis.pushConsonant('n', index, { tanwin: true });
    analysis.features.add(`tanwin-${grapheme.tanwin}`);
  }
}

function analyzeSukun(analysis, index, letter) {
  const base = analysis.graphemes[index].base;
  if (['و', 'ي'].includes(base)) {
    if (analysis.previousShortVowel('a')) {
      analysis.features.add('diphthong');
      analysis.features.add(base === 'و' ? 'diphthong-aw' : 'diphthong-ay');
      analysis.pushConsonant(letter.ipa, index, { glide: true });
      return;
    }
    if (analysis.previousShortVowel(base === 'و' ? 'u' : 'i')) analysis.fail('sukun-on-long-vowel-carrier');
  }
  analysis.features.add('sukun');
  analysis.pushConsonant(letter.ipa, index);
}

function analyzeGrapheme(analysis, index) {
  const grapheme = analysis.graphemes[index];
  const { base } = grapheme;
  if (base === 'ا') return analyzeAlif(analysis, index);
  if (base === 'ى') return analyzeMaqsura(analysis, index);
  if (base === 'آ') {
    if (hasMarks(grapheme)) analysis.fail('marked-alif-madda');
    addLetterFeatures(analysis, LETTER_BY_CHAR.get(base), index);
    analysis.pushConsonant('ʔ', index);
    analysis.pushVowel('a', index, { long: true, carrier: 'آ' });
    return undefined;
  }
  if ((base === 'و' || base === 'ي') && !hasMarks(grapheme)) return analyzeUnmarkedGlide(analysis, index);
  if (base === 'ل' && isArticleLam(analysis, index)) {
    analysis.features.add('article');
    if (!hasMarks(grapheme) && analysis.graphemes[index + 1]?.shadda) {
      analysis.features.add('lam-shamsiyya');
      analysis.assimilatedIndex = index + 1;
      return undefined;
    }
    if (grapheme.sukun) {
      analysis.features.add('lam-qamariyya');
      analysis.features.add('letter:lam');
      analysis.pushConsonant('l', index);
      return undefined;
    }
  }
  return analyzeConsonant(analysis, index);
}

/**
 * Analyzes one vocalized word. With `connected`, an initial hamzat al-wasl is
 * elided because the word follows another word in the same phrase.
 */
export function analyzeWord(word, { connected = false } = {}) {
  const analysis = new WordAnalysis(word, parseGraphemes(word), connected);
  analysis.graphemes.forEach((grapheme, index) => analyzeGrapheme(analysis, index));
  for (const segment of analysis.segments) {
    if (segment.kind === 'V' && segment.carrier !== 'ٰ' && segment.carrier !== 'آ') {
      analysis.features.add(`vowel-${segment.quality}`);
    }
  }
  return { word, graphemes: analysis.graphemes, segments: analysis.segments, features: analysis.features };
}

const vowelIpa = segment => `${segment.quality}${segment.long ? 'ː' : ''}`;

/** Groups segments into syllables; Arabic syllables start with exactly one consonant. */
export function syllabify(segments, text = '') {
  const nuclei = segments.flatMap((segment, index) => (segment.kind === 'V' ? [index] : []));
  if (nuclei.length === 0) {
    return [{ pattern: 'C'.repeat(segments.length), ipa: segments.map(s => s.ipa).join(''), segments, graphemes: [] }];
  }
  if (nuclei[0] !== 1 || segments[0].kind !== 'C') throw new PhonologyError(text, 'syllable-without-single-onset');
  const syllables = nuclei.map((nucleus, position) => {
    const end = position + 1 < nuclei.length ? nuclei[position + 1] - 1 : segments.length;
    return segments.slice(nucleus - 1, end);
  });
  return syllables.map(parts => {
    const [onset, nucleus, ...coda] = parts;
    if (onset.kind !== 'C' || nucleus.kind !== 'V' || coda.some(part => part.kind !== 'C')) {
      throw new PhonologyError(text, 'invalid-syllable-structure');
    }
    if (coda.length > 2) throw new PhonologyError(text, 'coda-too-long');
    return {
      pattern: `C${nucleus.long ? 'VV' : 'V'}${'C'.repeat(coda.length)}`,
      ipa: `${onset.ipa}${vowelIpa(nucleus)}${coda.map(part => part.ipa).join('')}`,
      long: nucleus.long,
      vowel: nucleus.quality,
      diphthong: coda[0]?.glide ? `a${coda[0].ipa}` : null,
      segments: parts,
      graphemes: [...new Set(parts.map(part => part.g))]
    };
  });
}

/** Applies the authored pausal (waqf) rules to a word's segments. */
export function toPausal(analysis) {
  const segments = analysis.segments.map(segment => ({ ...segment }));
  const { graphemes } = analysis;
  const lastBase = graphemes.at(-1).base;
  const tanwinGrapheme = ['ا', 'ى'].includes(lastBase) && graphemes.length > 1 ? graphemes.at(-2) : graphemes.at(-1);
  const changes = [];
  if (segments.at(-1)?.tanwin) segments.pop();
  const last = segments.at(-1);
  if (graphemes.at(-1).base === 'ة' && graphemes.at(-1).vowel) {
    segments.pop();
    segments.at(-1).ipa = 'h';
    changes.push('ta-marbuta-h');
  } else if (last?.kind === 'V' && !last.long) {
    if (tanwinGrapheme.tanwin === 'a') {
      last.long = true;
      changes.push('tanwin-fath-long-a');
    } else {
      segments.pop();
      changes.push(tanwinGrapheme.tanwin ? 'drop-tanwin' : 'drop-final-vowel');
    }
  }
  return { segments, changes };
}

export const formatIpa = syllables => `/${syllables.map(syllable => syllable.ipa).join('.')}/`;

/** Pause and connected (after وَ) pronunciation in the V1 pronunciation-model convention. */
export function pronunciationModel(word) {
  const isolated = analyzeWord(word);
  const pausal = toPausal(isolated);
  const pauseSyllables = syllabify(pausal.segments, word);
  const connected = analyzeWord(word, { connected: true });
  const waSegments = [{ kind: 'C', ipa: 'w', g: -1 }, { kind: 'V', quality: 'a', long: false, g: -1 }];
  const connectedSyllables = syllabify([...waSegments, ...connected.segments], word);
  return {
    vocalizedForm: word,
    pausePronunciation: formatIpa(pauseSyllables),
    connectedPronunciation: formatIpa(connectedSyllables),
    connectedContext: 'Immediately after the conjunction وَ /wa/, which is not part of the word.',
    syllables: pauseSyllables.map(syllable => syllable.ipa),
    pauseChanges: pausal.changes
  };
}

/** Rewrites a citation form into its written pausal form (final sukun), or null when no change applies. */
export function pausalWrittenForm(word) {
  const graphemes = parseGraphemes(word);
  const last = graphemes.at(-1);
  if (['ة', 'ا', 'ى'].includes(last.base) || last.tanwin === 'a' || last.sukun || !last.vowel) return null;
  const rebuilt = `${last.base}${last.shadda ? MARK.SHADDA : MARK.SUKUN}`;
  if (last.base === 'و' || last.base === 'ي') {
    if (!last.shadda) return null;
  }
  return [...graphemes.slice(0, -1).map(grapheme => grapheme.text), rebuilt].join('').normalize('NFC');
}

export { LONG_VOWEL_CARRIERS };
