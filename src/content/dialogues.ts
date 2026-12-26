import data from './dialogues.json';
import { displaySentence } from './stories';
import type { LangCode } from './types';

export interface DialogueText {
  /** Lines said in turn by the two speakers; exactly one line contains the blank `___`. */
  lines: string[];
  answer: string;
  distractors: string[];
}

export interface Dialogue {
  id: string;
  /** Emoji of the two speakers, alternating line by line. */
  speakers: [string, string];
  text: Record<LangCode, DialogueText>;
}

export const BLANK = '___';

export const DIALOGUES = data as Dialogue[];

export function dialogueById(id: string): Dialogue {
  const dialogue = DIALOGUES.find(candidate => candidate.id === id);
  if (!dialogue) throw new Error(`Unknown dialogue ${id}`);
  return dialogue;
}

export const blankLine = (text: DialogueText) => text.lines.findIndex(line => line.includes(BLANK));

/** Line as shown: Arabic marks follow the parent's setting, the blank stays a gap or shows `fill`. */
export function dialogueLine(lang: LangCode, line: string, showMarks: boolean, fill?: string): string {
  return displaySentence(lang, fill === undefined ? line : line.replace(BLANK, fill), showMarks);
}

/** Spoken line: the blank becomes a short pause. */
export const spokenLine = (line: string, fill?: string) => line.replace(BLANK, fill ?? '…');
