import { PACKS } from '../content';
import { buildCurriculum, buildReviewLesson } from '../content/curriculum';
import { geoWorlds } from '../content/geo/curriculum';
import type { LangCode, Lesson, UiLang, World } from '../content/types';
import type { ChildProfile, LangProgress } from '../core/data';
import { effectiveBand, weakItems } from '../core/progress';

const cache = new Map<string, World[]>();

/** Language the child already knows, used to give the meaning of new words: instructions language, else the family's. */
export function helpLanguage(child: ChildProfile, lang: LangCode, uiLang: UiLang | undefined): LangCode | undefined {
  const help = child.instructions !== 'target' ? child.instructions : uiLang;
  return help && help !== lang ? help : undefined;
}

export function curriculumFor(child: ChildProfile, lang: LangCode, now: Date, uiLang?: UiLang): World[] {
  const band = effectiveBand(child, now);
  const help = helpLanguage(child, lang, uiLang);
  const key = `${lang}:${band}:${child.tracks[lang]}:${help ?? ''}`;
  let worlds = cache.get(key);
  if (!worlds) {
    worlds = buildCurriculum(PACKS[lang], band, child.tracks[lang], help ? PACKS[help] : undefined);
    cache.set(key, worlds);
  }
  return worlds;
}

/** Language of the geography section: the child's choice, else the instructions language, else the family's. */
export const geoLanguage = (child: ChildProfile, uiLang: UiLang | undefined): LangCode =>
  child.geoLang ?? (child.instructions !== 'target' ? child.instructions : uiLang ?? 'fr');

export const worldsOf = (child: ChildProfile, lang: LangCode, now: Date, uiLang?: UiLang, geo?: boolean) =>
  geo ? geoWorlds(effectiveBand(child, now)) : curriculumFor(child, lang, now, uiLang);

export const MIN_REVIEW_ITEMS = 4;

export function reviewLessonFor(child: ChildProfile, lang: LangCode, progress: LangProgress | undefined, now: Date): Lesson | undefined {
  const weak = weakItems(progress);
  if (weak.length < MIN_REVIEW_ITEMS) return undefined;
  return buildReviewLesson(PACKS[lang], effectiveBand(child, now), weak);
}

export function findLesson(child: ChildProfile, lang: LangCode, lessonId: string, progress: LangProgress | undefined, now: Date, uiLang?: UiLang, geo?: boolean) {
  const worlds = worldsOf(child, lang, now, uiLang, geo);
  for (const world of worlds) {
    const index = world.lessons.findIndex(lesson => lesson.id === lessonId);
    if (index >= 0) return { world, index, lesson: world.lessons[index] };
  }
  const review = geo ? undefined : reviewLessonFor(child, lang, progress, now);
  return review && review.id === lessonId ? { world: undefined, index: -1, lesson: review } : undefined;
}
