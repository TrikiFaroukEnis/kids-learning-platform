import { useEffect, useState } from 'preact/hooks';
import { continentById, countryByCode, GEO_PHRASES, geoItem, placeById, type ContinentId } from '../../content/geo';
import type { Activity } from '../../content/types';
import { MapView, useMap, type MapPin } from '../../ui/GeoMap';
import { Emoji } from '../../ui/Picture';
import { roundStart, type GameContext, type GameResult } from '../speech';
import { mapShapes, viewOf } from './GeoMapGame';
import { geoText } from './GeoQuizGame';

type ExploreActivity = Extract<Activity, { type: 'geo-explore' }>;

/** Discover continents, countries (flag and capital) or places of Tunisia, one card at a time, shown on the map. */
export function GeoExplore({ context, activity, onDone }: { context: GameContext; activity: ExploreActivity; onDone(result: GameResult): void }) {
  const { code, dir } = context.pack;
  const { set } = activity;
  const [index, setIndex] = useState(0);
  const data = useMap(set === 'place' ? 'tunisia' : 'world');
  const id = activity.ids[index];
  const item = geoItem(set, id, code);
  const capital = set === 'country' ? countryByCode(id).capital[code] : undefined;
  const detail = capital ? `${GEO_PHRASES[code].capitalLabel} : ${capital}`
    : set === 'place' ? placeById(id).fact[code] : set === 'continent' ? continentById(id as ContinentId).fact[code] : '';

  const present = (options = {}) => void context.audio.say(
    [item.speech, detail].filter(Boolean).map(text => ({ text, lang: context.pack.speechLang, caption: false })), options);
  useEffect(() => present(roundStart(index)), [index]);

  const next = () => index + 1 < activity.ids.length ? setIndex(index + 1) : onDone({ correct: 0, total: 0 });
  const position = (other: string) => !data ? undefined : set === 'place' ? (data as { places: Record<string, number[]> }).places[other]
    : set === 'country' ? (data as { countries: Record<string, { pin: number[] }> }).countries[other]?.pin
      : (data as { continents: Record<string, { pin: number[] }> }).continents[other].pin;
  const view = data && viewOf(set, data, id);
  // Overlapping pins of small neighbours are hidden (the current one is always shown; ▶ visits them all).
  const gap = view ? view[2] / 12 : 0;
  const pins: MapPin[] = [];
  for (const [other, at] of [[id, index] as const, ...activity.ids.map((other, at) => [other, at] as const).filter(([other]) => other !== id)]) {
    const point = position(other);
    if (!point || pins.some(pin => Math.hypot(pin.at[0] - point[0], pin.at[1] - point[1]) < gap)) continue;
    const option = geoItem(set, other, code);
    pins.push({
      key: other, at: point, state: at === index ? 'current' : '', label: option.text,
      content: <Emoji emoji={option.picture!.emoji!} size="sm" />, onClick: () => at === index ? present() : setIndex(at)
    });
  }

  return (
    <div class="game geo-explore-game">
      {data && <MapView view={view!} shapes={mapShapes(set, data, { [id]: 'current' }, () => present())} pins={pins} />}
      <button type="button" class="geo-card" onClick={() => present()} dir={dir}>
        <Emoji emoji={item.picture!.emoji!} size="lg" />
        <span class="geo-card-text" lang={code}>
          <span class="word big">{geoText(context, item.text)}</span>
          {detail && <span class="geo-detail">{geoText(context, detail)}</span>}
        </span>
      </button>
      <button type="button" class="next-big" onClick={next} aria-label="▶">
        <span aria-hidden="true">{dir === 'rtl' ? '◀' : '▶'}</span>
      </button>
      <p class="round-count" aria-hidden="true">{index + 1} / {activity.ids.length}</p>
    </div>
  );
}
