import { useEffect, useRef } from 'preact/hooks';
import { PACKS } from '../content';
import { GEO_PHRASES } from '../content/geo';
import type { LangCode } from '../content/types';
import { useData, useServices, useT } from '../app/context';
import type { Navigate } from '../app/routes';
import { isLessonUnlocked, isTimeUp, nextLesson, progressFor } from '../core/progress';
import { instructionLanguage } from '../games/speech';
import { Mascot } from '../ui/Mascot';
import { Emoji, Stars } from '../ui/Picture';
import { geoLanguage, reviewLessonFor, worldsOf } from './lessons';

const GEO_LANGS: { code: LangCode; name: string }[] = [
  { code: 'fr', name: 'Français' }, { code: 'ar', name: 'العربية' }, { code: 'en', name: 'English' }, { code: 'es', name: 'Español' }
];

export function WorldMap({ childId, lang, geo, go }: { childId: string; lang: LangCode; geo?: boolean; go: Navigate }) {
  const data = useData();
  const t = useT();
  const { audio, now, store } = useServices();
  const child = data.children.find(candidate => candidate.id === childId);
  const recommendedRef = useRef<HTMLButtonElement>(null);
  const pack = PACKS[lang];
  const progress = data.progress[childId];
  const langProgress = progressFor(progress, lang, geo);
  const instructions = child ? instructionLanguage(pack, geo ? 'target' : child.instructions) : undefined;
  const timeUp = child ? isTimeUp(child, progress, now()) : false;

  useEffect(() => {
    if (!instructions) return;
    void audio.say({ text: timeUp ? instructions.phrases.timeUp : instructions.phrases.chooseLesson, lang: instructions.phraseLang });
    recommendedRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    return () => audio.stop();
  }, [childId, lang, timeUp]);

  if (!child || !instructions) return null;
  const worlds = worldsOf(child, lang, now(), data.parent?.uiLang, geo);
  const recommended = nextLesson(worlds, langProgress, child.unlockAll)?.lesson.id;
  const review = geo ? undefined : reviewLessonFor(child, lang, langProgress, now());
  const totalStars = Object.values(langProgress?.lessons ?? {}).reduce((sum, lesson) => sum + lesson.stars, 0);
  const start = (lessonId: string) => go({ name: 'lesson', childId, lang, geo, lessonId });
  const back = () => go(child.languages.length > 1 ? { name: 'languages', childId }
    : geo ? { name: 'map', childId, lang: child.languages[0] } : { name: 'home' });
  const geoLang = geoLanguage(child, data.parent?.uiLang);
  const pickGeoLang = (code: LangCode) => {
    store.update(draft => { draft.children.find(candidate => candidate.id === childId)!.geoLang = code; });
    go({ name: 'map', childId, lang: code, geo: true });
  };

  return (
    <main class="screen world-map">
      <header class="topbar">
        <button type="button" class="icon-button" onClick={back} aria-label={t('back')}><span aria-hidden="true">🏠</span></button>
        <span class="who"><Emoji emoji={child.avatar} size="sm" /> <span dir="auto">{child.name}</span></span>
        <span class="star-total" aria-label={`${t('stars')}: ${totalStars}`}><span aria-hidden="true">★</span> {totalStars}</span>
      </header>

      {timeUp ? (
        <section class="time-up">
          <Emoji emoji="🌙" size="xl" />
          <p>{t('timeUp')}</p>
        </section>
      ) : (
        <>
          {geo ? (
            <div class="geo-languages" role="group" aria-label={t('geography')}>
              {GEO_LANGS.map(option => (
                <button key={option.code} type="button" lang={option.code} class={option.code === lang ? 'primary' : ''}
                  aria-pressed={option.code === lang} onClick={() => pickGeoLang(option.code)}>{option.name}</button>
              ))}
            </div>
          ) : (
            <button type="button" class="geo-entry tone-sky" onClick={() => go({ name: 'map', childId, lang: geoLang, geo: true })}>
              <Emoji emoji="🌍" size="lg" />
              <span lang={geoLang} dir={PACKS[geoLang].dir}>{GEO_PHRASES[geoLang].title}</span>
            </button>
          )}
          {review && (
            <button type="button" class="review-card" onClick={() => start(review.id)}>
              <Emoji emoji="🔁" size="lg" />
              <span>{t('review')}</span>
            </button>
          )}
          {worlds.map(world => (
            <section key={world.id} class={`world tone-${world.tone}`}>
              <h2 class="world-title">
                {/^[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(world.icon) ? <Emoji emoji={world.icon} size="md" /> : <span class="glyph" lang={lang}>{world.icon}</span>}
                <span lang={lang} dir={pack.dir}>{world.title[lang]}</span>
              </h2>
              <div class="path" dir={pack.dir}>
                {world.lessons.map((lesson, index) => {
                  const unlocked = isLessonUnlocked(world, index, langProgress, child.unlockAll);
                  const stars = langProgress?.lessons[lesson.id]?.stars ?? 0;
                  const isNext = lesson.id === recommended;
                  return (
                    <button key={lesson.id} type="button" ref={isNext ? recommendedRef : undefined}
                      class={`lesson-node ${unlocked ? '' : 'locked'} ${stars ? 'done' : ''} ${isNext ? 'next' : ''}`}
                      aria-label={`${world.title[lang]} ${index + 1}`}
                      onClick={() => unlocked ? start(lesson.id) : void audio.say({ text: instructions.phrases.locked, lang: instructions.phraseLang })}>
                      {unlocked
                        ? lesson.badgeIsText ? <span class="glyph" lang={lang}>{lesson.badge}</span> : <Emoji emoji={lesson.badge} size="md" />
                        : <span aria-hidden="true">🔒</span>}
                      {unlocked && <Stars count={stars} />}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}
      <Mascot />
    </main>
  );
}
