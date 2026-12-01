import { systemClock } from '../core/clock.js';
import { canonicalJson } from '../core/json.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isInstant, isObject, isVersion, requireValid } from '../core/validation.js';
import { assertMasteryEngineVersion, isSupportedMasteryEngineVersion } from '../mastery/mastery.js';
import { REVIEW_RULE_VERSION } from '../review/scheduling.js';
import { requestValue, runTransaction, withWriteLock } from './transactions.js';
import { normalizeProfileDisplayName, validateStoredRecord } from './validate-record.js';

const sharedStores = new Set([
  'skills', 'assessments', 'content', 'activityDefinitions', 'rubrics', 'pronunciationAssets', 'contentReleases'
]);
const profileIndexes = Object.freeze({
  attempts: 'profileId_sessionId',
  skillStates: 'profileId',
  reviewSchedules: 'profileId_dueAt',
  reviewEvents: 'profileId_skillId_completedAt',
  sessions: 'profileId_startedAt'
});
const appendOnly = new Set(['attempts', 'reviewEvents']);
const progressVersionFields = Object.freeze({
  skillStates: 'engineVersion', reviewSchedules: 'ruleVersion', reviewEvents: 'ruleVersion'
});
const compareStrings = (left, right) => left < right ? -1 : left > right ? 1 : 0;

function missing(message) {
  throw new FoundationError('NOT_FOUND', message);
}

function assertPack(registry, id, version) {
  requireValid(isId(id) && isVersion(version), 'Invalid language pack reference');
  if (!registry || typeof registry.get !== 'function') {
    throw new FoundationError('STORAGE_UNAVAILABLE', 'Language registry is unavailable');
  }
  const pack = registry.get({ id, version });
  if (!pack.ok) throw new FoundationError('PACK_UNAVAILABLE', 'Language pack version is not registered');
}

function assertSupportedProgressVersion(store, record) {
  if (store === 'skillStates') assertMasteryEngineVersion(record.engineVersion);
  if (['reviewSchedules', 'reviewEvents'].includes(store) && record.ruleVersion !== REVIEW_RULE_VERSION) {
    throw new FoundationError('VERSION_UNSUPPORTED', 'Unsupported review rule version');
  }
}

function validateRead(store, record, registry) {
  try {
    validateStoredRecord(store, record, registry);
    assertSupportedProgressVersion(store, record);
  } catch (error) {
    if (error instanceof FoundationError && error.code === 'INVALID_INPUT') {
      throw new FoundationError('CORRUPT_RECORD', `Invalid ${store} record: ${error.message}`);
    }
    throw error;
  }
  return record;
}

function progressForDisplay(store, record, profileId, registry) {
  const field = progressVersionFields[store];
  const version = record?.[field];
  const supported = store === 'skillStates' ? isSupportedMasteryEngineVersion(version) : version === REVIEW_RULE_VERSION;
  if (isObject(record) && record.profileId === profileId && isId(record.skillId) && isId(version) && !supported) {
    return { profileId: record.profileId, skillId: record.skillId, [field]: version };
  }
  return validateRead(store, record, registry);
}

async function readRecord(transaction, store, key, registry) {
  const record = await requestValue(transaction.objectStore(store).get(key));
  if (record === undefined) missing(`Record not found in ${store}`);
  return validateRead(store, record, registry);
}

function sameLanguage(left, right) {
  return left.languagePackId === right.languagePackId && left.languagePackVersion === right.languagePackVersion;
}

async function readProfile(transaction, profileId, registry) {
  return readRecord(transaction, 'profiles', profileId, registry);
}

function compareProfiles(left, right) {
  return left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id);
}

async function readProfiles(transaction, registry) {
  const records = await requestValue(transaction.objectStore('profiles').getAll());
  return records.map(record => validateRead('profiles', record, registry)).sort(compareProfiles);
}

function reserveLegacyFallbackNames(profiles, names, pendingProfile) {
  profiles.forEach((profile, index) => {
    if (profile !== pendingProfile && profile.displayName === undefined) names.add(`Child ${index + 1}`);
  });
}

function storedProfileNames(profiles) {
  return new Set(profiles.map(profile => profile.displayName).filter(name => name !== undefined));
}

function defaultProfileName(profiles, pendingProfile) {
  const names = storedProfileNames(profiles);
  reserveLegacyFallbackNames(profiles, names);
  // A newly inserted profile can shift legacy fallback labels in the sorted list.
  if (pendingProfile) reserveLegacyFallbackNames([...profiles, pendingProfile].sort(compareProfiles), names, pendingProfile);
  let number = 1;
  while (names.has(`Child ${number}`)) number++;
  return `Child ${number}`;
}

