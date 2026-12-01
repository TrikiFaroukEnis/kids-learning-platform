import { sha256Bytes } from '../core/json.js';
import { FoundationError } from '../core/result.js';
import { isId, isIdArray, isObject, isRef, requireValid } from '../core/validation.js';

export const PREVIEW_DATABASE_PREFIX = 'arabic-reading-v2-corpus-preview-';

const legacyCachePrefix = 'arabic-reading-v2-corpus-';
const snapshotCachePrefix = 'arabic-reading-v2-corpus-snapshot-v1-';
const manifestDigestHeader = 'x-corpus-preview-manifest-sha256';
const recoveryParameter = 'corpus-preview-recovery';

const paths = Object.freeze({
  skills: ['curriculum/skills.json'],
  rubrics: ['curriculum/rubrics.json'],
  items: [
    'letters/letters.json', 'syllables/cv.json', 'syllables/cvv.json', 'syllables/cvc.json',
    'syllables/cvvc.json', 'syllables/cvcc.json', 'syllables/diphthongs.json',
    'words/lemmas.json', 'words/surface-forms.json', 'sentences/phrases.json',
    'sentences/sentences.json', 'sentences/prompts.json', 'sentences/print-examples.json',
    'stories/stories.json', 'questions/questions.json'
  ],
  assessments: ['assessments/blueprints.json', 'reviews/blueprints.json'],
  activityDefinitions: ['assessments/activity-definitions.json'],
  sets: ['assessments/sets.json'],
  reviewPools: ['reviews/review-pools.json'],
  pronunciationAssets: ['audio/assets.json']
});

export function isPreviewDatabase(name) {
  return typeof name === 'string'
    && new RegExp(`^${PREVIEW_DATABASE_PREFIX}[a-f0-9]{64}$`, 'u').test(name);
}

function parseJson(bytes, label) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new FoundationError('CORRUPT_RECORD', `Invalid corpus JSON: ${label}`);
    }
    throw error;
  }
}

async function findLegacySnapshot(storage, base, url) {
  const name = `${legacyCachePrefix}${encodeURIComponent(base.pathname)}`;
  if (typeof storage.has === 'function' && !(await storage.has(name))) return undefined;
  const cache = await storage.open(name);
  const response = await cache.match(url.href);
  return response ? { cache, response } : undefined;
}

async function legacyManifest(legacy) {
  if (!legacy) throw new FoundationError('STORAGE_UNAVAILABLE', 'Legacy corpus manifest is unavailable');
  if (!legacy.response.ok) throw new FoundationError('CORRUPT_RECORD', 'Invalid legacy corpus manifest response');
  return {
    bytes: await legacy.response.arrayBuffer(), offline: true,
    manifestIntegrity: 'unverified-legacy', recoveredFromCorruption: false, cache: legacy.cache
  };
}

function recoveryKey(url, generation) {
  const key = new URL(url);
  key.searchParams.set(recoveryParameter, String(generation));
  return key.href;
}

function recoveryGeneration(request, manifestUrl) {
  const href = typeof request === 'string' ? request : request.url;
  const url = new URL(href);
  const params = [...url.searchParams];
  if (url.origin !== manifestUrl.origin || url.pathname !== manifestUrl.pathname
    || params.length !== 1 || params[0][0] !== recoveryParameter) return 0;
  const generation = Number(params[0][1]);
  return Number.isSafeInteger(generation) && generation > 0 && String(generation) === params[0][1] ? generation : 0;
}

async function latestRecoveryGeneration(cache, url) {
  if (typeof cache.keys === 'function') {
    const keys = await cache.keys();
    return keys.reduce((latest, key) => Math.max(latest, recoveryGeneration(key, url)), 0);
  }
  let generation = 0;
  while (await cache.match(recoveryKey(url, generation + 1))) generation += 1;
  return generation;
}

function snapshotRecoveryError(code, message) {
  const error = new FoundationError(code, message);
  error.snapshotRecovery = 'recover-network';
  return error;
}

async function verifiedCachedManifest(response, crypto) {
  if (!response) return undefined;
  const expected = response.headers?.get(manifestDigestHeader);
  if (!response.ok || !/^sha256:[a-f0-9]{64}$/u.test(expected || '')) {
    throw snapshotRecoveryError('CORRUPT_RECORD', 'Cached manifest checksum is missing or invalid');
  }
  const bytes = await response.arrayBuffer();
  const digest = await sha256Bytes(bytes, crypto);
  if (`sha256:${digest}` !== expected) {
    throw snapshotRecoveryError('CORRUPT_RECORD', 'Cached manifest checksum mismatch');
  }
  return { bytes, digest };
}

