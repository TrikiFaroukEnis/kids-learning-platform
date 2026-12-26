import type { AgeBand, LangCode, Track, UiLang } from '../content/types';
import { AGE_BANDS } from '../content/types';
import { DEFAULT_AUDIO_PREFS, type AudioPrefs } from './audio/audio-service';

export type InstructionLang = 'target' | UiLang;

export interface ChildProfile {
  id: string;
  name: string;
  avatar: string;
  birthYear: number;
  languages: LangCode[];
  tracks: Record<LangCode, Track>;
  /** Age band chosen by the parent; null = automatic from the birth year. */
  bandOverride: AgeBand | null;
  /** Show Arabic short vowels (harakat). */
  showMarks: boolean;
  /** Language of spoken instructions; 'target' = the language being learnt. */
  instructions: InstructionLang;
  /** Daily play limit in minutes; 0 = no limit. */
  dailyMinutes: number;
  unlockAll: boolean;
  createdAt: string;
  /** Language chosen by the child in the geography section. */
  geoLang?: LangCode;
}

export interface LessonResult {
  stars: number;
  plays: number;
  last: string;
}

/** Leitner box (1 = to review, 5 = well known) and answer counts for one word/letter/syllable. */
export interface ItemStat {
  box: number;
  ok: number;
  ko: number;
  last: string;
}

export interface LangProgress {
  lessons: Record<string, LessonResult>;
  items: Record<string, ItemStat>;
}

export interface ChildProgress {
  byLang: Partial<Record<LangCode, LangProgress>>;
  /** Geography lessons and items (independent of the display language). */
  geo?: LangProgress;
  /** Seconds played per local day (YYYY-MM-DD). */
  seconds: Record<string, number>;
}

export interface ParentSettings {
  uiLang: UiLang;
  pin: string | null;
}

export interface DisplaySettings {
  /** Zoom of the whole interface (1 = 100 %). */
  scale: number;
  highContrast: boolean;
}

export const DISPLAY_SCALES = [1, 1.15, 1.3] as const;

export interface AppData {
  version: 1;
  parent: ParentSettings | null;
  audio: AudioPrefs;
  display: DisplaySettings;
  children: ChildProfile[];
  progress: Record<string, ChildProgress>;
}

export const STORAGE_KEY = 'brightnest.v3';
export const AVATARS = ['🦁', '🐼', '🦊', '🐰', '🐸', '🦄', '🐯', '🐨', '🐧', '🐙', '🦋', '🐢'] as const;
export const LANGS: readonly LangCode[] = ['ar', 'en', 'fr', 'es'];
export const DEFAULT_TRACKS: Record<LangCode, Track> = { ar: 'reading', en: 'oral', fr: 'reading', es: 'oral' };

export const emptyData = (): AppData => ({
  version: 1,
  parent: null,
  audio: structuredClone(DEFAULT_AUDIO_PREFS),
  display: { scale: 1, highContrast: false },
  children: [],
  progress: {}
});

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const UI_LANGS: readonly UiLang[] = ['fr', 'ar', 'en'];
const OLD_DEFAULT_RATES: Partial<Record<LangCode, number>> = { ar: 0.8, en: 0.85 };

