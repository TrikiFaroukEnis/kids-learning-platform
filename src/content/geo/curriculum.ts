import shapes from './maps/shapes.json';
import { CONTINENTS, COUNTRIES, flagOf, PLACES, placeById, type ContinentId, type Country, type Place } from './index';
import type { Activity, AgeBand, Lesson, Localized, Tone, World } from '../types';

const SHAPES = new Set(shapes);
export const hasShape = (code: string) => SHAPES.has(code);

/** Places so close to Tunis that their pins would overlap on a map of the whole country. */
const TOO_CLOSE = new Set(['ariana', 'ben-arous', 'manouba']);

interface GeoRules {
  choices: number;
  countryLevels: number[];
  lessonSize: number;
}

const RULES: Record<AgeBand, GeoRules> = {
  '4-5': { choices: 2, countryLevels: [1], lessonSize: 4 },
  '6-7': { choices: 3, countryLevels: [1, 2], lessonSize: 5 },
  '8-10': { choices: 4, countryLevels: [1, 2, 3], lessonSize: 6 },
  '11-12': { choices: 4, countryLevels: [1, 2, 3], lessonSize: 6 }
};

const chunk = <T>(items: readonly T[], size: number): T[][] => {
  const groups = Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
  if (groups.length > 1 && groups[groups.length - 1].length < 3) groups[groups.length - 2].push(...groups.pop()!);
  return groups;
};

const lesson = (band: AgeBand, world: string, index: number, badge: string, activities: (Activity | false)[]): Lesson => ({
  id: `geo:${band}:${world}:${index + 1}`,
  badge,
  badgeIsText: false,
  activities: activities.filter((activity): activity is Activity => !!activity)
});

function continentWorld(band: AgeBand, rules: GeoRules): World {
  const ids = CONTINENTS.map(continent => continent.id);
  const countries = (level: number) => COUNTRIES.filter(country => country.level === level && country.code !== 'RU').map(country => country.code);
  const explore: Activity = { type: 'geo-explore', set: 'continent', ids };
  const find: Activity = { type: 'geo-map', set: 'continent', ids, choices: rules.choices };
  const which = (codes: string[]): Activity => ({ type: 'geo-quiz', quiz: 'continent', ids: codes, choices: rules.choices });
  const lessons = [lesson(band, 'continents', 0, '🌍', [explore, find])];
  if (band !== '4-5') lessons.push(lesson(band, 'continents', 1, '🌎', [which(countries(1).slice(0, 12)), find]));
  if (band === '8-10' || band === '11-12') lessons.push(lesson(band, 'continents', 2, '🌏', [which(countries(2).slice(0, 14)), find]));
  return { id: 'geo-continents', title: { fr: 'Les continents', ar: 'الْقَارَّاتُ', en: 'Continents', es: 'Los continentes' }, icon: '🌍', tone: 'blue', lessons };
}

function placeLesson(band: AgeBand, world: string, index: number, places: Place[], rules: GeoRules): Lesson {
  const ids = places.map(place => place.id);
  const mappable = ids.filter(id => !TOO_CLOSE.has(id));
  return lesson(band, world, index, places[0].emoji, [
    { type: 'geo-explore', set: 'place', ids },
    mappable.length >= 2 && { type: 'geo-map', set: 'place', ids: mappable, choices: rules.choices },
    band !== '4-5' && { type: 'geo-quiz', quiz: 'fact', ids, choices: rules.choices }
  ]);
}

function tunisiaWorld(band: AgeBand, rules: GeoRules): World {
  const region = (name: Place['region']) => PLACES.filter(place => place.region === name);
  const groups = band === '4-5'
    ? [['tunis', 'bizerte', 'sousse'], ['sfax', 'tozeur', 'tataouine']].map(ids => ids.map(placeById))
    : [region('greater-tunis'), region('north'), region('center'), region('south'), region('sites')];
  return {
    id: 'geo-tunisia',
    title: { fr: 'La Tunisie : les villes', ar: 'تُونِس: الْمُدُنُ', en: 'Tunisia: the towns', es: 'Túnez: las ciudades' },
    icon: flagOf('TN'),
    tone: 'terracotta',
    lessons: groups.map((places, index) => placeLesson(band, 'tunisia', index, places, rules))
  };
}