async function selectedCachedManifest(cache, url, crypto) {
  const generation = await latestRecoveryGeneration(cache, url);
  const response = await cache.match(generation ? recoveryKey(url, generation) : url.href);
  if (generation && !response) {
    throw snapshotRecoveryError('CORRUPT_RECORD', 'Recovered manifest checksum is missing');
  }
  return { generation, snapshot: await verifiedCachedManifest(response, crypto) };
}

async function fetchManifest(url, fetcher) {
  let response;
  let networkError;
  try {
    response = await fetcher(url.href, { cache: 'no-store' });
    if (!response.ok) networkError = `HTTP ${response.status}`;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    networkError = error.message || 'Network request failed';
  }
  return { response, networkError };
}

async function manifestBytes(cache, legacy, url, fetcher, crypto) {
  const { response, networkError } = await fetchManifest(url, fetcher);
  const { generation, snapshot: cached } = await selectedCachedManifest(cache, url, crypto);
  const recoveredFromCorruption = generation > 0;
  if (!networkError) {
    return {
      bytes: await response.arrayBuffer(), offline: false, manifestIntegrity: 'network', cache,
      recoveredFromCorruption, cachedDigest: cached?.digest
    };
  }
  if (cached) return { ...cached, offline: true, manifestIntegrity: 'verified-cache', recoveredFromCorruption, cache };
  if (legacy) return legacyManifest(legacy);
  throw new FoundationError('STORAGE_UNAVAILABLE', `Corpus manifest unavailable: ${networkError}`);
}

async function recoverManifest(cache, url, fetcher, crypto) {
  let corrupted = false;
  try {
    const { snapshot } = await selectedCachedManifest(cache, url, crypto);
    if (!snapshot) throw new FoundationError('STORAGE_UNAVAILABLE', 'No cached corpus manifest to recover');
  } catch (error) {
    if (!(error instanceof FoundationError) || error.snapshotRecovery !== 'recover-network') throw error;
    corrupted = true;
  }
  if (!corrupted) throw new FoundationError('INVALID_INPUT', 'Cached corpus manifest is not corrupt');
  const { response, networkError } = await fetchManifest(url, fetcher);
  if (networkError) {
    throw snapshotRecoveryError('STORAGE_UNAVAILABLE', `Corpus manifest unavailable: ${networkError}`);
  }
  let bytes;
  try {
    bytes = await response.arrayBuffer();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw snapshotRecoveryError('STORAGE_UNAVAILABLE', 'Corpus manifest response was interrupted');
  }
  return {
    bytes, offline: false, manifestIntegrity: 'network', recoveredFromCorruption: true, recoveryRequested: true, cache
  };
}

async function loadManifest(input, base, url, legacy) {
  if (input.snapshotSource === 'legacy-cache') return legacyManifest(legacy);
  const cache = await input.caches.open(`${snapshotCachePrefix}${encodeURIComponent(base.pathname)}`);
  if (input.snapshotSource === 'recover-network') return recoverManifest(cache, url, input.fetch, input.crypto);
  return manifestBytes(cache, legacy, url, input.fetch, input.crypto);
}

async function saveManifest(loaded, url, digest) {
  if (loaded.recoveredFromCorruption && !loaded.recoveryRequested && loaded.cachedDigest === digest) return;
  let key = url.href;
  if (loaded.recoveredFromCorruption) {
    const generation = await latestRecoveryGeneration(loaded.cache, url) + 1;
    if (!Number.isSafeInteger(generation)) throw new FoundationError('CORRUPT_RECORD', 'Too many recovery snapshots');
    key = recoveryKey(url, generation);
  }
  await loaded.cache.put(key, new Response(loaded.bytes, {
    headers: { 'Content-Type': 'application/json', [manifestDigestHeader]: `sha256:${digest}` }
  }));
}

function manifestFiles(manifest) {
  requireValid(isObject(manifest) && manifest.formatVersion === 1 && isId(manifest.corpusId)
    && manifest.status === 'draft-pending-human-review' && manifest.publicationReady === false
    && Array.isArray(manifest.files), 'Invalid draft corpus manifest');
  const files = new Map();
  for (const entry of manifest.files) {
    requireValid(isObject(entry) && isId(entry.path) && /^sha256:[a-f0-9]{64}$/u.test(entry.sha256)
      && Number.isSafeInteger(entry.bytes) && entry.bytes >= 0 && !files.has(entry.path),
    'Invalid or duplicate corpus manifest entry');
    files.set(entry.path, entry);
  }
  for (const path of Object.values(paths).flat()) requireValid(files.has(path), `Missing corpus file: ${path}`);
  return files;
}

function unavailableCorpusFile(context, path) {
  const message = `Corpus file unavailable: ${path}`;
  if (!context.recoveryRequested) return new FoundationError('STORAGE_UNAVAILABLE', message);
  const error = snapshotRecoveryError('STORAGE_UNAVAILABLE', message);
  error.legacySnapshotPresent = context.legacySnapshotPresent;
  return error;
}

