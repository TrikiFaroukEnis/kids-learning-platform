import { sha256Bytes } from './core/json.js';
import { FoundationError } from './core/result.js';
import { isCount, isId, isIdArray, isInstant, isObject } from './core/validation.js';

const manifestPath = 'publication/manifest.json';
const statusPath = 'publication/status.json';
const poolsPath = 'reviews/review-pools.json';
const matrixPath = 'coverage/matrix.json';
const reportPath = 'coverage/report.json';
const coverageManifestPath = 'coverage/manifest.json';
const legacyPaths = [statusPath, poolsPath];
const requiredPaths = [...legacyPaths, matrixPath, reportPath, coverageManifestPath];
const matrixKinds = ['letter', 'syllable', 'word', 'phrase', 'sentence', 'story', 'question', 'print-example'];
const dashboardCachePrefix = 'arabic-reading-v2-dashboard-corpus-';
const manifestChecksumHeader = 'x-dashboard-manifest-sha256';
const snapshotVersionHeader = 'x-dashboard-snapshot-version';
const snapshotIntegrityHeader = 'x-dashboard-snapshot-sha256';
const currentSnapshotVersion = '2';
const requestOptions = { cache: 'no-store', mode: 'same-origin' };

function assertCorpus(condition, message) {
  if (!condition) throw new FoundationError('CORRUPT_RECORD', message);
}

function manifestFiles(manifest, paths = requiredPaths) {
  assertCorpus(isObject(manifest) && manifest.formatVersion === 1 && manifest.type === 'release-candidate-manifest'
    && isId(manifest.corpusId) && isId(manifest.status) && isInstant(manifest.generatedAt)
    && typeof manifest.publicationReady === 'boolean', 'Invalid corpus manifest');
  assertCorpus(isObject(manifest.counts) && Object.keys(manifest.counts).length > 0
    && Object.entries(manifest.counts).every(([kind, count]) => isId(kind) && isCount(count)),
  'Invalid manifest inventory counts');
  assertCorpus(Array.isArray(manifest.files), 'Invalid manifest file inventory');
  const files = new Map();
  for (const entry of manifest.files) {
    assertCorpus(isObject(entry) && isId(entry.path) && !files.has(entry.path)
      && isCount(entry.bytes) && /^sha256:[a-f0-9]{64}$/u.test(entry.sha256),
    'Invalid or duplicate manifest file entry');
    files.set(entry.path, entry);
  }
  for (const path of paths) assertCorpus(files.has(path), `Missing manifest entry: ${path}`);
  return files;
}

function sameCorpus(document, manifest, type) {
  return isObject(document) && document.formatVersion === 1 && document.type === type
    && document.corpusId === manifest.corpusId && document.status === manifest.status
    && document.generatedAt === manifest.generatedAt;
}

function validatePublication(status, manifest) {
  assertCorpus(sameCorpus(status, manifest, 'publication-status')
    && typeof status.reviewReady === 'boolean' && status.publicationReady === manifest.publicationReady
    && isId(status.explanation) && isObject(status.metrics) && isObject(status.structural),
  'Invalid publication status or corpus mismatch');
  assertCorpus(Array.isArray(status.gates) && status.gates.length > 0
    && isIdArray(status.errors) && isIdArray(status.warnings), 'Invalid publication status details');
  const ids = new Set();
  for (const gate of status.gates) {
    assertCorpus(isObject(gate) && isId(gate.gateId) && !ids.has(gate.gateId)
      && isId(gate.title) && isId(gate.metric) && Number.isFinite(gate.actual)
      && Number.isFinite(gate.required) && (gate.draftStructuralActual === null || Number.isFinite(gate.draftStructuralActual))
      && typeof gate.passed === 'boolean' && gate.actual === status.metrics[gate.metric],
    'Invalid publication gate');
    ids.add(gate.gateId);
  }
  assertCorpus(status.publicationReady === status.gates.every(gate => gate.passed),
    'Publication readiness conflicts with the recorded gates');
}

function reviewSets(pool) {
  assertCorpus(Array.isArray(pool.sets), `Invalid review sets for ${pool.skillId}`);
  const sets = new Map();
  for (const set of pool.sets) {
    assertCorpus(isObject(set) && isId(set.setId) && !sets.has(set.setId)
      && isIdArray(set.contentIds) && new Set(set.contentIds).size === set.contentIds.length,
    `Invalid review set for ${pool.skillId}`);
    sets.set(set.setId, set);
  }
  return sets;
}

