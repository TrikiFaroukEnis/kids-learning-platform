import { stripMarks } from './ar/pack';
import data from './stories.json';
import type { LangCode, SpeechLang } from './types';

export interface StoryText {
  title: string;
  sentences: string[];
  questions: string[];
}

/** A comprehension question answered by tapping the picture of a word (`answer`, `distractors` = word ids). */
export interface StoryQuestion {
  answer: string;
  distractors: string[];
  /** Index of the sentence that contains the answer. */
  sentence: number;
}

export interface Story {
  id: string;
  theme: string;
  /** `micro` = one or two sentences, used for sentence ↔ picture rounds. */
  size: 'micro' | 'story';
  questions: StoryQuestion[];
  text: Record<LangCode, StoryText>;
}

export const STORIES = data as Story[];

export function storyById(id: string): Story {
  const story = STORIES.find(candidate => candidate.id === id);
  if (!story) throw new Error(`Unknown story ${id}`);
  return story;
}

/** Reference to one question: `<story id>#<question index>`. */
export const questionRef = (storyId: string, index: number) => `${storyId}#${index}`;

export function parseQuestionRef(ref: string): { story: Story; index: number; question: StoryQuestion } {
  const [id, index] = ref.split('#');
  const story = storyById(id);
  const question = story.questions[Number(index)];
  if (!question) throw new Error(`Unknown question ${ref}`);
  return { story, index: Number(index), question };
}

/** Words of a sentence without punctuation, as tiles for the word-order game. */
export const sentenceTokens = (sentence: string) => sentence.replace(/[.!?؟،,:;«»"¿¡]/g, ' ').split(/\s+/).filter(Boolean);

/** Arabic text loses its short vowels when the parent hides them (11–12 years by default). */
export const displaySentence = (lang: LangCode, text: string, showMarks: boolean) =>
  lang === 'ar' && !showMarks ? stripMarks(text) : text;

/** Spoken sentence; the key lets an audio file replace the browser voice (`ar:sentence:sami-ball-0`). */
export const sentenceSegment = (lang: LangCode, speechLang: SpeechLang, story: Story, index: number) =>
  ({ text: story.text[lang].sentences[index], lang: speechLang, key: `${lang}:sentence:${story.id}-${index}`, caption: false });
