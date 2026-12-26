import { useMemo } from 'preact/hooks';
import { countryByCode, placeById } from '../../content/geo';
import type { Activity } from '../../content/types';
import { displaySentence } from '../../content/stories';
import { Emoji } from '../../ui/Picture';
import { ChoiceBoard, replayButton, type BoardRound } from '../ChoiceBoard';
import { instruction, type GameContext, type GameResult } from '../speech';
import { buildQuizRounds, type QuizRound } from './logic';

type QuizActivity = Extract<Activity, { type: 'geo-quiz' }>;

export function geoText(context: GameContext, text: string) {
  return displaySentence(context.pack.code, text, context.showMarks);
}

function Stimulus({ context, activity, round, replay }: { context: GameContext; activity: QuizActivity; round: QuizRound; replay(): void }) {
  const { code, dir } = context.pack;
  const id = round.subject.id;
  const name = <span class="word big" lang={code} dir={dir}>{geoText(context, round.subject.text)}</span>;
  const flag = <Emoji emoji={round.subject.picture?.emoji ?? '🌍'} size="xl" />;
  return (
    <div class="stimulus geo-stimulus">
      {activity.quiz === 'flag' && flag}
      {(activity.quiz === 'capital' || activity.quiz === 'continent') && <>{flag}{name}</>}
      {activity.quiz === 'country-of-capital' && (
        <span class="word big geo-capital" lang={code} dir={dir}><span aria-hidden="true">📍 </span>{geoText(context, countryByCode(id).capital[code])}</span>
      )}
      {activity.quiz === 'fact' && <p class="geo-fact" lang={code} dir={dir}>{geoText(context, placeById(id).fact[code])}</p>}
      {replayButton(replay)}
    </div>
  );
}

/** Geography multiple-choice: flag, capital, country of a capital, continent of a country, place from a description. */
export function GeoQuizGame({ context, activity, onDone }: { context: GameContext; activity: QuizActivity; onDone(result: GameResult): void }) {
  const code = context.pack.code;
  const rounds = useMemo<BoardRound[]>(() => buildQuizRounds(activity, code, context.weak, context.rng).map(round => {
    const answer = round.options.find(option => option.key === round.answerKey)!;
    const question = { text: round.question, lang: context.pack.speechLang };
    return {
      options: round.options,
      answerKey: round.answerKey,
      recordKey: round.subject.key,
      prompt: activity.quiz === 'fact'
        ? [question, { text: placeById(round.subject.id).fact[code], lang: context.pack.speechLang, caption: false }]
        : [question],
      hint: instruction(context, 'thisIs', answer),
      confirm: [{ text: answer.speech, lang: context.pack.speechLang }],
      stimulus: replay => <Stimulus context={context} activity={activity} round={round} replay={replay} />
    };
  }), [activity]);
  return (
    <ChoiceBoard context={context} rounds={rounds} className={`geo-quiz-game quiz-${activity.quiz}`} optionsClass="options-phrase"
      renderOption={option => <span class="word" lang={code} dir={context.pack.dir}>{geoText(context, option.text)}</span>}
      onDone={onDone} />
  );
}
