import { useMemo } from 'preact/hooks';
import { PACKS } from '../content';
import type { Activity } from '../content/types';
import { ChoiceBoard, replayButton, type BoardRound } from './ChoiceBoard';
import { wordText } from './ChoiceGame';
import { buildMeaningRounds } from './logic';
import { instruction, itemSegment, type GameContext, type GameResult } from './speech';

/** The word in the language learned (written and spoken), its translation to find in a language the child knows. */
export function MeaningGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'meaning' }>; onDone(result: GameResult): void;
}) {
  const help = PACKS[activity.help];
  const rounds = useMemo<BoardRound[]>(() => buildMeaningRounds(context.pack, help, activity, context.weak, context.rng).map(round => {
    const answer = round.options.find(option => option.key === round.answerKey)!;
    const translation = { text: answer.speech, lang: help.speechLang };
    return {
      options: round.options,
      answerKey: round.answerKey,
      recordKey: round.subject.key,
      prompt: instruction(context, 'meaning', round.subject),
      hint: [translation],
      confirm: [itemSegment(context, round.subject), translation],
      stimulus: replay => (
        <div class="stimulus">
          <span class="word big" lang={context.pack.code} dir={context.pack.dir}>{wordText(context, round.subject)}</span>
          {replayButton(replay)}
        </div>
      )
    };
  }), [activity]);
  return (
    <ChoiceBoard context={context} rounds={rounds} className="meaning-game" optionsClass="options-phrase"
      renderOption={option => {
        const word = help.words.find(candidate => candidate.id === option.id);
        return <span class="word" lang={help.code} dir={help.dir}>{word ? help.displayText(word, true) : option.text}</span>;
      }}
      onDone={onDone} />
  );
}
