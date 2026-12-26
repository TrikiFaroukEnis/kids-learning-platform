import { useEffect } from 'preact/hooks';
import { PACKS } from '../content';
import type { LangCode } from '../content/types';
import { useData, useServices, useT } from '../app/context';
import type { Navigate } from '../app/routes';
import { playEffect } from '../core/audio/effects';
import { isTimeUp, nextLesson, progressFor } from '../core/progress';
import { instructionLanguage } from '../games/speech';
import { Mascot } from '../ui/Mascot';
import { Emoji, Stars } from '../ui/Picture';
import { worldsOf } from './lessons';

export function Celebration({ childId, lang, geo, lessonId, stars, go }: {
  childId: string; lang: LangCode; geo?: boolean; lessonId: string; stars: number; go: Navigate;
}) {
  const data = useData();
  const t = useT();
  const { audio, now } = useServices();
  const child = data.children.find(candidate => candidate.id === childId);

  useEffect(() => {
    if (!child) return;
    playEffect('win', data.audio.muted ? 0 : data.audio.volume);
    const { phrases, phraseLang } = instructionLanguage(PACKS[lang], geo ? 'target' : child.instructions);
    void audio.say({ text: phrases.lessonDone, lang: phraseLang });
    return () => audio.stop();
  }, []);

  if (!child) return null;
  const timeUp = isTimeUp(child, data.progress[childId], now());
  const following = timeUp ? undefined : nextLesson(worldsOf(child, lang, now(), data.parent?.uiLang, geo), progressFor(data.progress[childId], lang, geo), child.unlockAll);
  return (
    <main class="screen celebration">
      <div class="confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <i key={index} style={{ '--i': index }} />)}</div>
      <Emoji emoji="🏆" size="xl" />
      <Stars count={stars} size="lg" />
      <div class="celebration-actions">
        <button type="button" class="big-action secondary" onClick={() => go({ name: 'lesson', childId, lang, geo, lessonId })} aria-label={t('again')}
          hidden={timeUp}>
          <span aria-hidden="true">🔁</span>
        </button>
        <button type="button" class="big-action secondary" onClick={() => go({ name: 'map', childId, lang, geo })} aria-label={t('map')}>
          <span aria-hidden="true">🗺️</span>
        </button>
        {following && following.lesson.id !== lessonId && (
          <button type="button" class="big-action" onClick={() => go({ name: 'lesson', childId, lang, geo, lessonId: following.lesson.id })}
            aria-label={t('continue')}>
            <span aria-hidden="true">▶</span>
          </button>
        )}
      </div>
      <Mascot />
    </main>
  );
}
