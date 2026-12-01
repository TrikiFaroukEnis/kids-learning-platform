import { readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContentCatalog } from '../src/content/catalog.js';
import { validateReleaseGraph } from '../src/content/release-graph.js';
import { FoundationError, errorResult, ok } from '../src/core/result.js';
import { isId, isInstant, isJsonData, isObject, isRef, isVersion, requireValid } from '../src/core/validation.js';
import { createCurriculumRegistry } from '../src/curriculum/registry.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { validateStoredRecord } from '../src/storage/validate-record.js';
import { contentDigest, jsonDigest, sha256 } from './content-hash.js';

const roles = ['content-lead', 'quality-assurance', 'product-owner'];
const arrays = ['skills', 'rubrics', 'items', 'assessments', 'activityDefinitions', 'pronunciationAssets', 'illustrations'];

function unwrap(result) {
  if (!result.ok) throw new FoundationError(result.error.code, result.error.message);
  return result.value;
}

function payloadFor(draft) {
  const { signoffs, checksum, ...payload } = structuredClone(draft);
  if (Array.isArray(payload.items)) {
    payload.items = payload.items.map(({ authoring, ...item }) => item);
  }
  return payload;
}

function approved(decision, hash, publishedAt, authorId) {
  if (!isObject(decision) || !['approved', 'not-applicable'].includes(decision.status)
    || !isId(decision.reviewerId) || !isInstant(decision.reviewedAt)
    || Date.parse(decision.reviewedAt) > Date.parse(publishedAt)
    || decision.reviewerId === authorId || decision.contentHash !== hash
    || (decision.status === 'not-applicable' && !isId(decision.note))) {
    throw new FoundationError('REVIEW_REQUIRED', 'An independent review is missing, rejected or stale');
  }
}

function validateReviews(payload) {
  for (const item of payload.items) {
    requireValid(item.skillIds.length > 0, 'Published content must target a skill');
    const hash = contentDigest(item);
    for (const decision of Object.values(item.review)) approved(decision, hash, payload.publishedAt, item.source.authorId);
  }
  for (const record of [...payload.rubrics, ...payload.assessments, ...payload.activityDefinitions]) {
    approved(record.review, contentDigest(record), payload.publishedAt);
    if (record.review.status !== 'approved') throw new FoundationError('REVIEW_REQUIRED', 'Definitions must be approved');
  }
}

function validateSignoffs(draft, payload) {
  if (!Array.isArray(draft.signoffs) || draft.signoffs.length !== roles.length) {
    throw new FoundationError('REVIEW_REQUIRED', 'Content, QA and product signoffs are required');
  }
  const hash = jsonDigest(payload);
  for (const role of roles) {
    const signoff = draft.signoffs.find(entry => entry.role === role);
    if (!signoff || !isId(signoff.reviewerId) || !isInstant(signoff.reviewedAt)
      || Date.parse(signoff.reviewedAt) > Date.parse(payload.publishedAt) || signoff.reviewedHash !== hash) {
      throw new FoundationError('REVIEW_REQUIRED', `Missing or stale ${role} signoff`);
    }
  }
}

async function checkPackagedFile(root, uri, checksum) {
  requireValid(isId(uri) && !uri.startsWith('/') && !uri.includes('\\')
    && typeof checksum === 'string' && /^sha256:[a-f0-9]{64}$/u.test(checksum), 'Invalid packaged asset');
  const base = new URL('https://package.invalid/v2/');
  const url = new URL(uri, base);
  requireValid(url.origin === base.origin && url.pathname.startsWith(base.pathname) && !url.search && !url.hash,
    'Asset must remain inside the V2 package');
  let parts;
  try {
    parts = url.pathname.slice(base.pathname.length).split('/').map(decodeURIComponent);
  } catch (error) {
    if (error instanceof URIError) throw new FoundationError('INVALID_INPUT', 'Invalid asset URI');
    throw error;
  }
  requireValid(parts.length > 0 && parts.every(part => part && part !== '.' && part !== '..'
    && !/[\\/\0]/u.test(part)), 'Invalid asset path');
  let actualRoot;
  let actualFile;
  let bytes;
  try {
    actualRoot = await realpath(root);
    actualFile = await realpath(path.resolve(actualRoot, ...parts));
    const relative = path.relative(actualRoot, actualFile);
    requireValid(relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative),
      'Asset path escapes the V2 package');
    bytes = await readFile(actualFile);
  } catch (error) {
    if (error instanceof FoundationError) throw error;
    throw new FoundationError('INVALID_INPUT', `Cannot read packaged asset: ${error.message}`);
  }
  requireValid(sha256(bytes) === checksum, 'Packaged asset checksum differs');
}

