import type { Item } from '../index';
import type { GeoSet, LangCode, Localized } from '../types';
import countryRows from './countries.json';
import places from './tunisia.json';

export type ContinentId = 'AF' | 'EU' | 'AS' | 'NA' | 'SA' | 'OC' | 'AN';

export interface Country {
  code: string;
  continent: ContinentId;
  /** 1 = well known or neighbour (all ages), 2 = common (6+), 3 = all the others (8+). */
  level: 1 | 2 | 3;
  capital: Localized;
}

export interface Place {
  id: string;
  kind: 'city' | 'site' | 'island';
  region: 'greater-tunis' | 'north' | 'center' | 'south' | 'sites' | 'islands';
  emoji: string;
  name: Localized;
  fact: Localized;
}

export const COUNTRIES: Country[] = (countryRows as [string, ContinentId, 1 | 2 | 3, string, string, string, string][])
  .map(([code, continent, level, fr, en, ar, es]) => ({ code, continent, level, capital: { fr, en, ar, es } }));

export const PLACES = places as Place[];

export const CONTINENTS: { id: ContinentId; emoji: string; name: Localized; fact: Localized }[] = [
  { id: 'AF', emoji: '🦁', name: { fr: 'Afrique', en: 'Africa', ar: 'إِفْرِيقِيَا', es: 'África' },
    fact: { fr: 'Le continent de la Tunisie, avec le désert du Sahara et le Nil.', en: 'Tunisia’s continent, with the Sahara desert and the Nile.', ar: 'قَارَّةُ تُونِس، فِيهَا الصَّحْرَاءُ الْكُبْرَى وَنَهْرُ النِّيلِ.', es: 'El continente de Túnez, con el desierto del Sáhara y el Nilo.' } },
  { id: 'EU', emoji: '🏰', name: { fr: 'Europe', en: 'Europe', ar: 'أُورُوبَّا', es: 'Europa' },
    fact: { fr: 'Juste de l’autre côté de la mer Méditerranée.', en: 'Just across the Mediterranean Sea.', ar: 'عَلَى الضَّفَّةِ الْأُخْرَى مِنَ الْبَحْرِ الْمُتَوَسِّطِ.', es: 'Justo al otro lado del mar Mediterráneo.' } },
  { id: 'AS', emoji: '🐼', name: { fr: 'Asie', en: 'Asia', ar: 'آسِيَا', es: 'Asia' },
    fact: { fr: 'Le plus grand continent, avec l’Everest, la plus haute montagne du monde.', en: 'The biggest continent, with Everest, the highest mountain in the world.', ar: 'أَكْبَرُ الْقَارَّاتِ، فِيهَا إِيفْرِسْت أَعْلَى جَبَلٍ فِي الْعَالَمِ.', es: 'El continente más grande, con el Everest, la montaña más alta del mundo.' } },
  { id: 'NA', emoji: '🗽', name: { fr: 'Amérique du Nord', en: 'North America', ar: 'أَمْرِيكَا الشَّمَالِيَّةُ', es: 'América del Norte' },
    fact: { fr: 'On y trouve le Canada, les États-Unis et le Mexique.', en: 'You find Canada, the United States and Mexico there.', ar: 'تَجِدُ فِيهَا كَنَدَا وَالْوِلَايَاتِ الْمُتَّحِدَةَ وَالْمِكْسِيكَ.', es: 'Allí están Canadá, Estados Unidos y México.' } },
  { id: 'SA', emoji: '🦜', name: { fr: 'Amérique du Sud', en: 'South America', ar: 'أَمْرِيكَا الْجَنُوبِيَّةُ', es: 'América del Sur' },
    fact: { fr: 'La grande forêt d’Amazonie y pousse.', en: 'The great Amazon rainforest grows there.', ar: 'تَنْمُو فِيهَا غَابَةُ الْأَمَازُونِ الْكَبِيرَةُ.', es: 'Allí crece la gran selva del Amazonas.' } },
  { id: 'OC', emoji: '🦘', name: { fr: 'Océanie', en: 'Oceania', ar: 'أُوقْيَانُوسِيَا', es: 'Oceanía' },
    fact: { fr: 'L’Australie et des milliers d’îles ; les kangourous y vivent.', en: 'Australia and thousands of islands; kangaroos live there.', ar: 'أُسْتُرَالِيَا وَآلَافُ الْجُزُرِ، وَفِيهَا يَعِيشُ الْكَنْغَرُ.', es: 'Australia y miles de islas; allí viven los canguros.' } },
  { id: 'AN', emoji: '🐧', name: { fr: 'Antarctique', en: 'Antarctica', ar: 'الْقَارَّةُ الْقُطْبِيَّةُ الْجَنُوبِيَّةُ', es: 'Antártida' },
    fact: { fr: 'Le continent de la glace, tout au sud, où vivent les manchots.', en: 'The continent of ice, far to the south, where penguins live.', ar: 'قَارَّةُ الْجَلِيدِ فِي أَقْصَى الْجَنُوبِ، حَيْثُ تَعِيشُ الْبَطَارِيقُ.', es: 'El continente del hielo, al sur, donde viven los pingüinos.' } }
];

