import { FoundationError } from './result.js';

export function requireValid(condition, message) {
  if (!condition) throw new FoundationError('INVALID_INPUT', message);
}

export function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

export const isId = value => typeof value === 'string' && value.trim().length > 0;
export const isVersion = value => Number.isSafeInteger(value) && value > 0;
export const isCount = value => Number.isSafeInteger(value) && value >= 0;
export const isIdArray = value => Array.isArray(value) && value.every(isId);

export function isInstant(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/u.exec(value);
  if (!match) return false;
  const date = new Date(value);
  return !Number.isNaN(date.valueOf())
    && date.toISOString() === `${match[1]}.${(match[2] || '').padEnd(3, '0')}Z`;
}

export function isJsonData(value, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if ((!Array.isArray(value) && !isObject(value)) || ancestors.has(value)) return false;
  ancestors.add(value);
  const valid = Array.isArray(value)
    ? Object.keys(value).length === value.length
      && Array.from(value, (item, index) => Object.hasOwn(value, index) && isJsonData(item, ancestors)).every(Boolean)
    : Object.values(value).every(item => isJsonData(item, ancestors));
  ancestors.delete(value);
  return valid;
}

export function isRef(value) {
  return isObject(value) && isId(value.id) && isVersion(value.version);
}
