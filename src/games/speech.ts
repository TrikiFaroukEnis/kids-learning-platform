import { audioKey, type Item } from '../content';
import { PACKS } from '../content';
import type { AgeBand, LanguagePack, Phrases, SpeechLang } from '../content/types';
import type { AudioService, Segment } from '../core/audio/audio-service';
import type { InstructionLang } from '../core/data';
import type { Rng } from './logic';

export interface GameContext {
  pack: LanguagePack;
  band: AgeBand;
  showMarks: boolean;
  phrases: Phrases;
  phraseLang: SpeechLang;
  audio: AudioService;
  volume: number;
  rng: Rng;
  weak: ReadonlySet<string>;
  /** Records whether an item was answered right the first time (spaced review). */
  record(itemKey: string, correctFirstTime: boolean): void;
}

export interface GameResult {
  correct: number;
  total: number;
}

export function instructionLanguage(pack: LanguagePack, instructions: InstructionLang): { phrases: Phrases; phraseLang: SpeechLang } {
  const source = instructions === 'target' ? pack : PACKS[instructions];
  return { phrases: source.phrases, phraseLang: source.speechLang };
}

export const itemSegment = (context: GameContext, item: Item, text = item.speech): Segment =>
  ({ text, lang: context.pack.speechLang, key: audioKey(context.pack, item) });

const isPunctuation = (text: string) => text.replace(/[\s.…?!؟,،:;]/g, '') === '';

/** Spoken instruction: the phrase in the instruction language around the item in the target language. */
export function instruction(context: GameContext, template: keyof Omit<Phrases, 'praise'>, item?: Item): Segment[] {
  const [before, after = ''] = context.phrases[template].split('{x}');
  const segments: Segment[] = [];
  if (!isPunctuation(before)) segments.push({ text: before.trim(), lang: context.phraseLang });
  if (item) segments.push(itemSegment(context, item, isPunctuation(after) ? `${item.speech}${after.trim()}` : item.speech));
  if (!isPunctuation(after)) segments.push({ text: after.trim(), lang: context.phraseLang });
  return segments;
}

export function praise(context: GameContext): Segment {
  const options = context.phrases.praise;
  return { text: options[Math.floor(context.rng() * options.length)], lang: context.phraseLang };
}

/** Short pause before a round's instruction so the child sees the new screen first (longer when arriving on a game). */
export const roundStart = (round: number) => ({ delay: round === 0 ? 700 : 300 });
