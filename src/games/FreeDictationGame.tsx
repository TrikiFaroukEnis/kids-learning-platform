import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Activity } from '../content/types';
import { playEffect } from '../core/audio/effects';
import { Picture } from '../ui/Picture';
import { replayButton } from './ChoiceBoard';
import { buildTypingRounds, keyboardOf, sameTyping } from './logic';
import { instruction, itemSegment, praise, roundStart, type GameContext, type GameResult } from './speech';

const HINT_AFTER = 2;

interface TypingState {
  index: number;
  typed: string;
  misses: number;
  solved: boolean;
}

/** Hear a word and type it with the on-screen (or physical) keyboard; the answer is shown after two misses. */
export function FreeDictationGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'free-dictation' }>; onDone(result: GameResult): void;
}) {
  const rounds = useMemo(() => buildTypingRounds(context.pack, activity, context.weak, context.rng), [activity]);
  const keys = useMemo(() => keyboardOf(context.pack), [context.pack]);
  const [{ index, typed, misses, solved }, setState] = useState<TypingState>({ index: 0, typed: '', misses: 0, solved: false });
  const [shake, setShake] = useState(false);
  const correctFirstTime = useRef(0);
  const alive = useRef(true);
  const round = rounds[index];
  // The word to write is never captioned when there is no voice: the picture tells which word it is.
  const ask = (options = {}) => context.audio.say(
    instruction(context, 'write', round.word).map(segment => segment.key ? { ...segment, caption: false } : segment), options);

  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (!round) {
      onDone({ correct: 0, total: 0 });
      return;
    }
    void ask(roundStart(index));
  }, [index]);

  const type = (key: string) => {
    if (solved || [...typed].length >= [...round.answer].length + 3) return;
    setState({ index, typed: typed + key, misses, solved });
  };
  const erase = () => !solved && setState({ index, typed: [...typed].slice(0, -1).join(''), misses, solved });

  const submit = async () => {
    if (solved || !typed) return;
    if (!sameTyping(typed, round.answer)) {
      playEffect('error', context.volume);
      setState({ index, typed, misses: misses + 1, solved });
      setShake(true);
      setTimeout(() => alive.current && setShake(false), 500);
      void context.audio.say(misses + 1 >= HINT_AFTER
        ? instruction(context, 'thisIs', round.word)
        : { text: context.phrases.retry, lang: context.phraseLang });
      return;
    }
    setState({ index, typed, misses, solved: true });
    playEffect('success', context.volume);
    const firstTime = misses === 0;
    if (firstTime) correctFirstTime.current++;
    context.record(round.word.key, firstTime);
    await Promise.all([
      context.audio.say([itemSegment(context, round.word), praise(context)]),
      new Promise(resolve => setTimeout(resolve, 1200))
    ]);
    if (!alive.current) return;
    if (index + 1 < rounds.length) setState({ index: index + 1, typed: '', misses: 0, solved: false });
    else onDone({ correct: correctFirstTime.current, total: rounds.length });
  };

  // Children who have a real keyboard can use it too.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Enter') void submit();
      else if (event.key === 'Backspace') erase();
      else if ([...event.key].length === 1 && keys.includes(event.key.toLowerCase())) type(event.key.toLowerCase());
      else return;
      event.preventDefault();
    };
    globalThis.addEventListener?.('keydown', onKey);
    return () => globalThis.removeEventListener?.('keydown', onKey);
  });

  if (!round) return null;
  const { code, dir } = context.pack;
  return (
    <div class="game free-dictation-game">
      <div class="stimulus">
        {round.word.picture && <Picture picture={round.word.picture} size="xl" />}
        {replayButton(() => void ask())}
      </div>
      <p class={`typed ${solved ? 'complete' : ''} ${shake ? 'shake' : ''}`} lang={code} dir={dir} aria-live="polite">{typed || '\u00A0'}</p>
      {misses >= HINT_AFTER && !solved && <p class="typing-hint" lang={code} dir={dir}>{round.answer}</p>}
      <div class="keyboard" lang={code} dir={dir}>
        {keys.map(key => <button key={key} type="button" class="key" onClick={() => type(key)} disabled={solved}>{key}</button>)}
      </div>
      <div class="keyboard-actions" dir={dir}>
        <button type="button" class="key key-action" onClick={erase} disabled={solved || !typed} aria-label="⌫">
          <span aria-hidden="true">{dir === 'rtl' ? '⌦' : '⌫'}</span>
        </button>
        <button type="button" class="key key-action key-ok" onClick={() => void submit()} disabled={solved || !typed} aria-label="✓">
          <span aria-hidden="true">✓</span>
        </button>
      </div>
      <p class="round-count" aria-hidden="true">{index + 1} / {rounds.length}</p>
    </div>
  );
}