function reviewCycles(pool, intervals) {
  assertCorpus(Array.isArray(pool.cycles) && pool.cycles.length === intervals.length,
    `Invalid review cycles for ${pool.skillId}`);
  const sets = reviewSets(pool);
  const cycles = Array(intervals.length);
  for (const cycle of pool.cycles) {
    assertCorpus(isObject(cycle) && Number.isInteger(cycle.intervalIndex) && cycle.intervalIndex >= 0
      && cycle.intervalIndex < intervals.length && cycles[cycle.intervalIndex] === undefined
      && cycle.intervalDays === intervals[cycle.intervalIndex] && (cycle.setId === null || isId(cycle.setId)),
    `Invalid review cycles for ${pool.skillId}`);
    const set = cycle.setId === null ? undefined : sets.get(cycle.setId);
    assertCorpus(cycle.setId === null || set, `Unknown review set for ${pool.skillId}: ${cycle.setId}`);
    const itemCount = set ? set.contentIds.length : 0;
    cycles[cycle.intervalIndex] = {
      days: cycle.intervalDays, setId: cycle.setId, itemCount, requiredCount: pool.itemCount,
      state: !set ? 'missing' : itemCount < pool.itemCount ? 'incomplete' : 'assigned'
    };
  }
  return cycles;
}

function summarizeReviews(document, manifest) {
  assertCorpus(sameCorpus(document, manifest, 'review-pools') && Array.isArray(document.intervalsDays)
    && document.intervalsDays.length > 0
    && document.intervalsDays.every(days => Number.isSafeInteger(days) && days > 0)
    && new Set(document.intervalsDays).size === document.intervalsDays.length
    && Array.isArray(document.records) && document.records.length > 0 && document.count === document.records.length,
  'Invalid review-pools document or corpus mismatch');
  const seen = new Set();
  const skills = document.records.map(pool => {
    assertCorpus(isObject(pool) && isId(pool.skillId) && !seen.has(pool.skillId)
      && Number.isSafeInteger(pool.itemCount) && pool.itemCount > 0 && isId(pool.status),
    'Invalid or duplicate skill review pool');
    seen.add(pool.skillId);
    const cycles = reviewCycles(pool, document.intervalsDays);
    return {
      skillId: pool.skillId, status: pool.status, cycles,
      missingDays: cycles.filter(cycle => cycle.state === 'missing').map(cycle => cycle.days)
    };
  });
  skills.sort((a, b) => b.missingDays.length - a.missingDays.length || a.skillId.localeCompare(b.skillId, 'en'));
  const intervals = document.intervalsDays.map((days, index) => {
    const cycles = skills.map(skill => skill.cycles[index]);
    return {
      days, assigned: cycles.filter(cycle => cycle.state !== 'missing').length,
      missing: cycles.filter(cycle => cycle.state === 'missing').length,
      incomplete: cycles.filter(cycle => cycle.state === 'incomplete').length
    };
  });
  return {
    poolCount: skills.length, skills, intervals,
    missingSetCount: intervals.reduce((total, interval) => total + interval.missing, 0),
    incompleteSetCount: intervals.reduce((total, interval) => total + interval.incomplete, 0),
    affectedSkillCount: skills.filter(skill => skill.missingDays.length > 0).length
  };
}

function uniqueIds(values) {
  return isIdArray(values) && new Set(values).size === values.length;
}

function sameIds(actual, expected) {
  if (!uniqueIds(actual) || actual.length !== expected.length) return false;
  const ids = new Set(actual);
  return expected.every(id => ids.has(id));
}

function coverageDefinitions(document, manifest) {
  assertCorpus(sameCorpus(document, manifest, 'coverage-manifest') && document.manifestVersion === 1
    && Number.isSafeInteger(document.curriculumVersion) && document.curriculumVersion > 0
    && Array.isArray(document.cells) && document.cells.length > 0,
  'Invalid coverage/manifest.json or corpus mismatch');
  const definitions = new Map();
  const textFields = ['cellId', 'family', 'skillId', 'contentType', 'construct', 'pattern', 'feature',
    'context', 'intendedUse', 'mediaRequirement', 'reviewRequirement'];
  for (const cell of document.cells) {
    assertCorpus(isObject(cell) && textFields.every(field => isId(cell[field])) && !definitions.has(cell.cellId)
      && (cell.level === 'not-applicable' || isCount(cell.level))
      && isCount(cell.requiredCount) && isCount(cell.requiredDistinctSets)
      && uniqueIds(cell.prerequisiteSkillIds) && ['BLOCKER', 'WARNING'].includes(cell.severityIfMissing),
    `Invalid coverage/manifest.json cell: ${cell?.cellId || 'unknown'}`);
    definitions.set(cell.cellId, cell);
  }
  return definitions;
}

function matrixLevels(matrix) {
  assertCorpus(Array.isArray(matrix.levels) && matrix.levels.length > 0,
    'Invalid coverage/matrix.json levels');
  const levels = new Map();
  for (const level of matrix.levels) {
    assertCorpus(isObject(level) && isCount(level.level) && !levels.has(level.level)
      && isCount(level.skillCount) && uniqueIds(level.constructs) && isObject(level.distinctItemsByKind)
      && matrixKinds.every(kind => isCount(level.distinctItemsByKind[kind]))
      && Object.entries(level.distinctItemsByKind).every(([kind, count]) => isId(kind) && isCount(count)),
    `Invalid coverage/matrix.json level: ${level?.level ?? 'unknown'}`);
    levels.set(level.level, level);
  }
  return levels;
}

