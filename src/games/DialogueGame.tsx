import { useMemo } from 'preact/hooks';
import { BLANK, dialogueLine, spokenLine } from '../content/dialogues';
import type { Activity } from '../content/types';
import type { Segment } from '../core/audio/audio-service';
import { Emoji } from '../ui/Picture';
import { ChoiceBoard, replayButton, type BoardRound } from './ChoiceBoard';
import { buildDialogueRounds, type DialogueRound } from './logic';
import { instruction, type GameContext, type GameResult } from './speech';

function lineSegment(context: GameContext, round: DialogueRound, index: number, fill?: string): Segment {
  const key = fill === undefined ? `${context.pack.code}:dialogue:${round.dialogue.id}-${index}` : undefined;
  return { text: spokenLine(round.text.lines[index], fill), lang: context.pack.speechLang, caption: false, ...(key ? { key } : {}) };
}

function DialogueLines({ context, round, solved, replay }: { context: GameContext; round: DialogueRound; solved: boolean; replay(): void }) {
  const { code, dir } = context.pack;
  return (
    <div class="stimulus dialogue-stimulus">
      <ol class="dialogue" lang={code} dir={dir}>
        {round.text.lines.map((line, index) => {
          const [before, after = ''] = line.split(BLANK);
          const hasBlank = line.includes(BLANK);
          return (
            <li key={index} class={`dialogue-line ${index % 2 ? 'right' : 'left'}`}>
              <Emoji emoji={round.dialogue.speakers[index % 2]} size="md" />
              <p class="dialogue-bubble">
                {hasBlank ? (
                  <>
                    {dialogueLine(code, before, context.showMarks)}
                    <span class={`blank ${solved ? 'filled' : ''}`}>{solved ? dialogueLine(code, round.text.answer, context.showMarks) : '\u00A0'}</span>
                    {dialogueLine(code, after, context.showMarks)}
                  </>
                ) : dialogueLine(code, line, context.showMarks)}
              </p>
            </li>
          );
        })}
      </ol>
      {replayButton(replay)}
    </div>
  );
}

/** Everyday dialogue with a missing word: read (and hear) it, then choose the word that fits. */
export function DialogueGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'dialogue' }>; onDone(result: GameResult): void;
}) {
  const rounds = useMemo<BoardRound[]>(() => buildDialogueRounds(context.pack.code, activity.dialogues, context.rng).map(round => {
    const answer = round.options.find(option => option.key === round.answerKey)!;
    const blank = round.text.lines.findIndex(line => line.includes(BLANK));
    return {
      options: round.options,
      answerKey: round.answerKey,
      prompt: [...instruction(context, 'completeDialogue'), ...round.text.lines.map((_, index) => lineSegment(context, round, index))],
      hint: instruction(context, 'thisIs', answer),
      confirm: [lineSegment(context, round, blank, round.text.answer)],
      stimulus: (replay, solved) => <DialogueLines context={context} round={round} solved={solved} replay={replay} />
    };
  }), [activity]);
  return (
    <ChoiceBoard context={context} rounds={rounds} className="dialogue-game" optionsClass="options-phrase"
      renderOption={option => <span class="word" lang={context.pack.code}>{dialogueLine(context.pack.code, option.text, context.showMarks)}</span>}
      onDone={onDone} />
  );
}
