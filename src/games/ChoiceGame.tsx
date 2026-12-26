import { useMemo } from 'preact/hooks';
import type { Item } from '../content';
import type { Activity, ItemKind } from '../content/types';
import type { Segment } from '../core/audio/audio-service';
import { Picture } from '../ui/Picture';
import { ChoiceBoard, replayButton, type BoardRound } from './ChoiceBoard';
import { buildChoiceRounds, type ChoiceRound } from './logic';
import { instruction, itemSegment, type GameContext, type GameResult } from './speech';

type ChoiceActivity = Extract<Activity, { type: 'listen-tap' | 'picture-word' | 'dictation' | 'first-letter' }>;

const LISTEN_PROMPTS: Record<ItemKind, 'find' | 'findLetter' | 'findSound' | 'findWord'> = {
  word: 'find', letter: 'findLetter', syllable: 'find', grapheme: 'findSound', sight: 'findWord'
};

function prompt(context: GameContext, activity: ChoiceActivity, round: ChoiceRound): Segment[] {
  switch (activity.type) {
    case 'listen-tap':
      return instruction(context, LISTEN_PROMPTS[activity.kind], round.subject);
    case 'picture-word':
      return instruction(context, 'whichWord');
    case 'dictation':
      return instruction(context, 'dictation', round.subject);
    case 'first-letter':
      return instruction(context, 'firstLetter', round.subject);
  }
}

/** Latin letters are shown in both cases (« B b »); other symbols as written. */
export function letterLabel(context: GameContext, item: Item): string {
  return context.pack.dir === 'ltr' && item.kind === 'letter' ? `${item.text.toUpperCase()} ${item.text}` : item.text;
}

export function wordText(context: GameContext, item: Item): string {
  const word = context.pack.words.find(candidate => candidate.id === item.id);
  return word ? context.pack.displayText(word, context.showMarks) : item.text;
}

function OptionContent({ context, activity, item }: { context: GameContext; activity: ChoiceActivity; item: Item }) {
  if (item.kind !== 'word') {
    return <span class="glyph" lang={context.pack.code}>{letterLabel(context, item)}</span>;
  }
  const showPicture = activity.type === 'listen-tap';
  const showText = activity.type !== 'listen-tap' || activity.showText;
  return (
    <>
      {showPicture && item.picture && <Picture picture={item.picture} size="lg" />}
      {showText && <span class="word" lang={context.pack.code}>{wordText(context, item)}</span>}
    </>
  );
}

function stimulus(context: GameContext, activity: ChoiceActivity, round: ChoiceRound, replay: () => void) {
  if (activity.type === 'picture-word' && round.subject.picture) {
    return <div class="stimulus"><Picture picture={round.subject.picture} size="xl" /></div>;
  }
  if (activity.type === 'first-letter' && round.subject.picture) {
    return (
      <div class="stimulus">
        <Picture picture={round.subject.picture} size="xl" />
        <span class="word big" lang={context.pack.code}>{wordText(context, round.subject)}</span>
        {replayButton(replay)}
      </div>
    );
  }
  return <div class="stimulus">{replayButton(replay)}</div>;
}

/** Listen and tap, picture → word, dictation and first letter. */
export function ChoiceGame({ context, activity, onDone }: { context: GameContext; activity: ChoiceActivity; onDone(result: GameResult): void }) {
  const rounds = useMemo<BoardRound[]>(() => buildChoiceRounds(context.pack, activity, context.weak, context.rng).map(round => {
    const answer = round.options.find(item => item.key === round.answerKey)!;
    return {
      options: round.options,
      answerKey: round.answerKey,
      recordKey: round.answerKey,
      prompt: prompt(context, activity, round),
      hint: instruction(context, 'thisIs', answer),
      confirm: activity.type === 'picture-word' || activity.type === 'dictation' ? [itemSegment(context, round.subject)] : [],
      wrongFeedback: option => activity.type === 'picture-word' ? [] : [itemSegment(context, option)],
      stimulus: replay => stimulus(context, activity, round, replay)
    };
  }), [activity]);
  const kind = rounds[0]?.options[0]?.kind;
  return (
    <ChoiceBoard context={context} rounds={rounds} className={`choice-game ${activity.type}`} optionsClass={`options-${kind}`}
      renderOption={item => <OptionContent context={context} activity={activity} item={item} />}
      optionLabel={item => item.kind === 'word' && activity.type === 'listen-tap' && !activity.showText ? item.id : undefined}
      onDone={onDone} />
  );
}