function matrixSkills(matrix, levels) {
  assertCorpus(Array.isArray(matrix.skills) && matrix.skills.length > 0, 'Invalid coverage/matrix.json skills');
  const skills = new Map();
  for (const skill of matrix.skills) {
    assertCorpus(isObject(skill) && isId(skill.skillId) && !skills.has(skill.skillId)
      && levels.has(skill.level) && isId(skill.construct)
      && isCount(skill.eligibleDraftCount) && isCount(skill.teaching) && isCount(skill.practice)
      && Array.isArray(skill.assessmentSets) && skill.assessmentSets.every(isCount)
      && Array.isArray(skill.reviewSets) && skill.reviewSets.every(isCount)
      && isCount(skill.alternates) && uniqueIds(skill.shortfalls),
    `Invalid coverage/matrix.json skill: ${skill?.skillId || 'unknown'}`);
    skills.set(skill.skillId, skill);
  }
  for (const level of levels.values()) {
    const levelSkills = [...skills.values()].filter(skill => skill.level === level.level);
    const constructs = [...new Set(levelSkills.map(skill => skill.construct))];
    assertCorpus(level.skillCount === levelSkills.length && sameIds(level.constructs, constructs),
      `Inconsistent coverage/matrix.json level: ${level.level}`);
  }
  return skills;
}

function validateCoverageMatrix(matrix, manifest, definitions) {
  assertCorpus(sameCorpus(matrix, manifest, 'coverage-matrix'),
    'Invalid coverage/matrix.json or corpus mismatch');
  const skills = matrixSkills(matrix, matrixLevels(matrix));
  const expectedSkills = [...new Set([...definitions.values()]
    .map(definition => definition.skillId).filter(skillId => skillId !== 'not-applicable'))];
  assertCorpus(sameIds([...skills.keys()], expectedSkills),
    'coverage/matrix.json skill inventory does not match coverage requirements');
  for (const definition of definitions.values()) {
    if (definition.skillId === 'not-applicable') continue;
    const skill = skills.get(definition.skillId);
    assertCorpus(skill && skill.level === definition.level && skill.construct === definition.construct,
      `coverage/matrix.json does not match coverage requirement: ${definition.cellId}`);
  }
}

function coverageStatus(count, requiredCount, sets, requiredSets) {
  if (count >= requiredCount && sets >= requiredSets) return 'complete';
  return count === 0 ? 'missing' : 'partial';
}

function reportCells(report, definitions) {
  assertCorpus(Array.isArray(report.cells) && report.cells.length === definitions.size,
    'Invalid coverage/report.json cells');
  const cells = new Map();
  for (const cell of report.cells) {
    const definition = definitions.get(cell?.cellId);
    assertCorpus(isObject(cell) && definition && !cells.has(cell.cellId)
      && cell.family === definition.family && cell.severityIfMissing === definition.severityIfMissing
      && cell.requiredCount === definition.requiredCount
      && cell.requiredDistinctSets === definition.requiredDistinctSets
      && isCount(cell.draftCount) && isCount(cell.eligibleCount) && cell.eligibleCount <= cell.draftCount
      && isCount(cell.draftDistinctSets) && isCount(cell.availableDistinctSets)
      && cell.availableDistinctSets <= cell.draftDistinctSets && uniqueIds(cell.blockers)
      && cell.draftStatus === coverageStatus(cell.draftCount, cell.requiredCount,
        cell.draftDistinctSets, cell.requiredDistinctSets)
      && cell.status === coverageStatus(cell.eligibleCount, cell.requiredCount,
        cell.availableDistinctSets, cell.requiredDistinctSets),
    `Invalid coverage/report.json cell or requirement mismatch: ${cell?.cellId || 'unknown'}`);
    cells.set(cell.cellId, cell);
  }
  return cells;
}

function validCoveragePercent(percent, complete, applicable) {
  const expected = applicable === 0 ? 'not-applicable' : Math.round((complete / applicable) * 10000) / 100;
  return percent === expected;
}

function validateCoverageTotal(total, cells, statusField, label) {
  const complete = cells.filter(cell => cell[statusField] === 'complete').length;
  assertCorpus(isObject(total) && total.applicableCells === cells.length && total.completeCells === complete
    && validCoveragePercent(total.coveragePercent, complete, cells.length),
  `Invalid coverage/report.json ${label}`);
}

function validateCoverageFamilies(byFamily, applicable) {
  assertCorpus(isObject(byFamily), 'Invalid coverage/report.json families');
  const names = [...new Set(applicable.map(cell => cell.family))];
  assertCorpus(sameIds(Object.keys(byFamily), names), 'Invalid coverage/report.json family inventory');
  for (const name of names) {
    const family = byFamily[name];
    const cells = applicable.filter(cell => cell.family === name);
    const draftComplete = cells.filter(cell => cell.draftStatus === 'complete').length;
    const eligibleComplete = cells.filter(cell => cell.status === 'complete').length;
    const missingDraft = cells.filter(cell => cell.draftStatus !== 'complete').map(cell => cell.cellId);
    assertCorpus(isObject(family) && family.applicableCells === cells.length
      && family.draftCompleteCells === draftComplete && family.completeCells === eligibleComplete
      && sameIds(family.missingDraft, missingDraft)
      && validCoveragePercent(family.draftCoveragePercent, draftComplete, cells.length)
      && validCoveragePercent(family.coveragePercent, eligibleComplete, cells.length),
    `Invalid coverage/report.json family: ${name}`);
  }
}

