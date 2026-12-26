import { useEffect, useRef, useState } from 'preact/hooks';
import { useServices, useT, useVoicesVersion } from '../app/context';
import { PACKS } from '../content';
import type { LangCode, SpeechLang } from '../content/types';
import { LANGS, type AppData } from '../core/data';
import { detectOs, OS_LABELS, type DeviceOs } from '../core/i18n';
import { isQualityVoice } from '../core/audio/voices';

const SPEECH_LANGS: SpeechLang[] = ['ar', 'en', 'fr', 'es'];
const SAMPLES: Record<SpeechLang, string> = {
  ar: 'بَ، بُ، بِ. أَسَدٌ. مَرْحَبًا!',
  en: 'Hello! Where is the lion?',
  fr: 'Bonjour ! Où est le lion ?',
  es: '¡Hola! ¿Dónde está el león?'
};

function useRecordingsVersion() {
  const { recordings } = useServices();
  const [version, setVersion] = useState(0);
  useEffect(() => recordings.subscribe(() => setVersion(value => value + 1)), [recordings]);
  return version;
}

function VoiceHelp() {
  const t = useT();
  const os = detectOs(globalThis.navigator?.userAgent ?? '', globalThis.navigator?.maxTouchPoints ?? 0);
  const others = (Object.keys(OS_LABELS) as DeviceOs[]).filter(candidate => candidate !== os);
  return (
    <details class="voice-help">
      <summary>{t('howToInstall')}</summary>
      <p><strong>{t('detected', { os: OS_LABELS[os] })}</strong></p>
      <p>{t(`os_${os}`)}</p>
      <p class="tip">{t('edgeTip')}</p>
      <details>
        <summary>{t('otherDevices')}</summary>
        {others.map(other => <p key={other}><strong>{OS_LABELS[other]}</strong> — {t(`os_${other}`)}</p>)}
      </details>
    </details>
  );
}

function VoiceSettings({ data }: { data: AppData }) {
  const t = useT();
  const { audio, store } = useServices();
  useVoicesVersion();
  return (
    <>
      {SPEECH_LANGS.map(lang => {
        const voices = audio.voices(lang);
        return (
          <section key={lang} class="card">
            <h2>{t('voiceFor', { lang: t(`lang_${lang}`) })}</h2>
            {voices.length === 0 ? <p class="warning">{t('noVoice')}</p> : (
              <label>
                <select value={data.audio.voice[lang] ?? ''} onChange={event => {
                  const value = event.currentTarget.value;
                  store.update(draft => {
                    if (value) draft.audio.voice[lang] = value;
                    else delete draft.audio.voice[lang];
                  });
                }}>
                  <option value="">{t('voiceAuto')} — {voices[0].name}</option>
                  {voices.map(voice => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang}) · {isQualityVoice(voice) ? `★ ${t('qualityVoice')}` : t('basicVoice')}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {voices.length > 0 && !isQualityVoice(voices.find(voice => voice.voiceURI === data.audio.voice[lang]) ?? voices[0]) && (
              <p class="tip">{t('roboticVoice')}</p>
            )}
            <label class="range">
              <span>{t('rate')} : {data.audio.rate[lang].toFixed(2)}</span>
              <input type="range" min="0.5" max="1.2" step="0.05" value={data.audio.rate[lang]}
                onChange={event => {
                  const rate = Number(event.currentTarget.value);
                  store.update(draft => { draft.audio.rate[lang] = rate; });
                }} />
            </label>
            <button type="button" onClick={() => { audio.unlock(); void audio.say({ text: SAMPLES[lang], lang }); }}>🔊 {t('testVoice')}</button>
          </section>
        );
      })}
      <section class="card"><VoiceHelp /></section>
    </>
  );
}

function RecordRow({ recordKey, text, speech, lang }: { recordKey: string; text: string; speech: string; lang: SpeechLang }) {
  const t = useT();
  const { audio, recordings } = useServices();
  useRecordingsVersion();
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);

  const start = async () => {
    setError(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      media.ondataavailable = event => chunks.push(event.data);
      media.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        setRecording(false);
        if (chunks.length) void recordings.save(recordKey, new Blob(chunks, { type: media.mimeType }));
      };
      recorder.current = media;
      media.start();
      setRecording(true);
      setTimeout(() => media.state === 'recording' && media.stop(), 4000);
    } catch {
      setError(true);
    }
  };

  return (
    <li class="record-row">
      <span class="glyph" lang={lang}>{text}</span>
      <button type="button" onClick={() => void audio.say({ text: speech, lang, key: recordKey })} aria-label={t('play')}>▶</button>
      {recording
        ? <button type="button" class="danger" onClick={() => recorder.current?.stop()}>⏹ {t('stop')}</button>
        : <button type="button" onClick={() => void start()}>⏺ {t('record')}</button>}
      {recordings.has(recordKey) && (
        <>
          <span class="badge">✓ {t('recorded')}</span>
          <button type="button" onClick={() => void recordings.remove(recordKey)} aria-label={t('delete')}>🗑</button>
        </>
      )}
      {error && <span class="error">{t('micDenied')}</span>}
    </li>
  );
}

function Recorder() {
  const t = useT();
  const [lang, setLang] = useState<LangCode>('ar');
  const pack = PACKS[lang];
  const canRecord = typeof globalThis.MediaRecorder !== 'undefined' && !!globalThis.navigator?.mediaDevices;
  return (
    <section class="card">
      <h2>🎙️ {t('recordTitle')}</h2>
      <p class="hint">{t('recordHelp')}</p>
      {!canRecord ? <p class="warning">{t('micDenied')}</p> : (
        <>
          <div class="segmented">
            {LANGS.map(code => (
              <button key={code} type="button" class={code === lang ? 'primary' : ''} onClick={() => setLang(code)}>{t(`lang_${code}`)}</button>
            ))}
          </div>
          <div class="record-list">
            {pack.letters.map(letter => (
              <details key={letter.id}>
                <summary><span class="glyph" lang={lang}>{pack.dir === 'ltr' ? `${letter.char.toUpperCase()} ${letter.char}` : letter.char}</span> {letter.name}</summary>
                <ul>
                  <RecordRow recordKey={`${lang}:letter:${letter.id}`} text={`${letter.char} (${t('letterName')})`} speech={letter.speech} lang={pack.speechLang} />
                  {pack.syllables.filter(syllable => syllable.letterId === letter.id).map(syllable => (
                    <RecordRow key={syllable.id} recordKey={`${lang}:syllable:${syllable.id}`} text={syllable.text} speech={syllable.speech} lang={pack.speechLang} />
                  ))}
                </ul>
              </details>
            ))}
            {pack.graphemes.length > 0 && (
              <details>
                <summary><span class="glyph" lang={lang}>{pack.graphemes[0].text}</span> {t('sounds')}</summary>
                <ul>
                  {pack.graphemes.map(grapheme => (
                    <RecordRow key={grapheme.id} recordKey={`${lang}:grapheme:${grapheme.id}`} text={grapheme.text} speech={grapheme.speech} lang={pack.speechLang} />
                  ))}
                </ul>
              </details>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function VoiceTab({ data }: { data: AppData }) {
  return (
    <>
      <VoiceSettings data={data} />
      <Recorder />
    </>
  );
}
