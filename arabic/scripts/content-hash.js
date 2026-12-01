import { createHash } from 'node:crypto';
import { canonicalJson } from '../src/core/json.js';

export function sha256(value) {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

export function jsonDigest(value) {
  return sha256(canonicalJson(value));
}

export function contentDigest(item) {
  const { review, authoring, ...content } = item;
  return jsonDigest(content);
}
