import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioService, DEFAULT_AUDIO_PREFS, type AudioState, type PlayableAudio } from '../src/core/audio/audio-service';
import type { RecordingStore } from '../src/core/audio/recordings';
import { rankVoices, type VoiceLike } from '../src/core/audio/voices';

type Behaviour = 'ok' | 'error' | 'silent';

class FakeUtterance {
  text: string;
  lang = '';
  voice: VoiceLike | null = null;
  rate = 1;
  volume = 1;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

function fakeSynthesis(voices: VoiceLike[], behaviour: Record<string, Behaviour> = {}) {
  const spoken: { text: string; voice?: string; lang: string }[] = [];
  const synthesis = {
    getVoices: () => voices,
    addEventListener: () => undefined,
    cancel: vi.fn(),
    speak(utterance: FakeUtterance) {
      if (utterance.text === '') return;
      spoken.push({ text: utterance.text, voice: utterance.voice?.voiceURI, lang: utterance.lang });
      const mode = behaviour[utterance.voice?.voiceURI ?? 'default'] ?? 'ok';
      if (mode === 'ok') queueMicrotask(() => utterance.onend?.());
      if (mode === 'error') queueMicrotask(() => utterance.onerror?.({ error: 'synthesis-failed' }));
    }
  };
  return { synthesis: synthesis as unknown as SpeechSynthesis, spoken };
}

const voice = (name: string, lang: string): VoiceLike => ({ name, lang, voiceURI: name, localService: !/online/i.test(name) });
const ARABIC_NATURAL = voice('Microsoft Hamed Online (Natural)', 'ar-SA');
const ARABIC_BASIC = voice('Maged', 'ar-SA');
const ARABIC_EGYPT = voice('Shakir', 'ar-EG');
const ENGLISH = voice('Samantha', 'en-US');
const noWait = () => Promise.resolve();

function service(synthesis?: SpeechSynthesis, extra: Partial<ConstructorParameters<typeof AudioService>[0]> = {}) {
  return new AudioService({ synthesis, Utterance: FakeUtterance as unknown as typeof SpeechSynthesisUtterance, wait: noWait, ...extra });
}

afterEach(() => vi.useRealTimers());

describe('voice ranking', () => {
  it('prefers natural/online voices, then the preferred region, and keeps only the language', () => {
    expect(rankVoices([ENGLISH, ARABIC_EGYPT, ARABIC_BASIC, ARABIC_NATURAL], 'ar')).    toEqual([ARABIC_NATURAL, ARABIC_BASIC, ARABIC_EGYPT]);
  });

  it('puts a natural voice of another region before a robotic one of the preferred region', () => {
    const robotic = voice('eSpeak Arabic', 'ar-SA');
    const natural = voice('Microsoft Salma Online (Natural)', 'ar-EG');
    expect(rankVoices([robotic, natural], 'ar')).toEqual([natural, robotic]);
  });

  it('accepts underscores and lowercase regions', () => {
    expect(rankVoices([voice('x', 'ar_sa')], 'ar')).toHaveLength(1);
  });
});

describe('AudioService', () => {
  it('speaks with the best voice and merges segments of the same language into one sentence', async () => {
    const { synthesis, spoken } = fakeSynthesis([ARABIC_BASIC, ARABIC_NATURAL]);
    await service(synthesis).say([{ text: 'أَيْنَ', lang: 'ar' }, { text: 'أَسَدٌ؟', lang: 'ar', key: 'ar:word:lion' }]);
    expect(spoken).toEqual([{ text: 'أَيْنَ أَسَدٌ؟', voice: ARABIC_NATURAL.voiceURI, lang: 'ar-SA' }]);
  });

  it('uses the voice chosen by the parent first', async () => {
    const { synthesis, spoken } = fakeSynthesis([ARABIC_BASIC, ARABIC_NATURAL]);
    const audio = service(synthesis);
    audio.setPrefs({ ...DEFAULT_AUDIO_PREFS, voice: { ar: ARABIC_BASIC.voiceURI } });
    await audio.say({ text: 'بَ', lang: 'ar' });
    expect(spoken[0].voice).toBe(ARABIC_BASIC.voiceURI);
  });

  it('falls back to the next voice when the first one fails (e.g. online voice offline)', async () => {
    const { synthesis, spoken } = fakeSynthesis([ARABIC_NATURAL, ARABIC_BASIC], { [ARABIC_NATURAL.voiceURI]: 'error' });
    await service(synthesis).say({ text: 'بَ', lang: 'ar' });
    expect(spoken.map(item => item.voice)).toEqual([ARABIC_NATURAL.voiceURI, ARABIC_BASIC.voiceURI]);
  });

  it('tries the locale alone when the device lists no voice for the language', async () => {
    const { synthesis, spoken } = fakeSynthesis([ENGLISH]);
    await service(synthesis).say({ text: 'بَ', lang: 'ar' });
    expect(spoken).toEqual([{ text: 'بَ', voice: undefined, lang: 'ar-SA' }]);
  });

  it('plays a parent recording before any synthetic voice, and speaks the rest', async () => {
    const { synthesis, spoken } = fakeSynthesis([ARABIC_NATURAL]);
    const played: string[] = [];
    const recordings = {
      has: (key: string) => key === 'ar:letter:ba',
      get: async () => new Blob(['x'])
    } as unknown as RecordingStore;
    const createAudio = (url: string): PlayableAudio => {
      const audio: PlayableAudio = {
        volume: 1, onended: null, onerror: null, pause: () => undefined,
        play: () => { played.push(url); queueMicrotask(() => audio.onended?.()); }
      };
      return audio;
    };
    await service(synthesis, {
      recordings, createAudio, objectUrls: { createObjectURL: () => 'blob:ba', revokeObjectURL: () => undefined }
    }).say([{ text: 'أَيْنَ', lang: 'ar' }, { text: 'بَاءٌ', lang: 'ar', key: 'ar:letter:ba' }]);
    expect(played).toEqual(['blob:ba']);
    expect(spoken.map(item => item.text)).toEqual(['أَيْنَ']);
  });

  it('plays an audio file listed in the language manifest', async () => {
    const played: string[] = [];
    const createAudio = (url: string): PlayableAudio => {
      const audio: PlayableAudio = { volume: 1, onended: null, onerror: null, pause: () => undefined, play: () => { played.push(url); queueMicrotask(() => audio.onended?.()); } };
      return audio;
    };
    await service(undefined, {
      createAudio, audioBaseUrl: './audio/', loadAudioFiles: async () => ({ 'letter:ba': 'letter-ba.mp3' })
    }).say({ text: 'بَاءٌ', lang: 'ar', key: 'ar:letter:ba' });
    expect(played).toEqual(['./audio/ar/letter-ba.mp3']);
  });

  it('keeps the whole instruction on screen when the device has no speech synthesis', async () => {
    const audio = service(undefined);
    const states: AudioState[] = [];
    audio.subscribe(state => states.push(state));
    await audio.say([{ text: 'Where is the', lang: 'en' }, { text: 'lion?', lang: 'en', key: 'en:word:lion' }]);
    expect(states.at(-1)).toEqual({ text: 'Where is the lion?', lang: 'en', voiced: false });
  });

  it('never captions text that is already on screen or must stay hidden', async () => {
    const audio = service(undefined);
    const states: AudioState[] = [];
    audio.subscribe(state => states.push(state));
    await audio.say([{ text: 'Write the word', lang: 'en' }, { text: 'cat', lang: 'en', caption: false }]);
    expect(states.at(-1)).toEqual({ text: 'Write the word', lang: 'en', voiced: false });
  });

  it('shows the full sentence when only one of its languages has a voice', async () => {
    const { synthesis, spoken } = fakeSynthesis([voice('Denise', 'fr-FR')]);
    const audio = service(synthesis);
    const states: AudioState[] = [];
    audio.subscribe(state => states.push(state));
    await audio.say([{ text: 'Où est', lang: 'fr' }, { text: 'أَسَدٌ؟', lang: 'ar' }]);
    expect(spoken.map(item => item.text)).toEqual(['Où est', 'أَسَدٌ؟']);
    expect(states.at(-1)).toEqual({ text: 'Où est أَسَدٌ؟', lang: 'ar', voiced: false });
  });

  it('clears the bubble once a voiced sentence is over', async () => {
    const { synthesis } = fakeSynthesis([ENGLISH]);
    const audio = service(synthesis);
    const states: AudioState[] = [];
    audio.subscribe(state => states.push(state));
    await audio.say({ text: 'Hello', lang: 'en' });
    expect(states.map(state => state.text)).toEqual([null, 'Hello', null]);
    expect(states[1].voiced).toBe(true);
  });

  it('waits before speaking when asked, and a newer instruction cancels the wait', async () => {
    const waits: number[] = [];
    const { synthesis, spoken } = fakeSynthesis([ENGLISH]);
    const audio = service(synthesis, { wait: async ms => { waits.push(ms); } });
    await audio.say({ text: 'Hello', lang: 'en' }, { delay: 700 });
    expect(waits).toEqual([700]);
    expect(spoken.map(item => item.text)).toEqual(['Hello']);

    let release: () => void = () => undefined;
    const slow = service(synthesis, { wait: () => new Promise<void>(resolve => { release = resolve; }) });
    const first = slow.say({ text: 'Late', lang: 'en' }, { delay: 700 });
    slow.stop();
    release();
    await first;
    expect(spoken.map(item => item.text)).toEqual(['Hello']);
  });

  it('never blocks when the engine does not fire `end`', async () => {
    vi.useFakeTimers();
    const { synthesis } = fakeSynthesis([ENGLISH], { [ENGLISH.voiceURI]: 'silent' });
    const done = service(synthesis).say({ text: 'Hello', lang: 'en' });
    await vi.advanceTimersByTimeAsync(10000);
    await expect(done).resolves.toBeUndefined();
  });

  it('stops the current sentence when a new one starts', async () => {
    vi.useFakeTimers();
    const { synthesis, spoken } = fakeSynthesis([ENGLISH], { [ENGLISH.voiceURI]: 'silent' });
    const audio = service(synthesis);
    const first = audio.say([{ text: 'One', lang: 'en' }, { text: 'Deux', lang: 'fr' }]);
    await vi.advanceTimersByTimeAsync(10);
    const second = audio.say({ text: 'Two', lang: 'en' });
    await vi.advanceTimersByTimeAsync(10000);
    await Promise.all([first, second]);
    expect(spoken.map(item => item.text)).toEqual(['One', 'Two']);
  });

  it('stays silent but keeps the rhythm when muted', async () => {
    const { synthesis, spoken } = fakeSynthesis([ENGLISH]);
    const audio = service(synthesis);
    audio.setPrefs({ ...DEFAULT_AUDIO_PREFS, muted: true });
    await audio.say({ text: 'Hello', lang: 'en' });
    expect(spoken).toEqual([]);
  });
});