async function corpusFile(context, entry) {
  const { cache, fallbackCache, base, fetcher, crypto, cacheWritable } = context;
  const url = new URL(entry.path, base);
  const key = new URL(url);
  key.searchParams.set('sha256', entry.sha256.slice(7));
  let response = await cache.match(key.href);
  if (!response && fallbackCache) response = await fallbackCache.match(key.href);
  const cached = Boolean(response);
  if (!response) {
    try {
      response = await fetcher(url.href, { cache: 'no-store' });
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      throw unavailableCorpusFile(context, entry.path);
    }
    if (!response.ok) throw unavailableCorpusFile(context, entry.path);
  }
  let bytes;
  try {
    bytes = await response.arrayBuffer();
  } catch (error) {
    if (cached || !context.recoveryRequested || !(error instanceof TypeError)) throw error;
    throw unavailableCorpusFile(context, entry.path);
  }
  if (bytes.byteLength !== entry.bytes || `sha256:${await sha256Bytes(bytes, crypto)}` !== entry.sha256) {
    throw new FoundationError('CORRUPT_RECORD', `Corpus checksum does not match: ${entry.path}`);
  }
  if (!cached && cacheWritable) {
    await cache.put(key.href, new Response(bytes, { headers: { 'Content-Type': 'application/json' } }));
  }
  return bytes;
}

function corpusRecords(bytes, path, manifest) {
  const document = parseJson(bytes, path);
  requireValid(isObject(document) && document.formatVersion === 1 && document.corpusId === manifest.corpusId
    && document.status === manifest.status && Array.isArray(document.records)
    && document.count === document.records.length, `Invalid corpus records: ${path}`);
  return document.records;
}

/**
 * manifestIntegrity is "network", "verified-cache", or "unverified-legacy".
 * Checksums detect corruption; they do not authenticate or approve the corpus.
 * legacySnapshotPresent only reports an old manifest's presence. Select it with
 * snapshotSource: "legacy-cache" to read it without modifying the old cache.
 * snapshotSource: "recover-network" explicitly saves a new snapshot without
 * replacing corrupted entries; recoveredFromCorruption stays visible afterward.
 * A recoverable manifest error has snapshotRecovery "recover-network" and
 * legacySnapshotPresent indicating only old-manifest presence. Its code is
 * "CORRUPT_RECORD", or "STORAGE_UNAVAILABLE" if explicit network recovery fails.
 */
export async function loadCorpusPreview(input) {
  requireValid(isObject(input) && isId(input.baseUrl) && typeof input.fetch === 'function'
    && input.caches && typeof input.caches.open === 'function'
    && [undefined, 'auto', 'legacy-cache', 'recover-network'].includes(input.snapshotSource),
  'Corpus preview dependencies are required');
  const base = new URL('content/', input.baseUrl);
  const manifestUrl = new URL('publication/manifest.json', base);
  const legacy = await findLegacySnapshot(input.caches, base, manifestUrl);
  let loaded;
  try {
    loaded = await loadManifest(input, base, manifestUrl, legacy);
  } catch (error) {
    if (error instanceof FoundationError && error.snapshotRecovery === 'recover-network') {
      error.legacySnapshotPresent = Boolean(legacy);
    }
    throw error;
  }
  const manifest = parseJson(loaded.bytes, 'manifest');
  const files = manifestFiles(manifest);
  const context = {
    cache: loaded.cache, fallbackCache: loaded.manifestIntegrity === 'unverified-legacy' ? undefined : legacy?.cache,
    base, fetcher: input.fetch, crypto: input.crypto, cacheWritable: loaded.manifestIntegrity !== 'unverified-legacy',
    recoveryRequested: loaded.recoveryRequested, legacySnapshotPresent: Boolean(legacy)
  };
  const documents = await Promise.all(Object.entries(paths).map(async ([name, filePaths]) => {
    const records = await Promise.all(filePaths.map(async path =>
      corpusRecords(await corpusFile(context, files.get(path)), path, manifest)));
    return [name, records.flat()];
  }));
  const digest = loaded.digest || await sha256Bytes(loaded.bytes, input.crypto);
  if (!loaded.offline) await saveManifest(loaded, manifestUrl, digest);
  return {
    ...Object.fromEntries(documents), manifest, digest, offline: loaded.offline,
    manifestIntegrity: loaded.manifestIntegrity, recoveredFromCorruption: loaded.recoveredFromCorruption,
    legacySnapshotPresent: Boolean(legacy),
    databaseName: `${PREVIEW_DATABASE_PREFIX}${digest}`
  };
}

function uniquePools(records, label) {
  const pools = new Map();
  for (const record of records) {
    requireValid(isObject(record) && isId(record.skillId) && !pools.has(record.skillId),
      `Invalid or duplicate ${label} pool`);
    pools.set(record.skillId, record);
  }
  return pools;
}