function validateCoverageWarnings(warnings, applicable, cells) {
  const expected = applicable.filter(cell => cell.severityIfMissing === 'WARNING' && cell.draftStatus !== 'complete');
  assertCorpus(isObject(warnings) && Array.isArray(warnings.cells) && warnings.count === expected.length
    && warnings.cells.every(isObject) && sameIds(warnings.cells.map(cell => cell.cellId), expected.map(cell => cell.cellId)),
  'Invalid coverage/report.json warnings');
  const fields = ['draftCount', 'requiredCount', 'draftDistinctSets', 'requiredDistinctSets'];
  for (const warning of warnings.cells) {
    const cell = cells.get(warning.cellId);
    assertCorpus(fields.every(field => warning[field] === cell[field]),
      `Invalid coverage/report.json warning: ${warning.cellId}`);
  }
}

function validateCoverageBlockers(blockers, applicable, cells) {
  const draft = applicable.filter(cell => cell.severityIfMissing === 'BLOCKER' && cell.draftStatus !== 'complete');
  const pending = applicable.filter(cell => cell.blockers.includes('pending-human-review'));
  const media = applicable.filter(cell => cell.blockers.some(reason => reason.endsWith('-missing')));
  assertCorpus(isObject(blockers) && sameIds(blockers.draftInventory, draft.map(cell => cell.cellId))
    && blockers.pendingHumanReviewCells === pending.length && Array.isArray(blockers.mediaCells)
    && blockers.mediaCells.every(isObject)
    && sameIds(blockers.mediaCells.map(cell => cell.cellId), media.map(cell => cell.cellId)),
  'Invalid coverage/report.json blockers');
  for (const entry of blockers.mediaCells) {
    const reasons = cells.get(entry.cellId).blockers.filter(reason => reason.endsWith('-missing'));
    assertCorpus(sameIds(entry.reasons, reasons), `Invalid coverage/report.json media reasons: ${entry.cellId}`);
  }
}

function validateCoverageReport(report, manifest, coverageManifest, definitions) {
  assertCorpus(sameCorpus(report, manifest, 'coverage-report')
    && report.manifestVersion === coverageManifest.manifestVersion
    && report.curriculumVersion === coverageManifest.curriculumVersion && isObject(report.coverage),
  'Invalid coverage/report.json or corpus mismatch');
  const cells = reportCells(report, definitions);
  const applicable = [...cells.values()].filter(cell => cell.requiredCount > 0);
  validateCoverageTotal(report.coverage.draftInventory,
    applicable.filter(cell => cell.severityIfMissing === 'BLOCKER'), 'draftStatus', 'draft inventory');
  validateCoverageTotal(report.coverage.approvedEligible, applicable, 'status', 'approved eligible');
  validateCoverageFamilies(report.coverage.byFamily, applicable);
  validateCoverageWarnings(report.warnings, applicable, cells);
  validateCoverageBlockers(report.blockers, applicable, cells);
}

function summarizeCoverage(manifest, coverageManifest, matrix, report) {
  const definitions = coverageDefinitions(coverageManifest, manifest);
  validateCoverageMatrix(matrix, manifest, definitions);
  validateCoverageReport(report, manifest, coverageManifest, definitions);
  return {
    draftInventory: { ...report.coverage.draftInventory },
    approvedEligible: { ...report.coverage.approvedEligible },
    families: Object.entries(report.coverage.byFamily).map(([family, values]) => ({
      family, ...values, missingDraft: [...values.missingDraft]
    })),
    warnings: { count: report.warnings.count, cells: report.warnings.cells.map(cell => ({ ...cell })) },
    blockers: {
      draftInventory: [...report.blockers.draftInventory],
      pendingHumanReviewCells: report.blockers.pendingHumanReviewCells,
      mediaCells: report.blockers.mediaCells.map(cell => ({ ...cell, reasons: [...cell.reasons] }))
    },
    cells: report.cells.map(cell => ({
      ...cell, blockers: [...cell.blockers],
      requirement: { ...definitions.get(cell.cellId),
        prerequisiteSkillIds: [...definitions.get(cell.cellId).prerequisiteSkillIds] }
    })),
    matrix: {
      levels: matrix.levels.map(level => ({
        ...level, constructs: [...level.constructs], distinctItemsByKind: { ...level.distinctItemsByKind }
      })),
      skills: matrix.skills.map(skill => ({
        ...skill, assessmentSets: [...skill.assessmentSets], reviewSets: [...skill.reviewSets],
        shortfalls: [...skill.shortfalls]
      }))
    }
  };
}

