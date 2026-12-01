import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { loadCorpusDashboard, showCorpusDashboard, summarizeCorpus } from '../src/content-dashboard.js';

const root = new URL('../content/', import.meta.url);
const readCorpus = path => readFile(new URL(path, root));
const readJson = async path => JSON.parse(await readCorpus(path));
const manifestBytes = await readCorpus('publication/manifest.json');
const manifest = JSON.parse(manifestBytes);
const status = await readJson('publication/status.json');
const pools = await readJson('reviews/review-pools.json');
const coverageDefinitions = await readJson('coverage/manifest.json');
const matrix = await readJson('coverage/matrix.json');
const coverageReport = await readJson('coverage/report.json');
const pageUrl = 'https://example.test/organization/repository/v2/corpus-dashboard.html?view=quality';
const statusPath = 'publication/status.json';
const poolsPath = 'reviews/review-pools.json';
const manifestPath = 'publication/manifest.json';
const matrixPath = 'coverage/matrix.json';
const reportPath = 'coverage/report.json';
const definitionsPath = 'coverage/manifest.json';
const assetPaths = [statusPath, poolsPath, matrixPath, reportPath, definitionsPath];
const snapshotVersionHeader = 'x-dashboard-snapshot-version';
const snapshotIntegrityHeader = 'x-dashboard-snapshot-sha256';

const summarize = (candidateManifest, candidateStatus, candidatePools,
  definitions = coverageDefinitions, candidateMatrix = matrix, report = coverageReport) =>
  summarizeCorpus(candidateManifest, candidateStatus, candidatePools, definitions, candidateMatrix, report);

function corpusFetcher(alter, page = pageUrl) {
  const requests = [];
  const contentBase = new URL('./content/', page);
  return {
    requests,
    fetch: async (url, options) => {
      const parsed = new URL(url);
      assert.equal(parsed.origin, contentBase.origin);
      assert.ok(parsed.pathname.startsWith(contentBase.pathname), url);
      const path = parsed.pathname.slice(contentBase.pathname.length);
      requests.push({ path, options });
      const bytes = await readCorpus(path);
      return (alter && await alter(path, bytes)) || new Response(bytes);
    }
  };
}

function memoryCaches() {
  const namespaces = new Map();
  const storage = {
    namespaces, opened: [], failPut: undefined,
    async open(name) {
      storage.opened.push(name);
      if (!namespaces.has(name)) {
        const entries = new Map();
        namespaces.set(name, {
          entries,
          async match(key) {
            const entry = entries.get(key);
            return entry && new Response(entry.bytes.slice(0), {
              headers: entry.headers, status: entry.status, statusText: entry.statusText
            });
          },
          async put(key, response) {
            if (storage.failPut?.(key)) throw new Error('cache write failed');
            entries.set(key, {
              bytes: await response.arrayBuffer(), headers: new Headers(response.headers),
              status: response.status, statusText: response.statusText
            });
          }
        });
      }
      return namespaces.get(name);
    }
  };
  return storage;
}

const loadDashboard = options => loadCorpusDashboard({ caches: memoryCaches(), ...options });
const showDashboard = (document, options) => showCorpusDashboard(document, { caches: memoryCaches(), ...options });
const offlineFetcher = () => async () => { throw new TypeError('network offline'); };
const manifestUrl = page => new URL(manifestPath, new URL('./content/', page)).href;
const assetKey = (page, entry) => {
  const key = new URL(entry.path, new URL('./content/', page));
  key.searchParams.set('sha256', entry.sha256.slice(7));
  return key.href;
};

async function createLegacySnapshot(missingMatrixEntry = false) {
  const caches = memoryCaches();
  const base = new URL('./content/', pageUrl);
  const cache = await caches.open(`arabic-reading-v2-dashboard-corpus-${encodeURIComponent(base.pathname)}`);
  const legacy = structuredClone(manifest);
  if (missingMatrixEntry) legacy.files = legacy.files.filter(file => file.path !== matrixPath);
  const bytes = missingMatrixEntry ? Buffer.from(JSON.stringify(legacy)) : manifestBytes;
  const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  await cache.put(manifestUrl(pageUrl), new Response(bytes, {
    headers: { 'x-dashboard-manifest-sha256': digest }
  }));
  for (const path of [statusPath, poolsPath]) {
    const entry = legacy.files.find(file => file.path === path);
    await cache.put(assetKey(pageUrl, entry), new Response(await readCorpus(path)));
  }
  return { caches, cache, legacy, bytes, digest };
}

async function corpusUpdate() {
  const updated = structuredClone(manifest);
  const responses = new Map();
  for (const path of assetPaths) {
    const bytes = Buffer.concat([await readCorpus(path), Buffer.from('\n')]);
    const entry = updated.files.find(file => file.path === path);
    entry.bytes = bytes.length;
    entry.sha256 = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
    responses.set(path, bytes);
  }
  responses.set(manifestPath, Buffer.from(JSON.stringify(updated)));
  return { manifest: updated, responses };
}

function replaceUpdatedJson(update, path, document) {
  const bytes = Buffer.from(JSON.stringify(document));
  const entry = update.manifest.files.find(file => file.path === path);
  entry.bytes = bytes.length;
  entry.sha256 = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  update.responses.set(path, bytes);
  update.responses.set(manifestPath, Buffer.from(JSON.stringify(update.manifest)));
}

function updatedFetcher(update, alter) {
  return corpusFetcher((path, original) => {
    const bytes = update.responses.get(path) || original;
    return (alter && alter(path, bytes)) || new Response(bytes);
  });
}

class Element {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.attributes = {};
    this.hidden = false;
    this.value = '';
  }

  set textContent(value) {
    this.value = String(value);
    this.children = [];
  }

  get textContent() {
    return this.value + this.children.map(child => child.textContent).join('');
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.value = '';
    this.children = children;
  }
}

