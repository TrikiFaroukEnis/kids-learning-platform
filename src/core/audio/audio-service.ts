import type { SpeechLang } from '../../content/types';
import type { RecordingStore } from './recordings';
import { DEFAULT_LOCALE, rankVoices, type VoiceLike } from './voices';

export interface Segment {
  text: string;
  lang: SpeechLang;
  /** Identifies a recordable item, e.g. `ar:letter:ba`. */
  key?: string;
  /**
   * `false` = never written in the caption that replaces a missing voice: the text is already on screen
   * (story page, dialogue line) or must stay hidden (the word of a dictation).
   */
  caption?: boolean;
}

export interface AudioPrefs {
  muted: boolean;
  volume: number;
  rate: Record<SpeechLang, number>;
  voice: Partial<Record<SpeechLang, string>>;
}

export const DEFAULT_AUDIO_PREFS: AudioPrefs = {
  muted: false,
  volume: 1,
  // Too slow a rate is what makes basic voices sound robotic.
  rate: { ar: 0.9, en: 0.92, fr: 0.95, es: 0.95 },
  voice: {}
};

export interface AudioState {
  /** Text being said or shown; null when there is nothing to show. */
  text: string | null;
  lang: SpeechLang | null;
  /**
   * False when the text cannot be heard (no voice for the language, muted, playback failed):
   * the text then stays on screen until the next instruction.
   */
  voiced: boolean;
}

export interface SayOptions {
  /** Pause before speaking, e.g. to let the child look at a new screen first. */
  delay?: number;
}

export interface PlayableAudio {
  volume: number;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  play(): Promise<void> | void;
  pause(): void;
}

export interface AudioDependencies {
  synthesis?: SpeechSynthesis;
  Utterance?: typeof SpeechSynthesisUtterance;
  createAudio?: (url: string) => PlayableAudio;
  objectUrls?: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  recordings?: RecordingStore;
  /** Loads `audio/<lang>/index.json`: `{ "files": { "letter:ba": "letter-ba.mp3" } }`. */
  loadAudioFiles?: (lang: SpeechLang) => Promise<Record<string, string>>;
  audioBaseUrl?: string;
  wait?: (ms: number) => Promise<void>;
}

type Part =
  | { kind: 'recording'; segment: Segment; blob: Blob }
  | { kind: 'file'; segment: Segment; url: string }
  | { kind: 'speech'; segment: Segment };

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const readingTime = (text: string) => 900 + text.length * 60;

/**
 * Single entry point for every sound the child hears.
 * Order of preference: parent recording → audio file shipped with the app → browser voice
 * (best ranked, then the next one if it fails) → text in the mascot bubble.
 * `say()` always resolves, so a game never waits forever for a voice.
 */
export class AudioService {
  private prefs: AudioPrefs;
  private generation = 0;
  private listeners = new Set<(state: AudioState) => void>();
  private voiceListeners = new Set<() => void>();
  private allVoices: VoiceLike[] = [];
  private files = new Map<SpeechLang, Promise<Record<string, string>>>();
  private current: { stop(): void } | undefined;
  private utterances = new Set<SpeechSynthesisUtterance>();
  private readonly deps: AudioDependencies;

  constructor(deps: AudioDependencies, prefs: AudioPrefs = DEFAULT_AUDIO_PREFS) {
    this.deps = deps;
    this.prefs = prefs;
    const synthesis = deps.synthesis;
    if (synthesis) {
      const refresh = () => this.refreshVoices();
      synthesis.addEventListener?.('voiceschanged', refresh);
      refresh();
      for (const delay of [250, 1000, 3000]) setTimeout(refresh, delay);
    }
  }

  setPrefs(prefs: AudioPrefs) {
    this.prefs = prefs;
    if (prefs.muted) this.stop();
  }