function summarizeBaseCorpus(manifest, status, reviewPools, paths) {
  manifestFiles(manifest, paths);
  validatePublication(status, manifest);
  const counts = Object.entries(manifest.counts).map(([kind, count]) => ({ kind, count }));
  const itemCount = counts.reduce((total, entry) => total + entry.count, 0);
  const totalBytes = manifest.files.reduce((total, entry) => total + entry.bytes, 0);
  assertCorpus(Number.isSafeInteger(itemCount) && Number.isSafeInteger(totalBytes), 'Invalid manifest totals');
  return {
    source: { corpusId: manifest.corpusId, status: manifest.status, generatedAt: manifest.generatedAt },
    inventory: {
      counts, itemCount, totalBytes, fileCount: manifest.files.length,
      files: manifest.files.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 }))
    },
    publication: {
      publicationReady: status.publicationReady, reviewReady: status.reviewReady,
      explanation: status.explanation, gates: status.gates.map(gate => ({ ...gate })),
      errors: [...status.errors], warnings: [...status.warnings]
    },
    reviews: summarizeReviews(reviewPools, manifest)
  };
}

export function summarizeCorpus(manifest, status, reviewPools, coverageManifest, matrix, report) {
  return {
    ...summarizeBaseCorpus(manifest, status, reviewPools, requiredPaths),
    coverage: summarizeCoverage(manifest, coverageManifest, matrix, report)
  };
}

function parseJson(bytes, path) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new FoundationError('CORRUPT_RECORD', `Invalid corpus JSON: ${path}`);
  }
}

async function openDashboardCache(storage, base) {
  if (!storage || typeof storage.open !== 'function') {
    throw new FoundationError('STORAGE_UNAVAILABLE', 'Dashboard CacheStorage is unavailable');
  }
  try {
    return await storage.open(`${dashboardCachePrefix}${encodeURIComponent(base.pathname)}`);
  } catch (error) {
    throw new FoundationError('STORAGE_UNAVAILABLE', `Cannot open dashboard cache: ${error?.message || 'storage error'}`);
  }
}

async function matchCached(cache, key, label) {
  try {
    return await cache.match(key);
  } catch (error) {
    throw new FoundationError('STORAGE_UNAVAILABLE', `Cannot read cached ${label}: ${error?.message || 'storage error'}`);
  }
}

async function responseBytes(response, label) {
  try {
    return await response.arrayBuffer();
  } catch (error) {
    throw new FoundationError('STORAGE_UNAVAILABLE', `Cannot read ${label}: ${error?.message || 'read error'}`);
  }
}

async function snapshotIntegrity(manifestDigest, crypto) {
  const metadata = new TextEncoder().encode(`dashboard-snapshot:${currentSnapshotVersion}:${manifestDigest}`);
  return `sha256:${await sha256Bytes(metadata, crypto)}`;
}

async function isLegacySnapshot(response, manifestDigest, crypto) {
  const version = response.headers?.get(snapshotVersionHeader) ?? null;
  const integrity = response.headers?.get(snapshotIntegrityHeader) ?? null;
  if (version === null && integrity === null) return true;
  assertCorpus(version === currentSnapshotVersion && /^sha256:[a-f0-9]{64}$/u.test(integrity || ''),
    'Cached dashboard snapshot version metadata is missing or invalid');
  assertCorpus(integrity === await snapshotIntegrity(manifestDigest, crypto),
    'Cached dashboard snapshot metadata checksum mismatch');
  return false;
}

async function readCachedManifest(cache, url, crypto, unavailable) {
  const response = await matchCached(cache, url.href, manifestPath);
  if (!response) {
    if (unavailable) {
      throw new FoundationError('STORAGE_UNAVAILABLE', `Cannot load ${manifestPath}: ${unavailable}; no cached dashboard snapshot`);
    }
    return undefined;
  }
  const expected = response.headers?.get(manifestChecksumHeader);
  assertCorpus(response.ok && /^sha256:[a-f0-9]{64}$/u.test(expected || ''), 'Cached manifest checksum is missing or invalid');
  const bytes = await responseBytes(response, `cached ${manifestPath}`);
  const digest = `sha256:${await sha256Bytes(bytes, crypto)}`;
  assertCorpus(digest === expected, 'Cached manifest checksum mismatch');
  const legacySnapshot = await isLegacySnapshot(response, digest, crypto);
  manifestFiles(parseJson(bytes, `cached ${manifestPath}`), legacyPaths);
  return { bytes, legacySnapshot };
}

async function loadManifest(cache, base, fetcher, crypto) {
  const url = new URL(manifestPath, base);
  let response;
  let unavailable;
  try {
    response = await fetcher(url.href, requestOptions);
    if (!response?.ok) unavailable = `HTTP ${response?.status ?? 'unknown'}`;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    unavailable = error.message || 'network request failed';
  }
  if (unavailable) {
    const snapshot = await readCachedManifest(cache, url, crypto, unavailable);
    return { ...snapshot, offline: true };
  }
  const bytes = await responseBytes(response, manifestPath);
  await readCachedManifest(cache, url, crypto);
  return { bytes, offline: false, legacySnapshot: false };
}

async function fetchBytes(base, path, fetcher) {
  let response;
  try {
    response = await fetcher(new URL(path, base).href, requestOptions);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new FoundationError('STORAGE_UNAVAILABLE', `Cannot load ${path}: ${error?.message || 'network error'}`);
  }
  if (!response?.ok) {
    throw new FoundationError('STORAGE_UNAVAILABLE', `Cannot load ${path}: HTTP ${response?.status ?? 'unknown'}`);
  }
  return responseBytes(response, path);
}