async function dashboardDocument() {
  const html = await readFile(new URL('../corpus-dashboard.html', import.meta.url), 'utf8');
  const elements = new Map();
  for (const match of html.matchAll(/<([a-z][a-z0-9-]*)\b[^>]*\bid="([^"]+)"[^>]*>/giu)) {
    elements.set(match[2], new Element(match[1]));
  }
  return {
    html,
    getElementById: id => elements.get(id),
    createElement: tagName => new Element(tagName)
  };
}

describe('read-only corpus dashboard', () => {
  it('summarizes the actual manifest, publication status and every skill/interval mapping', () => {
    const original = JSON.stringify({ manifest, status, pools });
    const summary = summarize(manifest, status, pools);
    assert.equal(JSON.stringify({ manifest, status, pools }), original);
    assert.deepEqual(Object.fromEntries(summary.inventory.counts.map(row => [row.kind, row.count])), manifest.counts);
    assert.equal(summary.inventory.itemCount, Object.values(manifest.counts).reduce((sum, count) => sum + count, 0));
    assert.equal(summary.inventory.fileCount, manifest.files.length);
    assert.equal(summary.publication.reviewReady, status.reviewReady);
    assert.equal(summary.publication.publicationReady, status.publicationReady);
    assert.deepEqual(summary.publication.gates, status.gates);
    assert.equal(summary.reviews.poolCount, pools.records.length);

    let expectedMissing = 0;
    for (const [index, days] of pools.intervalsDays.entries()) {
      const missing = pools.records.filter(pool =>
        pool.cycles.find(cycle => cycle.intervalIndex === index).setId === null);
      const incomplete = pools.records.filter(pool => {
        const cycle = pool.cycles.find(entry => entry.intervalIndex === index);
        if (cycle.setId === null) return false;
        return pool.sets.find(set => set.setId === cycle.setId).contentIds.length < pool.itemCount;
      });
      expectedMissing += missing.length;
      assert.deepEqual(summary.reviews.intervals[index], {
        days, assigned: pools.records.length - missing.length, missing: missing.length, incomplete: incomplete.length
      });
    }
    assert.equal(summary.reviews.missingSetCount, expectedMissing);
    assert.equal(summary.reviews.affectedSkillCount,
      pools.records.filter(pool => pool.cycles.some(cycle => cycle.setId === null)).length);
    for (const pool of pools.records) {
      const skill = summary.reviews.skills.find(entry => entry.skillId === pool.skillId);
      assert.ok(skill, pool.skillId);
      assert.deepEqual(skill.missingDays,
        pool.cycles.filter(cycle => cycle.setId === null).map(cycle => cycle.intervalDays));
      for (const cycle of pool.cycles) {
        const displayed = skill.cycles.find(entry => entry.days === cycle.intervalDays);
        assert.equal(displayed.setId, cycle.setId, `${pool.skillId}, day ${cycle.intervalDays}`);
        if (cycle.setId !== null) {
          assert.equal(displayed.itemCount, pool.sets.find(set => set.setId === cycle.setId).contentIds.length);
          assert.equal(displayed.requiredCount, pool.itemCount);
        }
      }
    }
  });

  it('exposes the actual family coverage, matrix and actionable cell requirements without changing them', () => {
    const original = JSON.stringify({ coverageDefinitions, matrix, coverageReport });
    const coverage = summarize(manifest, status, pools).coverage;
    assert.deepEqual(coverage.draftInventory, coverageReport.coverage.draftInventory);
    assert.deepEqual(coverage.approvedEligible, coverageReport.coverage.approvedEligible);
    assert.deepEqual(coverage.families, Object.entries(coverageReport.coverage.byFamily)
      .map(([family, values]) => ({ family, ...values })));
    assert.deepEqual(coverage.warnings, coverageReport.warnings);
    assert.deepEqual(coverage.blockers, coverageReport.blockers);
    assert.deepEqual(coverage.matrix, { levels: matrix.levels, skills: matrix.skills });

    const definitions = new Map(coverageDefinitions.cells.map(cell => [cell.cellId, cell]));
    assert.deepEqual(coverage.cells.map(({ requirement, ...cell }) => cell), coverageReport.cells);
    for (const cell of coverage.cells) assert.deepEqual(cell.requirement, definitions.get(cell.cellId));
    assert.equal(coverage.draftInventory.applicableCells,
      coverageReport.cells.filter(cell => cell.requiredCount > 0 && cell.severityIfMissing === 'BLOCKER').length);
    assert.equal(coverage.approvedEligible.applicableCells,
      coverageReport.cells.filter(cell => cell.requiredCount > 0).length);
    assert.notEqual(coverage.draftInventory.applicableCells, coverage.approvedEligible.applicableCells);
    assert.equal(JSON.stringify({ coverageDefinitions, matrix, coverageReport }), original);
  });

  it('recognizes short assigned sets and rejects missing references or malformed cycles', () => {
    const short = structuredClone(pools);
    const pool = short.records.find(record => record.cycles.some(cycle => cycle.setId !== null
      && record.sets.find(set => set.setId === cycle.setId).contentIds.length >= record.itemCount));
    const cycle = pool.cycles.find(entry => entry.setId !== null
      && pool.sets.find(set => set.setId === entry.setId).contentIds.length >= pool.itemCount);
    const set = pool.sets.find(entry => entry.setId === cycle.setId);
    set.contentIds.splice(pool.itemCount - 1);
    pool.cycles.reverse();
    const original = summarize(manifest, status, pools);
    const summary = summarize(manifest, status, short);
    const skill = summary.reviews.skills.find(entry => entry.skillId === pool.skillId);
    assert.equal(skill.cycles[cycle.intervalIndex].state, 'incomplete');
    assert.equal(summary.reviews.intervals[cycle.intervalIndex].incomplete,
      original.reviews.intervals[cycle.intervalIndex].incomplete + 1);
    assert.equal(summary.reviews.missingSetCount,
      pools.records.flatMap(record => record.cycles).filter(cycle => cycle.setId === null).length);

    const broken = structuredClone(pools);
    const referencedPool = broken.records.find(record => record.cycles.some(entry => entry.setId !== null));
    const referencedSetId = referencedPool.cycles.find(entry => entry.setId !== null).setId;
    referencedPool.sets = referencedPool.sets.filter(entry => entry.setId !== referencedSetId);
    assert.throws(() => summarize(manifest, status, broken), /unknown review set/iu);
    const incompleteCycles = structuredClone(pools);
    incompleteCycles.records[0].cycles.pop();
    assert.throws(() => summarize(manifest, status, incompleteCycles), /review cycles/iu);
    assert.throws(() => summarize(manifest, { ...status, corpusId: `${status.corpusId}-stale` }, pools),
      /publication status/iu);
  });

  it('loads and verifies the real assets using URLs relative to a repository-prefixed page', async () => {
    const fetcher = corpusFetcher();
    const summary = await loadDashboard({ pageUrl, fetch: fetcher.fetch, crypto: webcrypto });
    assert.deepEqual(new Set(fetcher.requests.map(request => request.path)), new Set([manifestPath, ...assetPaths]));
    assert.ok(fetcher.requests.every(request => request.options.cache === 'no-store'
      && request.options.mode === 'same-origin'));
    assert.equal(summary.manifestDigest, `sha256:${createHash('sha256').update(manifestBytes).digest('hex')}`);
    assert.equal(summary.reviews.poolCount, pools.count);
    assert.equal(summary.publication.publicationReady, status.publicationReady);
  });

  it('refuses same-length checksum corruption in every loaded asset', async () => {
    for (const target of assetPaths) {
      const fetcher = corpusFetcher((path, bytes) => {
        if (path !== target) return undefined;
        const changed = Buffer.from(bytes);
        changed[changed.length - 1] ^= 1;
        return new Response(changed);
      });
      await assert.rejects(loadDashboard({ pageUrl, fetch: fetcher.fetch, crypto: webcrypto }),
        error => error.code === 'CORRUPT_RECORD' && error.message.includes(target)
          && /checksum/iu.test(error.message));
    }
  });

  it('rejects missing manifest entries, truncated JSON, HTTP failures and unavailable hashing', async () => {
    const noStatus = corpusFetcher((path, bytes) => {
      if (path !== 'publication/manifest.json') return undefined;
      const changed = JSON.parse(bytes);
      changed.files = changed.files.filter(entry => entry.path !== 'publication/status.json');
      return new Response(JSON.stringify(changed));
    });
    await assert.rejects(loadDashboard({ pageUrl, fetch: noStatus.fetch, crypto: webcrypto }),
      /missing.*publication\/status\.json/iu);
    assert.equal(noStatus.requests.length, 1);

    const truncated = corpusFetcher((path, bytes) =>
      path === 'publication/manifest.json' ? new Response(bytes.subarray(0, 40)) : undefined);
    await assert.rejects(loadDashboard({ pageUrl, fetch: truncated.fetch, crypto: webcrypto }),
      /invalid.*json.*manifest/iu);

    const unavailable = corpusFetcher(path =>
      path === 'reviews/review-pools.json' ? new Response(null, { status: 404 }) : undefined);
    await assert.rejects(loadDashboard({ pageUrl, fetch: unavailable.fetch, crypto: webcrypto }),
      /reviews\/review-pools\.json.*HTTP 404/iu);

    const shortened = corpusFetcher((path, bytes) =>
      path === 'publication/status.json' ? new Response(bytes.subarray(0, bytes.length - 1)) : undefined);
    await assert.rejects(loadDashboard({ pageUrl, fetch: shortened.fetch, crypto: webcrypto }),
      /byte length mismatch.*publication\/status\.json/iu);

    const offline = corpusFetcher(path => {
      if (path === 'reviews/review-pools.json') throw new TypeError('network offline');
    });
    await assert.rejects(loadDashboard({ pageUrl, fetch: offline.fetch, crypto: webcrypto }),
      /reviews\/review-pools\.json.*network offline/iu);
    await assert.rejects(loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: {} }),
      /SHA-256 is unavailable/iu);
  });

  it('reports absent coverage entries and unavailable coverage files instead of bypassing integrity', async () => {
    for (const target of [matrixPath, reportPath, definitionsPath]) {
      const caches = memoryCaches();
      const original = await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
      const missingEntry = corpusFetcher((path, bytes) => {
        if (path !== manifestPath) return undefined;
        const changed = JSON.parse(bytes);
        changed.files = changed.files.filter(entry => entry.path !== target);
        return new Response(JSON.stringify(changed));
      });
      await assert.rejects(loadDashboard({ pageUrl, fetch: missingEntry.fetch, crypto: webcrypto, caches }),
        error => error.code === 'CORRUPT_RECORD' && error.message.includes(`Missing manifest entry: ${target}`));
      assert.equal(missingEntry.requests.length, 1);

      const missingFile = corpusFetcher(path => path === target ? new Response(null, { status: 404 }) : undefined);
      await assert.rejects(loadDashboard({ pageUrl, fetch: missingFile.fetch, crypto: webcrypto, caches }),
        error => error.code === 'STORAGE_UNAVAILABLE' && error.message.includes(target)
          && error.message.includes('HTTP 404'));
      const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(offline.manifestDigest, original.manifestDigest);
      assert.deepEqual(offline.coverage, original.coverage);
    }
  });

  it('rejects verified but unusable or inconsistent coverage without replacing the previous snapshot', async () => {
    const changes = [
      [matrixPath, matrix, document => { delete document.skills[0].eligibleDraftCount; }],
      [reportPath, coverageReport, document => { document.coverage.byFamily.letters.draftCompleteCells -= 1; }],
      [definitionsPath, coverageDefinitions, document => { document.cells[0].requiredCount += 1; }]
    ];
    for (const [path, originalDocument, change] of changes) {
      const caches = memoryCaches();
      const original = await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
      const update = await corpusUpdate();
      const invalid = structuredClone(originalDocument);
      change(invalid);
      replaceUpdatedJson(update, path, invalid);
      await assert.rejects(loadDashboard({ pageUrl, fetch: updatedFetcher(update).fetch, crypto: webcrypto, caches }),
        error => error.code === 'CORRUPT_RECORD' && /coverage/iu.test(error.message));
      const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(offline.manifestDigest, original.manifestDigest);
      assert.deepEqual(offline.coverage, original.coverage);
    }
  });

  it('rejects a self-consistent matrix containing a skill absent from the coverage requirements', () => {
    const changed = structuredClone(matrix);
    const extra = structuredClone(changed.skills[0]);
    extra.skillId += '.unexpected';
    changed.skills.push(extra);
    changed.levels.find(level => level.level === extra.level).skillCount += 1;
    assert.throws(() => summarize(manifest, status, pools, coverageDefinitions, changed),
      /coverage\/matrix\.json skill inventory/iu);
  });

  it('opens verified legacy snapshots offline and upgrades only after all coverage assets verify', async () => {
    for (const missingMatrixEntry of [false, true]) {
      const { caches, cache, legacy, bytes, digest } = await createLegacySnapshot(missingMatrixEntry);
      const requests = [];
      const old = await loadDashboard({
        pageUrl, crypto: webcrypto, caches,
        fetch: async url => { requests.push(url); throw new TypeError('network offline'); }
      });
      assert.equal(old.offline, true);
      assert.equal(old.legacySnapshot, true);
      assert.equal(old.manifestDigest, digest);
      assert.equal(old.coverage, undefined);
      assert.deepEqual(Object.fromEntries(old.inventory.counts.map(row => [row.kind, row.count])), legacy.counts);
      assert.equal(old.inventory.fileCount, legacy.files.length);
      assert.deepEqual(old.publication.gates, status.gates);
      assert.equal(old.reviews.poolCount, pools.count);
      assert.deepEqual(requests, [manifestUrl(pageUrl)]);

      const document = await dashboardDocument();
      await showDashboard(document, { pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(document.getElementById('dashboard').hidden, false);
      assert.equal(document.getElementById('dashboard-error').hidden, true);
      assert.match(document.getElementById('snapshot-mode').textContent, /legacy.*offline.*reconnect/iu);
      assert.equal(document.getElementById('coverage-unavailable').hidden, false);
      assert.match(document.getElementById('coverage-unavailable').textContent, /legacy.*offline.*connect/iu);
      assert.equal(document.getElementById('coverage-section').hidden, true);
      assert.equal(document.getElementById('coverage-verification').hidden, true);
      assert.equal(document.getElementById('inventory-rows').children.length, Object.keys(legacy.counts).length);
      assert.equal(document.getElementById('gate-rows').children.length, status.gates.length);
      assert.equal(document.getElementById('skill-rows').children.length, pools.records.length);

      const corrupt = corpusFetcher((path, bytes) => {
        if (path !== matrixPath) return undefined;
        const changed = Buffer.from(bytes);
        changed[changed.length - 1] ^= 1;
        return new Response(changed);
      });
      await showDashboard(document, { pageUrl, fetch: corrupt.fetch, crypto: webcrypto, caches });
      assert.equal(document.getElementById('dashboard').hidden, true);
      assert.match(document.getElementById('dashboard-error').textContent, /checksum.*coverage\/matrix\.json/iu);
      assert.equal(await (await cache.match(manifestUrl(pageUrl))).text(), bytes.toString('utf8'));
      assert.equal(cache.entries.size, 3);
      await showDashboard(document, { pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(document.getElementById('dashboard').hidden, false);
      assert.equal(document.getElementById('coverage-unavailable').hidden, false);

      const online = await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
      assert.equal(online.legacySnapshot, false);
      const committed = await cache.match(manifestUrl(pageUrl));
      assert.equal(committed.headers.get(snapshotVersionHeader), '2');
      assert.match(committed.headers.get(snapshotIntegrityHeader), /^sha256:[a-f0-9]{64}$/u);
      const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(offline.legacySnapshot, false);
      assert.equal(offline.manifestDigest, online.manifestDigest);
      assert.deepEqual(offline.coverage, online.coverage);
      await showDashboard(document, { pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(document.getElementById('coverage-unavailable').hidden, true);
      assert.equal(document.getElementById('coverage-section').hidden, false);
      assert.equal(document.getElementById('coverage-verification').hidden, false);
      assert.equal(document.getElementById('coverage-family-rows').children.length,
        Object.keys(coverageReport.coverage.byFamily).length);

      const otherLegacy = await createLegacySnapshot();
      await showDashboard(document, {
        pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches: otherLegacy.caches
      });
      assert.equal(document.getElementById('coverage-section').hidden, true);
      assert.equal(document.getElementById('coverage-family-rows').children.length, 0);
      assert.equal(document.getElementById('coverage-draft-summary').textContent, '');
    }
  });

  it('rejects missing or corrupt legacy assets instead of displaying unverified old data', async () => {
    for (const path of [statusPath, poolsPath]) {
      const { caches, cache, legacy } = await createLegacySnapshot();
      const key = assetKey(pageUrl, legacy.files.find(entry => entry.path === path));
      const bytes = Buffer.from(await (await cache.match(key)).arrayBuffer());
      bytes[bytes.length - 1] ^= 1;
      await cache.put(key, new Response(bytes));
      await assert.rejects(loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches }),
        error => error.code === 'CORRUPT_RECORD' && error.message.includes(path) && /checksum/iu.test(error.message));
      cache.entries.delete(key);
      await assert.rejects(loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches }),
        error => error.code === 'STORAGE_UNAVAILABLE' && error.message.includes(path) && /missing/iu.test(error.message));
    }

    const { caches, cache, legacy } = await createLegacySnapshot();
    const invalidStatus = Buffer.from(JSON.stringify({ ...status, corpusId: `${status.corpusId}-stale` }));
    const entry = legacy.files.find(file => file.path === statusPath);
    entry.bytes = invalidStatus.length;
    entry.sha256 = `sha256:${createHash('sha256').update(invalidStatus).digest('hex')}`;
    const legacyBytes = Buffer.from(JSON.stringify(legacy));
    const digest = `sha256:${createHash('sha256').update(legacyBytes).digest('hex')}`;
    await cache.put(assetKey(pageUrl, entry), new Response(invalidStatus));
    await cache.put(manifestUrl(pageUrl), new Response(legacyBytes, {
      headers: { 'x-dashboard-manifest-sha256': digest }
    }));
    await assert.rejects(loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches }),
      /invalid publication status/iu);
  });

  it('keeps a legacy snapshot usable when an upgrade write fails after staging coverage files', async () => {
    for (const failedPath of [reportPath, manifestPath]) {
      const { caches, cache, legacy, bytes } = await createLegacySnapshot();
      const failedKey = failedPath === manifestPath ? manifestUrl(pageUrl)
        : assetKey(pageUrl, manifest.files.find(file => file.path === failedPath));
      caches.failPut = key => key === failedKey;
      await assert.rejects(loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches }),
        /cache write failed/iu);
      caches.failPut = undefined;

      const stored = await cache.match(manifestUrl(pageUrl));
      assert.equal(stored.headers.get(snapshotVersionHeader), null);
      assert.equal(await stored.text(), bytes.toString('utf8'));
      assert.ok(cache.entries.has(assetKey(pageUrl, legacy.files.find(file => file.path === matrixPath))));
      const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(offline.legacySnapshot, true);
      assert.equal(offline.coverage, undefined);
      assert.equal(offline.reviews.poolCount, pools.count);
    }
  });

  it('refuses missing, unsupported or corrupt version metadata on new snapshots', async () => {
    const changes = [
      headers => headers.delete(snapshotVersionHeader),
      headers => headers.set(snapshotVersionHeader, 'unknown'),
      headers => headers.delete(snapshotIntegrityHeader),
      headers => headers.set(snapshotIntegrityHeader, `sha256:${'0'.repeat(64)}`)
    ];
    for (const change of changes) {
      const caches = memoryCaches();
      await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
      const cache = [...caches.namespaces.values()][0];
      const response = await cache.match(manifestUrl(pageUrl));
      const headers = new Headers(response.headers);
      change(headers);
      await cache.put(manifestUrl(pageUrl), new Response(await response.arrayBuffer(), { headers }));
      const document = await dashboardDocument();
      await showDashboard(document, { pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(document.getElementById('dashboard').hidden, true);
      assert.equal(document.getElementById('dashboard-error').hidden, false);
      assert.match(document.getElementById('dashboard-error').textContent, /snapshot.*(version|metadata)/iu);
      await assert.rejects(loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches }),
        /snapshot.*(version|metadata)/iu);
    }
  });

  it('rejects a versioned snapshot without its matrix even when its manifest checksum is valid', async () => {
    for (const missingMatrixEntry of [false, true]) {
      const { caches, cache, bytes, digest } = await createLegacySnapshot(missingMatrixEntry);
      const integrity = `sha256:${createHash('sha256').update(`dashboard-snapshot:2:${digest}`).digest('hex')}`;
      await cache.put(manifestUrl(pageUrl), new Response(bytes, {
        headers: {
          'x-dashboard-manifest-sha256': digest,
          [snapshotVersionHeader]: '2', [snapshotIntegrityHeader]: integrity
        }
      }));
      const expected = missingMatrixEntry ? /missing manifest entry: coverage\/matrix\.json/iu
        : /cached corpus file coverage\/matrix\.json is missing/iu;
      const document = await dashboardDocument();
      await showDashboard(document, { pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(document.getElementById('dashboard').hidden, true);
      assert.match(document.getElementById('dashboard-error').textContent, expected);
    }
  });

  it('caches a verified snapshot separately from the preview and reloads it offline', async () => {
    const caches = memoryCaches();
    const base = new URL('./content/', pageUrl);
    const previewName = `arabic-reading-v2-corpus-${encodeURIComponent(base.pathname)}`;
    const preview = await caches.open(previewName);
    await preview.put(manifestUrl(pageUrl), new Response(manifestBytes, { headers: { 'x-preview-only': 'unchanged' } }));
    const shell = await caches.open('arabic-reading-v2-shell-test');
    caches.opened.length = 0;

    const online = await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    assert.equal(online.offline, false);
    assert.equal(caches.opened.length, 1);
    const dashboardName = caches.opened[0];
    assert.notEqual(dashboardName, previewName);
    assert.match(dashboardName, /dashboard/iu);
    const dashboard = caches.namespaces.get(dashboardName);
    const entries = assetPaths.map(path => manifest.files.find(file => file.path === path));
    assert.deepEqual(new Set(dashboard.entries.keys()), new Set([
      manifestUrl(pageUrl), ...entries.map(entry => assetKey(pageUrl, entry))
    ]));
    for (const entry of entries) {
      const bytes = Buffer.from(await (await dashboard.match(assetKey(pageUrl, entry))).arrayBuffer());
      assert.equal(`sha256:${createHash('sha256').update(bytes).digest('hex')}`, entry.sha256);
    }

    const requests = [];
    const offline = await loadDashboard({
      pageUrl, crypto: webcrypto, caches,
      fetch: async url => { requests.push(url); throw new TypeError('network offline'); }
    });
    assert.equal(offline.offline, true);
    assert.equal(offline.manifestDigest, online.manifestDigest);
    assert.deepEqual(offline.inventory, online.inventory);
    assert.deepEqual(offline.publication, online.publication);
    assert.deepEqual(offline.reviews, online.reviews);
    assert.deepEqual(offline.coverage, online.coverage);
    assert.deepEqual(requests, [manifestUrl(pageUrl)]);
    assert.equal((await preview.match(manifestUrl(pageUrl))).headers.get('x-preview-only'), 'unchanged');
    assert.equal(shell.entries.size, 0);

    const document = await dashboardDocument();
    await showDashboard(document, { pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    assert.match(document.getElementById('snapshot-mode').textContent, /online/iu);
    await showDashboard(document, { pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
    assert.equal(document.getElementById('dashboard').hidden, false);
    assert.match(document.getElementById('snapshot-mode').textContent, /cached.*offline|offline.*cached/iu);
    await showDashboard(document, { pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    assert.match(document.getElementById('snapshot-mode').textContent, /online/iu);
    assert.match(document.html, /href="\.\/index\.html"/iu);
  });

  it('does not hide unexpected manifest errors behind an offline snapshot', async () => {
    const caches = memoryCaches();
    await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    const unexpected = new RangeError('Unexpected manifest failure');
    await assert.rejects(loadDashboard({
      pageUrl, crypto: webcrypto, caches, fetch: async () => { throw unexpected; }
    }), error => error === unexpected);
    const document = await dashboardDocument();
    await showDashboard(document, {
      pageUrl, crypto: webcrypto, caches, fetch: async () => { throw unexpected; }
    });
    assert.equal(document.getElementById('dashboard').hidden, true);
    assert.equal(document.getElementById('dashboard-error').hidden, false);
    assert.match(document.getElementById('dashboard-error').textContent, /Unexpected manifest failure/u);
  });

  it('surfaces unexpected corpus file errors instead of labeling them as network failures', async () => {
    const caches = memoryCaches();
    await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    const unexpected = new RangeError('Unexpected review pool failure');
    const fetch = corpusFetcher(path => { if (path === poolsPath) throw unexpected; }).fetch;
    await assert.rejects(loadDashboard({ pageUrl, crypto: webcrypto, caches, fetch }),
      error => error === unexpected);
    const document = await dashboardDocument();
    await showDashboard(document, { pageUrl, crypto: webcrypto, caches, fetch });
    assert.equal(document.getElementById('dashboard').hidden, true);
    assert.match(document.getElementById('dashboard-error').textContent, /Unexpected review pool failure/u);
  });

  it('keeps prefixed deployments in separate dashboard caches', async () => {
    const caches = memoryCaches();
    const otherPage = 'https://example.test/another/repository/v2/corpus-dashboard.html';
    await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    await loadDashboard({ pageUrl: otherPage, fetch: corpusFetcher(undefined, otherPage).fetch, crypto: webcrypto, caches });
    assert.equal(caches.namespaces.size, 2);
    assert.notEqual(caches.opened[0], caches.opened[1]);
    const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
    assert.equal(offline.offline, true);
    assert.equal(offline.reviews.poolCount, pools.count);
  });

  it('surfaces corrupt cached assets and manifests rather than switching snapshots', async () => {
    for (const path of assetPaths) {
      const caches = memoryCaches();
      await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
      const cache = [...caches.namespaces.values()][0];
      const key = assetKey(pageUrl, manifest.files.find(entry => entry.path === path));
      const bytes = Buffer.from(await (await cache.match(key)).arrayBuffer());
      bytes[bytes.length - 1] ^= 1;
      await cache.put(key, new Response(bytes));

      const requests = [];
      const document = await dashboardDocument();
      await showDashboard(document, {
        pageUrl, crypto: webcrypto, caches,
        fetch: async url => { requests.push(url); throw new TypeError('network offline'); }
      });
      assert.equal(document.getElementById('dashboard').hidden, true);
      assert.equal(document.getElementById('dashboard-error').hidden, false);
      assert.match(document.getElementById('dashboard-error').textContent, /cached.*checksum/iu);
      assert.ok(document.getElementById('dashboard-error').textContent.includes(path));
      assert.deepEqual(requests, [manifestUrl(pageUrl)]);
      await assert.rejects(loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches }),
        /cached.*checksum/iu);
    }

    const caches = memoryCaches();
    await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    const cache = [...caches.namespaces.values()][0];
    const cachedManifest = await cache.match(manifestUrl(pageUrl));
    const bytes = Buffer.from(await cachedManifest.arrayBuffer());
    bytes[bytes.length - 1] ^= 1;
    await cache.put(manifestUrl(pageUrl), new Response(bytes, { headers: cachedManifest.headers }));
    const document = await dashboardDocument();
    await showDashboard(document, { pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
    assert.equal(document.getElementById('dashboard-error').hidden, false);
    assert.match(document.getElementById('dashboard-error').textContent, /cached.*manifest.*checksum/iu);
    await assert.rejects(loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches }),
      /cached.*manifest.*checksum/iu);
  });

  it('still verifies network bytes when a matching cached snapshot exists', async () => {
    const caches = memoryCaches();
    const original = await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    for (const target of assetPaths) {
      const corrupt = corpusFetcher((path, bytes) => {
        if (path !== target) return undefined;
        const changed = Buffer.from(bytes);
        changed[changed.length - 1] ^= 1;
        return new Response(changed);
      });
      await assert.rejects(loadDashboard({ pageUrl, fetch: corrupt.fetch, crypto: webcrypto, caches }),
        error => error.code === 'CORRUPT_RECORD' && error.message.includes(target)
          && /network.*checksum/iu.test(error.message));
      const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(offline.manifestDigest, original.manifestDigest);
      assert.equal(offline.offline, true);
    }
  });

  it('does not fall back after an available manifest or hide a missing cached asset', async () => {
    const caches = memoryCaches();
    await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    const failedAsset = corpusFetcher(path => path === statusPath ? new Response(null, { status: 503 }) : undefined);
    await assert.rejects(loadDashboard({ pageUrl, fetch: failedAsset.fetch, crypto: webcrypto, caches }),
      /publication\/status\.json.*HTTP 503/iu);
    const malformedManifest = corpusFetcher((path, bytes) =>
      path === manifestPath ? new Response(bytes.subarray(0, 40)) : undefined);
    await assert.rejects(loadDashboard({ pageUrl, fetch: malformedManifest.fetch, crypto: webcrypto, caches }),
      /invalid.*json.*manifest/iu);
    const unreadableManifest = corpusFetcher(path => path === manifestPath ? {
      ok: true, arrayBuffer: async () => { throw new Error('interrupted body'); }
    } : undefined);
    await assert.rejects(loadDashboard({ pageUrl, fetch: unreadableManifest.fetch, crypto: webcrypto, caches }),
      /manifest.*interrupted body/iu);
    const unavailableManifest = corpusFetcher(path =>
      path === manifestPath ? new Response(null, { status: 503 }) : undefined);
    const offline = await loadDashboard({ pageUrl, fetch: unavailableManifest.fetch, crypto: webcrypto, caches });
    assert.equal(offline.offline, true);

    const cache = [...caches.namespaces.values()][0];
    for (const path of [poolsPath, matrixPath, reportPath, definitionsPath]) {
      const key = assetKey(pageUrl, manifest.files.find(entry => entry.path === path));
      const response = await cache.match(key);
      cache.entries.delete(key);
      await assert.rejects(loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches }),
        error => error.code === 'STORAGE_UNAVAILABLE' && error.message.includes(path)
          && /cached.*missing/iu.test(error.message));
      await cache.put(key, response);
    }
    await assert.rejects(loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches: memoryCaches() }),
      /manifest.*no cached.*snapshot/iu);
  });

  it('shows a cache-storage failure instead of claiming offline readiness', async () => {
    const fetcher = corpusFetcher();
    const document = await dashboardDocument();
    await showDashboard(document, {
      pageUrl, fetch: fetcher.fetch, crypto: webcrypto,
      caches: { open: async () => { throw new Error('storage disabled'); } }
    });
    assert.equal(document.getElementById('dashboard').hidden, true);
    assert.equal(document.getElementById('dashboard-error').hidden, false);
    assert.match(document.getElementById('dashboard-error').textContent, /dashboard cache.*storage disabled/iu);
    assert.equal(fetcher.requests.length, 0);
  });

  it('leaves the last committed snapshot intact after a corrupt update and commits a valid update', async () => {
    const caches = memoryCaches();
    const original = await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    const cache = [...caches.namespaces.values()][0];
    const update = await corpusUpdate();
    const badUpdate = updatedFetcher(update, (path, bytes) => {
      if (path !== poolsPath) return undefined;
      const changed = Buffer.from(bytes);
      changed[changed.length - 1] ^= 1;
      return new Response(changed);
    });
    const document = await dashboardDocument();
    await showDashboard(document, { pageUrl, fetch: badUpdate.fetch, crypto: webcrypto, caches });
    assert.equal(document.getElementById('dashboard').hidden, true);
    assert.match(document.getElementById('dashboard-error').textContent, /checksum.*review-pools\.json/iu);
    assert.equal(await (await cache.match(manifestUrl(pageUrl))).text(), manifestBytes.toString('utf8'));
    const previous = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
    assert.equal(previous.offline, true);
    assert.equal(previous.manifestDigest, original.manifestDigest);

    const next = await loadDashboard({ pageUrl, fetch: updatedFetcher(update).fetch, crypto: webcrypto, caches });
    assert.equal(next.offline, false);
    assert.notEqual(next.manifestDigest, original.manifestDigest);
    const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
    assert.equal(offline.offline, true);
    assert.equal(offline.manifestDigest, next.manifestDigest);
    assert.equal(offline.reviews.poolCount, pools.count);
  });

  it('does not advance the cached manifest when any snapshot write fails', async () => {
    const update = await corpusUpdate();
    for (const path of [...assetPaths, manifestPath]) {
      const caches = memoryCaches();
      const original = await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
      const failedKey = path === manifestPath ? manifestUrl(pageUrl)
        : assetKey(pageUrl, update.manifest.files.find(entry => entry.path === path));
      caches.failPut = key => key === failedKey;
      await assert.rejects(loadDashboard({ pageUrl, fetch: updatedFetcher(update).fetch, crypto: webcrypto, caches }),
        /cache write failed/iu);
      caches.failPut = undefined;
      const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
      assert.equal(offline.manifestDigest, original.manifestDigest);
      assert.equal(offline.offline, true);
    }
  });

  it('does not commit a checksum-valid but inconsistent update', async () => {
    const caches = memoryCaches();
    const original = await loadDashboard({ pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    const update = await corpusUpdate();
    const invalidStatus = Buffer.from(JSON.stringify({ ...status, corpusId: `${status.corpusId}-stale` }));
    const entry = update.manifest.files.find(file => file.path === statusPath);
    entry.bytes = invalidStatus.length;
    entry.sha256 = `sha256:${createHash('sha256').update(invalidStatus).digest('hex')}`;
    update.responses.set(statusPath, invalidStatus);
    update.responses.set(manifestPath, Buffer.from(JSON.stringify(update.manifest)));
    await assert.rejects(loadDashboard({ pageUrl, fetch: updatedFetcher(update).fetch, crypto: webcrypto, caches }),
      /invalid publication status/iu);
    const offline = await loadDashboard({ pageUrl, fetch: offlineFetcher(), crypto: webcrypto, caches });
    assert.equal(offline.manifestDigest, original.manifestDigest);
    assert.equal(offline.offline, true);
  });

  it('renders recorded structural and eligible coverage, actionable gaps and both matrix dimensions', async () => {
    const caches = memoryCaches();
    const document = await dashboardDocument();
    await showDashboard(document, { pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto, caches });
    assert.equal(document.getElementById('dashboard').hidden, false);

    const familyRows = document.getElementById('coverage-family-rows').children;
    assert.equal(familyRows.length, Object.keys(coverageReport.coverage.byFamily).length);
    const family = coverageReport.coverage.byFamily['review-pool'];
    const familyRow = familyRows.find(row => row.children[0].textContent === 'review-pool');
    assert.deepEqual(familyRow.children.map(cell => cell.textContent), [
      'review-pool', String(family.applicableCells), String(family.draftCompleteCells),
      `${family.draftCoveragePercent}%`, String(family.completeCells), `${family.coveragePercent}%`,
      String(family.missingDraft.length)
    ]);

    const draftGaps = coverageReport.cells.filter(cell => cell.draftStatus !== 'complete');
    const draftRows = document.getElementById('coverage-draft-gap-rows').children;
    const reportRows = document.getElementById('coverage-cell-rows').children;
    assert.equal(draftRows.length, draftGaps.length);
    assert.equal(reportRows.length, coverageReport.cells.length);
    const partial = draftGaps.find(cell => cell.family === 'skill-pool' && cell.draftStatus === 'partial');
    const partialDefinition = coverageDefinitions.cells.find(cell => cell.cellId === partial.cellId);
    const partialRow = draftRows.find(row => row.children[1].textContent === partial.cellId);
    assert.equal(partialRow.children[2].textContent, partialDefinition.skillId);
    assert.equal(partialRow.children[5].textContent, `${partial.draftCount}/${partial.requiredCount}`);
    assert.match(partialRow.children[7].textContent, new RegExp(partialDefinition.intendedUse, 'u'));

    const media = coverageReport.cells.find(cell => cell.blockers.includes('reviewed-audio-missing'));
    const mediaRow = reportRows.find(row => row.children[1].textContent === media.cellId);
    assert.equal(mediaRow.children[5].textContent, `${media.draftCount}/${media.requiredCount}`);
    assert.equal(mediaRow.children[8].textContent, `${media.eligibleCount}/${media.requiredCount}`);
    assert.ok(mediaRow.textContent.includes('reviewed-audio-missing'));
    const completeLevel = coverageReport.cells.find(cell => cell.family === 'levels' && cell.status === 'complete');
    const levelRow = reportRows.find(row => row.children[1].textContent === completeLevel.cellId);
    assert.equal(levelRow.children[7].textContent, completeLevel.status);
    assert.equal(levelRow.children[8].textContent, `${completeLevel.eligibleCount}/${completeLevel.requiredCount}`);
    assert.equal(document.getElementById('coverage-level-rows').children.length, matrix.levels.length);
    assert.equal(document.getElementById('coverage-skill-rows').children.length, matrix.skills.length);
    const skill = matrix.skills.find(entry => entry.shortfalls.length > 0);
    const skillRow = document.getElementById('coverage-skill-rows').children
      .find(row => row.children[0].textContent === skill.skillId);
    assert.ok(skillRow.textContent.includes(skill.shortfalls[0]));
    assert.match(document.html, /blocker-severity cells only/iu);
    assert.match(document.html, /level cells are structural.*not.*approved content/isu);
    assert.match(document.html, /distinct within each level.*not.*added across levels/isu);

    const unavailable = corpusFetcher(path => path === matrixPath ? new Response(null, { status: 503 }) : undefined);
    await showDashboard(document, { pageUrl, fetch: unavailable.fetch, crypto: webcrypto, caches });
    assert.equal(document.getElementById('dashboard').hidden, true);
    assert.equal(document.getElementById('dashboard-error').hidden, false);
    assert.ok(document.getElementById('dashboard-error').textContent.includes(matrixPath));
  });

  it('renders actual missing sets and exposes loading failures without showing stale data', async () => {
    const document = await dashboardDocument();
    await showDashboard(document, { pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto });
    assert.equal(document.getElementById('dashboard').hidden, false);
    assert.equal(document.getElementById('dashboard-error').hidden, true);
    assert.equal(document.getElementById('dashboard-loading').hidden, true);
    assert.equal(document.getElementById('inventory-rows').children.length, Object.keys(manifest.counts).length);
    assert.equal(document.getElementById('interval-rows').children.length, pools.intervalsDays.length);
    assert.equal(document.getElementById('skill-rows').children.length, pools.records.length);
    const missing = pools.records.find(pool => pool.cycles.some(cycle => cycle.setId === null));
    if (missing) {
      const row = document.getElementById('skill-rows').children.find(entry => entry.textContent.includes(missing.skillId));
      assert.match(row.textContent, /missing/iu);
    }
    assert.match(document.html, /id="dashboard-error"[^>]*role="alert"/iu);
    assert.match(document.html, /<script type="module" src="\.\/src\/content-dashboard\.js"/iu);

    const unavailable = corpusFetcher(path =>
      path === 'publication/status.json' ? new Response(null, { status: 503 }) : undefined);
    await showDashboard(document, { pageUrl, fetch: unavailable.fetch, crypto: webcrypto });
    assert.equal(document.getElementById('dashboard').hidden, true);
    assert.equal(document.getElementById('dashboard-error').hidden, false);
    assert.equal(document.getElementById('dashboard-loading').hidden, true);
    assert.equal(document.getElementById('dashboard-retry').hidden, false);
    assert.match(document.getElementById('dashboard-error').textContent, /publication\/status\.json.*HTTP 503/iu);

    await showDashboard(document, { pageUrl, fetch: corpusFetcher().fetch, crypto: webcrypto });
    assert.equal(document.getElementById('dashboard').hidden, false);
    assert.equal(document.getElementById('dashboard-error').hidden, true);
    assert.equal(document.getElementById('dashboard-retry').hidden, true);
  });
});
