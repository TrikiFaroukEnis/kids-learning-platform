import type { Item } from '../../content';
import {
  CONTINENTS, COUNTRIES, countryByCode, countryName, GEO_PHRASES, geoItem, PLACES, placeById
} from '../../content/geo';
import { hasShape } from '../../content/geo/curriculum';
import type { Activity, GeoSet, LangCode } from '../../content/types';
import { pickTargets, shuffle, type Rng } from '../logic';

/** Flags too similar to be told apart by a child. */
const LOOKALIKE_FLAGS = [['TD', 'RO'], ['ID', 'MC'], ['IE', 'CI'], ['NL', 'LU'], ['AU', 'NZ'], ['SI', 'SK', 'RU']];

const looksAlike = (left: string, right: string) => LOOKALIKE_FLAGS.some(group => group.includes(left) && group.includes(right));

/** `count` other ids, lesson ids first, whose pins stay at least `gap` away from each other and from the answer. */
export function spacedDistractors(
  answer: string, candidates: readonly string[], count: number, position: (id: string) => number[] | undefined, gap: number,
  preferred: ReadonlySet<string>, rng: Rng
): string[] {
  const chosen = [answer];
  const apart = (id: string) => {
    const at = position(id);
    return at && chosen.every(other => {
      const [x, y] = position(other)!;
      return Math.hypot(at[0] - x, at[1] - y) >= gap;
    });
  };
  const ordered = shuffle(candidates, rng).sort((left, right) => Number(!preferred.has(left)) - Number(!preferred.has(right)));
  for (const id of ordered) {
    if (chosen.length > count) break;
    if (!chosen.includes(id) && apart(id)) chosen.push(id);
  }
  return chosen.slice(1);
}

export interface MapRound {
  subject: string;
  options: Item[];
  answerKey: string;
}

export interface MapContext {
  position(set: GeoSet, id: string): number[] | undefined;
  /** Width of the view shown for an item, to space the pins. */
  viewWidth(set: GeoSet, id: string): number;
}

/** Candidate ids of the same family: countries of the continent, islands together, towns and sites together. */
export function candidatesFor(set: GeoSet, id: string): string[] {
  if (set === 'continent') return CONTINENTS.map(continent => continent.id);
  if (set === 'country') {
    const { continent } = countryByCode(id);
    return COUNTRIES.filter(country => country.continent === continent && hasShape(country.code)).map(country => country.code);
  }
  const island = placeById(id).kind === 'island';
  return PLACES.filter(place => (place.kind === 'island') === island).map(place => place.id);
}

export function buildMapRounds(
  activity: Extract<Activity, { type: 'geo-map' }>, lang: LangCode, map: MapContext, weak: ReadonlySet<string>, rng: Rng
): MapRound[] {
  const { set } = activity;
  const lessonIds = new Set(activity.ids);
  return pickTargets(activity.ids, activity.ids.length, id => weak.has(`geo:${set}:${id}`), rng).map(id => {
    const gap = set === 'continent' ? 0 : set === 'place' ? 80 : map.viewWidth(set, id) / 9;
    const distractors = spacedDistractors(id, candidatesFor(set, id), activity.choices - 1, other => map.position(set, other), gap, lessonIds, rng);
    const options = shuffle([id, ...distractors], rng).map(option => geoItem(set, option, lang));
    return { subject: id, options, answerKey: `geo:${set}:${id}` };
  });
}

export interface QuizRound {
  subject: Item;
  options: Item[];
  answerKey: string;
  /** Instruction, with the subject when the question names it. */
  question: string;
}

const capitalItem = (code: string, lang: LangCode): Item => {
  const text = countryByCode(code).capital[lang];
  return { key: `geo:capital:${code}`, kind: 'phrase', id: `capital-${code}`, text, speech: text };
};

export function buildQuizRounds(
  activity: Extract<Activity, { type: 'geo-quiz' }>, lang: LangCode, weak: ReadonlySet<string>, rng: Rng
): QuizRound[] {
  const phrases = GEO_PHRASES[lang];
  const set: GeoSet = activity.quiz === 'fact' ? 'place' : 'country';
  const lessonIds = new Set(activity.ids);
  return pickTargets(activity.ids, activity.ids.length, id => weak.has(`geo:${set}:${id}`), rng).map(id => {
    const subject = geoItem(set, id, lang);
    const others = (pool: readonly string[]) => shuffle(pool.filter(other => other !== id), rng)
      .sort((left, right) => Number(!lessonIds.has(left)) - Number(!lessonIds.has(right)));
    const sameContinent = () => {
      const { continent } = countryByCode(id);
      return COUNTRIES.filter(country => country.continent === continent).map(country => country.code);
    };
    const build = (answer: Item, distractors: Item[], question: string): QuizRound => ({
      subject, answerKey: answer.key, question, options: shuffle([answer, ...distractors.slice(0, activity.choices - 1)], rng)
    });
    switch (activity.quiz) {
      case 'flag':
        return build(subject, others(sameContinent()).filter(other => !looksAlike(id, other)).map(other => geoItem('country', other, lang)), phrases.flag);
      case 'capital':
        return build(capitalItem(id, lang), others(sameContinent()).map(other => capitalItem(other, lang)), phrases.capital.replace('{x}', countryName(id, lang)));
      case 'country-of-capital':
        return build(subject, others(sameContinent()).map(other => geoItem('country', other, lang)),
          phrases.countryOfCapital.replace('{x}', countryByCode(id).capital[lang]));
      case 'continent': {
        const continent = countryByCode(id).continent;
        const answer = geoItem('continent', continent, lang);
        const wrong = shuffle(CONTINENTS.filter(other => other.id !== continent && other.id !== 'AN'), rng)
          .map(other => geoItem('continent', other.id, lang));
        return build(answer, wrong, phrases.continent.replace('{x}', countryName(id, lang)));
      }
      case 'fact':
        return build(subject, others(candidatesFor('place', id)).map(other => geoItem('place', other, lang)), phrases.fact);
    }
  });
}
