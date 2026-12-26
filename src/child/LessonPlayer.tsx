import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { PACKS } from '../content';
import type { Activity, LangCode, Lesson } from '../content/types';
import { useData, useServices, useT } from '../app/context';
import { dayKey, effectiveBand, progressFor, starsFor, updateItem, weakItems } from '../core/progress';
import { ChoiceGame } from '../games/ChoiceGame';
import { DialogueGame } from '../games/DialogueGame';
import { DiscoverGame } from '../games/DiscoverGame';
import { FreeDictationGame } from '../games/FreeDictationGame';
import { GeoExplore } from '../games/geo/GeoExplore';
import { GeoMapGame } from '../games/geo/GeoMapGame';
import { GeoQuizGame } from '../games/geo/GeoQuizGame';
import { MeaningGame } from '../games/MeaningGame';
import { MemoryGame } from '../games/MemoryGame';
import { SpellGame } from '../games/SpellGame';
import { SentencePictureGame, StoryGame, WordOrderGame } from '../games/StoryGames';
import { instructionLanguage, type GameContext, type GameResult } from '../games/speech';
import { Mascot, PromptBanner } from '../ui/Mascot';
import type { AppData } from '../core/data';

const TICK_SECONDS = 5;

const ACTIVITY_ICONS: Record<Activity['type'], string> = {
  discover: '👀', 'listen-tap': '👂', memory: '🃏', 'picture-word': '🖼️', 'first-letter': '🔤', spell: '🧩', dictation: '✍️',
  'free-dictation': '⌨️', story: '📖', 'sentence-picture': '💬', 'word-order': '🔀', dialogue: '🗨️', meaning: '🌍',
  'geo-explore': '🔎', 'geo-map': '📍', 'geo-quiz': '❓'
};

function langProgressOf(draft: AppData, childId: string, lang: LangCode, geo?: boolean) {
  draft.progress[childId] ??= { byLang: {}, seconds: {} };
  if (geo) return (draft.progress[childId].geo ??= { lessons: {}, items: {} });
  return (draft.progress[childId].byLang[lang] ??= { lessons: {}, items: {} });
}

export function LessonPlayer({ childId, lang, geo, lesson, onExit, onFinish }: {
  childId: string; lang: LangCode; geo?: boolean; lesson: Lesson; onExit(): void; onFinish(stars: number): void;
}) {
  const data = useData();
  const t = useT();
  const { store, audio, now, random } = useServices();
  const child = data.children.find(candidate => candidate.id === childId)!;
  const [step, setStep] = useState(0);
  const totals = useRef<GameResult>({ correct: 0, total: 0 });

  const context = useMemo<GameContext>(() => {
    const pack = PACKS[lang];
    return {
      pack,
      band: effectiveBand(child, now()),
      showMarks: child.showMarks,
      // Geography is shown in a language the child understands: instructions follow it.
      ...instructionLanguage(pack, geo ? 'target' : child.instructions),
      audio,
      volume: data.audio.muted ? 0 : data.audio.volume,
      rng: random,
      weak: new Set(weakItems(progressFor(data.progress[childId], lang, geo), 30)),
      record(itemKey, correct) {
        store.update(draft => {
          const progress = langProgressOf(draft, childId, lang, geo);
          progress.items[itemKey] = updateItem(progress.items[itemKey], correct, now());
        });
      }
    };
  }, [lesson.id]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (globalThis.document?.visibilityState === 'hidden') return;
      store.update(draft => {
        draft.progress[childId] ??= { byLang: {}, seconds: {} };
        const day = dayKey(now());
        draft.progress[childId].seconds[day] = (draft.progress[childId].seconds[day] ?? 0) + TICK_SECONDS;
      });
    }, TICK_SECONDS * 1000);
    return () => {
      clearInterval(timer);
      audio.stop();
    };
  }, []);

  const finishActivity = (result: GameResult) => {
    totals.current = { correct: totals.current.correct + result.correct, total: totals.current.total + result.total };
    if (step + 1 < lesson.activities.length) {
      setStep(step + 1);
      return;
    }
    const stars = starsFor(totals.current.correct, totals.current.total);
    store.update(draft => {
      const progress = langProgressOf(draft, childId, lang, geo);
      const previous = progress.lessons[lesson.id];
      progress.lessons[lesson.id] = {
        stars: Math.max(previous?.stars ?? 0, stars), plays: (previous?.plays ?? 0) + 1, last: now().toISOString()
      };
    });
    onFinish(stars);
  };

  const activity = lesson.activities[step];
  const gameKey = `${lesson.id}-${step}`;
  const game = (() => {
    const props = { context, onDone: finishActivity };
    switch (activity.type) {
      case 'discover': return <DiscoverGame key={gameKey} {...props} activity={activity} />;
      case 'memory': return <MemoryGame key={gameKey} {...props} activity={activity} />;
      case 'spell': return <SpellGame key={gameKey} {...props} activity={activity} />;
      case 'story': return <StoryGame key={gameKey} {...props} activity={activity} />;
      case 'sentence-picture': return <SentencePictureGame key={gameKey} {...props} activity={activity} />;
      case 'word-order': return <WordOrderGame key={gameKey} {...props} activity={activity} />;
      case 'dialogue': return <DialogueGame key={gameKey} {...props} activity={activity} />;
      case 'free-dictation': return <FreeDictationGame key={gameKey} {...props} activity={activity} />;
      case 'meaning': return <MeaningGame key={gameKey} {...props} activity={activity} />;
      case 'geo-explore': return <GeoExplore key={gameKey} {...props} activity={activity} />;
      case 'geo-map': return <GeoMapGame key={gameKey} {...props} activity={activity} />;
      case 'geo-quiz': return <GeoQuizGame key={gameKey} {...props} activity={activity} />;
      default: return <ChoiceGame key={gameKey} {...props} activity={activity} />;
    }
  })();

  return (
    <main class="screen lesson" lang={lang}>
      <header class="topbar">
        <button type="button" class="icon-button" onClick={onExit} aria-label={t('exit')}><span aria-hidden="true">✖</span></button>
        <ol class="steps" aria-label={`${step + 1} / ${lesson.activities.length}`}>
          {lesson.activities.map((item, index) => (
            <li key={index} class={index < step ? 'done' : index === step ? 'current' : ''} aria-hidden="true">{ACTIVITY_ICONS[item.type]}</li>
          ))}
        </ol>
      </header>
      <PromptBanner />
      {game}
      <Mascot />
    </main>
  );
}
