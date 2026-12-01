import { analyzeWord, PhonologyError, syllabify, toPausal, formatIpa } from './phonology.js';
import { candidateKeys } from './forms.js';

const BOUNDARY = /^[.،؛؟!:]$/u;
const SPACE = /^\s$/u;
const segmenter = new Intl.Segmenter('ar', { granularity: 'grapheme' });

export const graphemesOf = text => Array.from(segmenter.segment(text.normalize('NFC')), part => part.segment);

/** Splits text into word tokens with grapheme spans; punctuation ends a pause chunk. */
export function tokenize(text) {
  const graphemes = graphemesOf(text);
  const tokens = [];
  let chunk = 0;
  let current = null;
  const close = () => {
    if (current) tokens.push(current);
    current = null;
  };
  graphemes.forEach((grapheme, index) => {
    if (SPACE.test(grapheme)) {
      close();
    } else if (BOUNDARY.test(grapheme)) {
      close();
      chunk += 1;
    } else if (current) {
      current.surface += grapheme;
      current.end = index + 1;
    } else {
      current = { surface: grapheme, start: index, end: index + 1, chunk };
    }
  });
  close();
  return { graphemes, tokens };
}

export function createLexiconIndex(entries) {
  const byKey = new Map();
  for (const entry of entries) {
    if (!byKey.has(entry.stemKey)) byKey.set(entry.stemKey, []);
    byKey.get(entry.stemKey).push(entry);
  }
  return {
    resolve(surface) {
      for (const key of candidateKeys(surface)) {
        const matches = byKey.get(key);
        if (matches) return matches[0];
      }
      return null;
    }
  };
}

const endsWithShortVowel = segments => segments.at(-1)?.kind === 'V' && !segments.at(-1).long;

function connectToken(previous, token, features) {
  const initialWasl = token.analysis.graphemes[0].base === 'ا';
  if (!initialWasl) return;
  features.add('wasl-across');
  const last = previous.segments.at(-1);
  if (last.tanwin) {
    previous.segments = [...previous.segments, { kind: 'V', quality: 'i', long: false, g: last.g, helping: true }];
    features.add('tanwin-helping-vowel');
    return;
  }
  if (last.kind === 'C') {
    throw new PhonologyError(`${previous.surface} ${token.surface}`, 'consonant-cluster-before-hamzat-wasl');
  }
  if (last.long) {
    previous.segments = [...previous.segments.slice(0, -1), { ...last, long: false, shortened: true }];
    features.add('long-vowel-shortened-before-wasl');
  }
}

function analyzeChunk(chunkTokens, features) {
  const analyzed = chunkTokens.map((token, position) => {
    const analysis = analyzeWord(token.surface, { connected: position > 0 });
    for (const feature of analysis.features) {
      if (feature === 'hamzat-wasl' && position > 0 && analysis.graphemes[0].base === 'ا') continue;
      features.add(feature);
    }
    return { ...token, analysis, segments: analysis.segments };
  });
  analyzed.forEach((token, position) => {
    if (position > 0) connectToken(analyzed[position - 1], token, features);
  });
  analyzed.slice(0, -1).forEach(token => {
    if (token.segments.at(-1)?.tanwin) features.add('connected-ending').add('connected-ending:tanwin');
    else if (endsWithShortVowel(token.segments)) features.add('connected-ending').add('connected-ending:vowel');
  });
  const last = analyzed.at(-1);
  const pausal = toPausal({ graphemes: last.analysis.graphemes, segments: last.segments });
  last.segments = pausal.segments;
  for (const change of pausal.changes) features.add('pause-change').add(`pause:${change}`);
  return analyzed;
}

/** Analyzes a phrase, sentence or passage: decoding features, connected-speech features and IPA. */
export function analyzeText(text, lexiconIndex) {
  const { graphemes, tokens } = tokenize(text);
  if (tokens.length === 0) throw new PhonologyError(text, 'empty-text');
  const features = new Set();
  const chunks = [...new Set(tokens.map(token => token.chunk))]
    .map(chunk => analyzeChunk(tokens.filter(token => token.chunk === chunk), features));
  const words = chunks.flat();
  if (words.length > 1) features.add('multiword');
  if (words.length > 2) features.add('phrase-3plus');
  const chunkSyllables = chunks.map(chunk => syllabify(chunk.flatMap(token => token.segments), text));
  const resolved = words.map(word => ({
    surface: word.surface, start: word.start, end: word.end, entry: lexiconIndex.resolve(word.surface)
  }));
  return {
    text,
    graphemes,
    tokens: resolved,
    features,
    syllables: chunkSyllables.flat(),
    connectedPronunciation: chunkSyllables.map(formatIpa).join(' | ')
  };
}
