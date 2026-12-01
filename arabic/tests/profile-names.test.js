import assert from 'node:assert/strict';
import test from 'node:test';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { createRepositories } from '../src/storage/repositories.js';
import { validateStoredRecord } from '../src/storage/validate-record.js';

const now = '2026-01-01T10:00:00.000Z';
const later = '2026-01-01T10:00:01.000Z';
const preferences = { textScale: 1, reducedMotion: false, highContrast: false, audioEnabled: true };

class TestLocks {
  constructor() {
    this.tail = Promise.resolve();
  }

  request(_name, _options, operation) {
    const result = this.tail.then(operation);
    this.tail = result.catch(() => {});
    return result;
  }
}

class ProfileDatabase {
  constructor(profiles = []) {
    this.name = 'profile-names-test';
    this.version = 1;
    this.records = new Map(profiles.map(profile => [profile.id, structuredClone(profile)]));
    this.putCount = 0;
    this.failOnPutId = undefined;
  }

  transaction(names, mode) {
    assert.deepEqual(names, ['profiles']);
    const records = new Map([...this.records].map(([id, profile]) => [id, structuredClone(profile)]));
    let pending = 0;
    let finished = false;
    const transaction = {
      objectStore(name) {
        assert.equal(name, 'profiles');
        return store;
      },
      abort() {
        if (finished) throw new DOMException('Transaction already finished', 'InvalidStateError');
        finished = true;
        queueMicrotask(() => transaction.onabort());
      }
    };
    const completeWhenIdle = () => setImmediate(() => {
      if (finished || pending) return;
      finished = true;
      if (mode === 'readwrite') this.records = records;
      transaction.oncomplete();
    });
    const request = operation => {
      const result = {};
      pending++;
      setImmediate(() => {
        if (finished) return;
        try {
          result.result = structuredClone(operation());
          result.onsuccess();
        } catch (error) {
          result.error = error;
          result.onerror();
        }
        pending--;
        completeWhenIdle();
      });
      return result;
    };
    const store = {
      get: id => request(() => records.get(id)),
      getAll: () => request(() => [...records.values()]),
      add: profile => request(() => {
        if (records.has(profile.id)) throw new DOMException('Duplicate profile', 'ConstraintError');
        records.set(profile.id, structuredClone(profile));
        return profile.id;
      }),
      put: profile => request(() => {
        if (profile.id === this.failOnPutId) throw new DOMException('Quota reached', 'QuotaExceededError');
        this.putCount++;
        records.set(profile.id, structuredClone(profile));
        return profile.id;
      })
    };
    completeWhenIdle();
    return transaction;
  }
}

function profile(id, createdAt, displayName) {
  const record = {
    id, schemaVersion: 1, createdAt, updatedAt: createdAt,
    languagePackId: 'ar', languagePackVersion: 1, preferences
  };
  if (displayName !== undefined) record.displayName = displayName;
  return record;
}

function fixture(profiles = [], ids = []) {
  const database = new ProfileDatabase(profiles);
  const registry = createLanguageRegistry();
  assert.equal(registry.register(arabicPack).ok, true);
  const lockManager = new TestLocks();
  let nextId = 0;
  const crypto = { randomUUID: () => {
    const index = nextId++;
    return ids[index] || `profile-${index}`;
  } };
  const options = { database, registry, lockManager, clock: { now: () => now }, crypto };
  return { database, options, repositories: createRepositories(options) };
}

function value(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
}

function create(repositories, input = {}) {
  return repositories.profiles.create({ languagePackId: 'ar', languagePackVersion: 1, preferences, ...input });
}

test('legacy labels are persisted, idempotent and stable after another profile is deleted', async () => {
  const first = profile('legacy-a', '2025-01-01T10:00:00.000Z');
  const second = {
    ...profile('legacy-b', '2025-01-02T10:00:00.000Z'),
    preferences: { ...preferences, highContrast: true },
    extra: { retained: true }
  };
  const { database, options, repositories } = fixture([second, first]);
  const named = [{ ...first, displayName: 'Child 1' }, { ...second, displayName: 'Child 2' }];
  assert.deepEqual(value(await repositories.profiles.ensureDisplayNames()), named);
  assert.equal(database.putCount, 2);
  assert.deepEqual(value(await repositories.profiles.ensureDisplayNames()), named);
  assert.equal(database.putCount, 2);
  database.records.delete(first.id);
  const reopened = createRepositories(options);
  assert.deepEqual(value(await reopened.profiles.ensureDisplayNames()), [named[1]]);
  assert.deepEqual(value(await reopened.profiles.get({ profileId: second.id })), named[1]);
  assert.equal(database.putCount, 2);
});

