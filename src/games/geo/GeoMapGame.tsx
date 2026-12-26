import { useMemo } from 'preact/hooks';
import { countryByCode, GEO_PHRASES, type ContinentId } from '../../content/geo';
import type { Activity, GeoSet } from '../../content/types';
import { continentPath, MapView, useMap, type MapPin, type MapShape, type TunisiaData, type WorldData } from '../../ui/GeoMap';
import { Emoji } from '../../ui/Picture';
import { replayButton } from '../ChoiceBoard';
import { instruction, type GameContext, type GameResult } from '../speech';
import { useRounds, type Round } from '../useRounds';
import { buildMapRounds, type MapContext, type MapRound } from './logic';
import { geoText } from './GeoQuizGame';

type MapActivity = Extract<Activity, { type: 'geo-map' }>;

const CONTINENT_IDS: ContinentId[] = ['AF', 'EU', 'AS', 'NA', 'SA', 'OC', 'AN'];

function mapContext(data: WorldData | TunisiaData): MapContext {
  const world = data as WorldData;
  return {
    position: (set, id) => set === 'place' ? (data as TunisiaData).places[id]
      : set === 'country' ? world.countries[id]?.pin : world.continents[id as ContinentId].pin,
    viewWidth: (set, id) => set === 'country' ? world.continents[countryByCode(id).continent].view[2] : data.width
  };
}

/** Background shapes of a map, the candidate areas clickable. */
export function mapShapes(set: GeoSet, data: WorldData | TunisiaData, marked: Record<string, string>, onPick: (id: string) => void): MapShape[] {
  if (set === 'place') {
    const tunisia = data as TunisiaData;
    return [{ key: 'neighbors', d: tunisia.land, tone: 'geo-neighbor' }, { key: 'tunisia', d: tunisia.tunisia, tone: 'geo-tunisia' }];
  }
  const world = data as WorldData;
  const continents = CONTINENT_IDS.map(id => ({
    key: id,
    d: continentPath(world, id),
    tone: set === 'continent' ? `geo-cont geo-${id} ${marked[id] ?? ''}` : 'geo-land',
    ...(set === 'continent' && id in marked ? { onClick: () => onPick(id) } : {})
  }));
  if (set === 'continent') return continents;
  return [...continents, ...Object.entries(marked).filter(([code]) => world.countries[code])
    .map(([code, state]) => ({ key: code, d: world.countries[code].d, tone: `geo-option ${state}`, onClick: () => onPick(code) }))];
}

export const viewOf = (set: GeoSet, data: WorldData | TunisiaData, id: string) =>
  set === 'country' ? (data as WorldData).continents[countryByCode(id).continent].view : [0, 0, data.width, data.height];

function MapBoard({ context, activity, data, onDone }: {
  context: GameContext; activity: MapActivity; data: WorldData | TunisiaData; onDone(result: GameResult): void;
}) {
  const { code, dir } = context.pack;
  const { set } = activity;
  const rounds = useMemo<(Round & MapRound)[]>(() => {
    const map = mapContext(data);
    return buildMapRounds(activity, code, map, context.weak, context.rng).map(round => {
      const answer = round.options.find(option => option.key === round.answerKey)!;
      return {
        ...round,
        recordKey: round.answerKey,
        prompt: [{ text: GEO_PHRASES[code].find.replace('{x}', answer.text), lang: context.pack.speechLang }],
        hint: instruction(context, 'thisIs', answer),
        confirm: [{ text: answer.speech, lang: context.pack.speechLang }]
      };
    });
  }, [activity]);
  const { index, round, choose, stateOf, replay } = useRounds(context, rounds, onDone);
  if (!round) return null;

  const answer = round.options.find(option => option.key === round.answerKey)!;
  const places = mapContext(data);
  const marked = Object.fromEntries(round.options.map(option => [option.id, stateOf(option)]));
  const pick = (id: string) => {
    const option = round.options.find(candidate => candidate.id === id);
    if (option) void choose(option);
  };
  const pins: MapPin[] = round.options.map((option, position) => ({
    key: `${index}-${option.key}`,
    at: places.position(set, option.id)!,
    state: stateOf(option),
    content: <span aria-hidden="true">{stateOf(option) === 'right' ? '✅' : '📍'}</span>,
    label: `📍 ${position + 1}`,
    disabled: stateOf(option) === 'wrong',
    onClick: () => void choose(option)
  }));

  return (
    <div class="game geo-map-game">
      <div class="stimulus geo-stimulus">
        {set !== 'place' && <Emoji emoji={answer.picture!.emoji!} size="lg" />}
        <span class="word big" lang={code} dir={dir}>{geoText(context, answer.text)}</span>
        {replayButton(replay)}
      </div>
      <MapView view={viewOf(set, data, round.subject)} shapes={mapShapes(set, data, marked, pick)} pins={pins} />
      <p class="round-count" aria-hidden="true">{index + 1} / {rounds.length}</p>
    </div>
  );
}

/** "Find it on the map": continents, countries of a continent, or places of Tunisia. */
export function GeoMapGame({ context, activity, onDone }: { context: GameContext; activity: MapActivity; onDone(result: GameResult): void }) {
  const data = useMap(activity.set === 'place' ? 'tunisia' : 'world');
  if (!data) return <div class="game geo-map-game" />;
  return <MapBoard context={context} activity={activity} data={data} onDone={onDone} />;
}
