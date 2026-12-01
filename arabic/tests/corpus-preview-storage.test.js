import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PREVIEW_DATABASE_PREFIX } from '../src/content/corpus-preview.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { installCorpusPreview } from '../src/storage/corpus-preview.js';

const root = new URL('../content/', import.meta.url);
const readJson = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const manifestBytes = readFileSync(new URL('publication/manifest.json', root));
const digest = createHash('sha256').update(manifestBytes).digest('hex');
const stores = ['skills', 'rubrics', 'content', 'assessments', 'activityDefinitions', 'contentReleases'];
const source = {
  manifest: JSON.parse(manifestBytes), digest,
  skills: readJson('curriculum/skills.json').records.slice(0, 2),
  rubrics: readJson('curriculum/rubrics.json').records.slice(0, 2),
  items: readJson('letters/letters.json').records.slice(0, 2),
  assessments: readJson('assessments/blueprints.json').records.slice(0, 2),
  activityDefinitions: readJson('assessments/activity-definitions.json').records.slice(0, 2)
};

const keyFor = (store, record) => JSON.stringify(store === 'contentReleases'
  ? record.id : [record.id, record.version]);

class PreviewDatabase {
  constructor(name = `${PREVIEW_DATABASE_PREFIX}${digest}`) {
    this.name = name;
    this.records = new Map(stores.map(store => [store, new Map()]));
    this.writeAttempts = 0;
  }

  snapshot() {
    return structuredClone(this.records);
  }

  change(store, record, edit) {
    const records = this.records.get(store);
    const key = keyFor(store, record);
    const stored = records.get(key);
    assert.ok(stored);
    edit(stored);
  }

  transaction(names) {
    const database = this;
    const staged = new Map(names.map(name => [name, new Map(database.records.get(name))]));
    let pending = 0;
    let state = 'active';
    const transaction = {
      error: null,
      objectStore(name) {
        const records = staged.get(name);
        assert.ok(records, `Unexpected object store: ${name}`);
        return {
          get: key => request(() => structuredClone(records.get(JSON.stringify(key)))),
          getAll: () => request(() => structuredClone([...records.values()])),
          count: () => request(() => records.size),
          add: record => {
            const copy = structuredClone(record);
            return request(() => {
              database.writeAttempts++;
              if (database.failure?.store === name && database.failure.at === database.writeAttempts) {
                throw database.failure.error;
              }
              const key = keyFor(name, copy);
              if (records.has(key)) throw new DOMException('Duplicate key', 'ConstraintError');
              records.set(key, copy);
              return key;
            });
          }
        };
      },
      abort() {
        if (state !== 'active') throw new DOMException('Transaction finished', 'InvalidStateError');
        state = 'aborted';
        setImmediate(() => transaction.onabort());
      }
    };

    function completeWhenIdle() {
      setImmediate(() => {
        if (state !== 'active' || pending) return;
        state = 'complete';
        for (const [name, records] of staged) database.records.set(name, records);
        transaction.oncomplete();
      });
    }

    function request(operation) {
      const request = {};
      pending++;
      setImmediate(() => {
        if (state !== 'active') {
          request.error = new DOMException('Transaction aborted', 'AbortError');
          request.onerror?.();
          pending--;
          return;
        }
        try {
          request.result = operation();
          request.onsuccess?.();
        } catch (error) {
          request.error = error;
          request.onerror?.();
          transaction.error = error;
          transaction.abort();
        }
        pending--;
        completeWhenIdle();
      });
      return request;
    }

    completeWhenIdle();
    return transaction;
  }
}

function fixture(name) {
  const bundle = structuredClone(source);
  const database = new PreviewDatabase(name);
  const languages = createLanguageRegistry();
  assert.equal(languages.register(arabicPack).ok, true);
  let contentValidations = 0;
  const registry = {
    get(reference) {
      contentValidations++;
      return languages.get(reference);
    }
  };
  let tail = Promise.resolve();
  const lockManager = {
    request(lockName, options, operation) {
      assert.equal(lockName, `${database.name}:write`);
      assert.equal(options.mode, 'exclusive');
      const current = tail.then(operation);
      tail = current.catch(() => {});
      return current;
    }
  };
  return {
    database, bundle, registry, lockManager,
    validationCount: () => contentValidations,
    install: () => installCorpusPreview({ database, bundle, registry, lockManager })
  };
}

function value(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
}

function marker(bundle) {
  return { id: `unreviewed-preview:${bundle.digest}` };
}