function assetCacheKey(base, entry) {
  const url = new URL(entry.path, base);
  url.searchParams.set('sha256', entry.sha256.slice(7));
  return url.href;
}

async function verifyAsset(bytes, entry, crypto, source) {
  assertCorpus(bytes.byteLength === entry.bytes, `${source} corpus byte length mismatch: ${entry.path}`);
  assertCorpus(`sha256:${await sha256Bytes(bytes, crypto)}` === entry.sha256,
    `${source} corpus checksum mismatch: ${entry.path}`);
}

async function cachedAsset(cache, base, entry, crypto, required) {
  const key = assetCacheKey(base, entry);
  const response = await matchCached(cache, key, entry.path);
  if (!response) {
    if (required) throw new FoundationError('STORAGE_UNAVAILABLE', `Cached corpus file ${entry.path} is missing`);
    return undefined;
  }
  assertCorpus(response.ok, `Invalid cached corpus response: ${entry.path}`);
  const bytes = await responseBytes(response, `cached ${entry.path}`);
  await verifyAsset(bytes, entry, crypto, 'Cached');
  return { key, bytes, document: parseJson(bytes, entry.path) };
}

async function networkAsset(cache, base, entry, fetcher, crypto) {
  await cachedAsset(cache, base, entry, crypto, false);
  const bytes = await fetchBytes(base, entry.path, fetcher);
  await verifyAsset(bytes, entry, crypto, 'Network');
  return { key: assetCacheKey(base, entry), bytes, document: parseJson(bytes, entry.path) };
}

async function saveSnapshot(cache, manifestUrl, bytes, digest, assets, crypto) {
  const integrity = await snapshotIntegrity(digest, crypto);
  try {
    for (const asset of assets) {
      await cache.put(asset.key, new Response(asset.bytes, { headers: { 'Content-Type': 'application/json' } }));
    }
    await cache.put(manifestUrl, new Response(bytes, {
      headers: {
        'Content-Type': 'application/json', [manifestChecksumHeader]: digest,
        [snapshotVersionHeader]: currentSnapshotVersion, [snapshotIntegrityHeader]: integrity
      }
    }));
  } catch (error) {
    throw new FoundationError('STORAGE_UNAVAILABLE', `Cannot save dashboard snapshot: ${error?.message || 'storage error'}`);
  }
}

export async function loadCorpusDashboard({
  pageUrl, fetch: fetcher = globalThis.fetch, crypto = globalThis.crypto, caches = globalThis.caches
} = {}) {
  if (!isId(pageUrl) || typeof fetcher !== 'function') {
    throw new FoundationError('INVALID_INPUT', 'Dashboard page URL and fetch are required');
  }
  let base;
  try {
    base = new URL('./content/', pageUrl);
  } catch {
    throw new FoundationError('INVALID_INPUT', 'Invalid dashboard page URL');
  }
  const cache = await openDashboardCache(caches, base);
  const { bytes, offline, legacySnapshot } = await loadManifest(cache, base, fetcher, crypto);
  const manifest = parseJson(bytes, manifestPath);
  const paths = legacySnapshot ? legacyPaths : requiredPaths;
  const files = manifestFiles(manifest, paths);
  const manifestDigest = `sha256:${await sha256Bytes(bytes, crypto)}`;
  const assets = await Promise.all(paths.map(path => offline
    ? cachedAsset(cache, base, files.get(path), crypto, true)
    : networkAsset(cache, base, files.get(path), fetcher, crypto)));
  const documents = new Map(paths.map((path, index) => [path, assets[index].document]));
  const summary = legacySnapshot
    ? summarizeBaseCorpus(manifest, documents.get(statusPath), documents.get(poolsPath), legacyPaths)
    : summarizeCorpus(manifest, documents.get(statusPath), documents.get(poolsPath),
      documents.get(coverageManifestPath), documents.get(matrixPath), documents.get(reportPath));
  if (!offline) await saveSnapshot(cache, new URL(manifestPath, base).href, bytes, manifestDigest, assets, crypto);
  return { ...summary, manifestDigest, offline, legacySnapshot };
}

function setText(document, id, text) {
  document.getElementById(id).textContent = text;
}

function renderRows(document, id, rows) {
  const elements = rows.map(values => {
    const row = document.createElement('tr');
    values.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? 'th' : 'td');
      if (index === 0) cell.setAttribute('scope', 'row');
      cell.textContent = String(value);
      row.append(cell);
    });
    return row;
  });
  document.getElementById(id).replaceChildren(...elements);
}

function renderList(document, id, values) {
  const elements = (values.length ? values : ['None recorded.']).map(value => {
    const item = document.createElement('li');
    item.textContent = value;
    return item;
  });
  document.getElementById(id).replaceChildren(...elements);
}

function formatNumber(value) {
  return new Intl.NumberFormat('en').format(value);
}

