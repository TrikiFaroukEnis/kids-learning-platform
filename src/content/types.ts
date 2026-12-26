export type LangCode = 'ar' | 'en' | 'fr' | 'es';
export type UiLang = 'fr' | 'ar' | 'en';
export type SpeechLang = 'ar' | 'en' | 'fr' | 'es';
export type AgeBand = '4-5' | '6-7' | '8-10' | '11-12';
export type Track = 'reading' | 'oral';
/** A text in each language (world titles are shown in the language being learned). */
export type Localized = Record<LangCode, string>;

export const AGE_BANDS: readonly AgeBand[] = ['4-5', '6-7', '8-10', '11-12'];

export type Category =
  | 'animal' | 'body' | 'clothing' | 'color' | 'family' | 'food' | 'home' | 'nature' | 'number' | 'school' | 'toy'
  | 'transport' | 'action' | 'quality' | 'daily' | 'time' | 'place' | 'misc';

/** Part of speech: noun, verb, adjective, number. */
export type PartOfSpeech = 'n' | 'v' | 'adj' | 'num';

/** A picture is an emoji (rendered with OpenMoji), a colour swatch or a number of dots. */
export interface Picture {
  emoji?: string;
  color?: string;
  count?: number;
}

/** A word may have no picture: it is then only used in reading games (dictation, spelling, meaning). */
export interface Word extends Picture {
  /** Concept id shared by every language (English name), see tools/lexicon/concepts.json. */
  id: string;
  category: Category;
  pos: PartOfSpeech;
  /** Text shown to the child (vocalized for Arabic). */
  text: string;
  /** Text without short vowels (Arabic only). */
  plain?: string;
  /** Noun without its article (French, Spanish), used for spelling and the first letter. */
  stem?: string;
  speech: string;
  level: 1 | 2 | 3;
}

export const hasPicture = (picture: Picture) => Boolean(picture.emoji || picture.color || picture.count);

/** Word as stored in words.json: `speech` is omitted when it equals the text. */
export type StoredWord = Omit<Word, 'speech'> & { speech?: string };

export const loadWords = (stored: readonly StoredWord[]): Word[] => stored.map(word => ({ ...word, speech: word.speech ?? word.text }));

export interface Letter {
  id: string;
  char: string;
  name: string;
  speech: string;
  joins: boolean;
  example: { text: string; emoji: string };
}

export interface Syllable {
  id: string;
  letterId: string;
  text: string;
  speech: string;
  long: boolean;
}

/** A sound written with one or more letters (French `ou`, `an`/`en`…). */
export interface Grapheme {
  id: string;
  text: string;
  speech: string;
  example: { text: string; emoji: string };
}

/** A frequent word read at a glance, without a picture (English "the", French « les »…). */
export interface SightWord {
  id: string;
  text: string;
  speech: string;
}

export type ItemKind = 'word' | 'letter' | 'syllable' | 'grapheme' | 'sight';
export type GeoSet = 'continent' | 'country' | 'place';
export type GeoQuiz = 'flag' | 'capital' | 'country-of-capital' | 'continent' | 'fact';

export type Activity =
  | { type: 'discover'; kind: 'letter' | 'grapheme'; items: string[]; syllables: boolean }
  | { type: 'listen-tap'; kind: ItemKind; pool: string[]; rounds: number; choices: number; showText: boolean }
  | { type: 'memory'; kind: 'picture-picture' | 'picture-word' | 'letter-picture' | 'sound-picture'; pool: string[]; pairs: number }
  | { type: 'picture-word'; pool: string[]; rounds: number; choices: number }
  | { type: 'first-letter'; pool: string[]; rounds: number; choices: number }
  | { type: 'spell'; pool: string[]; rounds: number; extraTiles: number }
  | { type: 'dictation'; pool: string[]; rounds: number; choices: number }
  /** Hear a word and type it on the on-screen keyboard (11–12). */
  | { type: 'free-dictation'; pool: string[]; rounds: number }
  /** Read (or listen to) a story page by page, then answer with pictures. */
  | { type: 'story'; story: string; listen: boolean }
  /** Read a sentence, choose its picture; `refs` = story question references. */
  | { type: 'sentence-picture'; refs: string[]; listen: boolean }
  /** Rebuild sentences of a story word by word. */
  | { type: 'word-order'; story: string; sentences: number[] }
  /** Short everyday dialogues with a missing word to choose. */
  | { type: 'dialogue'; dialogues: string[] }
  /** See and hear a word, choose its translation in a language the child knows (`help`). */
  | { type: 'meaning'; pool: string[]; rounds: number; choices: number; help: LangCode }
  /** Geography: discover items on a map (ids = continent ids, country codes or Tunisian places). */
  | { type: 'geo-explore'; set: GeoSet; ids: string[] }
  /** Geography: find each item on the map among a few pins. */
  | { type: 'geo-map'; set: GeoSet; ids: string[]; choices: number }
  /** Geography: multiple-choice question about each item. */
  | { type: 'geo-quiz'; quiz: GeoQuiz; ids: string[]; choices: number };

export interface Lesson {
  id: string;
  /** Emoji or letters shown on the map. */
  badge: string;
  badgeIsText: boolean;
  activities: Activity[];
}

/** Card tones of the BrightNest theme (pastel tint + border), defined in src/styles/tokens.css. */
export type Tone = 'green' | 'mint' | 'blue' | 'sky' | 'gold' | 'sand' | 'terracotta' | 'lilac';

export interface World {
  id: string;
  title: Localized;
  icon: string;
  tone: Tone;
  lessons: Lesson[];
}

/** Short spoken phrases in one language; `{x}` is replaced by the target item. */
export interface Phrases {
  find: string;
  findLetter: string;
  findSound: string;
  /** Sight words: "Find the word {x}". */
  findWord: string;
  /** Dictation with the keyboard: "Write {x}". */
  write: string;
  /** Dialogue with a missing word. */
  completeDialogue: string;
  /** Meaning game: "What does {x} mean?". */
  meaning: string;
  whichWord: string;
  firstLetter: string;
  spell: string;
  dictation: string;
  memory: string;
  discover: string;
  discoverSound: string;
  whichPicture: string;
  orderWords: string;
  listenStory: string;
  readStory: string;
  thisIs: string;
  praise: string[];
  retry: string;
  lessonDone: string;
  timeUp: string;
  hello: string;
  chooseLesson: string;
  locked: string;
}

export interface LanguagePack {
  code: LangCode;
  dir: 'rtl' | 'ltr';
  speechLang: SpeechLang;
  words: Word[];
  letters: Letter[];
  syllables: Syllable[];
  graphemes: Grapheme[];
  sightWords: SightWord[];
  /** Extra keys of the typing keyboard (accents, hamza forms…), besides the alphabet. */
  extraKeys: string[];
  phrases: Phrases;
  /** Letter id a word starts with, used by the "first letter" game. */
  firstLetterOf(word: Word): string | undefined;
  /** Letters used to build a word in the spelling game. */
  spellingOf(word: Word): string[];
  /** Text displayed for a word, depending on the age band. */
  displayText(word: Word, withMarks: boolean): string;
}
