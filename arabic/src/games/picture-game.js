import { pictogramFor, pictogramKey } from '../media/pictograms.js';

export const PICTURE_GAME_MODES = Object.freeze(['picture-to-word', 'word-to-picture']);

/** Keeps only words whose picture is unambiguous: one pictogram per word, one word per pictogram. */
export function picturableWords(words) {
  const byKey = new Map();
  for (const word of words) {
    const pictogram = pictogramFor(word.gloss);
    if (!pictogram || typeof word.text !== 'string' || !word.text) continue;
    const key = pictogramKey(pictogram);
    if (!byKey.has(key)) byKey.set(key, { ...word, pictogram, pictureKey: key });
  }
  const texts = new Set();
  return [...byKey.values()].filter(word => !texts.has(word.text) && texts.add(word.text));
}

function shuffled(values, random) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function distractorsFor(target, pool, count, random) {
  const sameCategory = shuffled(pool.filter(word => word !== target && word.category === target.category), random);
  const others = shuffled(pool.filter(word => word !== target && word.category !== target.category), random);
  return [...sameCategory, ...others].slice(0, count);
}

/**
 * Builds rounds for the picture game. Each round has one target and distinct options (target included).
 * @param {object[]} words picturable words (see picturableWords)
 * @param {{ rounds?: number, optionCount?: number, category?: string, random?: () => number }} [settings]
 */
export function buildPictureRounds(words, settings = {}) {
  const random = settings.random || Math.random;
  const optionCount = settings.optionCount || 3;
  const pool = settings.category ? words.filter(word => word.category === settings.category) : words;
  if (pool.length < optionCount) return [];
  const targets = shuffled(pool, random).slice(0, settings.rounds || 8);
  return targets.map(target => ({
    target,
    options: shuffled([target, ...distractorsFor(target, pool, optionCount - 1, random)], random)
  }));
}

export function isCorrectChoice(round, word) {
  return round.target.id === word.id;
}

export function pictureCategories(words) {
  const counts = new Map();
  for (const word of words) counts.set(word.category, (counts.get(word.category) || 0) + 1);
  return [...counts].filter(([, count]) => count >= 3).map(([category]) => category).sort();
}