  subscribe(listener: (state: AudioState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onVoicesChanged(listener: () => void): () => void {
    this.voiceListeners.add(listener);
    return () => this.voiceListeners.delete(listener);
  }

  refreshVoices() {
    const voices = this.deps.synthesis?.getVoices?.() ?? [];
    const changed = voices.length !== this.allVoices.length
      || voices.some((voice, index) => voice.voiceURI !== this.allVoices[index]?.voiceURI);
    if (!changed) return;
    this.allVoices = voices.map(voice => ({ name: voice.name, lang: voice.lang, voiceURI: voice.voiceURI, localService: voice.localService }));
    this.voiceListeners.forEach(listener => listener());
  }

  voices(lang: SpeechLang): VoiceLike[] {
    return rankVoices(this.allVoices, lang);
  }

  /** Voices in the order they will be tried: the parent's choice first. */
  private orderedVoices(lang: SpeechLang): VoiceLike[] {
    const ranked = this.voices(lang);
    const chosen = ranked.find(voice => voice.voiceURI === this.prefs.voice[lang]);
    return chosen ? [chosen, ...ranked.filter(voice => voice !== chosen)] : ranked;
  }

  currentVoice(lang: SpeechLang): VoiceLike | undefined {
    return this.orderedVoices(lang)[0];
  }

  /** Must run inside a user gesture once (iOS/Safari block speech until then). */
  unlock() {
    const { synthesis, Utterance } = this.deps;
    if (!synthesis || !Utterance) return;
    try {
      const silent = new Utterance('');
      silent.volume = 0;
      synthesis.speak(silent);
    } catch {
      // Unlock is best effort.
    }
  }

  stop() {
    this.generation++;
    this.current?.stop();
    this.current = undefined;
    try {
      this.deps.synthesis?.cancel();
    } catch {
      // Ignore engines that throw when idle.
    }
    this.emit({ text: null, lang: null, voiced: true });
  }

  /** True when a parent recording, an audio file or a listed device voice can say this segment. */
  private canVoice(part: Part): boolean {
    if (this.prefs.muted) return false;
    return part.kind !== 'speech' || this.voices(part.segment.lang).length > 0;
  }

  async say(input: Segment | Segment[], options: SayOptions = {}): Promise<void> {
    this.stop();
    const generation = this.generation;
    const segments = (Array.isArray(input) ? input : [input]).filter(segment => segment.text.trim());
    if (options.delay) {
      await this.wait(options.delay);
      if (generation !== this.generation) return;
    }
    const parts = mergeSpeech(await Promise.all(segments.map(segment => this.resolve(segment))));
    if (generation !== this.generation) return;
    // Without a voice for one of the parts, the whole instruction is shown at once and stays on screen.
    const silentPart = parts.find(part => !this.canVoice(part));
    const unseen = segments.filter(segment => segment.caption !== false);
    const silentState: AudioState = {
      text: unseen.map(segment => segment.text).join(' ') || null,
      lang: unseen[unseen.length - 1]?.lang ?? segments[0]?.lang ?? null,
      voiced: false
    };
    const showSilent = () => this.emit(silentState);
    if (silentPart) showSilent();
    let heard = !silentPart;
    for (const part of parts) {
      if (generation !== this.generation) return;
      if (!silentPart) this.emit({ text: part.segment.text, lang: part.segment.lang, voiced: true });
      const played = !this.prefs.muted && await this.play(part, generation);
      if (generation !== this.generation) return;
      if (!played) {
        if (heard) showSilent();
        heard = false;
        await this.wait(this.prefs.muted ? Math.min(readingTime(part.segment.text), 1200) : readingTime(part.segment.text));
      }
    }
    if (generation === this.generation && heard) this.emit({ text: null, lang: null, voiced: true });
  }

  private emit(state: AudioState) {
    this.listeners.forEach(listener => listener(state));
  }

  private wait(ms: number) {
    return (this.deps.wait ?? sleep)(ms);
  }

  private async resolve(segment: Segment): Promise<Part> {
    if (segment.key) {
      const recordings = this.deps.recordings;
      if (recordings?.has(segment.key)) {
        const blob = await recordings.get(segment.key).catch(() => undefined);
        if (blob) return { kind: 'recording', segment, blob };
      }
      const files = await this.audioFiles(segment.lang);
      const file = files[segment.key.slice(segment.lang.length + 1)];
      if (file) return { kind: 'file', segment, url: `${this.deps.audioBaseUrl ?? './audio/'}${segment.lang}/${file}` };
    }
    return { kind: 'speech', segment };
  }

  private audioFiles(lang: SpeechLang): Promise<Record<string, string>> {
    if (!this.deps.loadAudioFiles) return Promise.resolve({});
    let files = this.files.get(lang);
    if (!files) {
      files = this.deps.loadAudioFiles(lang).catch(() => ({}));
      this.files.set(lang, files);
    }
    return files;
  }

  private async play(part: Part, generation: number): Promise<boolean> {
    if (part.kind === 'recording') {
      const urls = this.deps.objectUrls ?? URL;
      const url = urls.createObjectURL(part.blob);
      try {
        if (await this.playUrl(url)) return true;
      } finally {
        urls.revokeObjectURL(url);
      }
    } else if (part.kind === 'file' && await this.playUrl(part.url)) {
      return true;
    }
    if (generation !== this.generation) return true;
    return this.speak(part.segment, generation);
  }

  private playUrl(url: string): Promise<boolean> {
    const createAudio = this.deps.createAudio ?? ((source: string) => new Audio(source) as unknown as PlayableAudio);
    return new Promise(resolve => {
      let audio: PlayableAudio;
      try {
        audio = createAudio(url);
      } catch {
        resolve(false);
        return;
      }
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(true), 15000);
      audio.volume = this.prefs.volume;
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      this.current = { stop: () => { audio.pause(); finish(true); } };
      try {
        Promise.resolve(audio.play()).catch(() => finish(false));
      } catch {
        finish(false);
      }
    });
  }

  private async speak(segment: Segment, generation: number): Promise<boolean> {
    const { synthesis, Utterance } = this.deps;
    if (!synthesis || !Utterance) return false;
    const voices = this.orderedVoices(segment.lang).slice(0, 2);
    // Some engines (Android) speak a language without listing its voices: try the locale alone.
    const attempts: (VoiceLike | undefined)[] = voices.length ? voices : [undefined];
    for (const voice of attempts) {
      if (generation !== this.generation) return true;
      const outcome = await this.utter(segment, voice);
      if (outcome !== 'failed') return true;
    }
    return false;
  }

  private utter(segment: Segment, voice: VoiceLike | undefined): Promise<'done' | 'failed'> {
    const synthesis = this.deps.synthesis!;
    const Utterance = this.deps.Utterance!;
    return new Promise(resolve => {
      const utterance = new Utterance(segment.text);
      const native = voice && synthesis.getVoices().find(candidate => candidate.voiceURI === voice.voiceURI);
      if (native) utterance.voice = native;
      utterance.lang = voice?.lang ?? DEFAULT_LOCALE[segment.lang];
      utterance.rate = this.prefs.rate[segment.lang] ?? 1;
      utterance.pitch = 1;
      utterance.volume = this.prefs.volume;
      let done = false;
      const finish = (outcome: 'done' | 'failed') => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.utterances.delete(utterance);
        resolve(outcome);
      };
      // Chrome sometimes never fires `end`; never block the game on it.
      const timer = setTimeout(() => finish('done'), 2500 + (segment.text.length * 150) / utterance.rate);
      utterance.onend = () => finish('done');
      utterance.onerror = event => finish(['interrupted', 'canceled'].includes(event.error) ? 'done' : 'failed');
      this.utterances.add(utterance);
      this.current = { stop: () => finish('done') };
      try {
        synthesis.speak(utterance);
      } catch {
        finish('failed');
      }
    });
  }
}

/** Joins consecutive browser-voice segments of the same language into one natural sentence. */
function mergeSpeech(parts: Part[]): Part[] {
  const merged: Part[] = [];
  for (const part of parts) {
    const previous = merged[merged.length - 1];
    if (part.kind === 'speech' && previous?.kind === 'speech' && previous.segment.lang === part.segment.lang) {
      merged[merged.length - 1] = {
        kind: 'speech', segment: { text: `${previous.segment.text} ${part.segment.text}`, lang: part.segment.lang }
      };
    } else {
      merged.push(part);
    }
  }
  return merged;
}
