import type { RecordingStore } from './audio/recordings';
import { parseAppData, type AppData } from './data';

/** Recording key, e.g. `ar:letter:ba` or `fr:grapheme:ou`. */
const RECORDING_KEY = /^(ar|en|fr|es):(letter|syllable|grapheme|word):[a-z0-9-]+$/;
const MAX_RECORDING_BYTES = 2_000_000;

interface EncodedRecording {
  type: string;
  base64: string;
}

export interface Backup extends AppData {
  recordings?: Record<string, EncodedRecording>;
}

async function encode(blob: Blob): Promise<EncodedRecording> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return { type: blob.type || 'audio/webm', base64: btoa(binary) };
}

function decode(recording: EncodedRecording): Blob {
  const binary = atob(recording.base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: recording.type });
}

/** Whole device backup: profiles, progress, settings and the parent's voice recordings. */
export async function createBackup(data: AppData, recordings: RecordingStore): Promise<Backup> {
  const encoded: Record<string, EncodedRecording> = {};
  for (const key of recordings.keys()) {
    const blob = await recordings.get(key);
    if (blob) encoded[key] = await encode(blob);
  }
  return { ...data, recordings: encoded };
}

function validRecording(key: string, value: unknown): value is EncodedRecording {
  if (!RECORDING_KEY.test(key) || typeof value !== 'object' || value === null) return false;
  const { type, base64 } = value as Partial<EncodedRecording>;
  return typeof type === 'string' && type.startsWith('audio/') && typeof base64 === 'string'
    && base64.length <= MAX_RECORDING_BYTES * 1.4 && /^[A-Za-z0-9+/]*={0,2}$/.test(base64);
}

/** Validates a backup file; throws if it is not a BrightNest backup. Invalid recordings are skipped. */
export async function restoreBackup(json: unknown, recordings: RecordingStore): Promise<AppData> {
  const data = parseAppData(json);
  const encoded = (json as Backup).recordings;
  if (encoded && typeof encoded === 'object') {
    for (const [key, value] of Object.entries(encoded)) {
      if (validRecording(key, value)) await recordings.save(key, decode(value));
    }
  }
  return data;
}
