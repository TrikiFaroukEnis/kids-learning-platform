import { loadWords, type StoredWord, type LanguagePack, type Syllable, type Word } from '../types';
import graphemes from './graphemes.json';
import letters from './letters.json';
import sightWords from './sight-words.json';
import words from './words.json';

/**
 * Consonants used for simple syllables. Left out: c, g, q (their sound changes with the vowel), h (silent),
 * v (sounds like b), k, w, x, y, z (rare or ambiguous at the start of a syllable).
 */
const SYLLABLE_CONSONANTS: [string, string][] = [
  ['b', 'b'], ['d', 'd'], ['f', 'f'], ['j', 'j'], ['l', 'l'], ['m', 'm'], ['n', 'n'], ['enye', 'ñ'], ['p', 'p'], ['r', 'r'], ['s', 's'], ['t', 't']
];
const VOWELS = ['a', 'e', 'i', 'o', 'u'];

const syllables: Syllable[] = SYLLABLE_CONSONANTS.flatMap(([letterId, consonant]) => VOWELS.map(vowel => ({
  id: `${letterId}-${vowel}`, letterId, text: `${consonant}${vowel}`, speech: `${consonant}${vowel}`, long: false
})));

/** Base letter without accent (á → a, ü → u); ñ is a letter of its own. */
function baseLetter(char: string | undefined): string | undefined {
  if (!char) return undefined;
  const lower = char.toLowerCase();
  return lower === 'ñ' ? lower : lower.normalize('NFD').replace(/\p{M}/gu, '');
}

const stem = (word: Word) => word.stem ?? word.text;

export const spanishPack: LanguagePack = {
  code: 'es',
  dir: 'ltr',
  speechLang: 'es',
  words: loadWords(words as StoredWord[]),
  letters,
  syllables,
  graphemes,
  sightWords,
  extraKeys: ['á', 'é', 'í', 'ó', 'ú', 'ü'],
  phrases: {
    find: '¿Dónde está… {x}?',
    findLetter: 'Busca la letra… {x}',
    findSound: 'Busca el sonido… {x}',
    findWord: 'Busca la palabra… {x}',
    write: 'Escribe la palabra… {x}',
    completeDialogue: 'Elige la palabra que falta',
    meaning: '¿Qué significa… {x}?',
    whichWord: '¿Qué palabra va con la imagen?',
    firstLetter: '¿Con qué letra empieza… {x}?',
    spell: 'Forma la palabra… {x}',
    dictation: 'Escucha y elige la palabra… {x}',
    memory: '¡Encuentra las parejas!',
    discover: 'Esta es la letra… {x}',
    discoverSound: 'Este es el sonido… {x}',
    whichPicture: '¿Qué imagen va con la frase?',
    orderWords: 'Ordena las palabras',
    listenStory: 'Escucha el cuento',
    readStory: 'Lee el cuento',
    thisIs: 'Mira… {x}',
    praise: ['¡Muy bien!', '¡Genial!', '¡Bravo!', '¡Eres un campeón!'],
    retry: '¡Inténtalo otra vez!',
    lessonDone: '¡Bravo! ¡Eres una estrella!',
    timeUp: 'Se acabó el juego por hoy. ¡Hasta mañana!',
    hello: '¡Hola, {x}!',
    chooseLesson: 'Elige una lección',
    locked: 'Termina primero la lección anterior'
  },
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