export interface GeoPhrases {
  title: string;
  find: string;
  flag: string;
  capital: string;
  countryOfCapital: string;
  continent: string;
  fact: string;
  capitalLabel: string;
}

export const GEO_PHRASES: Record<LangCode, GeoPhrases> = {
  fr: {
    title: 'Géographie', find: 'Trouve sur la carte : {x}', flag: 'Quel pays a ce drapeau ?', capital: '{x} : quelle est sa capitale ?',
    countryOfCapital: '{x} : c’est la capitale de quel pays ?', continent: '{x} : sur quel continent ?', fact: 'De quel endroit s’agit-il ?', capitalLabel: 'Capitale'
  },
  en: {
    title: 'Geography', find: 'Find on the map: {x}', flag: 'Which country has this flag?', capital: '{x}: what is its capital?',
    countryOfCapital: '{x} is the capital of which country?', continent: '{x}: which continent?', fact: 'Which place is it?', capitalLabel: 'Capital'
  },
  ar: {
    title: 'الْجُغْرَافِيَا', find: 'اِبْحَثْ عَلَى الْخَرِيطَةِ: {x}', flag: 'أَيُّ بَلَدٍ لَهُ هٰذَا الْعَلَمُ؟', capital: 'مَا عَاصِمَةُ {x}؟',
    countryOfCapital: '{x} عَاصِمَةُ أَيِّ بَلَدٍ؟', continent: '{x}: فِي أَيِّ قَارَّةٍ؟', fact: 'أَيُّ مَكَانٍ هٰذَا؟', capitalLabel: 'الْعَاصِمَةُ'
  },
  es: {
    title: 'Geografía', find: 'Busca en el mapa: {x}', flag: '¿Qué país tiene esta bandera?', capital: '{x}: ¿cuál es su capital?',
    countryOfCapital: '¿{x} es la capital de qué país?', continent: '{x}: ¿en qué continente?', fact: '¿Qué lugar es?', capitalLabel: 'Capital'
  }
};

/** Flag emoji of an ISO code (regional indicator letters). */
export const flagOf = (code: string) => String.fromCodePoint(...[...code].map(letter => 0x1f1e6 + letter.charCodeAt(0) - 65));

/** Shorter or clearer names than the browser's ones. */
const NAMES: Record<string, Localized> = {
  CD: { fr: 'RD Congo', en: 'DR Congo', ar: 'جمهورية الكونغو الديمقراطية', es: 'RD del Congo' },
  CG: { fr: 'Congo', en: 'Congo', ar: 'الكونغو', es: 'Congo' },
  MM: { fr: 'Birmanie', en: 'Myanmar', ar: 'ميانمار', es: 'Birmania' },
  PS: { fr: 'Palestine', en: 'Palestine', ar: 'فلسطين', es: 'Palestina' }
};

const displayNames = new Map<LangCode, Intl.DisplayNames>();

export function countryName(code: string, lang: LangCode): string {
  if (NAMES[code]) return NAMES[code][lang];
  let names = displayNames.get(lang);
  if (!names) displayNames.set(lang, names = new Intl.DisplayNames([lang], { type: 'region' }));
  return names.of(code) ?? code;
}

export const countryByCode = (code: string) => COUNTRIES.find(country => country.code === code)!;
export const placeById = (id: string) => PLACES.find(place => place.id === id)!;
export const continentById = (id: string) => CONTINENTS.find(continent => continent.id === id)!;

/** An item of the geography games; `key` records progress (`geo:country:TN`). */
export function geoItem(set: GeoSet, id: string, lang: LangCode): Item {
  const [text, emoji] = set === 'country' ? [countryName(id, lang), flagOf(id)]
    : set === 'place' ? [placeById(id).name[lang], placeById(id).emoji]
      : [continentById(id).name[lang], continentById(id).emoji];
  return { key: `geo:${set}:${id}`, kind: 'phrase', id, text, speech: text, picture: { emoji } };
}