function nameLegacyProfiles(profiles) {
  const existingNames = storedProfileNames(profiles);
  const reservedNames = new Set(existingNames);
  // Protect later profiles' visible labels before assigning alternatives.
  reserveLegacyFallbackNames(profiles, reservedNames);
  let number = 1;
  return profiles.map((profile, index) => {
    if (profile.displayName !== undefined) return profile;
    let displayName = `Child ${index + 1}`;
    if (existingNames.has(displayName)) {
      while (reservedNames.has(`Child ${number}`)) number++;
      displayName = `Child ${number++}`;
      reservedNames.add(displayName);
    }
    return { ...profile, displayName };
  });
}

function assertProfileUpdateClock(profile, updatedAt) {
  if (!isInstant(updatedAt) || Date.parse(updatedAt) < Date.parse(profile.updatedAt)) {
    throw new FoundationError('CLOCK_ANOMALY', 'Profile update clock moved backwards');
  }
}

async function readSkill(transaction, reference, profile, registry) {
  let skill;
  if (typeof reference === 'string') {
    const range = IDBKeyRange.bound([reference, 1], [reference, Number.MAX_SAFE_INTEGER]);
    const matches = await requestValue(transaction.objectStore('skills').getAll(range));
    skill = matches.find(item => sameLanguage(item, profile));
    if (!skill) missing('Skill is not available for this profile');
    validateRead('skills', skill, registry);
  } else {
    skill = await readRecord(transaction, 'skills', [reference.id, reference.version], registry);
    if (!sameLanguage(skill, profile)) missing('Skill is not available for this profile');
  }
  return skill;
}

async function validateAttemptReferences(transaction, record, profile, registry) {
  const [session, skill, item, rubric] = await Promise.all([
    readRecord(transaction, 'sessions', record.sessionId, registry),
    readSkill(transaction, record.skill, profile, registry),
    readRecord(transaction, 'content', [record.item.id, record.item.version], registry),
    readRecord(transaction, 'rubrics', [record.rubricId, record.rubricVersion], registry)
  ]);
  if (session.profileId !== profile.id || session.skillId !== skill.id || session.mode !== record.mode
    || !sameLanguage(record, profile) || !sameLanguage(item, profile)
    || !item.skillIds.includes(skill.id) || record.construct !== skill.construct
    || rubric.construct !== record.construct) {
    throw new FoundationError('INVALID_INPUT', 'Attempt references do not describe the same profile and skill');
  }
  if (record.assessment) {
    const assessment = await readRecord(transaction, 'assessments',
      [record.assessment.id, record.assessment.version], registry);
    if (assessment.primarySkill.id !== skill.id || assessment.primarySkill.version !== skill.version
      || assessment.rubricId !== rubric.id || assessment.rubricVersion !== rubric.version
      || assessment.languagePackId !== profile.languagePackId || assessment.construct !== record.construct) {
      throw new FoundationError('INVALID_INPUT', 'Attempt assessment does not match the pinned skill and rubric');
    }
  }
}

async function validateEvidence(transaction, record, profileId, registry) {
  const attempts = record.independentAttemptIds || record.attemptIds || [];
  for (const id of attempts) {
    const attempt = await readRecord(transaction, 'attempts', id, registry);
    if (attempt.profileId !== profileId || attempt.skill.id !== record.skillId
      || (record.skillVersion !== undefined && attempt.skill.version !== record.skillVersion)
      || (record.independentAttemptIds && attempt.independence !== 'independent')) {
      throw new FoundationError('INVALID_INPUT', 'Evidence does not belong to this profile and skill');
    }
  }
  for (const id of record.sessionIds || []) {
    const session = await readRecord(transaction, 'sessions', id, registry);
    if (session.profileId !== profileId || session.skillId !== record.skillId) {
      throw new FoundationError('INVALID_INPUT', 'Session does not belong to this profile and skill');
    }
  }
}

async function validateReferences(transaction, store, record, profile, registry) {
  if (store === 'attempts') {
    await validateAttemptReferences(transaction, record, profile, registry);
  } else {
    const reference = record.skillVersion === undefined
      ? record.skillId : { id: record.skillId, version: record.skillVersion };
    await readSkill(transaction, reference, profile, registry);
    await validateEvidence(transaction, record, profile.id, registry);
  }
}

