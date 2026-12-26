import { useEffect, useState } from 'preact/hooks';
import { exampleOf, itemOf } from '../content';
import type { Activity, Letter } from '../content/types';
import type { Segment } from '../core/audio/audio-service';
import { Emoji } from '../ui/Picture';
import { letterLabel } from './ChoiceGame';
import { instruction, itemSegment, roundStart, type GameContext, type GameResult } from './speech';

const ZWJ = '\u200D';

/** Isolated, initial, medial and final shapes, rendered by the font thanks to zero-width joiners. */
function letterForms(letter: Letter): string[] {
  return letter.joins
    ? [letter.char, `${letter.char}${ZWJ}`, `${ZWJ}${letter.char}${ZWJ}`, `${ZWJ}${letter.char}`]
    : [letter.char, `${ZWJ}${letter.char}`];
}

/** Model step: the child meets each letter or sound (name, syllables, shapes, an example word) at their own pace. */
export function DiscoverGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'discover' }>; onDone(result: GameResult): void;
}) {
  const [index, setIndex] = useState(0);
  const item = itemOf(context.pack, activity.kind, activity.items[index]);
  const example = exampleOf(context.pack, item)!;
  const letter = activity.kind === 'letter' ? context.pack.letters.find(candidate => candidate.id === item.id) : undefined;
  const syllables = activity.syllables && letter
    ? context.pack.syllables.filter(syllable => syllable.letterId === letter.id && !syllable.long) : [];
  const exampleSegment: Segment = { text: example.text, lang: context.pack.speechLang };

  const present = (options = {}) => context.audio.say([
    ...instruction(context, activity.kind === 'letter' ? 'discover' : 'discoverSound', item),
    ...syllables.map(syllable => itemSegment(context, itemOf(context.pack, 'syllable', syllable.id))),
    exampleSegment
  ], options);

  useEffect(() => { void present(roundStart(index)); }, [index]);

  const next = () => {
    if (index + 1 < activity.items.length) setIndex(index + 1);
    else onDone({ correct: 0, total: 0 });
  };

  return (
    <div class="game discover-game">
      <button type="button" class="letter-card" onClick={() => void context.audio.say(itemSegment(context, item))}>
        <span class={`glyph ${activity.kind === 'letter' ? 'huge' : 'large'}`} lang={context.pack.code}>{letterLabel(context, item)}</span>
      </button>
      {letter && context.pack.code === 'ar' && context.band !== '4-5' && (
        <div class="forms" lang="ar" dir="rtl" aria-hidden="true">
          {letterForms(letter).map(form => <span key={form} class="form">{form}</span>)}
        </div>
      )}
      {syllables.length > 0 && (
        <div class="syllables" dir={context.pack.dir}>
          {syllables.map(syllable => (
            <button key={syllable.id} type="button" class="syllable" lang={context.pack.code}
              onClick={() => void context.audio.say(itemSegment(context, itemOf(context.pack, 'syllable', syllable.id)))}>
              {syllable.text}
            </button>
          ))}
        </div>
      )}
      <button type="button" class="example" onClick={() => void context.audio.say(exampleSegment)}>
        <Emoji emoji={example.emoji} size="lg" />
        <span class="word" lang={context.pack.code}>{example.text}</span>
      </button>
      <button type="button" class="next-big" onClick={next} aria-label="▶">
        <span aria-hidden="true">{context.pack.dir === 'rtl' ? '◀' : '▶'}</span>
      </button>
      <p class="round-count" aria-hidden="true">{index + 1} / {activity.items.length}</p>
    </div>
  );
}
