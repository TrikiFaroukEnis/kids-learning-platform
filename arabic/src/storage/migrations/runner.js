import { FoundationError } from '../../core/result.js';
import { upgradeV1 } from './v1.js';

export const migrations = Object.freeze([Object.freeze({ version: 1, upgrade: upgradeV1 })]);

export function migrationSteps(steps, oldVersion, newVersion) {
  if (!Array.isArray(steps)) throw new FoundationError('INVALID_INPUT', 'Migration list must be an array');
  const selected = [];
  for (let version = oldVersion + 1; version <= newVersion; version++) {
    const matches = steps.filter(step => step?.version === version && typeof step.upgrade === 'function');
    if (matches.length !== 1) {
      throw new FoundationError('VERSION_UNSUPPORTED', `Missing or duplicate migration for version ${version}`);
    }
    selected.push(matches[0]);
  }
  return selected;
}

export function applyMigrations(database, transaction, oldVersion, newVersion, steps) {
  for (const step of migrationSteps(steps, oldVersion, newVersion)) {
    if (Object.prototype.toString.call(step.upgrade) === '[object AsyncFunction]') {
      throw new FoundationError('MIGRATION_FAILED', 'IndexedDB migrations must be synchronous');
    }
    const result = step.upgrade(database, transaction);
    if (result && typeof result.then === 'function') {
      Promise.resolve(result).catch(error => console.error('Rejected asynchronous migration:', error));
      throw new FoundationError('MIGRATION_FAILED', 'IndexedDB migrations must be synchronous');
    }
  }
}