test('legacy migration reserves unconflicted fallbacks before resolving collisions', async () => {
  const first = profile('a-legacy', now);
  const second = profile('b-legacy', now);
  const named = [
    profile('c-named', now, 'Child 1'),
    profile('d-named', now, 'Child 3'),
    profile('e-named', now, 'Child 1')
  ];
  const { repositories } = fixture([named[2], second, named[0], first, named[1]]);
  assert.deepEqual(value(await repositories.profiles.ensureDisplayNames()), [
    { ...first, displayName: 'Child 4' },
    { ...second, displayName: 'Child 2' },
    ...named
  ]);
  assert.deepEqual(value(await repositories.profiles.ensureDisplayNames()), [
    { ...first, displayName: 'Child 4' },
    { ...second, displayName: 'Child 2' },
    ...named
  ]);
});

test('legacy migration and default creation serialize in either order', async () => {
  for (const migrationFirst of [true, false]) {
    const first = profile('b-legacy', now);
    const second = profile('c-legacy', now);
    const { options, repositories } = fixture([first, second], ['a-new']);
    const other = createRepositories(options);
    const actions = migrationFirst
      ? [repositories.profiles.ensureDisplayNames(), create(other)]
      : [create(other), repositories.profiles.ensureDisplayNames()];
    actions.push(other.profiles.ensureDisplayNames());
    (await Promise.all(actions)).forEach(value);
    const records = value(await repositories.profiles.list());
    assert.equal(records.length, 3);
    assert.equal(new Set(records.map(record => record.displayName)).size, 3);
    assert.deepEqual(records.map(record => record.displayName),
      migrationFirst ? ['Child 3', 'Child 1', 'Child 2'] : ['Child 4', 'Child 2', 'Child 3']);
    assert.deepEqual(value(await other.profiles.ensureDisplayNames()), records);
  }
  const legacy = profile('a-legacy', now);
  const { repositories } = fixture([legacy], ['z-named']);
  (await Promise.all([
    create(repositories, { displayName: 'Child 1' }),
    repositories.profiles.ensureDisplayNames()
  ])).forEach(value);
  const records = value(await repositories.profiles.list());
  assert.equal(records[0].displayName, 'Child 2');
  assert.equal(records[1].displayName, 'Child 1');
});

test('legacy migration re-reads profile edits under the lock and concurrent calls are idempotent', async () => {
  const first = profile('legacy-a', '2025-01-01T10:00:00.000Z');
  const second = profile('legacy-b', '2025-01-02T10:00:00.000Z');
  const { database, options, repositories } = fixture([first, second]);
  const other = createRepositories(options);
  const changedPreferences = { ...preferences, highContrast: true };
  const [updated, renamed, ensured, repeated] = (await Promise.all([
    repositories.profiles.update({ profileId: first.id, preferences: changedPreferences }),
    other.profiles.rename({ profileId: second.id, displayName: ' نور ' }),
    repositories.profiles.ensureDisplayNames(),
    other.profiles.ensureDisplayNames()
  ])).map(value);
  const expected = [{ ...updated, displayName: 'Child 1' }, renamed];
  assert.deepEqual(ensured, expected);
  assert.deepEqual(repeated, expected);
  assert.deepEqual(value(await repositories.profiles.list()), expected);
  assert.equal(database.putCount, 3);
});

test('legacy migration aborts completely on validation or write failure', async () => {
  const first = profile('legacy-a', now);
  const second = profile('legacy-b', now);
  const { database, options, repositories } = fixture([first, second]);
  database.failOnPutId = second.id;
  assert.equal((await repositories.profiles.ensureDisplayNames()).error.code, 'QUOTA_EXCEEDED');
  assert.deepEqual([...database.records.values()], [first, second]);
  database.failOnPutId = undefined;
  const unlocked = createRepositories({ ...options, lockManager: null });
  assert.equal((await unlocked.profiles.ensureDisplayNames()).error.code, 'STORAGE_UNAVAILABLE');
  assert.deepEqual(value(await repositories.profiles.ensureDisplayNames()), [
    { ...first, displayName: 'Child 1' }, { ...second, displayName: 'Child 2' }
  ]);

  const corrupt = { ...second, preferences: {} };
  const broken = fixture([first, corrupt]);
  assert.equal((await broken.repositories.profiles.ensureDisplayNames()).error.code, 'CORRUPT_RECORD');
  assert.deepEqual([...broken.database.records.values()], [first, corrupt]);
  assert.equal(broken.database.putCount, 0);
});

