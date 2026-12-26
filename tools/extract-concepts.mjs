// Extracts the shared concepts from the V2 Arabic lexicon (1771 lemmas) into tools/lexicon/concepts.json.
//   node tools/extract-concepts.mjs
// A concept = one Arabic lemma (vocalized) + its English gloss, part of speech, category and picture if any.
// The concept id is the slug of the English name and is shared by every language (src/content/<lang>/words.json).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);

/** Pictures not in the V2 pictogram table. */
const EXTRA_PICTURES = {
  tent: '⛺', umbrella: '☂️', bridge: '🌉', grasshopper: '🦗', bull: '🐂', palace: '🏰', kitchen: '🍳',
  wallet: '👛', newspaper: '📰', medicine: '💊', bandage: '🩹', wool: '🧶', hospital: '🏥', airport: '🛫',
  tower: '🗼', ticket: '🎫', berries: '🫐', sweets: '🍬', garden: '🌷', shop: '🏪', village: '🏘️'
};

/** V2 pictures that show something else than the word (kept from the first import). */
const WRONG_PICTURES = new Set(['fridge', 'washing machine', 'bracelet', 'button', 'glue', 'swing']);

const ENGLISH_NAMES = {
  'orange fruit': 'orange', 'orange color': 'orange colour', 'palm tree': 'palm tree', 'alarm clock': 'alarm clock',
  grey: 'grey', 'tooth front': 'tooth', 'heart inner': 'heart', 'bus coach': 'bus'
};

const HARAKAT = /[\u064B-\u0652\u0670]/g;
const strip = text => text.normalize('NFC').replace(HARAKAT, '');
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function readObject(source, name) {
  const match = source.match(new RegExp(`${name}\\s*=\\s*Object\\.freeze\\((\\{[\\s\\S]*?\\})\\)`));
  if (!match) throw new Error(`${name} not found`);
  return vm.runInNewContext(`(${match[1]})`, {}, { timeout: 1000 });
}

function pictureFor(gloss, record, pictures) {
  if (WRONG_PICTURES.has(gloss)) return undefined;
  if (record.authoring?.legacyEmoji) return { emoji: record.authoring.legacyEmoji };
  if (pictures.colors[gloss]) return { color: pictures.colors[gloss] };
  if (pictures.numbers[gloss]) return { count: pictures.numbers[gloss] };
  const emoji = pictures.words[gloss] ?? EXTRA_PICTURES[gloss];
  return emoji ? { emoji } : undefined;
}

const POS = { 'pos:n': 'n', 'pos:v': 'v', 'pos:adj': 'adj', 'pos:fn': 'fn', 'pos:name': 'name', 'pos:num': 'num' };

function main() {
  const { records } = JSON.parse(readFileSync(new URL('legacy/arabic-v2/content/words/lemmas.json', root), 'utf8'));
  const source = readFileSync(new URL('legacy/arabic-v2/src/media/pictograms.js', root), 'utf8');
  const pictures = {
    words: readObject(source, 'WORD_PICTOGRAMS'),
    colors: readObject(source, 'COLOR_SWATCHES'),
    numbers: readObject(source, 'NUMBER_VALUES')
  };
  const ids = new Set();
  const concepts = [];
  for (const record of records) {
    const gloss = String(record.authoring.gloss).trim().toLowerCase();
    const pos = POS[record.features.find(feature => feature.startsWith('pos:'))] ?? 'n';
    if (pos === 'name') continue;
    let id = slug(ENGLISH_NAMES[gloss] ?? gloss);
    while (ids.has(id)) id = `${id}-2`;
    ids.add(id);
    const vocalized = record.vocalizedText.normalize('NFC');
    const speech = record.pronunciationText.normalize('NFC');
    concepts.push({
      id, gloss, pos,
      category: record.features.find(feature => feature.startsWith('category:'))?.slice(9) ?? 'misc',
      tier: record.authoring?.agnostic?.difficulty?.tier ?? 9,
      ar: vocalized, ...(speech !== vocalized ? { arSpeech: speech } : {}),
      arPlain: strip(vocalized),
      ...(pictureFor(gloss, record, pictures) ? { picture: pictureFor(gloss, record, pictures) } : {})
    });
  }
  mkdirSync(new URL('tools/lexicon/', root), { recursive: true });
  writeFileSync(new URL('tools/lexicon/concepts.json', root), `[\n${concepts.map(concept => ` ${JSON.stringify(concept)}`).join(',\n')}\n]\n`);
  const byPos = {};
  for (const concept of concepts) byPos[concept.pos] = (byPos[concept.pos] ?? 0) + 1;
  console.log(`${concepts.length} concepts (${concepts.filter(concept => concept.picture).length} with a picture)`, byPos);
}

main();