function parseChild(value: unknown): ChildProfile | undefined {
  if (!isObject(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return undefined;
  const languages = Array.isArray(value.languages) ? value.languages.filter((lang): lang is LangCode => LANGS.includes(lang as LangCode)) : [];
  const tracks = isObject(value.tracks) ? value.tracks : {};
  const track = (lang: LangCode, fallback: Track): Track => tracks[lang] === 'oral' || tracks[lang] === 'reading' ? tracks[lang] as Track : fallback;
  const year = new Date().getFullYear();
  return {
    id: value.id,
    name: value.name.slice(0, 40),
    avatar: typeof value.avatar === 'string' ? value.avatar : AVATARS[0],
    birthYear: typeof value.birthYear === 'number' && value.birthYear > year - 20 && value.birthYear <= year ? value.birthYear : year - 6,
    languages: languages.length ? languages : ['ar'],
    tracks: Object.fromEntries(LANGS.map(lang => [lang, track(lang, DEFAULT_TRACKS[lang])])) as Record<LangCode, Track>,
    bandOverride: AGE_BANDS.includes(value.bandOverride as AgeBand) ? value.bandOverride as AgeBand : null,
    showMarks: value.showMarks !== false,
    instructions: value.instructions === 'target' || UI_LANGS.includes(value.instructions as UiLang) ? value.instructions as InstructionLang : 'target',
    dailyMinutes: typeof value.dailyMinutes === 'number' && value.dailyMinutes >= 0 ? value.dailyMinutes : 0,
    unlockAll: value.unlockAll === true,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
    ...(LANGS.includes(value.geoLang as LangCode) ? { geoLang: value.geoLang as LangCode } : {})
  };
}

function parseLangProgress(entry: unknown): LangProgress | undefined {
  if (!isObject(entry)) return undefined;
  return {
    lessons: isObject(entry.lessons) ? entry.lessons as Record<string, LessonResult> : {},
    items: isObject(entry.items) ? entry.items as Record<string, ItemStat> : {}
  };
}

function parseProgress(value: unknown): ChildProgress {
  const progress: ChildProgress = { byLang: {}, seconds: {} };
  if (!isObject(value)) return progress;
  if (isObject(value.seconds)) {
    for (const [day, seconds] of Object.entries(value.seconds)) if (typeof seconds === 'number') progress.seconds[day] = seconds;
  }
  if (isObject(value.byLang)) {
    for (const lang of LANGS) {
      const entry = parseLangProgress(value.byLang[lang]);
      if (entry) progress.byLang[lang] = entry;
    }
  }
  const geo = parseLangProgress(value.geo);
  if (geo) progress.geo = geo;
  return progress;
}

/** Validates stored or imported data and fills in defaults. Throws on unusable input. */
export function parseAppData(value: unknown): AppData {
  if (!isObject(value) || value.version !== 1) throw new Error('Invalid BrightNest data');
  const data = emptyData();
  if (isObject(value.parent) && UI_LANGS.includes(value.parent.uiLang as UiLang)) {
    data.parent = {
      uiLang: value.parent.uiLang as UiLang,
      pin: typeof value.parent.pin === 'string' && /^\d{4}$/.test(value.parent.pin) ? value.parent.pin : null
    };
  }
  if (isObject(value.audio)) {
    const audio = value.audio;
    data.audio.muted = audio.muted === true;
    if (typeof audio.volume === 'number') data.audio.volume = Math.min(1, Math.max(0, audio.volume));
    if (isObject(audio.rate)) {
      for (const lang of LANGS) {
        const rate = audio.rate[lang];
        // Previous defaults (too slow, robotic) are moved to the current ones; a parent's own choice is kept.
        if (typeof rate === 'number' && rate >= 0.5 && rate <= 1.5 && rate !== OLD_DEFAULT_RATES[lang]) data.audio.rate[lang] = rate;
      }
    }
    if (isObject(audio.voice)) {
      for (const lang of LANGS) if (typeof audio.voice[lang] === 'string') data.audio.voice[lang] = audio.voice[lang] as string;
    }
  }
  if (isObject(value.display)) {
    const scale = value.display.scale;
    if (DISPLAY_SCALES.includes(scale as (typeof DISPLAY_SCALES)[number])) data.display.scale = scale as number;
    data.display.highContrast = value.display.highContrast === true;
  }
  data.children = Array.isArray(value.children) ? value.children.map(parseChild).filter((child): child is ChildProfile => !!child) : [];
  const progress = isObject(value.progress) ? value.progress : {};
  for (const child of data.children) data.progress[child.id] = parseProgress(progress[child.id]);
  return data;
}

export interface Store {
  get(): AppData;
  update(mutate: (draft: AppData) => void): void;
  replace(data: AppData): void;
  subscribe(listener: () => void): () => void;
}

export function createStore(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage): Store {
  let data = emptyData();
  try {
    const saved = storage?.getItem(STORAGE_KEY);
    if (saved) data = parseAppData(JSON.parse(saved));
  } catch {
    data = emptyData();
  }
  const listeners = new Set<() => void>();
  const commit = (next: AppData) => {
    data = next;
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Storage full or disabled: keep playing in memory.
    }
    listeners.forEach(listener => listener());
  };
  return {
    get: () => data,
    update(mutate) {
      const draft = structuredClone(data);
      mutate(draft);
      commit(draft);
    },
    replace: next => commit(next),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

export const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
