import { systemClock } from '../core/clock.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isVersion, requireValid } from '../core/validation.js';
import { saveBackup } from './backup.js';
import { applyMigrations, migrationSteps, migrations as defaultMigrations } from './migrations/runner.js';
import { validateV1Schema } from './migrations/v1.js';
import { withWriteLock } from './transactions.js';

export const DEFAULT_DATABASE_NAME = 'arabic-reading-v2';
export const CURRENT_SCHEMA_VERSION = 1;

function openRequest(factory, name, version, steps) {
  return new Promise((resolve, reject) => {
    const request = version === undefined ? factory.open(name) : factory.open(name, version);
    let cancelled = false;
    let migrationError;

    request.onblocked = () => {
      cancelled = true;
      reject(new FoundationError('STORAGE_BLOCKED', 'Close other tabs before upgrading storage'));
    };
    request.onupgradeneeded = event => {
      if (cancelled) {
        request.transaction.abort();
        return;
      }
      try {
        applyMigrations(request.result, request.transaction, event.oldVersion, event.newVersion, steps);
        if (!validateV1Schema(request.result, request.transaction)) {
          throw new Error('Migration did not preserve the required schema');
        }
      } catch (error) {
        migrationError = new FoundationError('MIGRATION_FAILED', `Migration failed: ${error.message}`);
        request.transaction.abort();
      }
    };
    request.onerror = () => {
      if (!cancelled) reject(migrationError || request.error);
    };
    request.onsuccess = () => {
      const database = request.result;
      if (cancelled) {
        database.close();
        return;
      }
      database.onversionchange = () => database.close();
      resolve(database);
    };
  });
}

async function openLocked(options) {
  const { factory, name, version, steps, clock, crypto } = options;
  migrationSteps(steps, 0, 1);
  let database = await openRequest(factory, name, undefined, steps);
  try {
    if (!validateV1Schema(database)) {
      throw new FoundationError('CORRUPT_RECORD', 'The existing database schema is invalid');
    }
    if (database.version > version) {
      throw new FoundationError('VERSION_UNSUPPORTED', 'The database is newer than this application');
    }
    if (database.version === version) return database;

    migrationSteps(steps, database.version, version);
    await saveBackup({ database, factory, clock, crypto });
    database.close();
    database = await openRequest(factory, name, version, steps);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

export async function openDatabase(options = {}) {
  try {
    requireValid(options && typeof options === 'object', 'Database options are required');
    const {
      name = DEFAULT_DATABASE_NAME,
      version = CURRENT_SCHEMA_VERSION,
      migrations = defaultMigrations,
      lockManager = globalThis.navigator?.locks,
      indexedDB = globalThis.indexedDB,
      clock = systemClock,
      crypto = globalThis.crypto
    } = options;
    requireValid(isId(name) && name !== 'jh' && isVersion(version), 'Invalid V2 database name or version');
    if (!indexedDB || typeof indexedDB.open !== 'function') {
      throw new FoundationError('STORAGE_UNAVAILABLE', 'IndexedDB is unavailable');
    }
    const database = await withWriteLock(name, lockManager, () => openLocked({
      factory: indexedDB, name, version, steps: migrations, clock, crypto
    }));
    return ok(database);
  } catch (error) {
    return errorResult(error);
  }
}
