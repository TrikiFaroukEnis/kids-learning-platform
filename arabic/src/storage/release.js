import { verifyRelease } from '../content/release.js';
import { canonicalJson } from '../core/json.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isObject, requireValid } from '../core/validation.js';
import { requestValue, runTransaction, withWriteLock } from './transactions.js';
import { validateStoredRecord } from './validate-record.js';

const releaseStores = Object.freeze({
  skills: 'skills', rubrics: 'rubrics', items: 'content', assessments: 'assessments',
  activityDefinitions: 'activityDefinitions', pronunciationAssets: 'pronunciationAssets'
});

function releaseManifest(release) {
  const references = {};
  for (const [field, store] of Object.entries(releaseStores)) {
    references[store] = release[field].map(record => ({ id: record.id, version: record.version }));
  }
  return {
    id: release.id, languagePackId: release.languagePackId, publishedAt: release.publishedAt,
    checksum: release.checksum, signoffs: release.signoffs, references, illustrations: release.illustrations
  };
}

async function immutableExists(transaction, storeName, record) {
  const store = transaction.objectStore(storeName);
  const key = storeName === 'contentReleases' ? record.id : [record.id, record.version];
  const existing = await requestValue(store.get(key));
  if (existing !== undefined) {
    if (canonicalJson(existing) !== canonicalJson(record)) {
      throw new FoundationError('CONFLICT', `Immutable ${storeName} revision already differs`);
    }
    return true;
  }
  return false;
}

async function addImmutable(transaction, storeName, record) {
  if (await immutableExists(transaction, storeName, record)) return false;
  await requestValue(transaction.objectStore(storeName).add(record));
  return true;
}

function operationsFor(release) {
  const operations = Object.entries(releaseStores).flatMap(([field, store]) =>
    release[field].map(record => ({ store, record })));
  operations.push({ store: 'contentReleases', record: releaseManifest(release) });
  return operations;
}

export async function checkReleaseCompatibility(input) {
  try {
    requireValid(isObject(input) && input.database && isId(input.database.name) && input.database.name !== 'jh',
      'A V2 database is required');
    const checked = await verifyRelease(input.release, input.crypto);
    if (!checked.ok) throw new FoundationError(checked.error.code, checked.error.message);
    if (checked.value.id === null) return ok({ compatible: true });
    const operations = operationsFor(checked.value);
    const lockManager = input.lockManager === undefined ? globalThis.navigator?.locks : input.lockManager;
    await withWriteLock(input.database.name, lockManager, () =>
      runTransaction(input.database, operations.map(operation => operation.store), 'readonly', async transaction => {
        for (const { store, record } of operations) {
          await immutableExists(transaction, store, record);
        }
      }));
    return ok({ compatible: true });
  } catch (error) {
    return errorResult(error);
  }
}

export async function installRelease(input) {
  try {
    requireValid(isObject(input) && input.database && isId(input.database.name) && input.database.name !== 'jh'
      && input.registry && typeof input.registry.get === 'function', 'A V2 database and language registry are required');
    const checked = await verifyRelease(input.release, input.crypto);
    if (!checked.ok) throw new FoundationError(checked.error.code, checked.error.message);
    const release = checked.value;
    if (release.id === null) return ok({ installed: false });
    const operations = operationsFor(release);
    for (const { store, record } of operations) validateStoredRecord(store, record, input.registry);
    const lockManager = input.lockManager === undefined ? globalThis.navigator?.locks : input.lockManager;
    const installed = await withWriteLock(input.database.name, lockManager, () =>
      runTransaction(input.database, operations.map(operation => operation.store), 'readwrite', async transaction => {
        let changed = false;
        for (const operation of operations) {
          if (await addImmutable(transaction, operation.store, operation.record)) changed = true;
        }
        return changed;
      }));
    return ok({ installed, releaseId: release.id });
  } catch (error) {
    return errorResult(error);
  }
}