function validSet(set) {
  return isObject(set) && isId(set.setId) && isIdArray(set.contentIds)
    && new Set(set.contentIds).size === set.contentIds.length;
}

function sameReference(left, right) {
  return isRef(left) && isRef(right) && left.id === right.id && left.version === right.version;
}

export function corpusPracticeAudioPrompt(pools, session, selected) {
  if (!pools || !['model', 'guided'].includes(session?.mode)) return undefined;
  requireValid(typeof pools.practice === 'function' && isId(session.skillId)
    && isObject(selected) && isRef(selected.content) && isRef(selected.prompt),
  'A corpus practice selection is required');
  const entry = pools.practice(session.skillId, session.mode).find(candidate =>
    sameReference(candidate.content, selected.content) && sameReference(candidate.prompt, selected.prompt));
  if (!entry || !['text', 'image', 'audio'].includes(entry.stimulus)) {
    throw new FoundationError('CORRUPT_RECORD', 'Saved practice selection has no matching corpus stimulus');
  }
  return entry.stimulus === 'audio' ? structuredClone(entry.prompt) : undefined;
}

export function createCorpusPools(input) {
  requireValid(isObject(input) && Array.isArray(input.sets) && Array.isArray(input.reviewPools),
    'Corpus assessment and review pools are required');
  const assessments = uniquePools(input.sets, 'assessment');
  const reviews = uniquePools(input.reviewPools, 'review');
  for (const pool of assessments.values()) {
    requireValid(['teachingSet', 'practiceSet'].every(name => Array.isArray(pool[name])
      && pool[name].every(item => isObject(item) && isRef(item.content) && isRef(item.prompt))
      && new Set(pool[name].map(item => item.content.id)).size === pool[name].length)
      && Array.isArray(pool.assessmentSets) && pool.assessmentSets.length > 0
      && pool.assessmentSets.every(validSet)
      && isObject(pool.alternates) && isIdArray(pool.alternates.check)
      && new Set(pool.assessmentSets.map(set => set.setId)).size === pool.assessmentSets.length,
    `Invalid assessment pool for ${pool.skillId}`);
  }
  for (const pool of reviews.values()) {
    requireValid(Array.isArray(pool.sets) && pool.sets.every(validSet)
      && new Set(pool.sets.map(set => set.setId)).size === pool.sets.length
      && isIdArray(pool.alternateContentIds)
      && Array.isArray(pool.cycles) && pool.cycles.length === 5
      && pool.cycles.every((cycle, index) => isObject(cycle) && cycle.intervalIndex === index
        && (cycle.setId === null || pool.sets.some(set => set.setId === cycle.setId)))
      && new Set(pool.cycles.map(cycle => cycle.setId).filter(Boolean)).size
        === pool.cycles.filter(cycle => cycle.setId !== null).length,
    `Invalid review pool for ${pool.skillId}`);
  }
  requireValid(assessments.size === reviews.size, 'Assessment and review pool skills differ');
  for (const pool of assessments.values()) {
    const review = reviews.get(pool.skillId);
    requireValid(review && review.skillVersion === pool.skillVersion, 'Assessment and review pool revisions differ');
    const ids = [
      ...pool.teachingSet.map(item => item.content.id), ...pool.practiceSet.map(item => item.content.id),
      ...pool.assessmentSets.flatMap(set => set.contentIds), ...pool.alternates.check,
      ...review.sets.flatMap(set => set.contentIds), ...review.alternateContentIds
    ];
    requireValid(new Set(ids).size === ids.length, `Learning and assessment pools overlap for ${pool.skillId}`);
  }
  return Object.freeze({
    practice(skillId, mode) {
      const pool = assessments.get(skillId);
      requireValid(pool && ['model', 'guided'].includes(mode), 'Practice pool is unavailable');
      return structuredClone(mode === 'model' ? pool.teachingSet : pool.practiceSet);
    },
    assessment(skillId) {
      const pool = assessments.get(skillId);
      requireValid(pool, 'Assessment pool is unavailable');
      return structuredClone(pool.assessmentSets.map(set => ({ ...set, alternateContentIds: pool.alternates.check })));
    },
    review(skillId, intervalIndex) {
      const pool = reviews.get(skillId);
      requireValid(pool && Number.isInteger(intervalIndex) && intervalIndex >= 0 && intervalIndex < pool.cycles.length,
        'Review pool or interval is unavailable');
      const cycle = pool.cycles[intervalIndex];
      if (cycle.setId === null) {
        throw new FoundationError('INSUFFICIENT_CONTENT', `Corpus review set is missing for interval ${intervalIndex + 1}`);
      }
      const set = pool.sets.find(item => item.setId === cycle.setId);
      return structuredClone({ ...set, alternateContentIds: pool.alternateContentIds });
    }
  });
}