function renderInventory(document, data) {
  const { inventory, source } = data;
  setText(document, 'corpus-id', source.corpusId);
  setText(document, 'corpus-status', source.status);
  setText(document, 'corpus-date', source.generatedAt);
  setText(document, 'inventory-summary', `${formatNumber(inventory.itemCount)} content items; `
    + `${formatNumber(inventory.fileCount)} manifest-listed files, ${formatNumber(inventory.totalBytes)} bytes.`);
  renderRows(document, 'inventory-rows', inventory.counts.map(({ kind, count }) => [kind, formatNumber(count)]));
  renderRows(document, 'file-rows', inventory.files.map(file => [file.path, formatNumber(file.bytes), file.sha256]));
  setText(document, 'manifest-digest', data.manifestDigest);
}

function metricValue(gate, value) {
  if (value === null) return 'Not applicable';
  return gate.metric === 'blockerCount' ? String(value) : `${value}%`;
}

function renderPublication(document, publication) {
  setText(document, 'publication-ready', publication.publicationReady ? 'Yes (recorded)' : 'No (recorded)');
  setText(document, 'review-ready', publication.reviewReady ? 'Yes — structural checks only' : 'No — structural checks only');
  setText(document, 'publication-explanation', publication.explanation);
  renderRows(document, 'gate-rows', publication.gates.map(gate => [
    gate.gateId, gate.title, metricValue(gate, gate.actual), metricValue(gate, gate.required),
    metricValue(gate, gate.draftStructuralActual), gate.passed ? 'Passed' : 'Not passed'
  ]));
  setText(document, 'error-count', formatNumber(publication.errors.length));
  setText(document, 'warning-count', formatNumber(publication.warnings.length));
  renderList(document, 'error-list', publication.errors);
  renderList(document, 'warning-list', publication.warnings);
}

function coveragePercent(value) {
  return value === 'not-applicable' ? 'Not applicable' : `${value}%`;
}

function renderCoverageTotals(document, coverage) {
  const draft = coverage.draftInventory;
  const eligible = coverage.approvedEligible;
  setText(document, 'coverage-draft-summary', `${formatNumber(draft.completeCells)} / `
    + `${formatNumber(draft.applicableCells)} complete (${coveragePercent(draft.coveragePercent)}).`);
  setText(document, 'coverage-eligible-summary', `${formatNumber(eligible.completeCells)} / `
    + `${formatNumber(eligible.applicableCells)} complete (${coveragePercent(eligible.coveragePercent)}).`);
  setText(document, 'coverage-issue-summary', `${formatNumber(coverage.warnings.count)} warning cells with `
    + `incomplete draft; ${formatNumber(coverage.blockers.draftInventory.length)} draft blocker cells; `
    + `${formatNumber(coverage.blockers.pendingHumanReviewCells)} cells flagged pending-human-review; `
    + `${formatNumber(coverage.blockers.mediaCells.length)} cells with recorded media reasons.`);
}

function coverageRequirements(requirement) {
  const fields = ['level', 'construct', 'contentType', 'pattern', 'feature', 'context', 'intendedUse',
    'mediaRequirement', 'reviewRequirement'];
  return [...fields.map(field => `${field}: ${requirement[field]}`),
    `prerequisiteSkillIds: ${requirement.prerequisiteSkillIds.join(', ') || 'None recorded'}`].join('; ');
}

function coverageReasons(cell) {
  return cell.blockers.join(', ') || 'None recorded';
}

function countAgainstRequired(count, required) {
  return `${formatNumber(count)}/${formatNumber(required)}`;
}

function renderCoverageCells(document, cells) {
  renderRows(document, 'coverage-draft-gap-rows', cells.filter(cell => cell.draftStatus !== 'complete').map(cell => [
    cell.family, cell.cellId, cell.requirement.skillId, cell.severityIfMissing, cell.draftStatus,
    countAgainstRequired(cell.draftCount, cell.requiredCount),
    countAgainstRequired(cell.draftDistinctSets, cell.requiredDistinctSets),
    coverageRequirements(cell.requirement), coverageReasons(cell)
  ]));
  renderRows(document, 'coverage-cell-rows', cells.map(cell => [
    cell.family, cell.cellId, cell.requirement.skillId, cell.severityIfMissing, cell.draftStatus,
    countAgainstRequired(cell.draftCount, cell.requiredCount),
    countAgainstRequired(cell.draftDistinctSets, cell.requiredDistinctSets), cell.status,
    countAgainstRequired(cell.eligibleCount, cell.requiredCount),
    countAgainstRequired(cell.availableDistinctSets, cell.requiredDistinctSets),
    cell.requirement.mediaRequirement, cell.requirement.reviewRequirement, coverageReasons(cell)
  ]));
}

function renderCoverageMatrix(document, matrix) {
  renderRows(document, 'coverage-level-rows', matrix.levels.map(level => [
    formatNumber(level.level), formatNumber(level.skillCount), level.constructs.join(', ') || 'None recorded',
    Object.entries(level.distinctItemsByKind).map(([kind, count]) => `${kind}: ${formatNumber(count)}`).join('; ')
  ]));
  renderRows(document, 'coverage-skill-rows', matrix.skills.map(skill => [
    skill.skillId, formatNumber(skill.level), skill.construct, formatNumber(skill.eligibleDraftCount),
    formatNumber(skill.teaching), formatNumber(skill.practice),
    `[${skill.assessmentSets.map(formatNumber).join(', ')}]`, `[${skill.reviewSets.map(formatNumber).join(', ')}]`,
    formatNumber(skill.alternates), skill.shortfalls.join(', ') || 'None recorded'
  ]));
}

