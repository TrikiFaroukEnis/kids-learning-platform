import { BASE_LETTERS, CONSONANTS, LETTER_BY_CHAR, SPECIAL_FORMS, VOWEL_MARK } from './arabic.js';
import { analyzeWord, pausalWrittenForm, syllabify, pronunciationModel } from './phonology.js';
import { accusativeForm, definiteForm, genitiveForm } from './forms.js';
import { analyzeText, graphemesOf } from './text.js';
import { RUNTIME_THEME } from './lexicon.js';

const IPA_ASCII = Object.freeze({
  b: 'b', t: 't', θ: 'th', 'd͡ʒ': 'j', ħ: 'hh', x: 'kh', d: 'd', ð: 'dh', r: 'r', z: 'z', s: 's', ʃ: 'sh', sˤ: 'ss',
  dˤ: 'dd', tˤ: 'tt', ðˤ: 'zz', ʕ: 'ain', ɣ: 'gh', f: 'f', q: 'q', k: 'k', l: 'l', m: 'm', n: 'n', h: 'h', w: 'w',
  j: 'y', ʔ: 'hz'
});

const segmentAscii = segment => (segment.kind === 'V'
  ? `${segment.quality}${segment.long ? segment.quality : ''}` : IPA_ASCII[segment.ipa]);

const patternTags = syllables => [...new Set(syllables.map(syllable => `pattern:${syllable.pattern}`))];

export class Inventory {
  constructor(lexicon, lexiconIndex) {
    this.items = new Map();
    this.lexicon = lexicon;
    this.lexiconIndex = lexiconIndex;
    this.lexiconById = new Map(lexicon.map(entry => [entry.id, entry]));
    this.lexiconBySlug = new Map(lexicon.map(entry => [entry.slug, entry]));
    this.formsByLemma = new Map();
    this.errors = [];
  }

  add(item) {
    if (this.items.has(item.id)) {
      const existing = this.items.get(item.id);
      if (existing.text !== item.text) throw new Error(`Conflicting item ${item.id}: ${existing.text} / ${item.text}`);
      return existing;
    }
    const normalized = {
      skillIds: new Set(), datasetIds: new Set(), mediaIds: [], emitOnlyIfUsed: false, used: false,
      factory: {}, ...item, features: new Set(item.features || [])
    };
    this.items.set(item.id, normalized);
    return normalized;
  }

  get(id) {
    return this.items.get(id);
  }

  ofKind(kind) {
    return [...this.items.values()].filter(item => item.kind === kind);
  }
}

export function addLetters(inventory) {
  for (const letter of [...BASE_LETTERS, ...SPECIAL_FORMS]) {
    inventory.add({
      id: `ar.letter.${letter.id}`, kind: 'letter', text: letter.char, pronunciationText: letter.nameCitation,
      theme: 'school', corpusTheme: 'school', level: letter.role === 'base' ? 1 : 9, required: new Set(), role: 'stimulus',
      features: [`letter:${letter.id}`, `joining:${letter.joining}`, `role:${letter.role}`],
      factory: { letter }
    });
  }
}

function syllableItem(text, analysis, origin, sourceWordId) {
  const [syllable] = syllabify(analysis.segments, text);
  const id = `ar.syl.${syllable.segments.map(segmentAscii).join('-')}`;
  const features = [...analysis.features, `pattern:${syllable.pattern}`];
  if (syllable.diphthong) features.push(`diphthong:${syllable.diphthong === 'aj' ? 'ay' : 'aw'}`);
  return {
    id, kind: 'syllable', text, vocalizedText: text, pronunciationText: text, theme: 'school', corpusTheme: 'school', role: 'reading',
    features, syllable, analysis, origin,
    factory: { pattern: syllable.pattern, phonemes: syllable.segments.map(s => (s.kind === 'V' ? `${s.quality}${s.long ? 'ː' : ''}` : s.ipa)),
      context: origin === 'inventory' ? 'isolated-instructional-unit' : 'extracted-from-word', isConstructed: origin === 'inventory',
      sourceWordIds: sourceWordId ? [sourceWordId] : [] }
  };
}

/** CV for every consonant × short vowel, CVV for every consonant × long vowel (except وُو and يِي). */
export function addSyllableInventory(inventory) {
  for (const letter of CONSONANTS) {
    for (const quality of ['a', 'i', 'u']) {
      const cv = `${letter.char}${VOWEL_MARK[quality]}`.normalize('NFC');
      inventory.add(syllableItem(cv, analyzeWord(cv), 'inventory'));
      const carrier = { a: 'ا', i: 'ي', u: 'و' }[quality];
      if ((letter.char === 'و' && quality === 'u') || (letter.char === 'ي' && quality === 'i')) continue;
      const cvv = `${cv}${carrier}`.normalize('NFC');
      inventory.add(syllableItem(cvv, analyzeWord(cvv), 'inventory'));
    }
  }
}

const LEVEL9_OR_LATER = /^(tanwin-|ta-marbuta|hamza|alif-madda|alif-maqsura|hamzat-|article|lam-|dagger)/u;

