import { describe, expect, it } from 'vitest';
import type { RecordingStore } from '../src/core/audio/recordings';
import { createBackup, restoreBackup } from '../src/core/backup';
import { emptyData } from '../src/core/data';

function memoryRecordings(initial: Record<string, Blob> = {}): RecordingStore & { blobs: Map<string, Blob> } {
  const blobs = new Map(Object.entries(initial));
  return {
    blobs,
    has: key => blobs.has(key),
    keys: () => [...blobs.keys()],
    get: async key => blobs.get(key),
    save: async (key, blob) => void blobs.set(key, blob),
    remove: async key => void blobs.delete(key),
    ready: async () => undefined,
    subscribe: () => () => undefined
  };
}

describe('backup', () => {
  it('round-trips profiles and the parent voice recordings', async () => {
    const data = emptyData();
    data.parent = { uiLang: 'ar', pin: '1234' };
    const source = memoryRecordings({ 'ar:letter:ba': new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'audio/webm' }) });
    const file = JSON.parse(JSON.stringify(await createBackup(data, source)));

    const target = memoryRecordings();
    const restored = await restoreBackup(file, target);

    expect(restored.parent).toEqual({ uiLang: 'ar', pin: '1234' });
    const blob = target.blobs.get('ar:letter:ba')!;
    expect(blob.type).toBe('audio/webm');
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([1, 2, 3, 250]);
  });

  it('skips recordings with an unexpected key or content', async () => {
    const target = memoryRecordings();
    await restoreBackup({
      ...emptyData(),
      recordings: {
        '../evil': { type: 'audio/webm', base64: 'AQI=' },
        'ar:letter:ba': { type: 'text/html', base64: 'AQI=' },
        'fr:grapheme:ou': { type: 'audio/ogg', base64: 'not base64!' },
        'fr:letter:b': { type: 'audio/ogg', base64: 'AQI=' }
      }
    }, target);
    expect([...target.blobs.keys()]).toEqual(['fr:letter:b']);
  });

  it('rejects a file that is not a BrightNest backup without touching recordings', async () => {
    const target = memoryRecordings();
    await expect(restoreBackup({ recordings: { 'fr:letter:b': { type: 'audio/ogg', base64: 'AQI=' } } }, target)).rejects.toThrow();
    expect(target.blobs.size).toBe(0);
  });
});
