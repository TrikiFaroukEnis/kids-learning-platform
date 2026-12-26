import { arabicPack } from './ar/pack';
import { englishPack } from './en/pack';
import { spanishPack } from './es/pack';
import { frenchPack } from './fr/pack';
import { hasPicture, type ItemKind, type LangCode, type LanguagePack, type Picture } from './types';

export const PACKS: Record<LangCode, LanguagePack> = { ar: arabicPack, en: englishPack, fr: frenchPack, es: spanishPack };

export interface Item {
  /** Progress key, e.g. `word:lion`, `letter:ba`, `syllable:ba-a`, `dialogue:greeting`. */
  key: string;
  /** `phrase` = free text built by a game (dialogue answers), not stored in a pack. */
  kind: ItemKind | 'phrase';
  id: string;
  text: string;
  speech: string;
  picture?: Picture;
}

const WORDS = new WeakMap<LanguagePack, Map<string, LanguagePack['words'][number]>>();

/** Words of a pack by id (packs have ~1700 words: no linear search in games). */
export function wordById(pack: LanguagePack, id: string) {
  let index = WORDS.get(pack);
  if (!index) WORDS.set(pack, index = new Map(pack.words.map(word => [word.id, word])));
  return index.get(id);
}

export function itemOf(pack: LanguagePack, kind: ItemKind, id: string): Item {
  if (kind === 'word') {
    const word = wordById(pack, id);
    if (!word) throw new Error(`Unknown word ${pack.code}:${id}`);
    return { key: `word:${id}`, kind, id, text: word.text, speech: word.speech, ...(hasPicture(word) ? { picture: word } : {}) };
  }
  if (kind === 'letter') {
    const letter = pack.letters.find(candidate => candidate.id === id);
    if (!letter) throw new Error(`Unknown letter ${pack.code}:${id}`);
    return { key: `letter:${id}`, kind, id, text: letter.char, speech: letter.speech, picture: { emoji: letter.example.emoji } };
  }
  if (kind === 'grapheme') {
    const grapheme = pack.graphemes.find(candidate => candidate.id === id);
    if (!grapheme) throw new Error(`Unknown sound ${pack.code}:${id}`);
    return { key: `grapheme:${id}`, kind, id, text: grapheme.text, speech: grapheme.speech, picture: { emoji: grapheme.example.emoji } };
  }
  if (kind === 'sight') {
    const sight = pack.sightWords.find(candidate => candidate.id === id);
    if (!sight) throw new Error(`Unknown sight word ${pack.code}:${id}`);
    return { key: `sight:${id}`, kind, id, text: sight.text, speech: sight.speech };
  }
  const syllable = pack.syllables.find(candidate => candidate.id === id);
  if (!syllable) throw new Error(`Unknown syllable ${pack.code}:${id}`);
  return { key: `syllable:${id}`, kind, id, text: syllable.text, speech: syllable.speech };
}

const ITEMS_OF: Record<ItemKind, (pack: LanguagePack) => readonly { id: string }[]> = {
  word: pack => pack.words,
  letter: pack => pack.letters,
  syllable: pack => pack.syllables,
  grapheme: pack => pack.graphemes,
  sight: pack => pack.sightWords
};

/** Ids of every item of a kind in a pack. */
export function idsOf(pack: LanguagePack, kind: ItemKind): string[] {
  return ITEMS_OF[kind](pack).map(item => item.id);
}

/** Example word (text + picture) illustrating a letter or a sound. */
export function exampleOf(pack: LanguagePack, item: Pick<Item, 'kind' | 'id'>): { text: string; emoji: string } | undefined {
  if (item.kind === 'letter') return pack.letters.find(letter => letter.id === item.id)?.example;
  if (item.kind === 'grapheme') return pack.graphemes.find(grapheme => grapheme.id === item.id)?.example;
  return undefined;
}

/** Key used for parent recordings and shipped audio files, e.g. `ar:letter:ba`. */
export const audioKey = (pack: LanguagePack, item: Pick<Item, 'key'>) => `${pack.code}:${item.key}`;