test('creation trims Unicode names and gives omitted or blank names stable defaults', async () => {
  const { options, repositories } = fixture();
  const named = value(await create(repositories, { displayName: '\u2003ليلى 👩🏽‍💻\u00a0' }));
  const first = value(await create(repositories));
  const second = value(await create(repositories, { displayName: '\u2003 \u00a0' }));
  const duplicate = value(await create(repositories, { displayName: 'ليلى 👩🏽‍💻' }));
  assert.equal(named.displayName, 'ليلى 👩🏽‍💻');
  assert.equal(first.displayName, 'Child 1');
  assert.equal(second.displayName, 'Child 2');
  assert.equal(duplicate.displayName, named.displayName);
  assert.notEqual(duplicate.id, named.id);
  const reopened = createRepositories(options);
  assert.deepEqual(value(await reopened.profiles.get({ profileId: first.id })), first);
  assert.deepEqual(value(await reopened.profiles.get({ profileId: named.id })), named);
});

test('defaults reserve stored names and legacy labels in profile list order', async () => {
  const originals = [
    profile('legacy-a', '2025-01-01T10:00:00.000Z'),
    profile('named-b', '2025-01-02T10:00:00.000Z', 'Child 2'),
    profile('legacy-c', '2025-01-03T10:00:00.000Z'),
    profile('named-d', '2025-01-04T10:00:00.000Z', 'Child 4')
  ];
  const { repositories } = fixture(originals);
  const created = value(await create(repositories));
  assert.equal(created.displayName, 'Child 5');
  for (const original of originals) {
    assert.deepEqual(value(await repositories.profiles.get({ profileId: original.id })), original);
  }
  assert.deepEqual(value(await repositories.profiles.list()).map(record => record.id),
    [...originals.map(record => record.id), created.id]);
});

test('a default also avoids legacy labels after insertion into a timestamp tie', async () => {
  const legacy = profile('z-legacy', now);
  const { repositories } = fixture([legacy], ['a-new']);
  const created = value(await create(repositories));
  assert.equal(created.displayName, 'Child 3');
  assert.deepEqual(value(await repositories.profiles.list()), [created, legacy]);
});

test('concurrent default creations share the profile write lock', async () => {
  const { options, repositories } = fixture();
  const other = createRepositories(options);
  const results = await Promise.all(Array.from({ length: 10 }, (_, index) =>
    create(index % 2 ? repositories : other)));
  const created = results.map(value);
  assert.equal(new Set(created.map(record => record.id)).size, 10);
  assert.deepEqual(new Set(created.map(record => record.displayName)),
    new Set(Array.from({ length: 10 }, (_, index) => `Child ${index + 1}`)));
  assert.deepEqual(new Set(value(await other.profiles.list()).map(record => record.displayName)),
    new Set(created.map(record => record.displayName)));
});

test('blank renames and default creation allocate atomically against legacy labels', async () => {
  const legacy = { ...profile('legacy', '2025-01-01T10:00:00.000Z'), extra: { retained: true } };
  const { options, repositories } = fixture([legacy]);
  const first = value(await create(repositories, { displayName: 'First' }));
  const second = value(await create(repositories, { displayName: 'Second' }));
  const other = createRepositories(options);
  const [resetLegacy, resetFirst, created] = (await Promise.all([
    repositories.profiles.rename({ profileId: legacy.id, displayName: '' }),
    other.profiles.rename({ profileId: first.id, displayName: ' \u2003 ' }),
    create(other)
  ])).map(value);
  assert.deepEqual(resetLegacy, { ...legacy, updatedAt: now, displayName: 'Child 2' });
  assert.deepEqual(new Set([resetLegacy.displayName, resetFirst.displayName, created.displayName]),
    new Set(['Child 1', 'Child 2', 'Child 3']));
  assert.deepEqual(value(await repositories.profiles.get({ profileId: second.id })), second);
  assert.equal(value(await repositories.profiles.get({ profileId: legacy.id })).displayName, 'Child 2');
});

test('renaming and resetting preserve identity, preferences and other profiles', async () => {
  const { options, repositories } = fixture();
  const first = value(await create(repositories, { displayName: 'Leila' }));
  const second = value(await create(repositories, { displayName: 'Child 1' }));
  const changedPreferences = { ...preferences, highContrast: true };
  const laterRepositories = createRepositories({ ...options, clock: { now: () => later } });
  const renamed = value(await laterRepositories.profiles.rename({ profileId: first.id, displayName: '  مريم 🐱 \u2003' }));
  assert.deepEqual(renamed, { ...first, displayName: 'مريم 🐱', updatedAt: later });
  const reset = value(await laterRepositories.profiles.rename({ profileId: first.id, displayName: '  \u2003' }));
  assert.equal(reset.displayName, 'Child 2');
  const updated = value(await laterRepositories.profiles.update({ profileId: first.id, preferences: changedPreferences }));
  assert.deepEqual(updated, { ...reset, preferences: changedPreferences });
  assert.deepEqual(value(await repositories.profiles.get({ profileId: second.id })), second);
  assert.deepEqual(value(await repositories.profiles.get({ profileId: first.id })), updated);
});

