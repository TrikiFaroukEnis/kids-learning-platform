import { isPreviewDatabase } from '../content/corpus-preview.js';
import { canonicalJson } from '../core/json.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isObject, requireValid } from '../core/validation.js';
import { requestValue, runTransaction, withWriteLock } from './transactions.js';
import { validateStoredRecord } from './validate-record.js';

const stores = Object.freeze({
  skills: 'skills', rubrics: 'rubrics', items: 'content', assessments: 'assessments',
  activityDefinitions: 'activityDefinitions'
});

function sameJson(expected, actual) {
  if (expected === actual) return true;
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || expected.length !== actual.length
      || Object.keys(actual).length !== actual.length) return false;
    for (let index = 0; index < expected.length; index++) {
      if (!Object.hasOwn(actual, index) || !sameJson(expected[index], actual[index])) return false;
    }
    return true;
  }
  if (!isObject(expected) || !isObject(actual)) return false;
  const keys = Object.keys(expected);
  if (keys.length !== Object.keys(actual).length) return false;
  for (const key of keys) {
    if (!Object.hasOwn(actual, key) || !sameJson(expected[key], actual[key])) return false;
  }
  return true;
}

async function checkExisting(transaction, bundle) {
  for (const [field, name] of Object.entries(stores)) {
    const records = await requestValue(transaction.objectStore(name).getAll());
    if (records.length !== bundle[field].length) {
      throw new FoundationError('CONFLICT', `Preview ${name} count differs from the corpus`);
    }
    const byKey = new Map(records.map(record => [JSON.stringify([record.id, record.version]), record]));
    for (const record of bundle[field]) {
      const saved = byKey.get(JSON.stringify([record.id, record.version]));
      if (!saved || !sameJson(record, saved)) {
        throw new FoundationError('CONFLICT', `Preview ${name} revision differs from the corpus`);
      }
    }
  }
}

export async function installCorpusPreview(input) {
  try {
    requireValid(isObject(input) && input.database && isPreviewDatabase(input.database.name)
      && isObject(input.bundle) && input.database.name.endsWith(input.bundle.digest)
      && input.registry && typeof input.registry.get === 'function', 'An isolated corpus preview database is required');
    const { database, bundle, registry } = input;
    for (const [field, store] of Object.entries(stores)) {
      requireValid(Array.isArray(bundle[field]), `Missing corpus ${field}`);
      for (const record of bundle[field]) validateStoredRecord(store, record, registry);
    }
    const marker = {
      id: `unreviewed-preview:${bundle.digest}`, languagePackId: 'ar', status: 'unreviewed-preview',
      corpusId: bundle.manifest.corpusId
    };
    const lockManager = input.lockManager === undefined ? globalThis.navigator?.locks : input.lockManager;
    const installed = await withWriteLock(database.name, lockManager, () =>
      runTransaction(database, [...Object.values(stores), 'contentReleases'], 'readwrite', async transaction => {
        const releases = transaction.objectStore('contentReleases');
        const existing = await requestValue(releases.get(marker.id));
        if (existing) {
          if (canonicalJson(existing) !== canonicalJson(marker)) {
            throw new FoundationError('CONFLICT', 'Preview corpus marker differs');
          }
          await checkExisting(transaction, bundle);
          return false;
        }
        for (const name of Object.values(stores)) {
          if (await requestValue(transaction.objectStore(name).count()) !== 0) {
            throw new FoundationError('CONFLICT', `Preview ${name} already contains records`);
          }
        }
        for (const [field, name] of Object.entries(stores)) {
          const store = transaction.objectStore(name);
          for (const record of bundle[field]) store.add(record);
        }
        // A failed request aborts the transaction; completion confirms every queued write.
        releases.add(marker);
        return true;
      }));
    return ok({ installed });
  } catch (error) {
    return errorResult(error);
  }
}
