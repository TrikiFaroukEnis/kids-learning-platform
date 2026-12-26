import { describe, expect, it } from 'vitest';
import type { World } from '../src/content/types';
import type { LangProgress } from '../src/core/data';
import {
  bandForAge, effectiveBand, isLessonUnlocked, isTimeUp, nextLesson, starsFor, updateItem, weakItems
} from '../src/core/progress';

const now = new Date('2026-12-25T10:00:00');
const world: World = {
  id: 'w', title: { fr: 'W', ar: 'W', en: 'W', es: 'W' }, icon: '🦁', tone: 'green',
  lessons: [1, 2, 3].map(index => ({ id: `l${index}`, badge: '🦁', badgeIsText: false, activities: [] }))
};

describe('age bands', () => {
  it.each([[3, '4-5'], [5, '4-5'], [6, '6-7'], [7, '6-7'], [8, '8-10'], [10, '8-10'], [11, '11-12'], [14, '11-12']])(
    'age %i → %s', (age, band) => expect(bandForAge(age)).toBe(band));

  it('lets the parent override the automatic band', () => {
    expect(effectiveBand({ birthYear: 2020, bandOverride: null }, now)).toBe('6-7');
    expect(effectiveBand({ birthYear: 2020, bandOverride: '8-10' }, now)).toBe('8-10');
  });
});

describe('stars', () => {
  it.each([[10, 10, 3], [9, 10, 3], [7, 10, 2], [6, 10, 1], [0, 10, 1], [0, 0, 3]])('%i/%i → %i', (correct, total, stars) =>
    expect(starsFor(correct, total)).toBe(stars));
});

describe('spaced review (Leitner)', () => {
  it('moves items up on success and back to box 1 on a miss', () => {
    const first = updateItem(undefined, true, now);
    expect(first).toMatchObject({ box: 2, ok: 1, ko: 0 });
    expect(updateItem(updateItem(first, true, now), true, now).box).toBe(4);
    expect(updateItem(first, false, now)).toMatchObject({ box: 1, ok: 1, ko: 1 });
  });

  it('lists missed items still in the first boxes', () => {
    const progress: LangProgress = {
      lessons: {},
      items: {
        'word:cat': { box: 1, ok: 0, ko: 2, last: '2026-12-24' },
        'word:dog': { box: 2, ok: 1, ko: 1, last: '2026-12-25' },
        'word:sun': { box: 4, ok: 3, ko: 1, last: '2026-12-25' },
        'word:moon': { box: 2, ok: 1, ko: 0, last: '2026-12-25' }
      }
    };
    expect(weakItems(progress)).toEqual(['word:cat', 'word:dog']);
  });
});

describe('unlocking', () => {
  const progress: LangProgress = { lessons: { l1: { stars: 1, plays: 1, last: '' } }, items: {} };

  it('opens the first lesson and the one after a lesson with stars', () => {
    expect(isLessonUnlocked(world, 0, undefined, false)).toBe(true);
    expect(isLessonUnlocked(world, 1, progress, false)).toBe(true);
    expect(isLessonUnlocked(world, 2, progress, false)).toBe(false);
    expect(isLessonUnlocked(world, 2, progress, true)).toBe(true);
  });

  it('suggests the first unlocked lesson without stars', () => {
    expect(nextLesson([world], progress, false)?.lesson.id).toBe('l2');
  });
});

describe('daily time limit', () => {
  it('stops new lessons once the daily minutes are used', () => {
    const progress = { byLang: {}, seconds: { '2026-12-25': 15 * 60 } };
    expect(isTimeUp({ dailyMinutes: 15 }, progress, now)).toBe(true);
    expect(isTimeUp({ dailyMinutes: 20 }, progress, now)).toBe(false);
    expect(isTimeUp({ dailyMinutes: 0 }, progress, now)).toBe(false);
  });
});
