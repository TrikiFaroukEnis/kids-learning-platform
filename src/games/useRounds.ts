import { useEffect, useRef, useState } from 'preact/hooks';
import type { Item } from '../content';
import { playEffect } from '../core/audio/effects';
import type { Segment } from '../core/audio/audio-service';
import { praise, roundStart, type GameContext, type GameResult } from './speech';

const HINT_AFTER = 2;

export interface Round {
  options: Item[];
  answerKey: string;
  /** Spoken when the round starts and when the child asks to hear it again. */
  prompt: Segment[];
  /** Spoken after two misses, while the right answer is highlighted. */
  hint: Segment[];
  /** Spoken before the praise when the right answer is found. */
  confirm?: Segment[];
  /** Spoken when a wrong option is tapped (e.g. the name of what was tapped). */
  wrongFeedback?: (option: Item) => Segment[];
  /** Spaced-review key recorded with the first-try result; nothing is recorded without it. */
  recordKey?: string;
}

export type OptionState = 'right' | 'wrong' | 'hint' | '';

/**
 * Shared engine of every "choose the answer" game: no timer, gentle feedback on a miss,
 * the answer highlighted after two misses, praise, then the next round.
 */
export function useRounds<R extends Round>(context: GameContext, rounds: R[], onDone: (result: GameResult) => void) {
  // One state object so a new round never renders with the answers of the previous one.
  const [{ index, wrong, solved }, setState] = useState<{ index: number; wrong: string[]; solved: boolean }>({ index: 0, wrong: [], solved: false });
  const correctFirstTime = useRef(0);
  const alive = useRef(true);
  const round = rounds[index];

  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (!round) {
      onDone({ correct: 0, total: 0 });
      return;
    }
    void context.audio.say(round.prompt, roundStart(index));
  }, [index]);

  const choose = async (option: Item) => {
    if (!round || solved || wrong.includes(option.key)) return;
    if (option.key === round.answerKey) {
      setState({ index, wrong, solved: true });
      playEffect('success', context.volume);
      const firstTime = wrong.length === 0;
      if (firstTime) correctFirstTime.current++;
      if (round.recordKey) context.record(round.recordKey, firstTime);
      await Promise.all([
        context.audio.say([...(round.confirm ?? []), praise(context)]),
        new Promise(resolve => setTimeout(resolve, 900))
      ]);
      if (!alive.current) return;
      if (index + 1 < rounds.length) setState({ index: index + 1, wrong: [], solved: false });
      else onDone({ correct: correctFirstTime.current, total: rounds.length });
      return;
    }
    playEffect('error', context.volume);
    const missed = [...wrong, option.key];
    setState({ index, wrong: missed, solved: false });
    const feedback = round.wrongFeedback?.(option) ?? [];
    void context.audio.say(missed.length >= HINT_AFTER
      ? [...feedback, ...round.hint]
      : [...feedback, { text: context.phrases.retry, lang: context.phraseLang }]);
  };

  const stateOf = (option: Item): OptionState => {
    if (!round) return '';
    if (solved && option.key === round.answerKey) return 'right';
    if (wrong.includes(option.key)) return 'wrong';
    return wrong.length >= HINT_AFTER && option.key === round.answerKey ? 'hint' : '';
  };

  return {
    index, round, solved, choose, stateOf,
    replay: () => round && void context.audio.say(round.prompt)
  };
}
