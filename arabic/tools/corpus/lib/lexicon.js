import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { analyzeWord, PhonologyError, pronunciationModel, syllabify } from './phonology.js';
import { stemKey } from './forms.js';

const require = createRequire(import.meta.url);
const POS = new Set(['n', 'adj', 'v', 'fn', 'num', 'name']);
const CATEGORIES = new Set(['animal', 'food', 'body', 'clothing', 'transport', 'family', 'nature', 'home', 'school',
  'place', 'toy', 'action', 'quality', 'time', 'number', 'color', 'function', 'misc', 'daily']);
const FLAGS = new Set(['f', 'm', 'pl', 'amb']);

export const CORPUS_THEME_BY_CATEGORY = Object.freeze({
  animal: 'animals', food: 'food', body: 'body', clothing: 'daily-life', transport: 'transport', family: 'family',
  nature: 'nature', home: 'home', school: 'school', place: 'daily-life', toy: 'home', action: 'daily-life',
  quality: 'daily-life', time: 'daily-life', number: 'school', color: 'school', function: 'school',
  misc: 'daily-life', daily: 'daily-life'
});

/** The runtime ContentItem theme enum has no body/transport values; those map to daily-life. */
export const RUNTIME_THEME = Object.freeze({
  animals: 'animals', food: 'food', body: 'daily-life', transport: 'daily-life', family: 'family',
  nature: 'nature', home: 'home', school: 'school', 'daily-life': 'daily-life'
});

const V1_CATEGORY = Object.freeze({
  animals: 'animal', food: 'food', people: 'family', objects: 'home', nature: 'nature', body: 'body',
  transport: 'transport', clothing: 'clothing', concepts: 'misc', numbers: 'number', colors: 'color'
});

export function parseLexiconSource(text, sourceFile) {
  return text.split(/\r?\n/u).map(line => line.trim()).filter(Boolean).map((line, index) => {
    const [vocalized, slug, pos, category, ...flags] = line.split(/\s+/u);
    const where = `${sourceFile}:${index + 1}`;
    if (!slug || !POS.has(pos) || !CATEGORIES.has(category) || flags.some(flag => !FLAGS.has(flag))) {
      throw new Error(`Invalid lexicon line at ${where}: ${line}`);
    }
    if (!/^[a-z0-9-]+$/u.test(slug)) throw new Error(`Invalid slug at ${where}: ${slug}`);
    return {
      id: `ar.word.${slug}`, slug, text: vocalized.normalize('NFC'), pos, category, flags: new Set(flags),
      origin: 'authored', sourceFile, gloss: slug.replace(/-/gu, ' ')
    };
  });
}

function v1Pos(word) {
  if (word.category === 'colors') return 'adj';
  if (word.category === 'numbers') return 'num';
  if (word.id === 'adam') return 'name';
  return 'n';
}

const V1_FLAGS = Object.freeze({ fish: ['amb'], chicken: ['amb'], sun: ['f'], hand: ['f'], mother: ['f'] });

/** Same source revision as scripts/import-v1.js: sha256 over word-data.js and arabic-letter-policy.js. */
function v1SourceRevision() {
  const hash = createHash('sha256');
  for (const file of ['../v1/word-data.js', '../v1/arabic-letter-policy.js']) {
    hash.update(readFileSync(new URL(file, import.meta.url)));
  }
  return `sha256:${hash.digest('hex')}`;
}

/** Draft copies of the frozen V1 records keep their bare V1 IDs, exactly as scripts/import-v1.js does. */
export function importV1Words() {
  const v1 = require('../v1/word-data.js');
  const sourceRevision = v1SourceRevision();
  return v1.words.map(word => ({
    id: word.id, slug: word.id, text: word.vocalizedText.normalize('NFC'), pos: v1Pos(word),
    category: V1_CATEGORY[word.category], flags: new Set(V1_FLAGS[word.id] || []),
    origin: 'v1', sourceFile: 'word-data.js', gloss: word.id.replace(/-/gu, ' '), v1Stage: word.stage,
    v1SourceRevision: sourceRevision,
    legacy: { legacyCategory: word.category, legacyStage: word.stage, legacyEmoji: word.emoji,
      legacyPronunciationModel: structuredClone(word.pronunciationModel), legacyImageStatus: word.imageStatus,
      ...(word.imageRecommendation ? { legacyImageRecommendation: structuredClone(word.imageRecommendation) } : {}) }
  }));
}

function gender(entry) {
  if (entry.flags.has('f')) return 'feminine';
  if (entry.flags.has('m')) return 'masculine';
  if (!['n', 'adj'].includes(entry.pos)) return 'not-applicable';
  return entry.text.endsWith('ةٌ') || entry.text.endsWith('ةُ') ? 'feminine' : 'masculine';
}

function annotate(entry) {
  const analysis = analyzeWord(entry.text);
  const model = pronunciationModel(entry.text);
  const syllables = syllabify(analysis.segments, entry.text);
  return {
    ...entry,
    flags: [...entry.flags].sort(),
    analysis,
    pronunciationModel: model,
    citationSyllables: syllables,
    stemKey: stemKey(entry.text),
    gender: gender(entry),
    number: entry.flags.has('pl') ? 'plural-or-collective' : 'singular',
    corpusTheme: CORPUS_THEME_BY_CATEGORY[entry.category]
  };
}

/** Merges V1 records and authored entries; V1 wins when the vocalized text is identical. */
export function buildLexicon(sources) {
  const v1 = importV1Words();
  const authored = sources.flatMap(({ text, file }) => parseLexiconSource(text, file));
  const byText = new Map();
  const bySlug = new Map();
  const errors = [];
  for (const entry of [...v1, ...authored]) {
    const existing = byText.get(entry.text);
    if (existing) {
      if (existing.origin !== 'v1') errors.push(`Duplicate vocalized text ${entry.text}: ${existing.id} and ${entry.id}`);
      continue;
    }
    if (bySlug.has(entry.slug)) {
      errors.push(`Duplicate slug ${entry.slug}: ${bySlug.get(entry.slug).text} and ${entry.text}`);
      continue;
    }
    byText.set(entry.text, entry);
    bySlug.set(entry.slug, entry);
  }
  const entries = [];
  for (const entry of byText.values()) {
    try {
      entries.push(annotate(entry));
    } catch (error) {
      if (!(error instanceof PhonologyError)) throw error;
      errors.push(`${entry.id} (${entry.sourceFile}): ${error.message}`);
    }
  }
  return { entries, errors };
}
