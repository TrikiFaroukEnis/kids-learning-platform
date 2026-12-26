import { loadWords, type StoredWord, type LanguagePack, type Letter, type Syllable, type Word } from '../types';
import letters from './letters.json';
import sightWords from './sight-words.json';
import words from './words.json';

const FATHA = '\u064E';
const DAMMA = '\u064F';
const KASRA = '\u0650';
const MARKS = /[\u064B-\u0652\u0670]/g;
const ALIF_FORMS = new Set(['ا', 'أ', 'إ', 'آ']);

function syllablesOf(letter: Letter): Syllable[] {
  const base = (vowel: string) => letter.id === 'alif' ? (vowel === KASRA ? 'إ' : 'أ') : letter.char;
  const shortForms: [string, string][] = [['a', FATHA], ['u', DAMMA], ['i', KASRA]];
  const longForms: [string, string][] = letter.id === 'alif'
    ? [['aa', 'آ'], ['uu', `أ${DAMMA}و`], ['ii', `إ${KASRA}ي`]]
    : [['aa', `${letter.char}${FATHA}ا`], ['uu', `${letter.char}${DAMMA}و`], ['ii', `${letter.char}${KASRA}ي`]];
  return [
    ...shortForms.map(([vowel, mark]) => {
      const text = `${base(mark)}${mark}`;
      return { id: `${letter.id}-${vowel}`, letterId: letter.id, text, speech: text, long: false };
    }),
    ...longForms.map(([vowel, text]) => ({ id: `${letter.id}-${vowel}`, letterId: letter.id, text, speech: text, long: true }))
  ];
}

export const stripMarks = (text: string) => text.normalize('NFC').replace(MARKS, '');

export const arabicPack: LanguagePack = {
  code: 'ar',
  dir: 'rtl',
  speechLang: 'ar',
  words: loadWords(words as StoredWord[]),
  letters,
  syllables: letters.flatMap(syllablesOf),
  graphemes: [],
  sightWords,
  extraKeys: ['ء', 'أ', 'إ', 'آ', 'ؤ', 'ئ', 'ة', 'ى'],
  phrases: {
    find: 'أَيْنَ {x}؟',
    findLetter: 'أَيْنَ حَرْفُ {x}؟',
    findSound: 'أَيْنَ صَوْتُ {x}؟',
    findWord: 'أَيْنَ كَلِمَةُ {x}؟',
    write: 'اُكْتُبْ كَلِمَةَ {x}',
    completeDialogue: 'اِخْتَرِ الْكَلِمَةَ النَّاقِصَةَ',
    meaning: 'مَا مَعْنَى {x}؟',
    whichWord: 'مَا اسْمُ هٰذِهِ الصُّورَةِ؟',
    firstLetter: 'بِأَيِّ حَرْفٍ تَبْدَأُ كَلِمَةُ {x}؟',
    spell: 'رَتِّبِ الْحُرُوفَ: {x}',
    dictation: 'اِسْمَعْ وَاخْتَرِ الْكَلِمَةَ: {x}',
    memory: 'اِبْحَثْ عَنِ الصُّوَرِ الْمُتَشَابِهَةِ',
    discover: 'هٰذَا حَرْفُ {x}',
    discoverSound: 'هٰذَا صَوْتُ {x}',
    whichPicture: 'أَيُّ صُورَةٍ تُنَاسِبُ الْجُمْلَةَ؟',
    orderWords: 'رَتِّبِ الْكَلِمَاتِ',
    listenStory: 'اِسْتَمِعْ إِلَى الْقِصَّةِ',
    readStory: 'اِقْرَأِ الْقِصَّةَ',
    thisIs: 'اُنْظُرْ: {x}',
    praise: ['أَحْسَنْتَ!', 'مُمْتَازٌ!', 'رَائِعٌ!', 'أَنْتَ بَطَلٌ!'],
    retry: 'حَاوِلْ مَرَّةً أُخْرَى',
    lessonDone: 'أَحْسَنْتَ! أَنْتَ بَطَلٌ!',
    timeUp: 'اِنْتَهَى وَقْتُ اللَّعِبِ الْيَوْمَ. إِلَى اللِّقَاءِ غَدًا!',
    hello: 'مَرْحَبًا {x}!',
    chooseLesson: 'اِخْتَرْ دَرْسًا',
    locked: 'أَكْمِلِ الدَّرْسَ السَّابِقَ أَوَّلًا'
  },
  firstLetterOf(word: Word) {
    const first = [...stripMarks(word.text)][0];
    if (!first) return undefined;
    if (ALIF_FORMS.has(first)) return 'alif';
    return letters.find(letter => letter.char === first)?.id;
  },
  spellingOf(word: Word) {
    return [...stripMarks(word.text)];
  },
  displayText(word: Word, withMarks: boolean) {
    return withMarks ? word.text : (word.plain ?? stripMarks(word.text));
  }
};
