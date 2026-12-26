import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { COUNTRIES, type ContinentId } from '../content/geo';

export interface WorldData {
  width: number;
  height: number;
  continents: Record<ContinentId, { other: string; view: number[]; pin: number[] }>;
  countries: Record<string, { d: string; pin: number[] }>;
}

export interface TunisiaData {
  width: number;
  height: number;
  land: string;
  tunisia: string;
  places: Record<string, number[]>;
}

interface Maps {
  world: WorldData;
  tunisia: TunisiaData;
}

const LOADERS: { [name in keyof Maps]: () => Promise<{ default: unknown }> } = {
  world: () => import('../content/geo/maps/world.json'),
  tunisia: () => import('../content/geo/maps/tunisia.json')
};

const loaded: Partial<Maps> = {};

export async function loadMap<N extends keyof Maps>(name: N): Promise<Maps[N]> {
  loaded[name] ??= (await LOADERS[name]()).default as Maps[N];
  return loaded[name] as Maps[N];
}

/** Maps are only downloaded when the geography section is opened. */
export function useMap<N extends keyof Maps>(name: N): Maps[N] | undefined {
  const [, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!loaded[name]) void loadMap(name).then(() => alive && setVersion(version => version + 1));
    return () => { alive = false; };
  }, [name]);
  return loaded[name] as Maps[N] | undefined;
}

export const continentPath = (world: WorldData, id: ContinentId) =>
  COUNTRIES.filter(country => country.continent === id).map(country => world.countries[country.code]?.d ?? '').join('') + world.continents[id].other;

export interface MapShape {
  key: string;
  d: string;
  tone: string;
  onClick?: () => void;
}

export interface MapPin {
  key: string;
  at: number[];
  state: string;
  content: ComponentChildren;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}

/** An SVG map with real buttons over it (large touch targets, whatever the zoom). */
export function MapView({ view, shapes, pins }: { view: number[]; shapes: MapShape[]; pins: MapPin[] }) {
  const [x, y, width, height] = view;
  return (
    <div class={`geo-map ${width < height ? 'tall' : ''}`} style={{ '--ratio': width / height }} dir="ltr">
      <svg viewBox={view.join(' ')} aria-hidden="true">
        {shapes.map(shape => <path key={shape.key} class={`geo-shape ${shape.tone}`} d={shape.d} onClick={shape.onClick} />)}
      </svg>
      {pins.map(pin => (
        <button key={pin.key} type="button" class={`map-pin ${pin.state}`} disabled={pin.disabled} onClick={pin.onClick} aria-label={pin.label}
          style={{ left: `${((pin.at[0] - x) / width) * 100}%`, top: `${((pin.at[1] - y) / height) * 100}%` }}>
          {pin.content}
        </button>
      ))}
    </div>
  );
}