async function validateAssets(payload, catalog, root) {
  const assets = new Map();
  for (const asset of payload.pronunciationAssets) {
    validateStoredRecord('pronunciationAssets', asset);
    requireValid(!assets.has(asset.id), 'Duplicate media ID');
    const item = unwrap(catalog.get({ id: asset.contentId, version: asset.contentVersion }));
    requireValid(isId(item.pronunciationText) && asset.status === 'reviewed', 'Audio requires reviewed pronunciation');
    if (asset.reviewedContentHash !== contentDigest(item)) {
      throw new FoundationError('REVIEW_REQUIRED', 'Audio review does not match the current content');
    }
    if (Date.parse(asset.reviewedAt) > Date.parse(payload.publishedAt)) {
      throw new FoundationError('REVIEW_REQUIRED', 'Audio review is later than publication');
    }
    if (asset.source === 'human-recording') await checkPackagedFile(root, asset.uri, asset.checksum);
    assets.set(asset.id, { id: item.id, version: item.version });
  }
  for (const illustration of payload.illustrations) {
    requireValid(isObject(illustration) && isId(illustration.id) && isVersion(illustration.version)
      && isRef(illustration.content) && isId(illustration.altText) && isObject(illustration.rights)
      && isId(illustration.rights.license) && isId(illustration.rights.attribution)
      && !assets.has(illustration.id), 'Illustration metadata and rights are required');
    const item = unwrap(catalog.get(illustration.content));
    if (illustration.reviewedContentHash !== contentDigest(item)) {
      throw new FoundationError('REVIEW_REQUIRED', 'Illustration review does not match the current content');
    }
    approved(illustration.review, contentDigest(illustration), payload.publishedAt);
    if (illustration.review.status !== 'approved') throw new FoundationError('REVIEW_REQUIRED', 'Illustration must be approved');
    await checkPackagedFile(root, illustration.uri, illustration.checksum);
    assets.set(illustration.id, illustration.content);
  }
  for (const item of payload.items) {
    for (const id of item.mediaIds) {
      const target = assets.get(id);
      requireValid(target && target.id === item.id && target.version === item.version, 'Media target is missing or stale');
    }
  }
}

export async function buildRelease(input) {
  try {
    requireValid(isObject(input) && isObject(input.draft) && isId(input.assetRoot), 'Draft and asset root are required');
    const draft = structuredClone(input.draft);
    const payload = payloadFor(draft);
    requireValid(isJsonData(draft) && payload.formatVersion === 1 && isId(payload.id)
      && payload.languagePackId === 'ar' && isInstant(payload.publishedAt)
      && arrays.every(key => Array.isArray(payload[key])) && payload.items.length > 0 && payload.skills.length > 0,
    'Publication requires a complete nonempty Arabic package');
    const languages = createLanguageRegistry();
    unwrap(languages.register(arabicPack));
    const curriculum = unwrap(createCurriculumRegistry({ skills: payload.skills, rubrics: payload.rubrics }));
    const catalog = unwrap(createContentCatalog({ items: payload.items, languages, skills: curriculum }));
    requireValid(payload.skills.every(skill => skill.languagePackId === payload.languagePackId
      && skill.languagePackVersion === arabicPack.version), 'Release contains an incompatible skill');
    for (const [store, records] of [
      ['assessments', payload.assessments], ['activityDefinitions', payload.activityDefinitions]
    ]) {
      for (const record of records) validateStoredRecord(store, record);
    }
    validateReviews(payload);
    validateSignoffs(draft, payload);
    validateReleaseGraph(payload, catalog);
    await validateAssets(payload, catalog, input.assetRoot);
    const release = { ...payload, signoffs: draft.signoffs };
    return ok({ ...release, checksum: jsonDigest(release) });
  } catch (error) {
    return errorResult(error);
  }
}

export async function writeRelease(input) {
  try {
    requireValid(isObject(input) && isObject(input.release) && isId(input.output), 'Release and output path are required');
    const { checksum, ...body } = input.release;
    requireValid(checksum === jsonDigest(body), 'Release checksum does not match');
    try {
      await writeFile(path.resolve(input.output), `${JSON.stringify(input.release, null, 2)}\n`, { flag: 'wx' });
    } catch (error) {
      if (error.code === 'EEXIST') throw new FoundationError('CONFLICT', 'Release file already exists');
      throw new FoundationError('STORAGE_UNAVAILABLE', `Cannot write release: ${error.message}`);
    }
    return ok({ output: path.resolve(input.output) });
  } catch (error) {
    return errorResult(error);
  }
}

async function main(args) {
  if (args.length < 2 || !['--hash', '--publish'].includes(args[0])
    || (args[0] === '--hash' && args.length !== 2) || (args[0] === '--publish' && args.length !== 3)) {
    throw new Error('Usage: node scripts/publish-content.js --hash <draft.json> | --publish <draft.json> <new-release.json>');
  }
  const draft = JSON.parse(await readFile(path.resolve(args[1]), 'utf8'));
  if (args[0] === '--hash') {
    const payload = payloadFor(draft);
    console.log(JSON.stringify({
      release: jsonDigest(payload),
      items: Object.fromEntries((payload.items || []).map(item => [item.id, contentDigest(item)])),
      rubrics: Object.fromEntries((payload.rubrics || []).map(item => [item.id, contentDigest(item)])),
      assessments: Object.fromEntries((payload.assessments || []).map(item => [item.id, contentDigest(item)])),
      activities: Object.fromEntries((payload.activityDefinitions || []).map(item => [item.id, contentDigest(item)])),
      illustrations: Object.fromEntries((payload.illustrations || []).map(item => [item.id, contentDigest(item)]))
    }, null, 2));
    return;
  }
  const assetRoot = fileURLToPath(new URL('../', import.meta.url));
  const release = unwrap(await buildRelease({ draft, assetRoot }));
  unwrap(await writeRelease({ release, output: args[2] }));
  console.log(`Created immutable release ${release.id}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(`Publication failed: ${error.message}`);
    process.exitCode = 1;
  });
}
