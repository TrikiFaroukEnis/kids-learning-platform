import type { VNode } from 'preact';
import type { Item } from '../content';
import { useRounds, type Round } from './useRounds';
import type { GameContext, GameResult } from './speech';

export interface BoardRound extends Round {
  stimulus: (replay: () => void, solved: boolean) => VNode;
}

export const replayButton = (replay: () => void) => (
  <button type="button" class="replay" onClick={replay} aria-label="🔊"><span aria-hidden="true">🔊</span></button>
);

/** Multiple-choice screen: the question above, one button per option (see `useRounds` for the behaviour). */
export function ChoiceBoard({ context, rounds, className, optionsClass, renderOption, optionLabel, onDone }: {
  context: GameContext;
  rounds: BoardRound[];
  className: string;
  optionsClass: string;
  renderOption(option: Item): VNode;
  optionLabel?(option: Item): string | undefined;
  onDone(result: GameResult): void;
}) {
  const { index, round, solved, choose, stateOf, replay } = useRounds(context, rounds, onDone);
  if (!round) return null;

  return (
    <div class={`game ${className}`}>
      {round.stimulus(replay, solved)}
      <div class={`options options-${round.options.length} ${optionsClass}`} dir={context.pack.dir}>
        {round.options.map(option => {
          const state = stateOf(option);
          return (
            <button key={`${index}-${option.key}`} type="button" class={`option ${state}`} onClick={() => void choose(option)}
              disabled={state === 'wrong'} aria-label={optionLabel?.(option)}>
              {renderOption(option)}
            </button>
          );
        })}
      </div>
      <p class="round-count" aria-hidden="true">{index + 1} / {rounds.length}</p>
    </div>
  );
}