test('installs real records atomically and revalidates the existing snapshot', async () => {
  const context = fixture();
  assert.deepEqual(value(await context.install()), { installed: true });
  assert.equal(context.validationCount(), context.bundle.items.length);
  assert.equal(context.database.records.get('content').size, context.bundle.items.length);
  assert.equal(context.database.records.get('contentReleases').get(keyFor('contentReleases', marker(context.bundle))).status,
    'unreviewed-preview');
  const snapshot = context.database.snapshot();
  const writes = context.database.writeAttempts;
  assert.deepEqual(value(await context.install()), { installed: false });
  assert.equal(context.validationCount(), context.bundle.items.length * 2);
  assert.equal(context.database.writeAttempts, writes);
  assert.deepEqual(context.database.snapshot(), snapshot);
});

test('accepts equivalent snapshots regardless of object key order', async () => {
  const context = fixture();
  value(await context.install());
  context.database.change('content', context.bundle.items[0], saved => {
    saved.source = Object.fromEntries(Object.entries(saved.source).reverse());
    saved.review = Object.fromEntries(Object.entries(saved.review).reverse());
  });
  assert.deepEqual(value(await context.install()), { installed: false });
});

test('rejects altered, missing and non-JSON stored data without changing it', async t => {
  const mutations = {
    'nested value': (database, bundle) => {
      database.change('content', bundle.items[0], record => { record.source.provenance += '!'; });
    },
    'extra nested field': (database, bundle) => {
      database.change('content', bundle.items[0], record => { record.source.extra = 'unexpected'; });
    },
    'changed array': (database, bundle) => {
      database.change('content', bundle.items[0], record => { record.skillIds.push('unexpected'); });
    },
    'non-JSON value replacing null': (database, bundle) => {
      database.change('content', bundle.items[0], record => {
        assert.equal(record.authoring.soundIpa, null);
        record.authoring.soundIpa = Number.NaN;
      });
    },
    'missing record': (database, bundle) => {
      database.records.get('content').delete(keyFor('content', bundle.items[0]));
    },
    'altered marker': (database, bundle) => {
      database.change('contentReleases', marker(bundle), record => { record.status = 'approved'; });
    }
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    await t.test(name, async () => {
      const context = fixture();
      value(await context.install());
      mutate(context.database, context.bundle);
      const before = context.database.snapshot();
      const result = await context.install();
      assert.equal(result.ok, false);
      assert.equal(result.error.code, 'CONFLICT');
      assert.deepEqual(context.database.snapshot(), before);
    });
  }
});

test('never installs invalid records, including after a prior successful install', async () => {
  const context = fixture();
  value(await context.install());
  const before = context.database.snapshot();
  context.bundle.items[0].exactGraphemes = ['invalid'];
  const result = await context.install();
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'INVALID_INPUT');
  assert.deepEqual(context.database.snapshot(), before);
});

test('rolls back all records and the marker on quota or duplicate-key errors', async t => {
  for (const failure of ['content quota', 'marker quota', 'duplicate']) {
    await t.test(failure, async () => {
      const context = fixture();
      if (failure === 'content quota') {
        context.database.failure = { store: 'content', at: 6, error: new DOMException('Storage full', 'QuotaExceededError') };
      } else if (failure === 'marker quota') {
        context.database.failure = {
          store: 'contentReleases', at: 11, error: new DOMException('Storage full', 'QuotaExceededError')
        };
      } else {
        context.bundle.items[1] = structuredClone(context.bundle.items[0]);
      }
      const before = context.database.snapshot();
      const result = await context.install();
      assert.equal(result.ok, false);
      assert.equal(result.error.code, failure === 'duplicate' ? 'CONFLICT' : 'QUOTA_EXCEEDED');
      assert.deepEqual(context.database.snapshot(), before);
      context.database.failure = undefined;
      context.bundle.items[1] = structuredClone(source.items[1]);
      assert.deepEqual(value(await context.install()), { installed: true });
    });
  }
});

test('serializes competing installations and refuses an unmarked partial database', async () => {
  const context = fixture();
  const results = await Promise.all([context.install(), context.install()]);
  assert.deepEqual(results.map(result => value(result).installed), [true, false]);

  const partial = fixture();
  const item = partial.bundle.items[0];
  partial.database.records.get('content').set(keyFor('content', item), structuredClone(item));
  const before = partial.database.snapshot();
  const result = await partial.install();
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'CONFLICT');
  assert.deepEqual(partial.database.snapshot(), before);
});

test('refuses production or a database tied to another manifest', async () => {
  for (const name of ['arabic-reading-v2', `${PREVIEW_DATABASE_PREFIX}${'0'.repeat(64)}`]) {
    const context = fixture(name);
    const result = await context.install();
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'INVALID_INPUT');
    assert.equal(context.database.writeAttempts, 0);
  }
});
