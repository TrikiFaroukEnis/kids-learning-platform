import type { AgeBand, LangCode, World } from '../content/types';
import type { ChildProfile, ChildProgress, ItemStat, LangProgress } from './data';

export const MAX_BOX = 5;

export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function bandForAge(age: number): AgeBand {
  if (age <= 5) return '4-5';
  if (age <= 7) return '6-7';
  if (age <= 10) return '8-10';
  return '11-12';
}

export const ageOf = (child: Pick<ChildProfile, 'birthYear'>, now: Date) => now.getFullYear() - child.birthYear;

export const effectiveBand = (child: Pick<ChildProfile, 'birthYear' | 'bandOverride'>, now: Date): AgeBand =>
  child.bandOverride ?? bandForAge(ageOf(child, now));

/** 3 stars ≥ 90 % right first time, 2 stars ≥ 70 %, otherwise 1 star for finishing. */
export function starsFor(correct: number, total: number): number {
  if (total <= 0) return 3;
  const ratio = correct / total;
  if (ratio >= 0.9) return 3;
  if (ratio >= 0.7) return 2;
  return 1;
}

/** Leitner update: a first-time success moves the item up one box, a miss sends it back to box 1. */
export function updateItem(stat: ItemStat | undefined, correct: boolean, now: Date): ItemStat {
  const previous = stat ?? { box: 1, ok: 0, ko: 0, last: '' };
  return {
    box: correct ? Math.min(MAX_BOX, previous.box + 1) : 1,
    ok: previous.ok + (correct ? 1 : 0),
    ko: previous.ko + (correct ? 0 : 1),
    last: now.toISOString()
  };
}

/** Items to review: missed at least once and still in the first boxes, most recent first. */
export function weakItems(progress: LangProgress | undefined, limit = 12): string[] {
  if (!progress) return [];
  return Object.entries(progress.items)
    .filter(([, stat]) => stat.ko > 0 && stat.box <= 2)
    .sort(([, left], [, right]) => left.box - right.box || right.last.localeCompare(left.last))
    .slice(0, limit)
    .map(([key]) => key);
}

export const knownItems = (progress: LangProgress | undefined) =>
  progress ? Object.entries(progress.items).filter(([, stat]) => stat.box >= 3).map(([key]) => key) : [];

export function isLessonUnlocked(world: World, index: number, progress: LangProgress | undefined, unlockAll: boolean): boolean {
  if (unlockAll || index === 0) return true;
  return (progress?.lessons[world.lessons[index - 1].id]?.stars ?? 0) > 0;
}

/** The next lesson to suggest: the first unlocked lesson without stars, in map order. */
export function nextLesson(worlds: World[], progress: LangProgress | undefined, unlockAll: boolean) {
  for (const world of worlds) {
    for (let index = 0; index < world.lessons.length; index++) {
      const lesson = world.lessons[index];
      if (!progress?.lessons[lesson.id]?.stars && isLessonUnlocked(world, index, progress, unlockAll)) return { world, lesson };
    }
  }
  return undefined;
}

export const secondsOn = (progress: ChildProgress | undefined, now: Date) => progress?.seconds[dayKey(now)] ?? 0;

/** Progress of a language, or of the geography section. */
export const progressFor = (progress: ChildProgress | undefined, lang: LangCode, geo?: boolean) => geo ? progress?.geo : progress?.byLang[lang];

export function secondsLastDays(progress: ChildProgress | undefined, now: Date, days: number): number {
  let total = 0;
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(now);
    day.setDate(now.getDate() - offset);
    total += progress?.seconds[dayKey(day)] ?? 0;
  }
  return total;
}

export function isTimeUp(child: Pick<ChildProfile, 'dailyMinutes'>, progress: ChildProgress | undefined, now: Date): boolean {
  return child.dailyMinutes > 0 && secondsOn(progress, now) >= child.dailyMinutes * 60;
}
