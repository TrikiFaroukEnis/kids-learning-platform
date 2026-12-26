import type { VNode } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { playEffect } from '../core/audio/effects';
import type { Segment } from '../core/audio/audio-service';
import { praise, roundStart, type GameContext, type GameResult } from './speech';

const HINT_AFTER = 2;

export interface SequenceRound {
  /** Units to place in order (letters of a word, words of a sentence). */
  units: string[];
  tiles: { id: string; unit: string }[];
  prompt: Segment[];
  confirm: Segment[];
  recordKey?: string;
  stimulus: VNode;
}

interface SequenceState {
  index: number;
  placed: string[];
  slotMisses: number;
}

/**
 * Shared engine of the "tap the tiles in order" games: a wrong tile shakes and goes back,
 * the expected tile is highlighted after two misses on the same slot.
 */
export function SequenceBoard({ context, rounds, className, joiner, onDone }: {
  context: GameContext; rounds: SequenceRound[]; className: string; joiner: string; onDone(result: GameResult): void;
}) {
  // One state object so a new round never renders with the tiles of the previous one.
  const [{ index, placed, slotMisses }, setState] = useState<SequenceState>({ index: 0, placed: [], slotMisses: 0 });
  const [shaking, setShaking] = useState<string | null>(null);
  const roundMistakes = useRef(0);
  const correctFirstTime = useRef(0);
  const alive = useRef(true);
  const round = rounds[index];

  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (!round) {
      onDone({ correct: 0, total: 0 });
      return;
    }
    roundMistakes.current = 0;
    void context.audio.say(round.prompt, roundStart(index));
  }, [index]);

  if (!round) return null;
  const position = placed.length;
  const expected = round.units[position];
  const complete = position === round.units.length;

  const tap = async (tile: { id: string; unit: string }) => {
    if (complete || placed.includes(tile.id)) return;
    if (tile.unit !== expected) {
      playEffect('error', context.volume);
      roundMistakes.current++;
      setState({ index, placed, slotMisses: slotMisses + 1 });
      setShaking(tile.id);
      setTimeout(() => alive.current && setShaking(null), 500);
      return;
    }
    playEffect('flip', context.volume);
    const next = [...placed, tile.id];
    setState({ index, placed: next, slotMisses: 0 });
    if (next.length < round.units.length) return;
    playEffect('success', context.volume);
    const firstTime = roundMistakes.current === 0;
    if (firstTime) correctFirstTime.current++;
    if (round.recordKey) context.record(round.recordKey, firstTime);
    await Promise.all([
      context.audio.say([...round.confirm, praise(context)]),
      new Promise(resolve => setTimeout(resolve, 1200))
    ]);
    if (!alive.current) return;
    if (index + 1 < rounds.length) setState({ index: index + 1, placed: [], slotMisses: 0 });
    else onDone({ correct: correctFirstTime.current, total: rounds.length });
  };

  const builtText = placed.map(id => round.tiles.find(tile => tile.id === id)!.unit).join(joiner);
  const hintTile = slotMisses >= HINT_AFTER ? round.tiles.find(tile => tile.unit === expected && !placed.includes(tile.id))?.id : undefined;
  return (
    <div class={`game ${className}`}>
      {round.stimulus}
      <p class={`spelled ${complete ? 'complete' : ''}`} lang={context.pack.code} dir={context.pack.dir}>
        {builtText || '\u00A0'}
      </p>
      <div class="slots" dir={context.pack.dir} aria-hidden="true">
        {round.units.map((unit, slot) => <span key={slot} class={`slot ${slot < position ? 'filled' : slot === position ? 'current' : ''}`}>{slot < position ? unit : ''}</span>)}
      </div>
      <div class="tiles" dir={context.pack.dir}>
        {round.tiles.map(tile => (
          <button key={tile.id} type="button" lang={context.pack.code}
            class={`tile ${joiner ? 'word-tile' : ''} ${placed.includes(tile.id) ? 'used' : ''} ${shaking === tile.id ? 'shake' : ''} ${hintTile === tile.id ? 'hint' : ''}`}
            disabled={placed.includes(tile.id)} onClick={() => void tap(tile)}>
            {tile.unit}
          </button>
        ))}
      </div>
    </div>
  );
}
