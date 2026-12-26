import { describe, expect, it } from 'vitest';
import { createStore, emptyData, parseAppData, STORAGE_KEY } from '../src/core/data';

function memoryStorage(initial?: string) {
  const values = new Map<string, string>(initial ? [[STORAGE_KEY, initial]] : []);
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), values };
}

describe('app data', () => {
  it('rejects files that are not BrightNest backups', () => {
    expect(() => parseAppData({ hello: 'world' })).toThrow();
    expect(() => parseAppData(null)).toThrow();
  });

  it('fills defaults and drops invalid values from an imported backup', () => {
    const data = parseAppData({
      version: 1,
      parent: { uiLang: 'ar', pin: '12' },
      audio: { volume: 5, rate: { ar: 9 } },
      children: [{ id: 'c1', name: 'Sara', languages: ['ar', 'de'], tracks: { ar: 'oral' }, instructions: 'xx' }, { name: 'no id' }],
      progress: { c1: { seconds: { '2026-12-25': 60 } } }
    });
    expect(data.parent).toEqual({ uiLang: 'ar', pin: null });
    expect(data.audio.volume).toBe(1);
    expect(data.audio.rate.ar).toBe(emptyData().audio.rate.ar);
    expect(data.children).toHaveLength(1);
    expect(data.children[0]).toMatchObject({ languages: ['ar'], tracks: { ar: 'oral', en: 'oral', fr: 'reading', es: 'oral' }, instructions: 'target', bandOverride: null });
    expect(data.progress.c1).toEqual({ byLang: {}, seconds: { '2026-12-25': 60 } });
  });

  it('moves the old, too slow default speech rates to the new ones but keeps a parent choice', () => {
    const { rate } = parseAppData({ version: 1, audio: { rate: { ar: 0.8, en: 0.7, fr: 0.95 } } }).audio;
    expect(rate).toEqual({ ...emptyData().audio.rate, en: 0.7, fr: 0.95 });
  });

  it('keeps only supported display settings', () => {
    expect(parseAppData({ version: 1, display: { scale: 1.3, highContrast: true } }).display).toEqual({ scale: 1.3, highContrast: true });
    expect(parseAppData({ version: 1, display: { scale: 4, highContrast: 'yes' } }).display).toEqual({ scale: 1, highContrast: false });
  });

  it('persists updates and reloads them', () => {
    const storage = memoryStorage();
    const store = createStore(storage);
    store.update(draft => { draft.parent = { uiLang: 'en', pin: '1234' }; });
    expect(createStore(storage).get().parent).toEqual({ uiLang: 'en', pin: '1234' });
  });

  it('starts empty when the saved data is corrupted', () => {
    expect(createStore(memoryStorage('{not json')).get()).toEqual(emptyData());
  });
});
