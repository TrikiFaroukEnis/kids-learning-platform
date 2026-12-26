// Builds the SVG maps of the geography section from Natural Earth data (public domain, npm world-atlas).
//   node tools/build-maps.mjs
// Output: src/content/geo/maps/world.json (continents and countries) and tunisia.json (with the places of tunisia.json).
import { readFileSync, writeFileSync } from 'node:fs';
import { geoArea, geoMercator, geoNaturalEarth1, geoPath } from 'd3-geo';
import countryCodes from 'i18n-iso-countries';
import { feature, merge } from 'topojson-client';

const root = new URL('../', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

/** Maps follow the Tunisian school convention: territory id (ISO numeric) → ids merged into it. */
const MERGED = {
  '275': ['376'], // Palestine
  '504': ['732'] // Morocco, with the Western Sahara
};

const atlas = resolution => {
  const topology = read(`node_modules/world-atlas/countries-${resolution}.json`);
  const absorbed = new Set(Object.values(MERGED).flat());
  const geometries = topology.objects.countries.geometries;
  return feature(topology, topology.objects.countries).features
    .filter(item => !absorbed.has(item.id))
    .map(item => {
      const sources = MERGED[item.id];
      if (!sources) return item;
      // `merge` removes the inner borders between the merged territories.
      return { ...item, geometry: merge(topology, geometries.filter(geometry => [item.id, ...sources].includes(geometry.id))) };
    });
};

/** Territories that are not in the country list, only drawn. */
const OTHER_LAND = {
  Somaliland: 'AF', Greenland: 'NA', 'Puerto Rico': 'NA', 'Falkland Is.': 'SA', 'New Caledonia': 'OC',
  Taiwan: 'AS', Kosovo: 'EU', 'N. Cyprus': 'EU', Antarctica: 'AN', 'Fr. S. Antarctic Lands': 'AN'
};
const CONTINENT_BOXES = {
  AF: [[-19, -36], [53, 38]], EU: [[-25, 34], [45, 71]], AS: [[25, -11], [150, 60]], NA: [[-168, 7], [-52, 75]],
  SA: [[-83, -56], [-34, 13]], OC: [[110, -48], [180, 2]], AN: [[-180, -90], [180, -60]]
};
const CONTINENT_PINS = { AF: [18, 5], EU: [18, 52], AS: [92, 45], NA: [-102, 45], SA: [-60, -12], OC: [135, -25], AN: [20, -73] };
/** Pins whose centroid would be misleading (the European part of Russia is wider than the Europe view). */
const COUNTRY_PINS = { RU: [39, 56] };

const polygonsOf = geometry => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;

/** Keeps the part of a ring on one side of a meridian (Sutherland–Hodgman). */
function clipRing(ring, meridian, keepWest) {
  const inside = ([lon]) => keepWest ? lon <= meridian : lon >= meridian;
  const output = [];
  for (let index = 0; index < ring.length; index++) {
    const current = ring[index];
    const previous = ring[(index + ring.length - 1) % ring.length];
    const cross = () => {
      const ratio = (meridian - previous[0]) / (current[0] - previous[0]);
      return [meridian, previous[1] + ratio * (current[1] - previous[1])];
    };
    if (inside(current)) {
      if (!inside(previous)) output.push(cross());
      output.push(current);
    } else if (inside(previous)) output.push(cross());
  }
  if (output.length) output.push(output[0]);
  return output;
}

/** Continent of each polygon: overseas parts and Asian Russia go to their own continent. */
function partsOf(code, continent, geometry) {
  const polygons = polygonsOf(geometry);
  if (code === 'FR') return polygons.map(polygon => [polygon[0][0][0] < -30 ? 'SA' : continent, polygon]);
  if (code !== 'RU') return polygons.map(polygon => [continent, polygon]);
  return polygons.flatMap(polygon => {
    // Russia crosses the antimeridian: longitudes are unwrapped (-170 → 190) before cutting at the Urals.
    const unwrapped = polygon.map(ring => ring.map(([lon, lat]) => [lon < 0 ? lon + 360 : lon, lat]));
    return [['EU', true], ['AS', false]]
      .map(([side, west]) => [side, unwrapped.map(ring => clipRing(ring, 60, west)).filter(ring => ring.length > 3)])
      .filter(([, rings]) => rings.length);
  });
}

function buildWorld() {
  const countries = read('src/content/geo/countries.json');
  const continentOf = new Map(countries.map(([code, continent]) => [code, continent]));
  const projection = geoNaturalEarth1().fitWidth(1000, { type: 'Sphere' });
  const path = geoPath(projection).digits(1);
  const height = Math.ceil(path.bounds({ type: 'Sphere' })[1][1]);
  const continents = Object.fromEntries(Object.keys(CONTINENT_BOXES).map(id => [id, { other: '' }]));
  const shapes = {};
  for (const item of atlas('110m')) {
    const code = countryCodes.numericToAlpha2(item.id) ?? '';
    const listed = continentOf.get(code);
    const continent = listed ?? OTHER_LAND[item.properties.name];
    if (!continent) throw new Error(`No continent for ${item.properties.name} (${code})`);
    const parts = partsOf(code, continent, item.geometry);
    const inverted = parts.filter(([, polygon]) => geoArea({ type: 'Polygon', coordinates: polygon }) > 2 * Math.PI);
    if (inverted.length) throw new Error(`Inverted polygon (it would cover the globe): ${item.properties.name}`);
    // A continent is drawn from its countries plus `other`: territories and parts of countries listed elsewhere.
    for (const [id, polygon] of parts) if (id !== listed) continents[id].other += path({ type: 'Polygon', coordinates: polygon });
    if (!listed) continue;
    const own = parts.filter(([id]) => id === listed).map(([, polygon]) => ({ type: 'Polygon', coordinates: polygon }));
    const largest = own.sort((left, right) => geoArea(right) - geoArea(left))[0];
    shapes[code] = {
      d: path({ type: 'MultiPolygon', coordinates: own.map(polygon => polygon.coordinates) }),
      pin: (COUNTRY_PINS[code] ? projection(COUNTRY_PINS[code]) : path.centroid(largest)).map(Math.round)
    };
  }
  for (const [id, [[west, south], [east, north]]] of Object.entries(CONTINENT_BOXES)) {
    const points = [];
    for (let step = 0; step <= 10; step++) {
      const lon = west + (east - west) * step / 10;
      const lat = south + (north - south) * step / 10;
      points.push(projection([lon, south]), projection([lon, north]), projection([west, lat]), projection([east, lat]));
    }
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    continents[id].view = [x, y, Math.max(...xs) - x, Math.max(...ys) - y].map(Math.round);
    continents[id].pin = projection(CONTINENT_PINS[id]).map(Math.round);
  }
  return { width: 1000, height, continents, countries: shapes };
}

function buildTunisia() {
  const places = read('src/content/geo/tunisia.json');
  const features = atlas('10m');
  const tunisia = features.find(item => item.id === '788');
  const [width, height] = [600, 900];
  const projection = geoMercator().fitExtent([[40, 30], [width - 40, height - 30]], {
    type: 'FeatureCollection',
    features: [tunisia, { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: places.map(place => [place.lon, place.lat]) } }]
  });
  projection.clipExtent([[0, 0], [width, height]]);
  const path = geoPath(projection).digits(1);
  const land = features.filter(item => ['012', '434', '380', '470'].includes(item.id)).map(item => path(item) ?? '').join('');
  return {
    width, height, land, tunisia: path(tunisia),
    places: Object.fromEntries(places.map(place => [place.id, projection([place.lon, place.lat]).map(Math.round)]))
  };
}

const world = buildWorld();
// The curriculum needs to know which countries have a shape, without loading the whole map.
writeFileSync(new URL('src/content/geo/maps/shapes.json', root), `${JSON.stringify(Object.keys(world.countries).sort())}\n`);
for (const [name, map] of [['world', world], ['tunisia', buildTunisia()]]) {
  const json = JSON.stringify(map);
  writeFileSync(new URL(`src/content/geo/maps/${name}.json`, root), `${json}\n`);
  console.log(`${name}.json: ${Math.round(json.length / 1024)} KB${map.countries ? `, ${Object.keys(map.countries).length} countries` : ''}`);
}
