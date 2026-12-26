import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import type { UiLang } from '../content/types';
import type { AudioService, AudioState } from '../core/audio/audio-service';
import type { RecordingStore } from '../core/audio/recordings';
import type { AppData, Store } from '../core/data';
import { translator, type Translate } from '../core/i18n';

export interface Services {
  store: Store;
  audio: AudioService;
  recordings: RecordingStore;
  now: () => Date;
  random: () => number;
}

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('Services are not provided');
  return services;
}

export function useData(): AppData {
  const { store } = useServices();
  const [, setVersion] = useState(0);
  useEffect(() => store.subscribe(() => setVersion(version => version + 1)), [store]);
  return store.get();
}

export function browserUiLang(languages: readonly string[] = globalThis.navigator?.languages ?? []): UiLang {
  for (const language of languages) {
    const code = language.slice(0, 2).toLowerCase();
    if (code === 'fr' || code === 'ar' || code === 'en') return code;
  }
  return 'fr';
}

export function useUiLang(): UiLang {
  return useData().parent?.uiLang ?? browserUiLang();
}

export function useT(): Translate {
  return translator(useUiLang());
}

export function useAudioState(): AudioState {
  const { audio } = useServices();
  const [state, setState] = useState<AudioState>({ text: null, lang: null, voiced: true });
  useEffect(() => audio.subscribe(setState), [audio]);
  return state;
}

export function useVoicesVersion(): number {
  const { audio } = useServices();
  const [version, setVersion] = useState(0);
  useEffect(() => audio.onVoicesChanged(() => setVersion(value => value + 1)), [audio]);
  return version;
}
