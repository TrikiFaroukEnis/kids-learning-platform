import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { exampleOf } from '../content';
import type { Activity } from '../content/types';
import { playEffect } from '../core/audio/effects';
import { Picture } from '../ui/Picture';
import { letterLabel } from './ChoiceGame';
import { buildMemoryDeck, type MemoryCard } from './logic';
import { instruction, itemSegment, praise, roundStart, type GameContext, type GameResult } from './speech';

export function MemoryGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'memory' }>; onDone(result: GameResult): void;
}) {
  const deck = useMemo(() => buildMemoryDeck(context.pack, activity, context.weak, context.rng), [activity]);
  const pairs = deck.length / 2;
  const [open, setOpen] = useState<string[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const misses = useRef(0);
  const busy = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    void context.audio.say(instruction(context, 'memory'), roundStart(0));
    return () => { alive.current = false; };
  }, []);

  const speakCard = (card: MemoryCard) => {
    const example = exampleOf(context.pack, card.item);
    if (example && card.face === 'picture') {
      void context.audio.say({ text: example.text, lang: context.pack.speechLang });
    } else {
      void context.audio.say(itemSegment(context, card.item));
    }
  };

  const flip = (card: MemoryCard) => {
    if (busy.current || open.includes(card.id) || found.includes(card.pairId)) return;
    playEffect('flip', context.volume);
    speakCard(card);
    const next = [...open, card.id];
    setOpen(next);
    if (next.length < 2) return;
    const [first, second] = next.map(id => deck.find(candidate => candidate.id === id)!);
    busy.current = true;
    if (first.pairId === second.pairId) {
      const done = [...found, first.pairId];
      setTimeout(() => {
        if (!alive.current) return;
        playEffect('success', context.volume);
        setFound(done);
        setOpen([]);
        busy.current = false;
        if (done.length === pairs) {
          void context.audio.say(praise(context)).then(() => {
            if (alive.current) onDone({ correct: Math.max(0, pairs - Math.floor(misses.current / 2)), total: pairs });
          });
        }
      }, 700);
    } else {
      misses.current++;
      setTimeout(() => {
        if (!alive.current) return;
        setOpen([]);
        busy.current = false;
      }, 1300);
    }
  };

  const columns = deck.length <= 6 ? 3 : 4;
  return (
    <div class="game memory-game">
      <div class={`memory-grid columns-${columns}`} dir={context.pack.dir}>
        {deck.map(card => {
          const visible = open.includes(card.id) || found.includes(card.pairId);
          return (
            <button key={card.id} type="button" class={`memory-card ${visible ? 'visible' : ''} ${found.includes(card.pairId) ? 'found' : ''}`}
              onClick={() => flip(card)} aria-pressed={visible}>
              {visible ? (
                card.face === 'letter' ? <span class="glyph" lang={context.pack.code}>{letterLabel(context, card.item)}</span>
                  : card.face === 'text' ? <span class="word" lang={context.pack.code}>{context.pack.displayText(context.pack.words.find(word => word.id === card.item.id)!, context.showMarks)}</span>
                    : card.item.picture && <Picture picture={card.item.picture} size="lg" />
              ) : <span class="card-back" aria-hidden="true">?</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
