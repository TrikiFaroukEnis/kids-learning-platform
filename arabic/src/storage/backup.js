import { systemClock } from '../core/clock.js';
import { canonicalJson, sha256Json } from '../core/json.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isInstant, isJsonData, isObject, isVersion } from '../core/validation.js';
import { assertMasteryEngineVersion } from '../mastery/mastery.js';
import { REVIEW_RULE_VERSION } from '../review/scheduling.js';
import { validateStoredRecord } from './validate-record.js';
import { requestValue, runTransaction, withWriteLock } from './transactions.js';

const knownStores = new Set([
  'profiles', 'skills', 'assessments', 'content', 'attempts', 'skillStates', 'reviewSchedules',
  'reviewEvents', 'activityDefinitions', 'sessions', 'rubrics', 'pronunciationAssets', 'contentReleases'
]);
const profileStores = new Set(['attempts', 'skillStates', 'reviewSchedules', 'reviewEvents', 'sessions']);

function unavailable(message) {
  throw new FoundationError('STORAGE_UNAVAILABLE', message);
}

async function checksum(payload, crypto) {
  return sha256Json(payload, crypto);
}

function schemaOf(database) {
  const names = [...database.objectStoreNames].sort();
  if (names.length === 0) throw new FoundationError('CORRUPT_RECORD', 'Database has no stores');
  const transaction = database.transaction(names, 'readonly');
  return names.map(name => {
    const store = transaction.objectStore(name);
    if (store.keyPath === null || store.autoIncrement) {
      throw new FoundationError('VERSION_UNSUPPORTED', 'Backup requires non-generated inline keys');
    }
    const indexes = [...store.indexNames].sort().map(indexName => {
      const index = store.index(indexName);
      return { name: indexName, keyPath: index.keyPath, unique: index.unique, multiEntry: index.multiEntry };
    });
    return { name, keyPath: store.keyPath, autoIncrement: store.autoIncrement, indexes };
  });
}

function invalidBackup(message) {
  throw new FoundationError('INVALID_BACKUP', message);
}

function validKey(value) {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
    || (Array.isArray(value) && value.every(validKey));
}

function inlineKey(record, keyPath) {
  const paths = Array.isArray(keyPath) ? keyPath : [keyPath];
  if (paths.length === 0 || paths.some(path => !isId(path))) invalidBackup('Invalid store key path');
  const values = paths.map(path => path.split('.').reduce((value, part) => value?.[part], record));
  const key = Array.isArray(keyPath) ? values : values[0];
  if (!validKey(key)) invalidBackup('Backup record has an invalid key');
  return key;
}

function validateRecords(backup) {
  for (const descriptor of backup.schema) {
    if (!isObject(descriptor) || descriptor.autoIncrement !== false || !Array.isArray(descriptor.indexes)
      || !(typeof descriptor.keyPath === 'string' || Array.isArray(descriptor.keyPath))) {
      invalidBackup('Invalid store schema');
    }
    const records = backup.stores[descriptor.name];
    if (!Array.isArray(records)) invalidBackup(`Invalid backup store: ${descriptor.name}`);
    const keys = new Set();
    for (const record of records) {
      if (!isObject(record) || !isJsonData(record)) invalidBackup(`Invalid data in ${descriptor.name}`);
      const key = canonicalJson(inlineKey(record, descriptor.keyPath));
      if (keys.has(key)) invalidBackup(`Duplicate key in ${descriptor.name}`);
      keys.add(key);
      if (knownStores.has(descriptor.name)) {
        try {
          validateStoredRecord(descriptor.name, record);
          if (descriptor.name === 'skillStates') assertMasteryEngineVersion(record.engineVersion);
          if (['reviewSchedules', 'reviewEvents'].includes(descriptor.name) && record.ruleVersion !== REVIEW_RULE_VERSION) {
            throw new FoundationError('VERSION_UNSUPPORTED', 'Unsupported review rule version');
          }
        } catch (error) {
          if (error instanceof FoundationError) invalidBackup(`Invalid ${descriptor.name} record: ${error.message}`);
          throw error;
        }
      }
    }
  }
}

