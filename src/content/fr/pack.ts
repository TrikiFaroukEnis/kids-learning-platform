import { frenchPhrases } from '../phrases-fr';
import { loadWords, type StoredWord, type LanguagePack, type Syllable, type Word } from '../types';
import graphemes from './graphemes.json';
import letters from './letters.json';
import sightWords from './sight-words.json';
import words from './words.json';

/** Consonants used for simple syllables; c and g are left out (their sound changes before e/i). */
const SYLLABLE_CONSONANTS = ['b', 'd', 'f', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v'];
const VOWELS: [string, string][] = [['a', 'a'], ['e', 'e'], ['i', 'i'], ['o', 'o'], ['u', 'u'], ['ee', 'é']];

const syllables: Syllable[] = SYLLABLE_CONSONANTS.flatMap(consonant => VOWELS.map(([id, vowel]) => ({
  id: `${consonant}-${id}`, letterId: consonant, text: `${consonant}${vowel}`, speech: `${consonant}${vowel}`, long: false
})));

/** Base letter without accent; œ and æ count as o and a for the "first letter" game. */
function baseLetter(char: string | undefined): string | undefined {
  if (!char) return undefined;
  const lower = char.toLowerCase();
  if (lower === 'œ') return 'o';
  if (lower === 'æ') return 'a';
  return lower.normalize('NFD').replace(/\p{M}/gu, '');
}

const stem = (word: Word) => word.stem ?? word.text;

export const frenchPack: LanguagePack = {
  code: 'fr',
  dir: 'ltr',
  speechLang: 'fr',
  words: loadWords(words as StoredWord[]),
  letters,
  syllables,
  graphemes,
  sightWords,
  extraKeys: ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'î', 'ï', 'ô', 'ù', 'û', 'œ'],
  phrases: frenchPhrases,
  firstLetterOf(word: Word) {
    const first = baseLetter([...stem(word)][0]);
    return letters.find(letter => letter.char === first)?.id;
  },
  spellingOf(word: Word) {
    return [...stem(word)];
  },
  displayText(word: Word) {
    return word.text;
  }
};