test('concurrent renaming and preference updates retain both changes', async () => {
  const { options, repositories } = fixture();
  const first = value(await create(repositories, { displayName: 'Before' }));
  const second = value(await create(repositories, { displayName: 'Other' }));
  const changedPreferences = { ...preferences, highContrast: true, textScale: 1.5 };
  const other = createRepositories(options);
  const results = await Promise.all([
    repositories.profiles.rename({ profileId: first.id, displayName: 'After' }),
    other.profiles.update({ profileId: first.id, preferences: changedPreferences })
  ]);
  results.forEach(value);
  const saved = value(await repositories.profiles.get({ profileId: first.id }));
  assert.equal(saved.displayName, 'After');
  assert.deepEqual(saved.preferences, changedPreferences);
  assert.deepEqual(value(await repositories.profiles.get({ profileId: second.id })), second);
});

test('a queued rename keeps the profile ID captured at invocation', async () => {
  const { options, repositories } = fixture();
  const first = value(await create(repositories, { displayName: 'First' }));
  const second = value(await create(repositories, { displayName: 'Second' }));
  let release;
  let entered;
  const holding = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const lock = options.lockManager.request('profile-names-test:write', { mode: 'exclusive' }, async () => {
    entered();
    await gate;
  });
  await holding;
  const input = { profileId: first.id, displayName: 'Changed' };
  const pending = repositories.profiles.rename(input);
  input.profileId = second.id;
  release();
  await lock;
  assert.equal(value(await pending).id, first.id);
  assert.deepEqual(value(await repositories.profiles.get({ profileId: second.id })), second);
});

test('invalid names, missing profiles and clock failures never change stored data', async () => {
  const { options, repositories } = fixture();
  const original = value(await create(repositories, { displayName: 'Original' }));
  const invalid = [null, 4, {}, [], 'A\nB', '\t', 'A\u0000B', 'A\u007fB', 'A\u0085B', 'x'.repeat(81), '🐱'.repeat(41)];
  for (const displayName of invalid) {
    assert.equal((await create(repositories, { displayName })).error.code, 'INVALID_INPUT');
    assert.equal((await repositories.profiles.rename({ profileId: original.id, displayName })).error.code, 'INVALID_INPUT');
  }
  assert.equal((await repositories.profiles.rename({ profileId: original.id })).error.code, 'INVALID_INPUT');
  assert.equal((await repositories.profiles.rename({ profileId: 'missing', displayName: 'Name' })).error.code, 'NOT_FOUND');
  const rollback = createRepositories({ ...options, clock: { now: () => '2025-01-01T00:00:00.000Z' } });
  assert.equal((await rollback.profiles.rename({ profileId: original.id, displayName: 'Name' })).error.code, 'CLOCK_ANOMALY');
  const unlocked = createRepositories({ ...options, lockManager: null });
  assert.equal((await unlocked.profiles.rename({ profileId: original.id, displayName: 'Name' })).error.code,
    'STORAGE_UNAVAILABLE');
  const clockless = createRepositories({ ...options, clock: null });
  assert.equal((await clockless.profiles.rename({ profileId: original.id, displayName: 'Name' })).error.code,
    'STORAGE_UNAVAILABLE');
  assert.deepEqual(value(await repositories.profiles.list()), [original]);
  const boundary = value(await repositories.profiles.rename({ profileId: original.id, displayName: '🐱'.repeat(40) }));
  assert.equal(boundary.displayName.length, 80);
});

test('default allocation fails safely if an existing profile is corrupt', async () => {
  const valid = profile('valid', now, 'Original');
  const corrupt = { ...profile('corrupt', now), preferences: {} };
  const { database, repositories } = fixture([valid, corrupt]);
  assert.equal((await create(repositories)).error.code, 'CORRUPT_RECORD');
  assert.equal((await repositories.profiles.rename({ profileId: valid.id, displayName: '' })).error.code,
    'CORRUPT_RECORD');
  assert.deepEqual([...database.records.values()], [valid, corrupt]);
});

test('stored validation accepts nameless legacy records but rejects malformed stored names', () => {
  const legacy = profile('legacy', now);
  assert.doesNotThrow(() => validateStoredRecord('profiles', legacy));
  for (const displayName of ['', ' leading', 'trailing ', 'A\nB', 'x'.repeat(81), null]) {
    assert.throws(() => validateStoredRecord('profiles', { ...legacy, displayName }),
      error => error.code === 'INVALID_INPUT');
  }
});