/** Extracts single written syllables from basic words (no advanced forms, no shadda boundary). */
export function addSyllableExtracts(inventory, forms) {
  for (const form of forms) {
    if ([...form.analysis.features].some(feature => LEVEL9_OR_LATER.test(feature))) continue;
    const syllables = syllabify(form.analysis.segments, form.text);
    for (const syllable of syllables) {
      if (syllable.segments.some(segment => form.analysis.graphemes[segment.g]?.shadda)) continue;
      const indexes = new Set(syllable.segments.map(segment => segment.g));
      for (const segment of syllable.segments) if (segment.carrierIndex !== undefined) indexes.add(segment.carrierIndex);
      const text = [...indexes].sort((a, b) => a - b).map(index => form.analysis.graphemes[index].text).join('').normalize('NFC');
      let analysis;
      try {
        analysis = analyzeWord(text);
      } catch {
        continue;
      }
      const reparsed = syllabify(analysis.segments, text);
      if (reparsed.length !== 1 || reparsed[0].pattern !== syllable.pattern) continue;
      const candidate = syllableItem(text, analysis, 'word-extract', form.lemmaId);
      const existing = inventory.get(candidate.id);
      if (existing) {
        if (existing.text === text && !existing.factory.sourceWordIds.includes(form.lemmaId)) existing.factory.sourceWordIds.push(form.lemmaId);
        continue;
      }
      inventory.add({ ...candidate, emitOnlyIfUsed: true });
    }
  }
}

function wordItem(inventory, entry, formName, text, context) {
  const analysis = analyzeWord(text);
  const syllables = syllabify(analysis.segments, text);
  const id = formName === 'citation' ? entry.id : `${entry.id}.${formName}`;
  const role = formName === 'citation' ? 'stimulus' : 'reading';
  const features = [...analysis.features, ...patternTags(syllables), `syllables:${Math.min(syllables.length, 4)}`,
    `form:${formName === 'read' ? 'citation' : formName}`, `pos:${entry.pos}`, `category:${entry.category}`];
  return inventory.add({
    id, kind: 'word', text, vocalizedText: text, pronunciationText: text, lemmaId: entry.id, formName, role,
    theme: RUNTIME_THEME[entry.corpusTheme], corpusTheme: entry.corpusTheme, features, analysis, syllables,
    emitOnlyIfUsed: formName !== 'citation', entry,
    factory: { context, pronunciationModel: pronunciationModel(text) }
  });
}

const FORM_DERIVATIONS = Object.freeze([
  ['pause', pausalWrittenForm, 'Written pausal form (final sukun); pausal context must be reviewed.'],
  ['gen', genitiveForm, 'Indefinite genitive surface form, e.g. after a preposition.'],
  ['acc', accusativeForm, 'Indefinite accusative surface form, e.g. as a verb object.'],
  ['def', definiteForm, 'Definite nominative surface form with the article.']
]);

const READING_CONTEXT = 'Citation form presented for independent reading (reading-role twin of the vocabulary item).';

/** Citation items are vocabulary/stimulus records; decoding uses reading-role twins and derived forms. */
export function addWords(inventory) {
  const texts = new Set();
  for (const entry of inventory.lexicon) {
    inventory.formsByLemma.set(entry.id, [wordItem(inventory, entry, 'citation', entry.text, 'Citation form as authored in the lexicon.')]);
    texts.add(entry.text);
  }
  for (const entry of inventory.lexicon) {
    const forms = inventory.formsByLemma.get(entry.id);
    forms.push(wordItem(inventory, entry, 'read', entry.text, READING_CONTEXT));
    const derivable = ['n', 'adj'].includes(entry.pos) && entry.number === 'singular';
    for (const [formName, derive, context] of FORM_DERIVATIONS) {
      if (formName !== 'pause' && !derivable) continue;
      const text = derive(entry.text);
      if (!text || texts.has(text)) continue;
      texts.add(text);
      forms.push(wordItem(inventory, entry, formName, text, context));
    }
  }
}

function tokenRefs(analysis) {
  return analysis.tokens.map(token => ({ surface: token.surface, start: token.start, end: token.end,
    lemmaId: token.entry ? token.entry.id : null }));
}

export function textItem(inventory, { id, kind, text, theme, corpusTheme, role = 'reading', extraFeatures = [], factory = {}, emitOnlyIfUsed = false }) {
  const analysis = analyzeText(text, inventory.lexiconIndex);
  const unresolved = analysis.tokens.filter(token => !token.entry).map(token => token.surface);
  return inventory.add({
    id, kind, text, vocalizedText: text, pronunciationText: text, theme, corpusTheme: corpusTheme || theme, role,
    features: [...analysis.features, ...extraFeatures, `tokens:${Math.min(analysis.tokens.length, 8)}`],
    textAnalysis: analysis, emitOnlyIfUsed,
    factory: { ...factory, tokens: tokenRefs(analysis), unresolvedTokens: unresolved,
      connectedPronunciation: analysis.connectedPronunciation }
  });
}

export const lemmaOfToken = token => token.lemmaId;
export { graphemesOf, LETTER_BY_CHAR };