async function writeScoped(transaction, operation, profile, registry) {
  const { store, record } = operation;
  const objectStore = transaction.objectStore(store);
  if (operation.operation === 'put' && Object.hasOwn(progressVersionFields, store)) {
    const previous = await requestValue(objectStore.get([profile.id, record.skillId]));
    if (previous !== undefined) {
      const field = progressVersionFields[store];
      if (isObject(previous) && isId(previous[field])) assertSupportedProgressVersion(store, previous);
      validateRead(store, previous, registry);
      if (previous[field] !== record[field]) {
        throw new FoundationError('VERSION_UNSUPPORTED', 'Saved progress version cannot be changed implicitly');
      }
    }
  }
  if (operation.operation === 'put' && store === 'sessions') {
    const existing = await requestValue(objectStore.get(record.id));
    if (existing) {
      validateRead('sessions', existing, registry);
      if (existing.profileId !== profile.id) missing('Session not found');
      if (existing.skillId !== record.skillId || existing.mode !== record.mode || existing.startedAt !== record.startedAt) {
        throw new FoundationError('CONFLICT', 'Session identity cannot be changed');
      }
      if ((existing.selection !== undefined && canonicalJson(existing.selection) !== canonicalJson(record.selection))
        || (existing.activity !== undefined && canonicalJson(existing.activity) !== canonicalJson(record.activity))
        || (existing.completedAt !== undefined && existing.completedAt !== record.completedAt)) {
        throw new FoundationError('CONFLICT', 'Session selection and completion are immutable');
      }
      if (existing.activity !== undefined && canonicalJson(existing) !== canonicalJson(record)) {
        throw new FoundationError('CONFLICT', 'Activity sessions must be updated by their runner');
      }
    }
  }
  await validateReferences(transaction, store, record, profile, registry);
  await requestValue(objectStore[operation.operation](record));
}

async function validateSharedReferences(transaction, store, record, registry) {
  if (store === 'pronunciationAssets') {
    await readRecord(transaction, 'content', [record.contentId, record.contentVersion], registry);
    return;
  }
  if (store !== 'content' || !record.question) return;
  const { source, sourceEnd } = record.question;
  const sourceItem = await readRecord(transaction, 'content', [source.id, source.version], registry);
  if (sourceEnd > sourceItem.exactGraphemes.length || !sameLanguage(sourceItem, record)
    || Object.values(sourceItem.review).some(decision => !['approved', 'not-applicable'].includes(decision.status))) {
    throw new FoundationError('INVALID_INPUT', 'Question requires an approved source and valid grapheme span');
  }
}

function writeStores(operations) {
  return [...new Set([
    'profiles', 'skills', 'sessions', 'attempts', 'content', 'rubrics', 'assessments',
    ...operations.map(operation => operation.store)
  ])];
}

function prepareOperations(operations, profileId, registry) {
  requireValid(Array.isArray(operations) && operations.length > 0, 'At least one write is required');
  const copy = structuredClone(operations);
  for (const operation of copy) {
    requireValid(isObject(operation) && Object.hasOwn(profileIndexes, operation.store)
      && ['add', 'put'].includes(operation.operation), 'Invalid profile-scoped write');
    requireValid(!(operation.operation === 'put' && appendOnly.has(operation.store)),
      'Append-only records cannot be replaced');
    requireValid(operation.record?.profileId === profileId, 'Record belongs to a different profile');
    validateStoredRecord(operation.store, operation.record, registry);
    assertSupportedProgressVersion(operation.store, operation.record);
  }
  return copy;
}

async function asResult(action) {
  try {
    return ok(await action());
  } catch (error) {
    return errorResult(error);
  }
}

