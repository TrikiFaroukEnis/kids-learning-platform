import { idsOf as allIds, itemOf, type Item } from '../content';
import { stripMarks } from '../content/ar/pack';
import { dialogueById, type Dialogue, type DialogueText } from '../content/dialogues';
import { displaySentence, parseQuestionRef, sentenceTokens, type Story } from '../content/stories';
import { hasPicture, type Activity, type ItemKind, type LangCode, type LanguagePack, type Word } from '../content/types';

export type Rng = () => number;

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(rng() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

/** Round targets: items to review first, then the others; each item is asked at most once per game. */
export function pickTargets(pool: readonly string[], rounds: number, isWeak: (id: string) => boolean, rng: Rng): string[] {
  const unique = [...new Set(pool)];
  return [...shuffle(unique.filter(isWeak), rng), ...shuffle(unique.filter(id => !isWeak(id)), rng)].slice(0, rounds);
}

const pictureKey = (item: Item) => item.picture?.emoji ?? item.picture?.color ?? String(item.picture?.count ?? looks(item.text));

/** What a child sees: Arabic homographs differ only by their short vowels, which 11–12 year olds don't see. */
const looks = (text: string) => stripMarks(text).toLowerCase();

/** Distractors that never look or read like the answer; `rank` orders preferred candidates first. */
export function pickDistractors(
  target: Item, candidates: readonly Item[], count: number, rng: Rng, rank: (item: Item) => number = () => 0
): Item[] {
  const used = new Set([pictureKey(target), looks(target.text)]);
  const result: Item[] = [];
  const ordered = shuffle(candidates, rng).map(item => ({ item, rank: rank(item) }))
    .sort((left, right) => left.rank - right.rank).map(({ item }) => item);
  for (const candidate of ordered) {
    if (result.length >= count) break;
    if (candidate.key === target.key || used.has(looks(candidate.text)) || used.has(pictureKey(candidate))) continue;
    used.add(looks(candidate.text));
    used.add(pictureKey(candidate));
    result.push(candidate);
  }
  return result;
}

export interface ChoiceRound {
  /** What is asked (word, letter or syllable). */
  subject: Item;
  options: Item[];
  /** Key of the right option; also the progress key recorded for the round. */
  answerKey: string;
}

type ChoiceActivity = Extract<Activity, { type: 'listen-tap' | 'picture-word' | 'dictation' | 'first-letter' }>;

export function buildChoiceRounds(pack: LanguagePack, activity: ChoiceActivity, weak: ReadonlySet<string>, rng: Rng): ChoiceRound[] {
  const kind: ItemKind = activity.type === 'listen-tap' ? activity.kind : 'word';
  const targets = pickTargets(activity.pool, activity.rounds, id => weak.has(`${kind}:${id}`), rng);
  const items = new Map<string, Item>();
  const item = (id: string) => items.get(id) ?? items.set(id, itemOf(pack, kind, id)).get(id)!;
  const words = new Map(pack.words.map(word => [word.id, word]));
  // Distractors come from the whole theme, not only from the lesson: more words seen, fewer repeats.
  // Pictured words only meet pictured words (options show pictures), the others only text words.
  const themes = new Map<string, Item[]>();
  const candidatesFor = (subject: Item): Item[] => {
    if (kind !== 'word') return allIds(pack, kind).map(item);
    const category = words.get(subject.id)?.category;
    const key = `${category}:${Boolean(subject.picture)}`;
    if (!themes.has(key)) {
      const similar = (word: Word) => hasPicture(word) === Boolean(subject.picture);
      const theme = pack.words.filter(word => word.category === category && similar(word));
      const list = theme.length >= activity.choices * 2 ? theme : pack.words.filter(similar);
      themes.set(key, [...new Set([...activity.pool, ...list.map(word => word.id)])].map(item));
    }
    return themes.get(key)!;
  };

  return targets.map(id => {
    const subject = item(id);
    if (activity.type === 'first-letter') {
      const letterId = pack.firstLetterOf(pack.words.find(word => word.id === id)!)!;
      const answer = itemOf(pack, 'letter', letterId);
      const lessonLetters = new Set(activity.pool.map(wordId => pack.firstLetterOf(pack.words.find(word => word.id === wordId)!)));
      const letters = pack.letters.map(letter => itemOf(pack, 'letter', letter.id));
      const distractors = pickDistractors(answer, letters, activity.choices - 1, rng, item => lessonLetters.has(item.id) ? 0 : 1);
      return { subject, options: shuffle([answer, ...distractors], rng), answerKey: answer.key };
    }
    const rank = (candidate: Item) => {
      if (activity.type === 'listen-tap' && activity.kind === 'syllable') {
        const sameLetter = pack.syllables.find(syllable => syllable.id === candidate.id)?.letterId
          === pack.syllables.find(syllable => syllable.id === id)?.letterId;
        return sameLetter ? 0 : 1;
      }
      if (activity.type === 'dictation') {
        // Words that look alike: the child must really read.
        const sameStart = [...looks(candidate.text)][0] === [...looks(subject.text)][0];
        return (sameStart ? 0 : 2) + Math.abs(candidate.text.length - subject.text.length) / 10;
      }
      return 0;
    };
    const distractors = pickDistractors(subject, candidatesFor(subject), activity.choices - 1, rng, rank);
    return { subject, options: shuffle([subject, ...distractors], rng), answerKey: subject.key };
  });
}

export interface MeaningRound {
  /** Word of the language being learned. */
  subject: Item;
  /** Translations in the help language. */
  options: Item[];
  answerKey: string;
}

/** "What does this word mean?": the word in the language learned, its translation among words of the same theme. */
export function buildMeaningRounds(pack: LanguagePack, help: LanguagePack, activity: Extract<Activity, { type: 'meaning' }>, weak: ReadonlySet<string>, rng: Rng): MeaningRound[] {
  const words = new Map(pack.words.map(word => [word.id, word]));
  const helpIds = new Set(help.words.map(word => word.id));
  const plain = (word: Word): Item => ({ ...itemOf(help, 'word', word.id), picture: undefined });
  const themes = new Map<string | undefined, Item[]>();
  const themeOf = (category: string | undefined) => themes.get(category)
    ?? themes.set(category, help.words.filter(word => word.category === category).map(plain)).get(category)!;
  return pickTargets(activity.pool.filter(id => helpIds.has(id)), activity.rounds, id => weak.has(`word:${id}`), rng).map(id => {
    const answer = itemOf(help, 'word', id);
    const theme = themeOf(words.get(id)?.category);
    const others = theme.length > activity.choices ? theme : help.words.map(plain);
    const distractors = pickDistractors({ ...answer, picture: undefined }, others, activity.choices - 1, rng);
    return { subject: itemOf(pack, 'word', id), options: shuffle([answer, ...distractors], rng), answerKey: answer.key };
  });
}

export interface MemoryCard {
  id: string;
  pairId: string;
  face: 'picture' | 'text' | 'letter';
  item: Item;
}

export function buildMemoryDeck(pack: LanguagePack, activity: Extract<Activity, { type: 'memory' }>, weak: ReadonlySet<string>, rng: Rng): MemoryCard[] {
  const kind: ItemKind = activity.kind === 'letter-picture' ? 'letter' : activity.kind === 'sound-picture' ? 'grapheme' : 'word';
  const chosen = pickTargets(activity.pool, Math.min(activity.pairs, activity.pool.length), id => weak.has(`${kind}:${id}`), rng);
  const cards = [...new Set(chosen)].flatMap(id => {
    const item = itemOf(pack, kind, id);
    const symbol = activity.kind === 'letter-picture' || activity.kind === 'sound-picture';
    const first: MemoryCard['face'] = symbol ? 'letter' : 'picture';
    const second: MemoryCard['face'] = activity.kind === 'picture-picture' ? 'picture' : activity.kind === 'picture-word' ? 'text' : 'picture';
    return [
      { id: `${id}-a`, pairId: id, face: first, item },
      { id: `${id}-b`, pairId: id, face: second, item }
    ];
  });
  return shuffle(cards, rng);
}

export interface SpellRound {
  word: Item;
  letters: string[];
  tiles: { id: string; letter: string }[];
}

export function buildSpellRounds(pack: LanguagePack, activity: Extract<Activity, { type: 'spell' }>, weak: ReadonlySet<string>, rng: Rng): SpellRound[] {
  const alphabet = pack.letters.map(letter => letter.char);
  return pickTargets(activity.pool, activity.rounds, id => weak.has(`word:${id}`), rng).map((id, round) => {
    const word = itemOf(pack, 'word', id);
    const letters = pack.spellingOf(pack.words.find(candidate => candidate.id === id)!);
    const extras = shuffle(alphabet.filter(letter => !letters.includes(letter)), rng).slice(0, activity.extraTiles);
    const tiles = shuffle([...letters, ...extras], rng).map((letter, index) => ({ id: `${round}-${index}`, letter }));
    return { word, letters, tiles };
  });
}

export interface TypingRound {
  word: Item;
  /** What the child must type (Arabic without short vowels, French without the article). */
  answer: string;
}

export function buildTypingRounds(pack: LanguagePack, activity: Extract<Activity, { type: 'free-dictation' }>, weak: ReadonlySet<string>, rng: Rng): TypingRound[] {
  return pickTargets(activity.pool, activity.rounds, id => weak.has(`word:${id}`), rng).map(id => ({
    word: itemOf(pack, 'word', id),
    answer: pack.spellingOf(pack.words.find(word => word.id === id)!).join('')
  }));
}

/** Keys of the on-screen keyboard: the alphabet, then accents or hamza forms. */
export const keyboardOf = (pack: LanguagePack) => [...new Set([...pack.letters.map(letter => letter.char), ...pack.extraKeys])];

export const sameTyping = (typed: string, answer: string) =>
  typed.normalize('NFC').trim().toLowerCase() === answer.normalize('NFC').trim().toLowerCase();

export interface DialogueRound {
  dialogue: Dialogue;
  text: DialogueText;
  options: Item[];
  answerKey: string;
}

export function buildDialogueRounds(lang: LangCode, ids: readonly string[], rng: Rng): DialogueRound[] {
  return ids.map(id => {
    const dialogue = dialogueById(id);
    const text = dialogue.text[lang];
    const options: Item[] = [text.answer, ...text.distractors].map((value, index) => ({
      key: `phrase:${id}-${index}`, kind: 'phrase', id: `${id}-${index}`, text: value, speech: value
    }));
    return { dialogue, text, options: shuffle(options, rng), answerKey: options[0].key };
  });
}

export interface StoryQuestionRound {
  story: Story;
  /** Question index in the story. */
  index: number;
  answer: Item;
  options: Item[];
}

/** Picture questions of story references (`story#question`), options shuffled. */
export function buildQuestionRounds(pack: LanguagePack, refs: readonly string[], rng: Rng): StoryQuestionRound[] {
  return refs.map(ref => {
    const { story, index, question } = parseQuestionRef(ref);
    const answer = itemOf(pack, 'word', question.answer);
    const options = shuffle([answer, ...question.distractors.map(id => itemOf(pack, 'word', id))], rng);
    return { story, index, answer, options };
  });
}

export interface WordOrderRound {
  sentence: number;
  words: string[];
  tiles: { id: string; unit: string }[];
}

/** Sentences cut into word tiles, never presented already in order. */
export function buildWordOrderRounds(lang: LangCode, story: Story, sentences: readonly number[], showMarks: boolean, rng: Rng): WordOrderRound[] {
  return sentences.map((sentence, round) => {
    const words = sentenceTokens(displaySentence(lang, story.text[lang].sentences[sentence], showMarks));
    let order = shuffle(words.map((_, index) => index), rng);
    for (let attempt = 0; attempt < 5 && order.every((value, index) => words[value] === words[index]); attempt++) order = shuffle(order, rng);
    return { sentence, words, tiles: order.map(index => ({ id: `${round}-${index}`, unit: words[index] })) };
  });
}
