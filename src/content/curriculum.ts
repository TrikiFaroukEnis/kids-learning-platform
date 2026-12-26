import { DIALOGUES } from './dialogues';
import { idsOf } from './index';
import { questionRef, sentenceTokens, STORIES } from './stories';
import { hasPicture, type Activity, type AgeBand, type Category, type ItemKind, type LangCode, type LanguagePack, type Lesson, type Localized, type Tone, type Track, type Word, type World } from './types';

interface ThemeDefinition {
  id: string;
  categories: Category[];
  icon: string;
  tone: Tone;
  title: Localized;
}

export const THEMES: readonly ThemeDefinition[] = [
  { id: 'animals', categories: ['animal'], icon: '🦁', tone: 'green', title: { fr: 'Les animaux', ar: 'الحيوانات', en: 'Animals', es: 'Los animales' } },
  { id: 'food', categories: ['food'], icon: '🍎', tone: 'sand', title: { fr: 'À table', ar: 'الطعام', en: 'Food', es: 'La comida' } },
  { id: 'home', categories: ['home', 'toy'], icon: '🏠', tone: 'lilac', title: { fr: 'La maison', ar: 'البيت', en: 'Home', es: 'La casa' } },
  { id: 'body', categories: ['body', 'clothing'], icon: '👕', tone: 'sky', title: { fr: 'Mon corps, mes habits', ar: 'جسمي وملابسي', en: 'Body & clothes', es: 'Mi cuerpo y mi ropa' } },
  { id: 'nature', categories: ['nature'], icon: '🌳', tone: 'mint', title: { fr: 'La nature', ar: 'الطبيعة', en: 'Nature', es: 'La naturaleza' } },
  { id: 'people', categories: ['family', 'school'], icon: '🧑‍🏫', tone: 'blue', title: { fr: 'Les gens, l’école', ar: 'الناس والمدرسة', en: 'People & school', es: 'La gente y la escuela' } },
  { id: 'travel', categories: ['transport'], icon: '🚗', tone: 'terracotta', title: { fr: 'En route', ar: 'المواصلات', en: 'Transport', es: 'Los transportes' } },
  { id: 'colors', categories: ['color', 'number'], icon: '🎨', tone: 'gold', title: { fr: 'Couleurs et nombres', ar: 'الألوان والأعداد', en: 'Colours & numbers', es: 'Colores y números' } },
  { id: 'actions', categories: ['action'], icon: '🏃', tone: 'terracotta', title: { fr: 'Les actions', ar: 'الأفعال', en: 'Actions', es: 'Las acciones' } },
  { id: 'describe', categories: ['quality'], icon: '😀', tone: 'gold', title: { fr: 'Décrire', ar: 'الصفات', en: 'Describing words', es: 'Describir' } },
  { id: 'places', categories: ['place'], icon: '🏙️', tone: 'sky', title: { fr: 'Les lieux', ar: 'الأماكن', en: 'Places', es: 'Los lugares' } },
  { id: 'time', categories: ['time'], icon: '⏰', tone: 'lilac', title: { fr: 'Le temps qui passe', ar: 'الوقت', en: 'Time', es: 'El tiempo' } },
  { id: 'everyday', categories: ['daily', 'misc'], icon: '🧺', tone: 'mint', title: { fr: 'La vie de tous les jours', ar: 'الحياة اليومية', en: 'Everyday life', es: 'La vida diaria' } }
];

const READ_TITLE: Localized = { fr: 'Lire', ar: 'اقرأ', en: 'Read', es: 'Leer' };

interface BandRules {
  lessonSize: number;
  levels: number[];
  choices: number;
  rounds: number;
  lettersPerLesson: number;
}

const BAND_RULES: Record<AgeBand, BandRules> = {
  '4-5': { lessonSize: 5, levels: [1, 2, 3], choices: 2, rounds: 5, lettersPerLesson: 3 },
  '6-7': { lessonSize: 6, levels: [1, 2], choices: 3, rounds: 6, lettersPerLesson: 4 },
  '8-10': { lessonSize: 8, levels: [1, 2, 3], choices: 4, rounds: 8, lettersPerLesson: 7 },
  '11-12': { lessonSize: 8, levels: [2, 3], choices: 4, rounds: 8, lettersPerLesson: 7 }
};

