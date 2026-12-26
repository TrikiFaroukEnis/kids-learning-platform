import { useEffect, useMemo, useState } from 'preact/hooks';
import { displaySentence, questionRef, sentenceSegment, storyById, type Story } from '../content/stories';
import { sceneOf } from '../content/story-scenes';
import type { Activity } from '../content/types';
import { Picture } from '../ui/Picture';
import { StoryScene } from '../ui/StoryScene';
import { ChoiceBoard, replayButton, type BoardRound } from './ChoiceBoard';
import { wordText } from './ChoiceGame';
import { buildQuestionRounds, buildWordOrderRounds, type StoryQuestionRound } from './logic';
import { SequenceBoard, type SequenceRound } from './SequenceBoard';
import { instruction, itemSegment, roundStart, type GameContext, type GameResult } from './speech';

function sentenceText(context: GameContext, story: Story, index: number) {
  return displaySentence(context.pack.code, story.text[context.pack.code].sentences[index], context.showMarks);
}

const say = (context: GameContext, story: Story, index: number) => sentenceSegment(context.pack.code, context.pack.speechLang, story, index);

function questionBoardRound(context: GameContext, round: StoryQuestionRound, kind: 'question' | 'sentence', listen: boolean): BoardRound {
  const { story, index, answer, options } = round;
  const text = story.text[context.pack.code];
  const sentence = story.questions[index].sentence;
  const question = { text: text.questions[index], lang: context.pack.speechLang, key: `${context.pack.code}:question:${story.id}-${index}`, caption: false };
  const shown = kind === 'question' ? text.questions[index] : sentenceText(context, story, sentence);
  return {
    options,
    answerKey: answer.key,
    prompt: kind === 'question' ? [question] : [...instruction(context, 'whichPicture'), ...(listen ? [say(context, story, sentence)] : [])],
    hint: instruction(context, 'thisIs', answer),
    confirm: [itemSegment(context, answer)],
    wrongFeedback: option => [itemSegment(context, option)],
    stimulus: replay => (
      <div class="stimulus story-stimulus">
        <p class={kind === 'question' ? 'story-question' : 'story-sentence'} lang={context.pack.code} dir={context.pack.dir}>{shown}</p>
        {replayButton(kind === 'question' ? replay : () => void context.audio.say(say(context, story, sentence)))}
      </div>
    )
  };
}

/** A story read page by page (read aloud automatically in listening mode), then picture questions. */
export function StoryGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'story' }>; onDone(result: GameResult): void;
}) {
  const story = storyById(activity.story);
  const text = story.text[context.pack.code];
  const [page, setPage] = useState(0);
  const [questions, setQuestions] = useState(false);
  const rounds = useMemo(() => buildQuestionRounds(context.pack, story.questions.map((_, index) => questionRef(story.id, index)), context.rng)
    .map(round => questionBoardRound(context, round, 'question', activity.listen)), [activity]);

  useEffect(() => {
    if (questions) return;
    const intro = page === 0 ? instruction(context, activity.listen ? 'listenStory' : 'readStory') : [];
    void context.audio.say(activity.listen ? [...intro, say(context, story, page)] : intro, roundStart(page));
  }, [page, questions]);

  if (questions) {
    return (
      <ChoiceBoard context={context} rounds={rounds} className="story-game questions" optionsClass="options-word"
        renderOption={item => (
          <>
            {item.picture && <Picture picture={item.picture} size="lg" />}
            <span class="word" lang={context.pack.code}>{wordText(context, item)}</span>
          </>
        )}
        onDone={onDone} />
    );
  }
  const last = page + 1 === text.sentences.length;
  const scene = sceneOf(story.id, page);
  return (
    <div class="game story-game">
      <h2 class="story-title" lang={context.pack.code} dir={context.pack.dir}>{displaySentence(context.pack.code, text.title, context.showMarks)}</h2>
      {scene && <StoryScene key={`scene-${page}`} scene={scene} />}
      <p key={page} class="story-page" lang={context.pack.code} dir={context.pack.dir}>{sentenceText(context, story, page)}</p>
      <div class="story-actions" dir={context.pack.dir}>
        {replayButton(() => void context.audio.say(say(context, story, page)))}
        <button type="button" class="next-big" aria-label="▶" onClick={() => last ? setQuestions(true) : setPage(page + 1)}>
          <span aria-hidden="true">{context.pack.dir === 'rtl' ? '◀' : '▶'}</span>
        </button>
      </div>
      <p class="round-count" aria-hidden="true">{page + 1} / {text.sentences.length}</p>
    </div>
  );
}

/** Read a sentence and tap the picture it talks about (pictures only: the sentence must be understood). */
export function SentencePictureGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'sentence-picture' }>; onDone(result: GameResult): void;
}) {
  const rounds = useMemo(() => buildQuestionRounds(context.pack, activity.refs, context.rng)
    .map(round => questionBoardRound(context, round, 'sentence', activity.listen)), [activity]);
  return (
    <ChoiceBoard context={context} rounds={rounds} className="sentence-picture" optionsClass="options-word"
      renderOption={item => item.picture ? <Picture picture={item.picture} size="lg" /> : <span>{item.text}</span>}
      optionLabel={item => wordText(context, item)} onDone={onDone} />
  );
}

/** Put the words of a story sentence back in order. */
export function WordOrderGame({ context, activity, onDone }: {
  context: GameContext; activity: Extract<Activity, { type: 'word-order' }>; onDone(result: GameResult): void;
}) {
  const story = storyById(activity.story);
  const rounds = useMemo<SequenceRound[]>(() => buildWordOrderRounds(context.pack.code, story, activity.sentences, context.showMarks, context.rng)
    .map(round => ({
      units: round.words,
      tiles: round.tiles,
      prompt: [...instruction(context, 'orderWords'), say(context, story, round.sentence)],
      confirm: [say(context, story, round.sentence)],
      stimulus: <div class="stimulus">{replayButton(() => void context.audio.say(say(context, story, round.sentence)))}</div>
    })), [activity]);
  return <SequenceBoard context={context} rounds={rounds} className="word-order" joiner=" " onDone={onDone} />;
}
