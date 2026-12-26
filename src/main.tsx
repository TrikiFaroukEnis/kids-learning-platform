import { render } from 'preact';
import { App } from './app/App';
import { ServicesContext, type Services } from './app/context';
import { AudioService } from './core/audio/audio-service';
import { createIndexedDbRecordings } from './core/audio/recordings';
import { createStore } from './core/data';
import './styles/main.css';
import './styles/scenes.css';

const store = createStore();
const recordings = createIndexedDbRecordings();
void recordings.ready();
const audioBaseUrl = `${import.meta.env.BASE_URL}audio/`;
const audio = new AudioService({
  synthesis: globalThis.speechSynthesis,
  Utterance: globalThis.SpeechSynthesisUtterance,
  recordings,
  audioBaseUrl,
  async loadAudioFiles(lang) {
    const response = await fetch(`${audioBaseUrl}${lang}/index.json`);
    if (!response.ok) return {};
    const manifest = await response.json() as { files?: Record<string, string> };
    return manifest.files ?? {};
  }
}, store.get().audio);

const services: Services = { store, audio, recordings, now: () => new Date(), random: Math.random };

render(
  <ServicesContext.Provider value={services}>
    <App />
  </ServicesContext.Provider>,
  document.getElementById('app')!
);

const loader = document.getElementById('loader');
if (loader) {
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  setTimeout(() => {
    loader.classList.add('is-leaving');
    setTimeout(() => { loader.hidden = true; }, reducedMotion ? 0 : 400);
  }, reducedMotion ? 0 : 600);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => undefined));
}