/** A long theme continues in a second world further down the map, so the map alternates themes. */
const LESSONS_PER_WORLD = 8;

const chunk = <T>(items: readonly T[], size: number): T[][] => {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  if (groups.length > 1 && groups[groups.length - 1].length < Math.ceil(size / 2)) {
    groups[groups.length - 2].push(...groups.pop()!);
  }
  return groups;
};

const numbered = (title: Localized, part: number): Localized =>
  Object.fromEntries(Object.entries(title).map(([lang, text]) => [lang, `${text} ${part}`])) as Localized;

/** Splits a theme into worlds of LESSONS_PER_WORLD lessons ("Animals", "Animals 2"…). */
function worldParts(base: Omit<World, 'lessons'>, lessons: Lesson[]): World[] {
  if (lessons.length === 0) return [];
  return chunk(lessons, LESSONS_PER_WORLD).map((part, index) => ({
    ...base, id: index ? `${base.id}-${index + 1}` : base.id, title: index ? numbered(base.title, index + 1) : base.title, lessons: part
  }));
}

/** First worlds of every theme, then the second ones…: the child meets all themes early. */
const byPart = (themes: World[][]): World[] =>
  Array.from({ length: Math.max(0, ...themes.map(parts => parts.length)) }, (_, part) => themes.flatMap(parts => parts[part] ?? [])).flat();

/** Words of a theme for an age band: with a picture (picture games) or without (reading games). */
function themeWords(pack: LanguagePack, theme: ThemeDefinition, rules: BandRules, withPicture: boolean): Word[] {
  return pack.words
    .filter(word => theme.categories.includes(word.category) && rules.levels.includes(word.level) && hasPicture(word) === withPicture)
    .sort((left, right) => left.level - right.level || [...left.text].length - [...right.text].length || left.id.localeCompare(right.id));
}

