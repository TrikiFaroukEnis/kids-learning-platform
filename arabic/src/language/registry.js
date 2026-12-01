import { fail, ok } from '../core/result.js';

const methods = ['normalizeForStorage', 'segmentGraphemes', 'match', 'validateContent', 'supportsFeature'];
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const validVersion = version => Number.isSafeInteger(version) && version > 0;

function isPack(pack) {
  return pack && nonempty(pack.id) && validVersion(pack.version) && nonempty(pack.locale)
    && ['rtl', 'ltr'].includes(pack.direction) && Array.isArray(pack.supportedMatchModes)
    && pack.supportedMatchModes.length > 0 && pack.supportedMatchModes.every(nonempty)
    && new Set(pack.supportedMatchModes).size === pack.supportedMatchModes.length
    && methods.every(method => typeof pack[method] === 'function');
}

function snapshotPack(pack) {
  const snapshot = {
    id: pack.id,
    version: pack.version,
    locale: pack.locale,
    direction: pack.direction,
    supportedMatchModes: Object.freeze([...pack.supportedMatchModes])
  };
  for (const method of methods) snapshot[method] = pack[method].bind(pack);
  return Object.freeze(snapshot);
}

export function createLanguageRegistry() {
  const packs = new Map();
  return Object.freeze({
    register(pack) {
      if (!isPack(pack)) return fail('INVALID_INPUT', 'Invalid language pack');
      const versions = packs.get(pack.id) || new Map();
      if (versions.has(pack.version)) return fail('CONFLICT', 'Language pack version already registered');
      versions.set(pack.version, snapshotPack(pack));
      packs.set(pack.id, versions);
      return ok(undefined);
    },
    get(reference) {
      const { id, version } = reference || {};
      if (!nonempty(id) || !validVersion(version)) return fail('INVALID_INPUT', 'Invalid language pack reference');
      const pack = packs.get(id)?.get(version);
      return pack ? ok(pack) : fail('NOT_FOUND', 'Language pack version is not registered');
    }
  });
}