function validateReferences(stores) {
  if ([...knownStores].some(name => !Array.isArray(stores[name]))) invalidBackup('Required store is missing');
  const byId = name => new Map(stores[name].map(record => [record.id, record]));
  const byVersion = name => new Map(stores[name].map(record => [canonicalJson([record.id, record.version]), record]));
  const profiles = byId('profiles');
  const sessions = byId('sessions');
  const attempts = byId('attempts');
  const skills = byVersion('skills');
  const content = byVersion('content');
  const rubrics = byVersion('rubrics');
  const assessments = byVersion('assessments');
  const find = (map, reference) => map.get(canonicalJson([reference.id, reference.version]));
  const sameLanguage = (left, right) => left?.languagePackId === right?.languagePackId
    && left?.languagePackVersion === right?.languagePackVersion;
  const skillFor = (id, version, profile) => version === undefined
    ? stores.skills.find(skill => skill.id === id && sameLanguage(skill, profile))
    : find(skills, { id, version });

  for (const name of ['sessions', 'attempts', 'skillStates', 'reviewSchedules', 'reviewEvents']) {
    for (const record of stores[name]) {
      const profile = profiles.get(record.profileId);
      if (!profile) invalidBackup(`${name} refers to a missing profile`);
      const skillId = record.skill?.id || record.skillId;
      const skillVersion = record.skill?.version || record.skillVersion;
      const skill = skillFor(skillId, skillVersion, profile);
      if (!skill || !sameLanguage(skill, profile)) invalidBackup(`${name} refers to a missing skill`);
      if (name === 'attempts') {
        const session = sessions.get(record.sessionId);
        const item = find(content, record.item);
        const rubric = find(rubrics, { id: record.rubricId, version: record.rubricVersion });
        if (!session || session.profileId !== profile.id || session.skillId !== skill.id || session.mode !== record.mode
          || !item || !sameLanguage(item, profile) || !sameLanguage(record, profile) || !item.skillIds.includes(skill.id)
          || !rubric || rubric.construct !== record.construct || skill.construct !== record.construct) {
          invalidBackup('Attempt has inconsistent references');
        }
        if (record.assessment) {
          const assessment = find(assessments, record.assessment);
          if (!assessment || assessment.primarySkill.id !== skill.id || assessment.primarySkill.version !== skill.version
            || assessment.rubricId !== rubric.id || assessment.rubricVersion !== rubric.version
            || assessment.languagePackId !== profile.languagePackId || assessment.construct !== record.construct) {
            invalidBackup('Attempt has an inconsistent assessment');
          }
        }
      }
      for (const id of record.independentAttemptIds || record.attemptIds || []) {
        const attempt = attempts.get(id);
        if (!attempt || attempt.profileId !== profile.id || attempt.skill.id !== skill.id
          || (record.skillVersion !== undefined && attempt.skill.version !== record.skillVersion)
          || (record.independentAttemptIds && attempt.independence !== 'independent')) {
          invalidBackup(`${name} has inconsistent attempt evidence`);
        }
      }
      for (const id of record.sessionIds || []) {
        const session = sessions.get(id);
        if (!session || session.profileId !== profile.id || session.skillId !== skill.id) {
          invalidBackup(`${name} has inconsistent session evidence`);
        }
      }
    }
  }
  for (const item of stores.content) {
    if (!item.question) continue;
    const source = find(content, item.question.source);
    if (!source || !sameLanguage(source, item) || item.question.sourceEnd > source.exactGraphemes.length
      || Object.values(source.review).some(decision => !['approved', 'not-applicable'].includes(decision.status))) {
      invalidBackup('Question has an invalid source');
    }
  }
  for (const asset of stores.pronunciationAssets) {
    if (!find(content, { id: asset.contentId, version: asset.contentVersion })) {
      invalidBackup('Pronunciation asset has a missing content revision');
    }
  }
}

async function verifyBackup(backup, crypto) {
  if (!isObject(backup) || !isJsonData(backup) || backup.formatVersion !== 1
    || !isVersion(backup.schemaVersion) || !isId(backup.sourceName) || backup.sourceName === 'jh'
    || !isInstant(backup.createdAt) || !Array.isArray(backup.schema) || !isObject(backup.stores)
    || typeof backup.checksum !== 'string' || !/^[a-f0-9]{64}$/u.test(backup.checksum)) {
    invalidBackup('Invalid backup envelope');
  }
  const { checksum: recorded, ...payload } = backup;
  if (await checksum(payload, crypto) !== recorded) invalidBackup('Backup checksum does not match');
  const names = backup.schema.map(descriptor => descriptor?.name);
  if (names.length === 0 || names.some(name => !isId(name)) || new Set(names).size !== names.length
    || canonicalJson([...names].sort()) !== canonicalJson(Object.keys(backup.stores).sort())) {
    invalidBackup('Backup store manifest does not match its data');
  }
  validateRecords(backup);
  validateReferences(backup.stores);
}

