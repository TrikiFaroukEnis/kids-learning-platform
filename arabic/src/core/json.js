import { FoundationError } from './result.js';
import { isObject } from './validation.js';

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isObject(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export async function sha256Bytes(bytes, crypto = globalThis.crypto) {
  if (!crypto?.subtle || typeof crypto.subtle.digest !== 'function') {
    throw new FoundationError('STORAGE_UNAVAILABLE', 'SHA-256 is unavailable');
  }
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function sha256Json(value, crypto = globalThis.crypto) {
  return sha256Bytes(new TextEncoder().encode(canonicalJson(value)), crypto);
}