export function createRepositories(options = {}) {
  const { database, registry, lockManager = globalThis.navigator?.locks,
    clock = systemClock, crypto = globalThis.crypto } = options || {};
  if (!database || !isId(database.name) || database.name === 'jh') {
    throw new FoundationError('INVALID_INPUT', 'A V2 database is required');
  }

  const write = action => withWriteLock(database.name, lockManager, action);
  const profiles = Object.freeze({
    create(input) {
      return asResult(async () => {
        requireValid(isObject(input), 'Profile input is required');
        assertPack(registry, input.languagePackId, input.languagePackVersion);
        const displayName = input.displayName === undefined ? '' : normalizeProfileDisplayName(input.displayName);
        if (!crypto || typeof crypto.randomUUID !== 'function' || !clock || typeof clock.now !== 'function') {
          throw new FoundationError('STORAGE_UNAVAILABLE', 'Secure IDs or clock are unavailable');
        }
        const now = clock.now();
        const profile = {
          id: crypto.randomUUID(), schemaVersion: database.version, createdAt: now, updatedAt: now,
          languagePackId: input.languagePackId, languagePackVersion: input.languagePackVersion,
          preferences: structuredClone(input.preferences)
        };
        if (displayName) profile.displayName = displayName;
        validateStoredRecord('profiles', profile, registry);
        return write(() => runTransaction(database, ['profiles'], 'readwrite', async transaction => {
          if (!displayName) {
            profile.displayName = defaultProfileName(await readProfiles(transaction, registry), profile);
            validateStoredRecord('profiles', profile, registry);
          }
          await requestValue(transaction.objectStore('profiles').add(profile));
          return profile;
        }));
      });
    },
    get(input) {
      return asResult(async () => {
        requireValid(isObject(input) && isId(input.profileId), 'A profile ID is required');
        return runTransaction(database, ['profiles'], 'readonly',
          transaction => readProfile(transaction, input.profileId, registry));
      });
    },
    list() {
      return asResult(() => runTransaction(database, ['profiles'], 'readonly',
        transaction => readProfiles(transaction, registry)));
    },
    /**
     * Persist legacy labels without changing timestamps or existing names; return profiles in list order.
     * @returns {Promise<import('../core/contracts.js').Result<import('../core/contracts.js').LearnerProfile[]>>}
     */
    ensureDisplayNames() {
      return asResult(() => write(() => runTransaction(database, ['profiles'], 'readwrite', async transaction => {
        const originals = await readProfiles(transaction, registry);
        const named = nameLegacyProfiles(originals);
        const store = transaction.objectStore('profiles');
        for (let index = 0; index < originals.length; index++) {
          if (originals[index].displayName !== undefined) continue;
          validateStoredRecord('profiles', named[index], registry);
          await requestValue(store.put(named[index]));
        }
        return named;
      })));
    },
    update(input) {
      return asResult(async () => {
        requireValid(isObject(input) && isId(input.profileId), 'A profile ID is required');
        const profileId = input.profileId;
        const preferences = structuredClone(input.preferences);
        if (!clock || typeof clock.now !== 'function') {
          throw new FoundationError('STORAGE_UNAVAILABLE', 'Clock is unavailable');
        }
        const updatedAt = clock.now();
        return write(() => runTransaction(database, ['profiles'], 'readwrite', async transaction => {
          const current = await readProfile(transaction, profileId, registry);
          assertProfileUpdateClock(current, updatedAt);
          const updated = { ...current, updatedAt, preferences };
          validateStoredRecord('profiles', updated, registry);
          await requestValue(transaction.objectStore('profiles').put(updated));
          return updated;
        }));
      });
    },
    rename(input) {
      return asResult(async () => {
        requireValid(isObject(input) && isId(input.profileId), 'A profile ID is required');
        const profileId = input.profileId;
        const displayName = normalizeProfileDisplayName(input.displayName);
        if (!clock || typeof clock.now !== 'function') {
          throw new FoundationError('STORAGE_UNAVAILABLE', 'Clock is unavailable');
        }
        const updatedAt = clock.now();
        return write(() => runTransaction(database, ['profiles'], 'readwrite', async transaction => {
          const current = await readProfile(transaction, profileId, registry);
          assertProfileUpdateClock(current, updatedAt);
          const name = displayName || defaultProfileName(await readProfiles(transaction, registry));
          const updated = { ...current, updatedAt, displayName: name };
          validateStoredRecord('profiles', updated, registry);
          await requestValue(transaction.objectStore('profiles').put(updated));
          return updated;
        }));
      });
    },
    delete(input) {
      return asResult(async () => {
        requireValid(isObject(input) && isId(input.profileId) && input.confirmed === true,
          'A profile ID and explicit confirmation are required');
        const profileId = input.profileId;
        const stores = ['profiles', ...Object.keys(profileIndexes)];
        await write(() => runTransaction(database, stores, 'readwrite', async transaction => {
          await readProfile(transaction, profileId, registry);
          for (const name of Object.keys(profileIndexes)) {
            const store = transaction.objectStore(name);
            const [records, keys] = await Promise.all([requestValue(store.getAll()), requestValue(store.getAllKeys())]);
            for (let index = 0; index < records.length; index++) {
              if (!isId(records[index]?.profileId)) {
                throw new FoundationError('CORRUPT_RECORD', `Invalid profile reference in ${name}`);
              }
              if (records[index].profileId === profileId) await requestValue(store.delete(keys[index]));
            }
          }
          await requestValue(transaction.objectStore('profiles').delete(profileId));
        }));
        return { deleted: true };
      });
    }
  });

  const shared = Object.freeze({
    add(input) {
      return asResult(async () => {
        requireValid(isObject(input) && sharedStores.has(input.store), 'Invalid shared store');
        const store = input.store;
        const record = structuredClone(input.record);
        validateStoredRecord(store, record, registry);
        if (store === 'skills') assertPack(registry, record.languagePackId, record.languagePackVersion);
        const stores = store === 'pronunciationAssets' ? [store, 'content'] : [store];
        await write(() => runTransaction(database, stores, 'readwrite', async transaction => {
          await validateSharedReferences(transaction, store, record, registry);
          await requestValue(transaction.objectStore(store).add(record));
        }));
        return record;
      });
    },
    get(input) {
      return asResult(async () => {
        requireValid(isObject(input) && sharedStores.has(input.store) && input.key !== undefined,
          'A shared store and key are required');
        return runTransaction(database, [input.store], 'readonly',
          transaction => readRecord(transaction, input.store, input.key, registry));
      });
    }
  });

  function forProfile(input) {
    if (!isObject(input) || !isId(input.profileId)) return errorResult(
      new FoundationError('INVALID_INPUT', 'A profile ID is required'));
    const profileId = input.profileId;

    function commit(input) {
      return asResult(async () => {
        requireValid(isObject(input), 'Write input is required');
        const operations = prepareOperations(input.operations, profileId, registry);
        await write(() => runTransaction(database, writeStores(operations), 'readwrite', async transaction => {
          const profile = await readProfile(transaction, profileId, registry);
          for (const operation of operations) await writeScoped(transaction, operation, profile, registry);
        }));
        return operations.map(operation => operation.record);
      });
    }

    function writeOne(operation, input) {
      return asResult(async () => {
        requireValid(isObject(input), 'Write input is required');
        const result = await commit({ operations: [{ ...input, operation }] });
        if (!result.ok) throw new FoundationError(result.error.code, result.error.message);
        return result.value[0];
      });
    }

    return ok(Object.freeze({
      add: input => writeOne('add', input),
      put: input => writeOne('put', input),
      commit,
      get(input) {
        return asResult(async () => {
          requireValid(isObject(input) && Object.hasOwn(profileIndexes, input.store) && input.key !== undefined,
            'A profile store and key are required');
          return runTransaction(database, ['profiles', input.store], 'readonly', async transaction => {
            await readProfile(transaction, profileId, registry);
            const record = await requestValue(transaction.objectStore(input.store).get(input.key));
            if (record === undefined || record?.profileId !== profileId) missing('Record not found');
            return validateRead(input.store, record, registry);
          });
        });
      },
      list(input) {
        return asResult(async () => {
          requireValid(isObject(input) && Object.hasOwn(profileIndexes, input.store), 'A profile store is required');
          requireValid(input.allowUnsupportedForDisplay === undefined
            || typeof input.allowUnsupportedForDisplay === 'boolean', 'Invalid display option');
          requireValid(!input.allowUnsupportedForDisplay || Object.hasOwn(progressVersionFields, input.store),
            'Unsupported progress can only be read for display');
          return runTransaction(database, ['profiles', input.store], 'readonly', async transaction => {
            await readProfile(transaction, profileId, registry);
            const objectStore = transaction.objectStore(input.store);
            const query = input.store === 'skillStates'
              ? profileId : IDBKeyRange.bound([profileId], [profileId, []]);
            // Future events may not have an indexable completion time.
            const request = input.store === 'reviewEvents' ? objectStore.getAll()
              : input.store === 'reviewSchedules' ? objectStore.getAll(query)
                : objectStore.index(profileIndexes[input.store]).getAll(query);
            const allRecords = await requestValue(request);
            const records = input.store === 'reviewEvents'
              ? allRecords.filter(record => record?.profileId === profileId) : allRecords;
            const validated = records.map(record => input.allowUnsupportedForDisplay
              ? progressForDisplay(input.store, record, profileId, registry) : validateRead(input.store, record, registry));
            if (input.store === 'reviewSchedules' && !input.allowUnsupportedForDisplay) {
              validated.sort((left, right) => compareStrings(left.dueAt, right.dueAt)
                || compareStrings(left.skillId, right.skillId));
            }
            if (input.store === 'reviewEvents' && !input.allowUnsupportedForDisplay) {
              validated.sort((left, right) => compareStrings(left.skillId, right.skillId)
                || compareStrings(left.completedAt, right.completedAt) || compareStrings(left.id, right.id));
            }
            return validated;
          });
        });
      }
    }));
  }

  return Object.freeze({ profiles, shared, forProfile });
}