function islandWorld(band: AgeBand, rules: GeoRules): World {
  const islands = PLACES.filter(place => place.kind === 'island');
  const lessons = chunk(islands, 3).map((group, index) => placeLesson(band, 'islands', index, group, rules));
  if (band !== '4-5') lessons.push(placeLesson(band, 'islands', lessons.length, islands, rules));
  return { id: 'geo-islands', title: { fr: 'Les îles de Tunisie', ar: 'جُزُرُ تُونِس', en: 'Tunisia’s islands', es: 'Las islas de Túnez' }, icon: '🏝️', tone: 'sky', lessons };
}

const COUNTRY_WORLDS: { continent: ContinentId; icon: string; tone: Tone; title: Localized }[] = [
  { continent: 'AF', icon: '🦁', tone: 'gold', title: { fr: 'Pays d’Afrique', ar: 'بُلْدَانُ إِفْرِيقِيَا', en: 'Countries of Africa', es: 'Países de África' } },
  { continent: 'EU', icon: '🏰', tone: 'lilac', title: { fr: 'Pays d’Europe', ar: 'بُلْدَانُ أُورُوبَّا', en: 'Countries of Europe', es: 'Países de Europa' } },
  { continent: 'AS', icon: '🐼', tone: 'green', title: { fr: 'Pays d’Asie', ar: 'بُلْدَانُ آسِيَا', en: 'Countries of Asia', es: 'Países de Asia' } },
  { continent: 'NA', icon: '🗽', tone: 'mint', title: { fr: 'Amérique du Nord', ar: 'أَمْرِيكَا الشَّمَالِيَّةُ', en: 'North America', es: 'América del Norte' } },
  { continent: 'SA', icon: '🦜', tone: 'sand', title: { fr: 'Amérique du Sud', ar: 'أَمْرِيكَا الْجَنُوبِيَّةُ', en: 'South America', es: 'América del Sur' } },
  { continent: 'OC', icon: '🦘', tone: 'blue', title: { fr: 'Pays d’Océanie', ar: 'بُلْدَانُ أُوقْيَانُوسِيَا', en: 'Countries of Oceania', es: 'Países de Oceanía' } }
];

function countryLesson(band: AgeBand, world: string, index: number, countries: Country[], rules: GeoRules): Lesson {
  const ids = countries.map(country => country.code);
  const mapped = ids.filter(hasShape);
  // Capitals from 6 years: only the best known countries at 6–7.
  const capitals = band === '4-5' ? [] : countries.filter(country => band !== '6-7' || country.level === 1).map(country => country.code);
  const older = band === '8-10' || band === '11-12';
  return lesson(band, world, index, flagOf(ids[0]), [
    { type: 'geo-explore', set: 'country', ids },
    { type: 'geo-quiz', quiz: 'flag', ids, choices: rules.choices },
    mapped.length >= 2 && { type: 'geo-map', set: 'country', ids: mapped, choices: rules.choices },
    capitals.length >= 2 && { type: 'geo-quiz', quiz: 'capital', ids: capitals, choices: rules.choices },
    older && capitals.length >= 2 && { type: 'geo-quiz', quiz: 'country-of-capital', ids: capitals, choices: rules.choices }
  ]);
}

function countryWorld(band: AgeBand, rules: GeoRules, definition: typeof COUNTRY_WORLDS[number]): World {
  const countries = COUNTRIES.filter(country => country.continent === definition.continent && rules.countryLevels.includes(country.level))
    .sort((left, right) => left.level - right.level);
  const world = `countries-${definition.continent}`;
  return {
    id: `geo-${definition.continent}`,
    title: definition.title,
    icon: definition.icon,
    tone: definition.tone,
    lessons: chunk(countries, rules.lessonSize).map((group, index) => countryLesson(band, world, index, group, rules))
  };
}

const cache = new Map<AgeBand, World[]>();

export function geoWorlds(band: AgeBand): World[] {
  let worlds = cache.get(band);
  if (!worlds) {
    const rules = RULES[band];
    worlds = [
      continentWorld(band, rules), tunisiaWorld(band, rules), islandWorld(band, rules),
      ...COUNTRY_WORLDS.map(definition => countryWorld(band, rules, definition)).filter(world => world.lessons.length)
    ];
    cache.set(band, worlds);
  }
  return worlds;
}
