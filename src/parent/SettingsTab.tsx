import { useState } from 'preact/hooks';
import { useServices, useT } from '../app/context';
import type { UiLang } from '../content/types';
import { createBackup, restoreBackup } from '../core/backup';
import { DISPLAY_SCALES, emptyData, type AppData } from '../core/data';
import type { MessageKey } from '../core/i18n';
import { dayKey } from '../core/progress';
import { Keypad } from './ParentGate';

const SIZE_LABELS: Record<number, MessageKey> = { 1: 'sizeNormal', 1.15: 'sizeLarge', 1.3: 'sizeXLarge' };

export function SettingsTab({ data, onReset }: { data: AppData; onReset(): void }) {
  const t = useT();
  const { store, recordings, now } = useServices();
  const [pinEntry, setPinEntry] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const exportData = async () => {
    const backup = await createBackup(store.get(), recordings);
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `brightnest-${dayKey(now())}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const importData = async (file: File | undefined) => {
    if (!file) return;
    try {
      store.replace(await restoreBackup(JSON.parse(await file.text()), recordings));
      setMessage(t('importDone'));
    } catch {
      setMessage(t('importError'));
    }
  };

  return (
    <>
      <section class="card">
        <h2>{t('uiLanguage')}</h2>
        <div class="segmented">
          {(['fr', 'ar', 'en'] as UiLang[]).map(lang => (
            <button key={lang} type="button" lang={lang} class={data.parent?.uiLang === lang ? 'primary' : ''}
              onClick={() => store.update(draft => { draft.parent = { uiLang: lang, pin: draft.parent?.pin ?? null }; })}>
              {t(`ui_${lang}`)}
            </button>
          ))}
        </div>
      </section>

      <section class="card">
        <h2>{t('pinTitle')}</h2>
        <p class="hint">{t('pinHelp')}</p>
        {pinEntry === null ? (
          <div class="form-actions">
            <button type="button" onClick={() => setPinEntry('')}>{t('pinSet')}</button>
            {data.parent?.pin && (
              <button type="button" class="danger" onClick={() => store.update(draft => { if (draft.parent) draft.parent.pin = null; })}>
                {t('pinRemove')}
              </button>
            )}
          </div>
        ) : (
          <Keypad value={pinEntry} onChange={setPinEntry} masked onSubmit={() => {
            if (pinEntry.length !== 4) return;
            store.update(draft => { if (draft.parent) draft.parent.pin = pinEntry; });
            setPinEntry(null);
            setMessage(t('pinSaved'));
          }} />
        )}
      </section>

      <section class="card">
        <h2>{t('display')}</h2>
        <p class="hint">{t('displaySize')}</p>
        <div class="segmented">
          {DISPLAY_SCALES.map(scale => (
            <button key={scale} type="button" class={data.display.scale === scale ? 'primary' : ''} aria-pressed={data.display.scale === scale}
              onClick={() => store.update(draft => { draft.display.scale = scale; })}>
              {t(SIZE_LABELS[scale])}
            </button>
          ))}
        </div>
        <label class="check">
          <input type="checkbox" checked={data.display.highContrast} onChange={event => {
            const highContrast = event.currentTarget.checked;
            store.update(draft => { draft.display.highContrast = highContrast; });
          }} />
          <span>{t('highContrast')}</span>
        </label>
      </section>

      <section class="card">
        <h2>{t('sound')}</h2>
        <label class="check">
          <input type="checkbox" checked={data.audio.muted} onChange={event => {
            const muted = event.currentTarget.checked;
            store.update(draft => { draft.audio.muted = muted; });
          }} />
          <span>{t('mute')}</span>
        </label>
        <label class="range">
          <span>{t('volume')} : {Math.round(data.audio.volume * 100)} %</span>
          <input type="range" min="0" max="1" step="0.1" value={data.audio.volume} onChange={event => {
            const volume = Number(event.currentTarget.value);
            store.update(draft => { draft.audio.volume = volume; });
          }} />
        </label>
      </section>

      <section class="card">
        <h2>{t('data')}</h2>
        <p class="hint">{t('dataHelp')}</p>
        <div class="form-actions">
          <button type="button" onClick={() => void exportData()}>⬇️ {t('exportData')}</button>
          <label class="button">
            ⬆️ {t('importData')}
            <input type="file" accept="application/json,.json" class="visually-hidden"
              onChange={event => void importData(event.currentTarget.files?.[0])} />
          </label>
          <button type="button" class="danger" onClick={() => {
            if (!globalThis.confirm(t('confirmReset'))) return;
            store.replace(emptyData());
            onReset();
          }}>{t('resetAll')}</button>
        </div>
        {message && <p role="status">{message}</p>}
      </section>

      <section class="card">
        <h2>{t('about')}</h2>
        <p class="hint">{t('credits')}</p>
      </section>
    </>
  );
}
