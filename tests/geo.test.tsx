import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PACKS } from '../src/content';
import { CONTINENTS, COUNTRIES, countryName, flagOf, PLACES } from '../src/content/geo';
import { geoWorlds, hasShape } from '../src/content/geo/curriculum';
import tunisiaMap from '../src/content/geo/maps/tunisia.json';
import worldMap from '../src/content/geo/maps/world.json';
import { emojiKey } from '../src/content/pictures';
import { AGE_BANDS, type LangCode } from '../src/content/types';
import type { AudioService } from '../src/core/audio/audio-service';
import { parseAppData } from '../src/core/data';
import { buildMapRounds, buildQuizRounds, type MapContext } from '../src/games/geo/logic';
import { GeoMapGame } from '../src/games/geo/GeoMapGame';
import type { GameContext } from '../src/games/speech';
import { seededRandom } from './random';

afterEach(cleanup);

const LANGS: LangCode[] = ['fr', 'en', 'ar', 'es'];
const mapContext: MapContext = {
  position: (set, id) => set === 'place' ? (tunisiaMap.places as Record<string, number[]>)[id]
    : set === 'country' ? (worldMap.countries as Record<string, { pin: number[] }>)[id]?.pin
      : (worldMap.continents as Record<string, { pin: number[] }>)[id].pin,
  viewWidth: (set, id) => set === 'country'
    ? (worldMap.continents as Record<string, { view: number[] }>)[COUNTRIES.find(country => country.code === id)!.continent].view[2] : worldMap.width
};

describe('geography data', () => {
  it('lists the 194 states with a flag, a capital and a name in every language (Tunisian school convention)', () => {
    expect(COUNTRIES).toHaveLength(194);
    expect(new Set(COUNTRIES.map(country => country.code)).size).toBe(194);
    expect(COUNTRIES.filter(country => Object.values(country.capital).some(name => !name))).toEqual([]);
    expect(COUNTRIES.find(country => country.code === 'PS')!.capital.ar).toBe('الْقُدْس');
    expect(hasShape('PS')).toBe(true);
    const openmoji = join(process.cwd(), 'node_modules', 'openmoji', 'color', 'svg');
    expect(COUNTRIES.filter(country => !existsSync(join(openmoji, `${emojiKey(flagOf(country.code))}.svg`))).map(country => country.code)).toEqual([]);
    for (const lang of LANGS) {
      const names = COUNTRIES.map(country => countryName(country.code, lang));
      expect(names.filter((name, index) => name === COUNTRIES[index].code)).toEqual([]);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('places every pin inside the view it is shown in', () => {
    const outside = COUNTRIES.filter(country => hasShape(country.code)).filter(country => {
      const [x, y] = mapContext.position('country', country.code)!;
      const [left, top, width, height] = worldMap.continents[country.continent].view;
      return x < left || x > left + width || y < top || y > top + height;
    });
    expect(outside.map(country => country.code)).toEqual([]);
    expect(PLACES.filter(place => {
      const [x, y] = mapContext.position('place', place.id)!;
      return x < 0 || x > tunisiaMap.width || y < 0 || y > tunisiaMap.height;
    })).toEqual([]);
  });

  it('describes every place and continent in the four languages', () => {
    for (const entry of [...PLACES, ...CONTINENTS]) for (const lang of LANGS) {
      expect(entry.name[lang], lang).toBeTruthy();
      expect(entry.fact[lang], lang).toBeTruthy();
    }
  });
});

describe.each(AGE_BANDS)('geography path %s', band => {
  const worlds = geoWorlds(band);
  const activities = worlds.flatMap(world => world.lessons.flatMap(lesson => lesson.activities));

  it('has continents, Tunisia, its islands and the countries of six continents', () => {
    expect(worlds.map(world => world.id)).toEqual(['geo-continents', 'geo-tunisia', 'geo-islands', 'geo-AF', 'geo-EU', 'geo-AS', 'geo-NA', 'geo-SA', 'geo-OC']);
    const ids = worlds.flatMap(world => world.lessons.map(lesson => lesson.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('asks only answerable questions, with spaced pins', () => {
    const rng = seededRandom(11);
    for (const activity of activities) {
      if (activity.type === 'geo-map') {
        for (const round of buildMapRounds(activity, 'fr', mapContext, new Set(), rng)) {
          expect(round.options.length, round.subject).toBeGreaterThan(1);
          expect(round.options.filter(option => option.key === round.answerKey)).toHaveLength(1);
          const pins = round.options.map(option => mapContext.position(activity.set, option.id)!);
          if (activity.set !== 'continent') {
            expect(pins.every((pin, index) => pins.every((other, at) => at === index || Math.hypot(pin[0] - other[0], pin[1] - other[1]) > 5))).toBe(true);
          }
        }
      }
      if (activity.type === 'geo-quiz') {
        for (const lang of LANGS) {
          for (const round of buildQuizRounds(activity, lang, new Set(), rng)) {
            expect(round.options.length, `${activity.quiz} ${round.subject.id}`).toBe(activity.choices);
            expect(new Set(round.options.map(option => option.text)).size).toBe(round.options.length);
            expect(round.options.some(option => option.key === round.answerKey)).toBe(true);
          }
        }
      }
    }
  });

  it('asks capitals from 6 years only', () => {
    const asksCapital = activities.some(activity => activity.type === 'geo-quiz' && activity.quiz.includes('capital'));
    expect(asksCapital).toBe(band !== '4-5');
  });
});

describe('saved data', () => {
  it('keeps geography progress and the chosen geography language', () => {
    const data = parseAppData({
      version: 1,
      children: [{ id: 'c1', name: 'Sara', geoLang: 'ar' }],
      progress: { c1: { byLang: {}, seconds: {}, geo: { lessons: { 'geo:8-10:tunisia:1': { stars: 3, plays: 1, last: '' } }, items: {} } } }
    });
    expect(data.children[0].geoLang).toBe('ar');
    expect(data.progress.c1.geo?.lessons['geo:8-10:tunisia:1'].stars).toBe(3);
  });
});

describe('GeoMapGame', () => {
  it('finds an island on the map and records it', async () => {
    const record = vi.fn();
    const context: GameContext = {
      pack: PACKS.fr, band: '8-10', showMarks: true, phrases: PACKS.fr.phrases, phraseLang: 'fr',
      audio: { say: vi.fn(async () => undefined), stop: vi.fn(), subscribe: () => () => undefined } as unknown as AudioService,
      volume: 0, rng: seededRandom(3), weak: new Set(), record
    };
    const { container } = render(<GeoMapGame context={context} activity={{ type: 'geo-map', set: 'place', ids: ['djerba'], choices: 3 }} onDone={vi.fn()} />);
    await vi.waitFor(() => expect(container.querySelectorAll('.map-pin')).toHaveLength(3));
    expect(container.querySelector('.word.big')!.textContent).toBe('Djerba');
    for (const pin of container.querySelectorAll<HTMLButtonElement>('.map-pin')) {
      if (container.querySelector('.map-pin.right')) break;
      fireEvent.click(pin);
    }
    expect(record).toHaveBeenCalledWith('geo:place:djerba', expect.any(Boolean));
  });
});