function spellableIds(pack: LanguagePack, band: AgeBand, words: Word[]): string[] {
  return words.filter(word => {
    const letters = pack.spellingOf(word);
    return !letters.some(letter => /[\s'’-]/.test(letter)) && letters.length <= (band === '6-7' ? 4 : 9);
  }).map(word => word.id);
}

/** Picture games: each word is asked once per game (rounds = number of words), several games per lesson. */
function wordActivities(band: AgeBand, track: Track, words: Word[], rules: BandRules, pack: LanguagePack, index: number): Activity[] {
  const pool = words.map(word => word.id);
  const rounds = pool.length;
  const choices = Math.min(rules.choices + (band === '4-5' && index > 0 ? 1 : 0), pool.length);
  const spellable = spellableIds(pack, band, words);
  const spell = (extraTiles: number): Activity[] => spellable.length >= 2
    ? [{ type: 'spell', pool: spellable, rounds: Math.min(spellable.length, band === '6-7' ? 3 : 4), extraTiles }] : [];
  switch (band) {
    case '4-5':
      return [
        { type: 'listen-tap', kind: 'word', pool, rounds, choices, showText: false },
        { type: 'memory', kind: 'picture-picture', pool, pairs: Math.min(pool.length, 3 + Math.min(index, 1)) },
        { type: 'listen-tap', kind: 'word', pool, rounds, choices: Math.min(choices + 1, pool.length), showText: false }
      ];
    case '6-7':
      return track === 'reading'
        ? [
          { type: 'listen-tap', kind: 'word', pool, rounds, choices, showText: true },
          { type: 'picture-word', pool, rounds, choices },
          ...spell(0)
        ]
        : [
          { type: 'listen-tap', kind: 'word', pool, rounds, choices, showText: false },
          { type: 'memory', kind: 'picture-word', pool, pairs: Math.min(pool.length, 4) },
          { type: 'picture-word', pool, rounds, choices }
        ];
    case '8-10':
      return [
        { type: 'picture-word', pool, rounds, choices },
        { type: 'dictation', pool, rounds, choices },
        ...spell(1),
        { type: 'memory', kind: 'picture-word', pool, pairs: Math.min(pool.length, 5) }
      ];
    case '11-12':
      return [
        spellable.length >= 2
          ? { type: 'free-dictation', pool: spellable, rounds: Math.min(spellable.length, 4) }
          : { type: 'dictation', pool, rounds, choices },
        ...spell(2),
        { type: 'picture-word', pool, rounds, choices }
      ];
  }
}

/** Reading games for words without a picture: hear and pick the written word, spell it, find its meaning. */
function readingActivities(band: AgeBand, words: Word[], rules: BandRules, pack: LanguagePack, help: LanguagePack | undefined): Activity[] {
  const pool = words.map(word => word.id);
  const choices = Math.min(band === '6-7' ? 3 : rules.choices, pool.length);
  const spellable = spellableIds(pack, band, words);
  const meaning = help && band !== '6-7' ? pool.filter(id => help.words.some(word => word.id === id)) : [];
  return [
    { type: 'dictation', pool, rounds: pool.length, choices },
    ...(spellable.length >= 2
      ? [{ type: 'spell', pool: spellable, rounds: Math.min(spellable.length, band === '6-7' ? 3 : 4), extraTiles: band === '6-7' ? 0 : band === '8-10' ? 1 : 2 } as Activity]
      : []),
    ...(help && meaning.length >= 3
      ? [{ type: 'meaning', pool: meaning, rounds: meaning.length, choices: Math.min(band === '11-12' ? 4 : 3, meaning.length), help: help.code } as Activity]
      : [])
  ];
}

function themeWorlds(pack: LanguagePack, band: AgeBand, track: Track, theme: ThemeDefinition, rules: BandRules): World[] {
  const words = themeWords(pack, theme, rules, true);
  if (words.length < 3) return [];
  const lessons = chunk(words, rules.lessonSize).map((group, index) => ({
    id: `${pack.code}:${band}:${theme.id}:${index + 1}`,
    badge: group[0].emoji ?? theme.icon,
    badgeIsText: false,
    activities: wordActivities(band, track, group, rules, pack, index)
  }));
  return worldParts({ id: theme.id, title: theme.title, icon: theme.icon, tone: theme.tone }, lessons);
}

/** Words without a picture, for children who read (6–7 reading path, every path from 8 on). */
function readingWorlds(pack: LanguagePack, band: AgeBand, theme: ThemeDefinition, rules: BandRules, help: LanguagePack | undefined): World[] {
  const words = themeWords(pack, theme, rules, false);
  if (words.length < 3) return [];
  const lessons = chunk(words, rules.lessonSize).map((group, index) => ({
    id: `${pack.code}:${band}:read-${theme.id}:${index + 1}`,
    badge: pack.displayText(group[0], true),
    badgeIsText: true,
    activities: readingActivities(band, group, rules, pack, help)
  }));
  const title = Object.fromEntries(Object.entries(theme.title).map(([lang, text]) => [lang, `${READ_TITLE[lang as LangCode]} · ${text}`])) as Localized;
  return worldParts({ id: `read-${theme.id}`, title, icon: theme.icon, tone: theme.tone }, lessons);
}

function letterActivities(band: AgeBand, pack: LanguagePack, letterIds: string[], rules: BandRules): Activity[] {
  const firstLetterWords = pack.words.filter(word => {
    const first = pack.firstLetterOf(word);
    return hasPicture(word) && first !== undefined && letterIds.includes(first);
  }).map(word => word.id);
  const choices = Math.min(rules.choices, letterIds.length);
  const firstLetter: Activity[] = firstLetterWords.length >= 2
    ? [{ type: 'first-letter', pool: firstLetterWords, rounds: Math.min(rules.rounds, firstLetterWords.length), choices: Math.max(choices, 3) }]
    : [];
  const pairs = Math.min(letterIds.length, 4);
  if (band === '4-5') {
    return [
      { type: 'discover', kind: 'letter', items: letterIds, syllables: false },
      { type: 'listen-tap', kind: 'letter', pool: letterIds, rounds: rules.rounds, choices, showText: true },
      { type: 'memory', kind: 'letter-picture', pool: letterIds, pairs }
    ];
  }
  if (band === '6-7') {
    const syllables = pack.syllables.filter(syllable => !syllable.long && letterIds.includes(syllable.letterId));
    return [
      { type: 'discover', kind: 'letter', items: letterIds, syllables: syllables.length > 0 },
      syllables.length
        ? { type: 'listen-tap', kind: 'syllable', pool: syllables.map(syllable => syllable.id), rounds: 8, choices: 3, showText: true }
        : { type: 'listen-tap', kind: 'letter', pool: letterIds, rounds: rules.rounds, choices, showText: true },
      ...firstLetter,
      { type: 'memory', kind: 'letter-picture', pool: letterIds, pairs }
    ];
  }
  return [
    { type: 'listen-tap', kind: 'letter', pool: letterIds, rounds: rules.rounds, choices, showText: true },
    ...firstLetter
  ];
}

const LETTER_WORLD_TITLES: Localized[] = [
  { fr: 'Les lettres', ar: 'الحروف', en: 'Letters', es: 'Las letras' },
  { fr: 'Les lettres (suite)', ar: 'الحروف (تابع)', en: 'More letters', es: 'Más letras' }
];

function letterWorlds(pack: LanguagePack, band: AgeBand, rules: BandRules): World[] {
  const groups = chunk(pack.letters.map(letter => letter.id), rules.lettersPerLesson);
  const lessons: Lesson[] = groups.map((letterIds, index) => ({
    id: `${pack.code}:${band}:letters:${index + 1}`,
    badge: letterIds.map(id => pack.letters.find(letter => letter.id === id)!.char).join(' '),
    badgeIsText: true,
    activities: letterActivities(band, pack, letterIds, rules)
  }));
  const halves = band === '4-5' || band === '6-7' ? chunk(lessons, Math.ceil(lessons.length / 2)) : [lessons];
  return halves.map((worldLessons, index) => ({
    id: `letters-${index + 1}`,
    title: halves.length > 1 ? LETTER_WORLD_TITLES[index] : { fr: 'L’alphabet', ar: 'الحروف الهجائية', en: 'The alphabet', es: 'El alfabeto' },
    icon: pack.code === 'ar' ? ['أ', 'ي'][index] ?? 'أ' : ['a', 'z'][index] ?? 'a',
    tone: 'gold',
    lessons: worldLessons
  }));
}

function longVowelWorld(pack: LanguagePack, band: AgeBand): World | undefined {
  if (!pack.syllables.some(syllable => syllable.long) || band !== '6-7') return undefined;
  const groups = chunk(pack.letters.map(letter => letter.id), 7);
  return {
    id: 'long-vowels',
    title: { fr: 'Les sons longs', ar: 'حروف المد', en: 'Long sounds', es: 'Los sonidos largos' },
    icon: 'بَا',
    tone: 'terracotta',
    lessons: groups.map((letterIds, index) => {
      const pool = pack.syllables.filter(syllable => letterIds.includes(syllable.letterId)).map(syllable => syllable.id);
      return {
        id: `${pack.code}:${band}:long-vowels:${index + 1}`,
        badge: pack.syllables.find(syllable => syllable.id === `${letterIds[0]}-aa`)?.text ?? '',
        badgeIsText: true,
        activities: [
          { type: 'listen-tap', kind: 'syllable', pool, rounds: 8, choices: 3, showText: true },
          { type: 'listen-tap', kind: 'syllable', pool, rounds: 8, choices: 4, showText: true }
        ]
      };
    })
  };
}

/** Sounds written with several letters (French « ou », « an / en »…), for the reading path. */
function soundWorld(pack: LanguagePack, band: AgeBand, track: Track, rules: BandRules): World | undefined {
  if (pack.graphemes.length === 0 || band === '4-5' || band === '11-12' || (band === '6-7' && track === 'oral')) return undefined;
  const groups = chunk(pack.graphemes.map(grapheme => grapheme.id), band === '6-7' ? 3 : 4);
  return {
    id: 'sounds',
    title: { fr: 'Les sons', ar: 'الأصوات', en: 'Sounds', es: 'Los sonidos' },
    icon: pack.graphemes[0].text,
    tone: 'sky',
    lessons: groups.map((ids, index) => ({
      id: `${pack.code}:${band}:sounds:${index + 1}`,
      badge: pack.graphemes.find(grapheme => grapheme.id === ids[0])!.text.split(' ')[0],
      badgeIsText: true,
      activities: [
        { type: 'discover', kind: 'grapheme', items: ids, syllables: false },
        // From the second lesson on, sounds already met are mixed in as distractors.
        { type: 'listen-tap', kind: 'grapheme', pool: groups.slice(0, index + 1).flat(), rounds: rules.rounds, choices: 3, showText: true },
        { type: 'memory', kind: 'sound-picture', pool: ids, pairs: ids.length }
      ]
    }))
  };
}

/** Frequent words read at a glance (English sight words, French « mots outils »), for readers of 6 to 10. */
function sightWorld(pack: LanguagePack, band: AgeBand, track: Track, rules: BandRules): World | undefined {
  if (pack.sightWords.length === 0 || !((band === '6-7' && track === 'reading') || band === '8-10')) return undefined;
  const groups = chunk(idsOf(pack, 'sight'), band === '6-7' ? 6 : 8);
  const choices = band === '6-7' ? 3 : 4;
  const text = (id: string) => pack.sightWords.find(word => word.id === id)!.text;
  return {
    id: 'sight-words',
    title: { fr: 'Les mots outils', ar: 'الكلمات الشائعة', en: 'Sight words', es: 'Palabras frecuentes' },
    icon: text(groups[0][0]),
    tone: 'blue',
    lessons: groups.map((ids, index) => ({
      id: `${pack.code}:${band}:sight:${index + 1}`,
      badge: text(ids[0]),
      badgeIsText: true,
      activities: [
        { type: 'listen-tap', kind: 'sight', pool: ids, rounds: rules.rounds, choices, showText: true },
        // Words of the previous lessons come back to be read again.
        { type: 'listen-tap', kind: 'sight', pool: groups.slice(0, index + 1).flat(), rounds: rules.rounds, choices: choices + 1, showText: true }
      ]
    }))
  };
}

/** Everyday dialogues with a missing word, from 8 years old. */
function dialogueWorld(pack: LanguagePack, band: AgeBand): World | undefined {
  if (band !== '8-10' && band !== '11-12') return undefined;
  const groups = chunk(DIALOGUES, 3);
  return {
    id: 'dialogues',
    title: { fr: 'Les dialogues', ar: 'الحوارات', en: 'Dialogues', es: 'Los diálogos' },
    icon: '💬',
    tone: 'lilac',
    lessons: groups.map((dialogues, index) => ({
      id: `${pack.code}:${band}:dialogues:${index + 1}`,
      badge: dialogues[0].speakers[0],
      badgeIsText: false,
      activities: [{ type: 'dialogue', dialogues: dialogues.map(dialogue => dialogue.id) }]
    }))
  };
}

/** Short stories: listened to at 6–7, read with word-order practice from 8 on. */
function storyWorld(pack: LanguagePack, band: AgeBand): World | undefined {
  if (band === '4-5') return undefined;
  const listen = band === '6-7';
  const micro = STORIES.filter(story => story.size === 'micro');
  const stories = STORIES.filter(story => story.size === 'story' && (!listen || story.text[pack.code].sentences.length <= 4));
  const [minWords, maxWords] = band === '11-12' ? [4, 9] : [3, 6];
  const lessons: Lesson[] = stories.map((story, index) => {
    const extra = [micro[index % micro.length], micro[(index + 1) % micro.length]];
    const refs = [story, ...extra].flatMap(item => item.questions.map((_, question) => questionRef(item.id, question)));
    const orderable = story.text[pack.code].sentences
      .map((sentence, sentenceIndex) => ({ sentenceIndex, words: sentenceTokens(sentence).length }))
      .filter(({ words }) => words >= minWords && words <= maxWords)
      .map(({ sentenceIndex }) => sentenceIndex)
      .slice(0, band === '11-12' ? 3 : 2);
    const activities: Activity[] = [
      { type: 'story', story: story.id, listen },
      { type: 'sentence-picture', refs, listen }
    ];
    if (!listen && orderable.length) activities.push({ type: 'word-order', story: story.id, sentences: orderable });
    return {
      id: `${pack.code}:${band}:stories:${story.id}`,
      badge: pack.words.find(word => word.id === story.questions[0].answer)?.emoji ?? '📖',
      badgeIsText: false,
      activities
    };
  });
  return { id: 'stories', title: { fr: 'Les histoires', ar: 'القصص', en: 'Stories', es: 'Los cuentos' }, icon: '📖', tone: 'sand', lessons };
}

/** Interleaves letter worlds with vocabulary worlds so a reading path stays varied. */
function interleave(letters: World[], themes: World[]): World[] {
  const result: World[] = [];
  const queue = [...themes];
  for (const world of letters) {
    result.push(world);
    if (queue.length) result.push(queue.shift()!);
  }
  return [...result, ...queue];
}

/**
 * Worlds of a language for an age band and a path. `help` = language the child already knows
 * (for the "what does this word mean?" game); none when it is the language being learned.
 */
export function buildCurriculum(pack: LanguagePack, band: AgeBand, track: Track, help?: LanguagePack): World[] {
  const rules = BAND_RULES[band];
  const helper = help && help.code !== pack.code ? help : undefined;
  const themes = byPart(THEMES.map(theme => themeWorlds(pack, band, track, theme, rules)));
  const reads = band === '4-5' || (band === '6-7' && track === 'oral')
    ? [] : byPart(THEMES.map(theme => readingWorlds(pack, band, theme, rules, helper)));
  const letters = letterWorlds(pack, band, rules);
  const longVowels = longVowelWorld(pack, band);
  if (longVowels) letters.push(longVowels);
  const sounds = soundWorld(pack, band, track, rules);
  if (sounds) letters.push(sounds);
  const sight = sightWorld(pack, band, track, rules);
  if (sight) letters.push(sight);
  const reading = [storyWorld(pack, band), dialogueWorld(pack, band)].filter((world): world is World => !!world);
  if (track === 'oral') return [...themes, ...letters, ...reading, ...reads];
  return band === '8-10' || band === '11-12'
    ? [...reading, ...themes, ...reads, ...letters]
    : [...interleave(letters, themes), ...reading, ...reads];
}

/** A short lesson built from the items the child missed most recently. */
export function buildReviewLesson(pack: LanguagePack, band: AgeBand, weakItemKeys: string[]): Lesson | undefined {
  const rules = BAND_RULES[band];
  const showText = band !== '4-5';
  // Without text (4–5), only words with a picture can be asked.
  const usable = (kind: ItemKind, id: string) => kind !== 'word' || showText || hasPicture(pack.words.find(word => word.id === id) ?? {});
  const ids = (kind: ItemKind) => weakItemKeys.filter(key => key.startsWith(`${kind}:`)).map(key => key.slice(kind.length + 1))
    .filter(id => idsOf(pack, kind).includes(id) && usable(kind, id));
  const activities: Activity[] = [];
  const pad = (kind: ItemKind, pool: string[]) => {
    const all = idsOf(pack, kind).filter(id => usable(kind, id));
    return [...pool, ...all.filter(id => !pool.includes(id))].slice(0, Math.max(pool.length, rules.choices));
  };
  for (const kind of ['word', 'letter', 'syllable', 'grapheme', 'sight'] as const) {
    const weak = ids(kind).slice(0, 6);
    if (weak.length === 0) continue;
    const pool = pad(kind, weak);
    activities.push({
      type: 'listen-tap', kind, pool, rounds: pool.length,
      choices: rules.choices, showText: kind !== 'word' || showText
    });
  }
  if (activities.length === 0) return undefined;
  return { id: `${pack.code}:${band}:review`, badge: '🔁', badgeIsText: false, activities };
}

export function bandRules(band: AgeBand): Readonly<BandRules> {
  return BAND_RULES[band];
}
