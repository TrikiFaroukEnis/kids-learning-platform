import { createContentCatalog } from './catalog.js';
import { validateReleaseGraph } from './release-graph.js';
import { sha256Json } from '../core/json.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isInstant, isJsonData, isObject, isRef, isVersion } from '../core/validation.js';
import { createCurriculumRegistry } from '../curriculum/registry.js';
import { arabicPack } from '../language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../language/registry.js';
import { validateStoredRecord } from '../storage/validate-record.js';

const arrays = ['skills', 'rubrics', 'items', 'assessments', 'activityDefinitions', 'pronunciationAssets', 'illustrations'];
const roles = ['content-lead', 'quality-assurance', 'product-owner'];

function corrupt(message) {
  throw new FoundationError('CORRUPT_RECORD', message);
}

function value(result) {
  if (!result.ok) corrupt(`Invalid release: ${result.error.message}`);
  return result.value;
}

async function digest(value, crypto) {
  return `sha256:${await sha256Json(value, crypto)}`;
}

async function contentHash(record, crypto) {
  const { review, authoring, ...content } = record;
  return digest(content, crypto);
}

function assertDecision(decision, hash, release, author) {
  if (!isObject(decision) || !['approved', 'not-applicable'].includes(decision.status)
    || !isId(decision.reviewerId) || !isInstant(decision.reviewedAt)
    || Date.parse(decision.reviewedAt) > Date.parse(release.publishedAt)
    || decision.reviewerId === author || decision.contentHash !== hash
    || (decision.status === 'not-applicable' && !isId(decision.note))) {
    corrupt('Release contains a missing or stale review');
  }
}

async function verifyReviews(release, crypto) {
  const hashes = new Map();
  for (const item of release.items) {
    const hash = await contentHash(item, crypto);
    hashes.set(JSON.stringify([item.id, item.version]), hash);
    for (const decision of Object.values(item.review)) assertDecision(decision, hash, release, item.source.authorId);
  }
  for (const record of [...release.rubrics, ...release.assessments, ...release.activityDefinitions]) {
    assertDecision(record.review, await contentHash(record, crypto), release);
    if (record.review.status !== 'approved') corrupt('Release definitions require approval');
  }
  return hashes;
}

async function verifySignoffs(release, crypto) {
  const { checksum, signoffs, ...payload } = release;
  if (!Array.isArray(signoffs) || signoffs.length !== roles.length) corrupt('Release signoffs are missing');
  const hash = await digest(payload, crypto);
  for (const role of roles) {
    const signoff = signoffs.find(entry => entry?.role === role);
    if (!signoff || !isId(signoff.reviewerId) || !isInstant(signoff.reviewedAt)
      || Date.parse(signoff.reviewedAt) > Date.parse(release.publishedAt) || signoff.reviewedHash !== hash) {
      corrupt('Release signoff does not match the package');
    }
  }
}

async function verifyAssets(release, hashes, crypto) {
  const targets = new Map();
  for (const asset of release.pronunciationAssets) {
    validateStoredRecord('pronunciationAssets', asset);
    const hash = hashes.get(JSON.stringify([asset.contentId, asset.contentVersion]));
    if (!hash || asset.status !== 'reviewed' || asset.reviewedContentHash !== hash
      || Date.parse(asset.reviewedAt) > Date.parse(release.publishedAt) || targets.has(asset.id)) {
      corrupt('Audio review does not match the content');
    }
    targets.set(asset.id, { id: asset.contentId, version: asset.contentVersion });
  }
  for (const asset of release.illustrations) {
    if (!isObject(asset) || !isId(asset.id) || !isVersion(asset.version) || !isRef(asset.content)
      || !isId(asset.altText) || !isId(asset.uri) || !isObject(asset.rights) || !isId(asset.rights.license)
      || !isId(asset.rights.attribution) || typeof asset.checksum !== 'string'
      || !/^sha256:[a-f0-9]{64}$/u.test(asset.checksum) || targets.has(asset.id)) {
      corrupt('Invalid illustration metadata');
    }
    const hash = hashes.get(JSON.stringify([asset.content.id, asset.content.version]));
    if (!hash || asset.reviewedContentHash !== hash) corrupt('Illustration review does not match the content');
    assertDecision(asset.review, await contentHash(asset, crypto), release);
    if (asset.review.status !== 'approved') corrupt('Illustration requires approval');
    targets.set(asset.id, asset.content);
  }
  for (const item of release.items) {
    for (const id of item.mediaIds) {
      const target = targets.get(id);
      if (!target || target.id !== item.id || target.version !== item.version) corrupt('Content media is missing or stale');
    }
  }
}

export async function verifyRelease(input, crypto = globalThis.crypto) {
  try {
    if (!isObject(input) || !isJsonData(input) || input.formatVersion !== 1) corrupt('Invalid release envelope');
    const release = structuredClone(input);
    if (release.id === null) {
      const emptyKeys = ['formatVersion', 'id', 'skills', 'rubrics', 'items'];
      if (Object.keys(release).some(key => !emptyKeys.includes(key))
        || !['skills', 'rubrics', 'items'].every(key => Array.isArray(release[key]) && release[key].length === 0)) {
        corrupt('Empty release cannot contain learning material');
      }
      return ok(release);
    }
    if (!isId(release.id) || release.languagePackId !== 'ar' || !isInstant(release.publishedAt)
      || arrays.some(key => !Array.isArray(release[key])) || !release.items.length || !release.skills.length
      || typeof release.checksum !== 'string' || !/^sha256:[a-f0-9]{64}$/u.test(release.checksum)) {
      corrupt('Invalid published release');
    }
    const { checksum, ...body } = release;
    if (await digest(body, crypto) !== checksum) corrupt('Release checksum does not match');
    const languages = createLanguageRegistry();
    value(languages.register(arabicPack));
    const curriculum = value(createCurriculumRegistry({ skills: release.skills, rubrics: release.rubrics }));
    const catalog = value(createContentCatalog({ items: release.items, languages, skills: curriculum }));
    if (release.skills.some(skill => skill.languagePackId !== release.languagePackId
      || skill.languagePackVersion !== arabicPack.version) || release.items.some(item => item.skillIds.length === 0)) {
      corrupt('Release contains incompatible or unassigned content');
    }
    for (const assessment of release.assessments) validateStoredRecord('assessments', assessment);
    for (const activity of release.activityDefinitions) validateStoredRecord('activityDefinitions', activity);
    await verifySignoffs(release, crypto);
    const hashes = await verifyReviews(release, crypto);
    validateReleaseGraph(release, catalog);
    await verifyAssets(release, hashes, crypto);
    return ok(release);
  } catch (error) {
    if (error instanceof FoundationError && error.code === 'INVALID_INPUT') {
      return errorResult(new FoundationError('CORRUPT_RECORD', error.message));
    }
    return errorResult(error);
  }
}