function renderCoverage(document, coverage) {
  renderCoverageTotals(document, coverage);
  renderRows(document, 'coverage-family-rows', coverage.families.map(family => [
    family.family, formatNumber(family.applicableCells), formatNumber(family.draftCompleteCells),
    coveragePercent(family.draftCoveragePercent), formatNumber(family.completeCells),
    coveragePercent(family.coveragePercent), formatNumber(family.missingDraft.length)
  ]));
  renderCoverageCells(document, coverage.cells);
  renderCoverageMatrix(document, coverage.matrix);
}

function clearCoverage(document) {
  for (const id of ['coverage-draft-summary', 'coverage-eligible-summary', 'coverage-issue-summary']) {
    setText(document, id, '');
  }
  for (const id of ['coverage-family-rows', 'coverage-draft-gap-rows', 'coverage-cell-rows',
    'coverage-level-rows', 'coverage-skill-rows']) {
    renderRows(document, id, []);
  }
}

function renderCoverageSnapshot(document, data) {
  const legacy = data.legacySnapshot;
  document.getElementById('coverage-unavailable').hidden = !legacy;
  document.getElementById('coverage-section').hidden = legacy;
  document.getElementById('coverage-verification').hidden = legacy;
  setText(document, 'coverage-unavailable', legacy
    ? 'Detailed coverage is unavailable in this legacy offline snapshot. Reconnect and load the dashboard online to verify and save it.'
    : '');
  if (legacy) clearCoverage(document);
  else renderCoverage(document, data.coverage);
}

function cycleLabel(cycle) {
  if (cycle.state === 'missing') return `Missing (0/${cycle.requiredCount})`;
  const count = `${cycle.itemCount}/${cycle.requiredCount}`;
  return `${cycle.setId} (${count})${cycle.state === 'incomplete' ? ' — incomplete' : ''}`;
}

function renderReviews(document, reviews) {
  setText(document, 'review-overview', `${formatNumber(reviews.missingSetCount)} missing sets across `
    + `${formatNumber(reviews.affectedSkillCount)} of ${formatNumber(reviews.poolCount)} skill pools; `
    + `${formatNumber(reviews.incompleteSetCount)} assigned sets have too few items.`);
  renderRows(document, 'interval-rows', reviews.intervals.map(interval => [
    `Day ${interval.days}`, formatNumber(interval.assigned), formatNumber(interval.missing),
    formatNumber(interval.incomplete)
  ]));
  const headings = ['Skill ID', 'Pool status', ...reviews.intervals.map(interval => `Day ${interval.days}`), 'Missing days'];
  document.getElementById('skill-headings').replaceChildren(...headings.map(title => {
    const cell = document.createElement('th');
    cell.setAttribute('scope', 'col');
    cell.textContent = title;
    return cell;
  }));
  renderRows(document, 'skill-rows', reviews.skills.map(skill => [
    skill.skillId, skill.status, ...skill.cycles.map(cycleLabel),
    skill.missingDays.length ? skill.missingDays.join(', ') : 'None'
  ]));
}

function renderDashboard(document, data) {
  const snapshotMode = data.legacySnapshot
    ? 'Legacy cached offline snapshot — verified inventory, status and reviews may be out of date; reconnect for detailed coverage.'
    : data.offline
      ? 'Cached offline snapshot — the manifest request was unavailable. This snapshot may be out of date.'
      : 'Online snapshot — verified corpus data is saved for offline use.';
  setText(document, 'snapshot-mode', snapshotMode);
  renderInventory(document, data);
  renderPublication(document, data.publication);
  renderCoverageSnapshot(document, data);
  renderReviews(document, data.reviews);
}

export async function showCorpusDashboard(document, options) {
  const loading = document.getElementById('dashboard-loading');
  const errorElement = document.getElementById('dashboard-error');
  const dashboard = document.getElementById('dashboard');
  const retry = document.getElementById('dashboard-retry');
  loading.hidden = false;
  errorElement.hidden = true;
  errorElement.textContent = '';
  dashboard.hidden = true;
  retry.hidden = true;
  try {
    const data = await loadCorpusDashboard(options);
    renderDashboard(document, data);
    dashboard.hidden = false;
  } catch (error) {
    errorElement.hidden = false;
    errorElement.textContent = `Dashboard unavailable: ${error?.message || 'Unknown error'}. No corpus data was changed.`;
    retry.hidden = false;
  } finally {
    loading.hidden = true;
  }
}

if (typeof document !== 'undefined' && document.getElementById('dashboard-page')) {
  const load = () => showCorpusDashboard(document, { pageUrl: globalThis.location.href });
  document.getElementById('dashboard-retry').addEventListener('click', load);
  void load();
}
