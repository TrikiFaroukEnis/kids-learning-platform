import { useMemo } from 'preact/hooks';
import type { Activity } from '../content/types';
import { Picture } from '../ui/Picture';
import { replayButton } from './ChoiceBoard';
import { buildSpellRounds } from './logic';
import { SequenceBoard, type SequenceRound } from './SequenceBoard';
import { instruction, itemSegment, type GameContext, type GameResult } from './speech';

/** Spell the word of the picture, letter by letter. */
export function SpellGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'spell' }>; onDone(result: GameResult): void;
}) {
  const rounds = useMemo<SequenceRound[]>(() => buildSpellRounds(context.pack, activity, context.weak, context.rng).map(round => ({
    units: round.letters,
    tiles: round.tiles.map(tile => ({ id: tile.id, unit: tile.letter })),
    prompt: instruction(context, 'spell', round.word),
    confirm: [itemSegment(context, round.word)],
    recordKey: round.word.key,
    stimulus: (
      <div class="stimulus">
        {round.word.picture && <Picture picture={round.word.picture} size="xl" />}
        {replayButton(() => void context.audio.say(itemSegment(context, round.word)))}
      </div>
    )
  })), [activity]);
  return <SequenceBoard context={context} rounds={rounds} className="spell-game" joiner="" onDone={onDone} />;
}