function openBackupDatabase(factory, databaseName, create) {
  if (!factory || typeof factory.open !== 'function') unavailable('IndexedDB is unavailable');
  return new Promise((resolve, reject) => {
    const request = factory.open(`${databaseName}-backups`, 1);
    let cancelled = false;
    let missing = false;
    request.onblocked = () => {
      cancelled = true;
      reject(new FoundationError('STORAGE_BLOCKED', 'Backup database is blocked by another tab'));
    };
    request.onupgradeneeded = () => {
      if (cancelled || !create) {
        missing = !cancelled;
        request.transaction.abort();
      } else {
        request.result.createObjectStore('snapshots', { autoIncrement: true });
      }
    };
    request.onerror = () => {
      if (!cancelled) reject(missing ? new FoundationError('NOT_FOUND', 'No backup exists') : request.error);
    };
    request.onsuccess = () => {
      if (cancelled) {
        request.result.close();
        return;
      }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

async function capture(database, clock, crypto, profileId) {
  if (!clock || typeof clock.now !== 'function') unavailable('Clock is unavailable');
  const schema = schemaOf(database);
  const names = schema.map(store => store.name);
  const values = await runTransaction(database, names, 'readonly', transaction =>
    Promise.all(names.map(name => requestValue(transaction.objectStore(name).getAll()))));
  const stores = Object.fromEntries(names.map((name, index) => [name, values[index]]));
  if (profileId !== undefined) {
    if (!stores.profiles.some(profile => profile.id === profileId)) {
      throw new FoundationError('NOT_FOUND', 'Profile does not exist');
    }
    stores.profiles = stores.profiles.filter(profile => profile.id === profileId);
    for (const name of profileStores) {
      stores[name] = stores[name].filter(record => record.profileId === profileId);
    }
  }
  const payload = {
    formatVersion: 1,
    schemaVersion: database.version,
    sourceName: database.name,
    createdAt: clock.now(),
    schema,
    stores
  };
  if (!isJsonData(payload) || !isInstant(payload.createdAt)) {
    throw new FoundationError('CORRUPT_RECORD', 'Database contains invalid backup data or timestamp');
  }
  const backup = { ...payload, checksum: await checksum(payload, crypto) };
  try {
    await verifyBackup(backup, crypto);
  } catch (error) {
    if (error instanceof FoundationError && error.code === 'INVALID_BACKUP') {
      throw new FoundationError('CORRUPT_RECORD', error.message);
    }
    throw error;
  }
  return backup;
}

export async function saveBackup({ database, factory = globalThis.indexedDB, clock = systemClock, crypto = globalThis.crypto }) {
  const backup = await capture(database, clock, crypto);
  const backupDatabase = await openBackupDatabase(factory, database.name, true);
  try {
    const saved = await runTransaction(backupDatabase, ['snapshots'], 'readwrite', async transaction => {
      const store = transaction.objectStore('snapshots');
      const key = await requestValue(store.add(backup));
      return requestValue(store.get(key));
    });
    await verifyBackup(saved, crypto);
    return saved;
  } finally {
    backupDatabase.close();
  }
}

export async function createBackup(options = {}) {
  try {
    const { database, lockManager = globalThis.navigator?.locks, clock = systemClock,
      crypto = globalThis.crypto, indexedDB = globalThis.indexedDB } = options || {};
    if (!database || !isId(database.name) || database.name === 'jh') {
      throw new FoundationError('INVALID_INPUT', 'A V2 database is required');
    }
    const backup = await withWriteLock(database.name, lockManager, () =>
      saveBackup({ database, factory: indexedDB, clock, crypto }));
    return ok(backup);
  } catch (error) {
    return errorResult(error);
  }
}

export async function exportProfile(options = {}) {
  try {
    const { database, profileId, lockManager = globalThis.navigator?.locks,
      clock = systemClock, crypto = globalThis.crypto } = options || {};
    if (!database || !isId(database.name) || database.name === 'jh' || !isId(profileId)) {
      throw new FoundationError('INVALID_INPUT', 'A V2 database and profile ID are required');
    }
    return ok(await withWriteLock(database.name, lockManager, () => capture(database, clock, crypto, profileId)));
  } catch (error) {
    return errorResult(error);
  }
}

export async function readLatestBackup(options = {}) {
  try {
    const { databaseName, indexedDB = globalThis.indexedDB, crypto = globalThis.crypto } = options || {};
    if (!isId(databaseName) || databaseName === 'jh') {
      throw new FoundationError('INVALID_INPUT', 'A V2 database name is required');
    }
    const database = await openBackupDatabase(indexedDB, databaseName, false);
    try {
      const backup = await runTransaction(database, ['snapshots'], 'readonly', async transaction => {
        const cursor = await requestValue(transaction.objectStore('snapshots').openCursor(null, 'prev'));
        if (!cursor) throw new FoundationError('NOT_FOUND', 'No backup exists');
        return cursor.value;
      });
      await verifyBackup(backup, crypto);
      if (backup.sourceName !== databaseName) invalidBackup('Backup belongs to a different database');
      return ok(backup);
    } finally {
      database.close();
    }
  } catch (error) {
    return errorResult(error);
  }
}

export async function restoreBackup(options = {}) {
  try {
    const { database, backup, lockManager = globalThis.navigator?.locks, crypto = globalThis.crypto } = options || {};
    if (!database || !isId(database.name) || database.name === 'jh') {
      throw new FoundationError('INVALID_INPUT', 'A V2 database is required');
    }

    let snapshot;
    try {
      snapshot = structuredClone(backup);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'DataCloneError') invalidBackup('Backup is not cloneable');
      throw error;
    }
    await verifyBackup(snapshot, crypto);
    if (snapshot.sourceName === database.name) {
      throw new FoundationError('INVALID_BACKUP', 'Restore requires a separate database');
    }
    await withWriteLock(database.name, lockManager, async () => {
      if (database.version !== snapshot.schemaVersion || canonicalJson(schemaOf(database)) !== canonicalJson(snapshot.schema)) {
        throw new FoundationError('VERSION_UNSUPPORTED', 'Backup and target schemas differ');
      }
      const names = snapshot.schema.map(store => store.name);
      await runTransaction(database, names, 'readwrite', async transaction => {
        const counts = await Promise.all(names.map(name => requestValue(transaction.objectStore(name).count())));
        if (counts.some(count => count !== 0)) throw new FoundationError('CONFLICT', 'Restore target is not empty');
        for (const name of names) {
          for (const record of snapshot.stores[name]) {
            await requestValue(transaction.objectStore(name).add(record));
          }
        }
      });
    });
    return ok(undefined);
  } catch (error) {
    return errorResult(error);
  }
}

export async function restoreProfile(options = {}) {
  try {
    const { database, backup, conflictPolicy, lockManager = globalThis.navigator?.locks,
      crypto = globalThis.crypto } = options || {};
    if (!database || !isId(database.name) || database.name === 'jh' || conflictPolicy !== 'reject') {
      throw new FoundationError('INVALID_INPUT', 'A V2 database and reject conflict policy are required');
    }
    let snapshot;
    try {
      snapshot = structuredClone(backup);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'DataCloneError') invalidBackup('Backup is not cloneable');
      throw error;
    }
    await verifyBackup(snapshot, crypto);
    if (snapshot.stores.profiles.length !== 1) invalidBackup('Profile backup must contain exactly one profile');
    const profileId = snapshot.stores.profiles[0].id;
    await withWriteLock(database.name, lockManager, async () => {
      if (database.version !== snapshot.schemaVersion || canonicalJson(schemaOf(database)) !== canonicalJson(snapshot.schema)
        || snapshot.schema.some(store => !knownStores.has(store.name))) {
        throw new FoundationError('VERSION_UNSUPPORTED', 'Backup and target schemas differ');
      }
      const names = snapshot.schema.map(store => store.name);
      await runTransaction(database, names, 'readwrite', async transaction => {
        if (await requestValue(transaction.objectStore('profiles').get(profileId))) {
          throw new FoundationError('CONFLICT', 'Profile already exists');
        }
        for (const descriptor of snapshot.schema) {
          if (descriptor.name === 'profiles' || profileStores.has(descriptor.name)) continue;
          const store = transaction.objectStore(descriptor.name);
          for (const record of snapshot.stores[descriptor.name]) {
            const existing = await requestValue(store.get(inlineKey(record, descriptor.keyPath)));
            if (!existing || canonicalJson(existing) !== canonicalJson(record)) {
              throw new FoundationError('VERSION_UNSUPPORTED', 'Installed content does not match the backup');
            }
          }
        }
        await requestValue(transaction.objectStore('profiles').add(snapshot.stores.profiles[0]));
        for (const name of profileStores) {
          for (const record of snapshot.stores[name]) await requestValue(transaction.objectStore(name).add(record));
        }
      });
    });
    return ok({ profileId });
  } catch (error) {
    return errorResult(error);
  }
}
