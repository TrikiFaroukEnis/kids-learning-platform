import { sha256Bytes } from './core/json.js';
import { FoundationError, errorResult, ok } from './core/result.js';
import { isCount, isId, isObject, isRef, requireValid } from './core/validation.js';
import { arabicPack } from './language/arabic/arabic-pack.js';
import { renderReader } from './reading/reader.js';
import { validateStoredRecord } from './storage/validate-record.js';

const corpusFiles = [
  { name: 'letters', path: 'letters/letters.json', type: 'letters', kind: 'letter' },
  { name: 'syllables', path: 'syllables/cv.json', type: 'syllables-cv', kind: 'syllable' }
];
const wordFile = { path: 'words/surface-forms.json', type: 'words-surface-forms' };
const audioFile = { path: 'audio/assets.json', type: 'audio-assets' };
const manifestPath = 'publication/manifest.json';
const manifestDigestHeader = 'x-quick-preview-manifest-sha256';
const quickCachePrefix = 'arabic-reading-v2-quick-preview-v1-';
const vowels = Object.freeze({
  a: { name: 'الفتحة', mark: '\u064e' },
  i: { name: 'الكسرة', mark: '\u0650' },
  u: { name: 'الضمة', mark: '\u064f' }
});
const readableReviews = new Set(['pending', 'approved', 'not-applicable']);

function assertManifest(manifest) {
  requireValid(isObject(manifest) && manifest.formatVersion === 1 && isId(manifest.corpusId)
    && isId(manifest.status) && manifest.languagePackId === 'ar' && manifest.languagePackVersion === 1
    && Array.isArray(manifest.files), 'Invalid corpus manifest');
}

function manifestEntry(manifest, path) {
  const entries = manifest.files.filter(entry => isObject(entry) && entry.path === path);
  const entry = entries[0];
  requireValid(entries.length === 1 && /^sha256:[a-f0-9]{64}$/u.test(entry.sha256)
    && isCount(entry.bytes), `Invalid or missing corpus manifest entry: ${path}`);
  return entry;
}

function parseJson(bytes, path) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new FoundationError('CORRUPT_RECORD', `Invalid corpus JSON: ${path}`);
  }
}

async function fetchBytes(fetcher, base, path, signal) {
  let response;
  try {
    response = await fetcher(new URL(path, base).href, requestOptions(signal));
  } catch (error) {
    requireAudioActive(signal);
    if (!(error instanceof TypeError)) throw error;
    throw new FoundationError('STORAGE_UNAVAILABLE', `Unable to load corpus file: ${path}`);
  }
  if (!response.ok) {
    throw new FoundationError('STORAGE_UNAVAILABLE', `Unable to load corpus file: ${path} (HTTP ${response.status})`);
  }
  return response.arrayBuffer();
}

function requestOptions(signal) {
  const options = { cache: 'no-store', credentials: 'same-origin', redirect: 'error' };
  if (signal) options.signal = signal;
  return options;
}

function requireAudioActive(signal) {
  if (signal?.aborted) throw new FoundationError('AUDIO_CANCELLED', 'Audio request was stopped');
}

function contentBaseFor(baseUrl) {
  requireValid(isId(baseUrl), 'A V2 base URL is required');
  const base = new URL(baseUrl);
  requireValid(['http:', 'https:'].includes(base.protocol), 'Serve the preview over localhost or HTTPS');
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return new URL('content/', base);
}

function cacheName(base) {
  return `${quickCachePrefix}${encodeURIComponent(base.pathname)}`;
}

function assetKey(base, file, entry) {
  const url = new URL(file.path, base);
  url.searchParams.set('sha256', entry.sha256.slice(7));
  return url.href;
}

async function cachedManifestBytes(cache, url, crypto) {
  const response = await cache.match(url);
  if (!response) return undefined;
  const expected = response.headers.get(manifestDigestHeader);
  const bytes = await response.arrayBuffer();
  if (!/^sha256:[a-f0-9]{64}$/u.test(expected || '')
    || `sha256:${await sha256Bytes(bytes, crypto)}` !== expected) {
    throw new FoundationError('CORRUPT_RECORD', 'Cached manifest checksum mismatch');
  }
  return bytes;
}

async function loadManifest(fetcher, base, cache, crypto) {
  const url = new URL(manifestPath, base).href;
  let response;
  try {
    response = await fetcher(url, requestOptions());
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
  if (response?.ok) return { bytes: await response.arrayBuffer(), offline: false };
  const bytes = await cachedManifestBytes(cache, url, crypto);
  if (!bytes) throw new FoundationError('STORAGE_UNAVAILABLE', 'Corpus manifest unavailable; no offline snapshot');
  return { bytes, offline: true };
}

async function verifyCorpusBytes(bytes, entry, path, crypto, offline) {
  if (bytes.byteLength !== entry.bytes || `sha256:${await sha256Bytes(bytes, crypto)}` !== entry.sha256) {
    const source = offline ? 'Cached corpus' : 'Corpus';
    throw new FoundationError('CORRUPT_RECORD', `${source} checksum mismatch: ${path}`);
  }
}

async function loadDocument(input, file) {
  const { base, cache, manifest, fetcher, crypto, offline } = input;
  const entry = manifestEntry(manifest, file.path);
  let bytes;
  if (offline) {
    const response = await cache.match(assetKey(base, file, entry));
    if (!response) throw new FoundationError('CORRUPT_RECORD', `Cached corpus file missing: ${file.path}`);
    bytes = await response.arrayBuffer();
  } else {
    bytes = await fetchBytes(fetcher, base, file.path);
  }
  await verifyCorpusBytes(bytes, entry, file.path, crypto, offline);
  return { file, entry, bytes, document: parseJson(bytes, file.path) };
}

async function cacheDocument(input, document) {
  const { base, cache, crypto } = input;
  const { file, entry, bytes } = document;
  const key = assetKey(base, file, entry);
  const existing = await cache.match(key);
  if (existing) {
    await verifyCorpusBytes(await existing.arrayBuffer(), entry, file.path, crypto, true);
    return;
  }
  await cache.put(key, new Response(bytes, { headers: { 'Content-Type': 'application/json' } }));
}

async function loadAudioAssets(input, signal) {
  const { base, cache, manifest, fetcher, crypto, offline } = input;
  const entry = manifestEntry(manifest, audioFile.path);
  const cached = await cache.match(assetKey(base, audioFile, entry));
  requireAudioActive(signal);
  let bytes;
  if (cached) {
    bytes = await cached.arrayBuffer();
  } else {
    if (offline) {
      throw new FoundationError('AUDIO_METADATA_OFFLINE', 'Audio metadata is not cached for this offline snapshot');
    }
    try {
      bytes = await fetchBytes(fetcher, base, audioFile.path, signal);
    } catch (error) {
      requireAudioActive(signal);
      if (error instanceof FoundationError && error.code === 'STORAGE_UNAVAILABLE') {
        throw new FoundationError('AUDIO_METADATA_UNAVAILABLE', 'Audio metadata is unavailable and not cached');
      }
      throw error;
    }
  }
  await verifyCorpusBytes(bytes, entry, audioFile.path, crypto, Boolean(cached));
  requireAudioActive(signal);
  const records = documentRecords(parseJson(bytes, audioFile.path), audioFile, manifest);
  requireAudioActive(signal);
  if (!cached) await cacheDocument(input, { file: audioFile, entry, bytes });
  requireAudioActive(signal);
  return records;
}

async function loadWordCorpus(input, catalog) {
  const { base, cache, manifest, fetcher, crypto, offline } = input;
  const entry = manifestEntry(manifest, wordFile.path);
  const cached = await cache.match(assetKey(base, wordFile, entry));
  let bytes;
  if (cached) {
    bytes = await cached.arrayBuffer();
  } else {
    if (offline) {
      throw new FoundationError('WORD_OFFLINE', 'Word data is not cached for this offline snapshot');
    }
    try {
      bytes = await fetchBytes(fetcher, base, wordFile.path);
    } catch (error) {
      if (error instanceof FoundationError && error.code === 'STORAGE_UNAVAILABLE') {
        throw new FoundationError('WORD_UNAVAILABLE', 'Word data is unavailable and not cached');
      }
      throw error;
    }
  }
  await verifyCorpusBytes(bytes, entry, wordFile.path, crypto, Boolean(cached));
  const words = createQuickWordCatalog({ manifest, words: parseJson(bytes, wordFile.path), catalog });
  if (!cached) {
    try {
      await cacheDocument(input, { file: wordFile, entry, bytes });
    } catch (error) {
      if (error instanceof FoundationError) throw error;
      throw new FoundationError('STORAGE_UNAVAILABLE', `Unable to save quick-preview cache: ${error.message}`);
    }
  }
  return Object.freeze({ ...words, loadAudioAssets: signal => loadAudioAssets(input, signal) });
}

async function saveSnapshot(input, documents, bytes) {
  const { base, cache, crypto } = input;
  const url = new URL(manifestPath, base).href;
  try {
    await cachedManifestBytes(cache, url, crypto);
    for (const document of documents) await cacheDocument(input, document);
    const digest = `sha256:${await sha256Bytes(bytes, crypto)}`;
    await cache.put(url, new Response(bytes, {
      headers: { 'Content-Type': 'application/json', [manifestDigestHeader]: digest }
    }));
  } catch (error) {
    if (error instanceof FoundationError) throw error;
    throw new FoundationError('STORAGE_UNAVAILABLE', `Unable to save quick-preview cache: ${error.message}`);
  }
}

export async function loadQuickCorpus(input) {
  requireValid(isObject(input), 'A V2 base URL is required');
  const fetcher = input.fetch === undefined ? globalThis.fetch : input.fetch;
  const caches = input.caches === undefined ? globalThis.caches : input.caches;
  requireValid(typeof fetcher === 'function', 'A corpus fetch function is required');
  requireValid(caches && typeof caches.open === 'function', 'Quick-preview offline cache is unavailable');
  const base = contentBaseFor(input.baseUrl);
  const cache = await caches.open(cacheName(base));
  const loaded = await loadManifest(fetcher, base, cache, input.crypto);
  const manifest = parseJson(loaded.bytes, 'manifest');
  assertManifest(manifest);
  const context = { base, cache, fetcher, manifest, crypto: input.crypto, offline: loaded.offline };
  const documents = await Promise.all(corpusFiles.map(file => loadDocument(context, file)));
  const catalog = createQuickCatalog({
    manifest, ...Object.fromEntries(documents.map(document => [document.file.name, document.document]))
  });
  if (!loaded.offline) await saveSnapshot(context, documents, loaded.bytes);
  let wordsPromise;
  function loadWords() {
    if (!wordsPromise) {
      wordsPromise = loadWordCorpus(context, catalog).catch(error => {
        wordsPromise = undefined;
        throw error;
      });
    }
    return wordsPromise;
  }
  return Object.freeze({
    ...catalog, offline: loaded.offline, loadWords, loadAudioAssets: signal => loadAudioAssets(context, signal)
  });
}

function documentRecords(document, file, manifest) {
  requireValid(isObject(document) && document.formatVersion === 1 && document.corpusId === manifest.corpusId
    && document.status === manifest.status && document.type === file.type && Array.isArray(document.records)
    && isCount(document.count) && document.count === document.records.length && document.count > 0,
  `Invalid corpus document: ${file.path}`);
  return document.records;
}

function letterFeature(item) {
  const features = item.features.filter(feature => feature.startsWith('letter:'));
  requireValid(features.length === 1, `Invalid letter reference: ${item.id}`);
  return features[0];
}

function assertReadableRecord(item, kind) {
  validateStoredRecord('content', item);
  requireValid(item.kind === kind && item.languagePackId === arabicPack.id
    && item.languagePackVersion === arabicPack.version, `Invalid corpus item: ${item.id}`);
  const validation = arabicPack.validateContent(item);
  if (!validation.ok) throw new FoundationError(validation.error.code, validation.error.message);
  requireValid(Object.values(item.review).every(decision => readableReviews.has(decision.status)),
    `Content requires correction: ${item.id}`);
}

function assertRecord(item, kind) {
  assertReadableRecord(item, kind);
  letterFeature(item);
  if (kind === 'letter') {
    requireValid(isId(item.pronunciationText), `Missing letter name: ${item.id}`);
  } else {
    requireValid(isObject(item.authoring) && Object.hasOwn(vowels, item.authoring.nucleus)
      && isId(item.authoring.ipa) && item.authoring.pattern === 'CV'
      && item.features.includes(`vowel:${item.authoring.nucleus}`)
      && item.displayText.normalize('NFD').includes(vowels[item.authoring.nucleus].mark),
    `Invalid CV syllable: ${item.id}`);
  }
}

function indexRecords(recordsByKind) {
  const byId = new Map();
  const lettersByFeature = new Map();
  const syllablesByFeature = new Map();
  for (const [kind, records] of recordsByKind) {
    for (const item of records) {
      assertRecord(item, kind);
      requireValid(!byId.has(item.id), `Duplicate content reference: ${item.id}`);
      byId.set(item.id, item);
      const feature = letterFeature(item);
      if (kind === 'letter') {
        requireValid(!lettersByFeature.has(feature), `Duplicate letter reference: ${feature}`);
        lettersByFeature.set(feature, item);
      } else {
        if (!syllablesByFeature.has(feature)) syllablesByFeature.set(feature, []);
        syllablesByFeature.get(feature).push(item);
      }
    }
  }
  for (const [feature, syllables] of syllablesByFeature) {
    const letter = lettersByFeature.get(feature);
    requireValid(letter, `Missing syllable letter reference: ${feature}`);
    for (const syllable of syllables) {
      requireValid(syllable.exactGraphemes[0].normalize('NFD').startsWith(letter.displayText.normalize('NFD')),
        `Syllable letter reference mismatch: ${syllable.id}`);
    }
  }
  return { byId, lettersByFeature, syllablesByFeature };
}

export function createQuickCatalog(input) {
  requireValid(isObject(input), 'Corpus documents are required');
  assertManifest(input.manifest);
  const recordsByKind = new Map(corpusFiles.map(file =>
    [file.kind, documentRecords(input[file.name], file, input.manifest)]));
  const { byId, lettersByFeature, syllablesByFeature } = indexRecords(recordsByKind);

  function get(reference) {
    requireValid(isRef(reference), 'Invalid content reference');
    const item = byId.get(reference.id);
    requireValid(item && item.version === reference.version, 'Unknown or outdated content reference');
    return item;
  }

  function items(kind) {
    requireValid(recordsByKind.has(kind), 'Invalid preview kind');
    return [...recordsByKind.get(kind)];
  }

  function related(reference) {
    const item = get(reference);
    const feature = letterFeature(item);
    return item.kind === 'letter'
      ? [...(syllablesByFeature.get(feature) || [])]
      : [lettersByFeature.get(feature)];
  }

  function next(reference) {
    const item = get(reference);
    const records = recordsByKind.get(item.kind);
    return records[(records.indexOf(item) + 1) % records.length];
  }

  return Object.freeze({ get, items, related, next });
}

function syllablesByDisplay(catalog) {
  const byDisplay = new Map();
  for (const syllable of catalog.items('syllable')) {
    byDisplay.set(syllable.displayText, byDisplay.has(syllable.displayText) ? undefined : syllable);
  }
  return byDisplay;
}

function matchingWordSyllables(word, byDisplay) {
  if (!isObject(word) || word.kind !== 'word' || !isObject(word.authoring)
    || word.authoring.formName !== 'read' || word.authoring.role !== 'reading'
    || !isId(word.authoring.lemmaId) || !isCount(word.authoring.level)
    || !Array.isArray(word.exactGraphemes) || word.exactGraphemes.length < 2 || word.exactGraphemes.length > 4
    || !Array.isArray(word.authoring.writtenSyllables)
    || word.authoring.writtenSyllables.length !== word.exactGraphemes.length) return undefined;
  const parts = word.exactGraphemes.map((grapheme, index) => {
    const syllable = byDisplay.get(grapheme);
    const written = word.authoring.writtenSyllables[index];
    if (!syllable || !isObject(written) || written.pattern !== 'CV' || !isId(written.ipa)
      || syllable.authoring.ipa !== `/${written.ipa}/`
      || !Array.isArray(syllable.authoring.sourceWordIds)
      || !syllable.authoring.sourceWordIds.includes(word.authoring.lemmaId)) return undefined;
    return syllable;
  });
  return parts.every(Boolean) ? parts : undefined;
}

export function createQuickWordCatalog(input) {
  requireValid(isObject(input) && isObject(input.catalog) && typeof input.catalog.items === 'function'
    && typeof input.catalog.get === 'function' && typeof input.catalog.related === 'function',
  'Word discovery requires a syllable catalog');
  assertManifest(input.manifest);
  const records = documentRecords(input.words, wordFile, input.manifest);
  const byDisplay = syllablesByDisplay(input.catalog);
  const byId = new Map();
  const segments = new Map();
  const words = [];
  const checkedSyllables = new Set();
  for (const word of records) {
    const parts = matchingWordSyllables(word, byDisplay);
    if (!parts) continue;
    assertReadableRecord(word, 'word');
    requireValid(word.displayText === word.vocalizedText && word.displayText === word.pronunciationText,
      `Word text and pronunciation differ: ${word.id}`);
    requireValid(!byId.has(word.id), `Duplicate word reference: ${word.id}`);
    for (const part of parts) {
      if (!checkedSyllables.has(part.id)) {
        createPractice(input.catalog, referenceOf(part));
        checkedSyllables.add(part.id);
      }
    }
    byId.set(word.id, word);
    segments.set(word.id, parts);
    words.push(word);
  }
  requireValid(words.length > 0, 'No words with verified CV syllables are available');
  words.sort((left, right) => left.authoring.level - right.authoring.level);

  function get(reference) {
    requireValid(isRef(reference), 'Invalid word reference');
    const item = byId.get(reference.id);
    requireValid(item && item.version === reference.version, 'Unknown or outdated word reference');
    return item;
  }

  function items(kind) {
    requireValid(kind === 'word', 'Invalid word preview kind');
    return [...words];
  }

  function syllables(reference) {
    return [...segments.get(get(reference).id)];
  }

  function next(reference) {
    const item = get(reference);
    return words[(words.indexOf(item) + 1) % words.length];
  }

  return Object.freeze({ get, items, syllables, next });
}

const referenceOf = item => ({ id: item.id, version: item.version });

function pronunciationCatalog(catalog) {
  return {
    unreviewedPreview: true,
    get(reference) {
      try {
        return ok(catalog.get(reference));
      } catch (error) {
        return errorResult(error);
      }
    }
  };
}

function hasAudioAsset(bundle, item) {
  return bundle.assets.some(asset => asset.contentId === item.id && asset.contentVersion === item.version
    && asset.transcriptVersion === item.version && asset.context === bundle.contextForContent(item)
    && ['draft', 'reviewed'].includes(asset.status) && bundle.isCompatibleLocale(asset.locale, 'ar')
    && (asset.status !== 'draft' || asset.authoring?.transcript === item.pronunciationText));
}

export function createQuickAudio(input) {
  requireValid(isObject(input) && isObject(input.catalog) && typeof input.catalog.get === 'function'
    && typeof input.catalog.items === 'function' && typeof input.catalog.loadAudioAssets === 'function'
    && isId(input.baseUrl), 'Quick-preview audio dependencies are required');
  const kinds = input.kinds === undefined ? ['letter', 'syllable'] : input.kinds;
  requireValid(Array.isArray(kinds) && kinds.length > 0 && kinds.every(kind =>
    ['letter', 'syllable', 'word'].includes(kind)) && new Set(kinds).size === kinds.length,
  'Invalid quick-preview audio kinds');
  let ready;
  let pending;
  let revision = 0;

  function stop() {
    revision += 1;
    const previous = pending;
    pending = undefined;
    previous?.controller.abort();
    ready?.service.stop();
  }

  async function prepare() {
    if (ready) return ready;
    if (pending) return pending.promise;
    const job = { controller: new AbortController() };
    pending = job;
    job.promise = (async () => {
      const [pronunciation, records] = await Promise.all([
        import('./audio/pronunciation.js'), input.catalog.loadAudioAssets(job.controller.signal)
      ]);
      requireAudioActive(job.controller.signal);
      const ids = new Set(kinds.flatMap(kind => input.catalog.items(kind).map(item => item.id)));
      const assets = records.filter(record => record.source === 'browser-tts' && ids.has(record.contentId));
      const service = pronunciation.createPronunciationService({
        catalog: pronunciationCatalog(input.catalog), assets,
        baseUrl: new URL('../', contentBaseFor(input.baseUrl)).href, unreviewedPreview: true,
        synthesis: input.synthesis, Utterance: input.Utterance
      });
      const bundle = {
        service, assets, contextForContent: pronunciation.contextForContent,
        isCompatibleLocale: pronunciation.isCompatibleLocale
      };
      if (pending === job) ready = bundle;
      return bundle;
    })().finally(() => { if (pending === job) pending = undefined; });
    return job.promise;
  }

  async function play(request) {
    requireValid(isObject(request) && isRef(request.content) && ['guided', 'review'].includes(request.mode)
      && typeof request.responded === 'boolean', 'Invalid quick-preview audio request');
    if (request.mode === 'review' && !request.responded) {
      throw new FoundationError('CUE_PROHIBITED', 'Audio is unavailable before an answer');
    }
    const item = input.catalog.get(request.content);
    requireValid(isId(item.pronunciationText), 'Content has no pronunciation text');
    stop();
    const current = revision;
    try {
      const bundle = await prepare();
      if (current !== revision) return 'stopped';
      if (!hasAudioAsset(bundle, item)) {
        throw new FoundationError('AUDIO_METADATA_UNAVAILABLE', 'No matching audio metadata for this item');
      }
      const voices = await bundle.service.listVoices({ locale: 'ar' });
      if (current !== revision) return 'stopped';
      if (!voices.ok || voices.value.length === 0) {
        throw new FoundationError('AUDIO_VOICE_UNAVAILABLE', 'No local Arabic voice is available');
      }
      const result = unwrap(await bundle.service.speak({
        content: referenceOf(item), text: item.pronunciationText, context: bundle.contextForContent(item),
        locale: 'ar', mode: request.mode, construct: item.kind === 'letter' ? 'recognition' : 'decoding',
        responded: request.responded, audioEnabled: true, allowedStimuli: ['text'], voiceId: voices.value[0].id
      }));
      if (current !== revision) return 'stopped';
      if (result === 'unavailable') {
        throw new FoundationError('AUDIO_VOICE_UNAVAILABLE', 'No compatible local Arabic voice is available');
      }
      requireValid(['tts', 'tts-preview'].includes(result), 'Only a local Arabic voice is permitted');
      return result;
    } catch (error) {
      if (current !== revision) return 'stopped';
      throw error;
    }
  }

  return Object.freeze({ play, stop });
}

function practiceCue(catalog, item) {
  if (item.kind === 'letter') return { letterName: item.pronunciationText };
  const letter = catalog.related(referenceOf(item))[0];
  return {
    letterName: letter.pronunciationText,
    nucleus: item.authoring.nucleus,
    vowelName: vowels[item.authoring.nucleus].name,
    ipa: item.authoring.ipa
  };
}

function sameCue(left, right) {
  return left.letterName === right.letterName && left.nucleus === right.nucleus;
}

function practiceDistractors(catalog, target, records) {
  const cue = practiceCue(catalog, target);
  const targetIndex = records.indexOf(target);
  const around = [...records.slice(targetIndex + 1), ...records.slice(0, targetIndex)];
  const candidates = target.kind === 'syllable'
    ? [...around.filter(item => letterFeature(item) === letterFeature(target)),
      ...around.filter(item => letterFeature(item) !== letterFeature(target))]
    : around;
  const choices = [];
  const displayed = new Set([target.displayText]);
  for (const candidate of candidates) {
    if (displayed.has(candidate.displayText) || sameCue(cue, practiceCue(catalog, candidate))) continue;
    displayed.add(candidate.displayText);
    choices.push(candidate);
    if (choices.length === 2) break;
  }
  requireValid(choices.length === 2, `Insufficient distinct practice choices: ${target.id}`);
  return choices;
}

export function createPractice(catalog, reference, round = 0) {
  requireValid(isObject(catalog) && typeof catalog.get === 'function' && typeof catalog.items === 'function'
    && typeof catalog.related === 'function' && isCount(round), 'Invalid practice request');
  const target = catalog.get(reference);
  const records = catalog.items(target.kind);
  const options = practiceDistractors(catalog, target, records);
  options.splice((records.indexOf(target) + round) % 3, 0, target);
  return Object.freeze({
    target, cue: Object.freeze(practiceCue(catalog, target)), options: Object.freeze(options)
  });
}

export function checkPracticeAnswer(question, reference) {
  requireValid(isObject(question) && isRef(question.target) && Array.isArray(question.options)
    && isRef(reference), 'Invalid practice reference');
  const matches = question.options.filter(item => item.id === reference.id && item.version === reference.version);
  requireValid(matches.length === 1 && question.options.some(item =>
    item.id === question.target.id && item.version === question.target.version), 'Unknown practice reference');
  return reference.id === question.target.id && reference.version === question.target.version;
}

function unwrap(result) {
  if (!result.ok) throw new FoundationError(result.error.code, result.error.message);
  return result.value;
}

export function renderQuickReader(container, item) {
  return unwrap(renderReader({
    container, item, languagePack: arabicPack, mode: 'guided', unreviewedPreview: true
  }));
}

function showError(document, error) {
  const notice = document.getElementById('error');
  document.getElementById('error-detail').textContent = error instanceof Error ? error.message : String(error);
  notice.hidden = false;
  notice.focus();
}

function guard(document, action) {
  return (...args) => {
    try {
      action(...args);
      document.getElementById('error').hidden = true;
    } catch (error) {
      showError(document, error);
    }
  };
}

function appendValue(document, container, text) {
  const value = document.createElement('bdi');
  value.dir = 'rtl';
  value.lang = 'ar';
  value.textContent = text;
  container.append(value);
}

function presentCue(document, container, cue) {
  container.replaceChildren();
  container.append(document.createTextNode('اسم الحرف: '));
  appendValue(document, container, cue.letterName);
  if (cue.nucleus !== undefined) {
    container.append(document.createTextNode('، الحركة: '));
    appendValue(document, container, cue.vowelName);
  }
}

function configureHighlight(document, button, status, reader, item) {
  let index = -1;
  button.textContent = 'تظليل الرسم';
  status.textContent = '';
  button.onclick = guard(document, () => {
    index += 1;
    if (index >= item.exactGraphemes.length) {
      unwrap(reader.setHighlight(null));
      index = -1;
      button.textContent = 'تظليل الرسم';
      status.textContent = 'أُزيل التظليل.';
      return;
    }
    unwrap(reader.setHighlight({ start: index, end: index + 1 }));
    button.textContent = index === item.exactGraphemes.length - 1 ? 'إزالة التظليل' : 'تظليل الرسم التالي';
    status.textContent = `الرسم المظلل ${index + 1} من ${item.exactGraphemes.length}.`;
  });
}

function optionLabel(item) {
  const detail = item.kind === 'letter' ? item.pronunciationText : vowels[item.authoring.nucleus].name;
  return `${item.displayText} — ${detail}`;
}

function audioErrorMessage(error) {
  if (error?.code === 'AUDIO_METADATA_OFFLINE') {
    return 'بيانات الصوت غير متوفرة دون اتصال لهذه النسخة. اتصل بالإنترنت واطلب الصوت مرة أولًا.';
  }
  if (error?.code === 'AUDIO_METADATA_UNAVAILABLE') {
    return 'تعذّر تحميل بيانات الصوت أو لا تتوفر لهذا العنصر. للاستماع دون اتصال، اطلب الصوت أولًا وأنت متصل.';
  }
  if (error?.code === 'AUDIO_VOICE_UNAVAILABLE') {
    return 'لا يتوفر صوت عربي محلي الآن. جرّب لاحقًا أو تابع دون صوت.';
  }
  if (error?.code === 'CORRUPT_RECORD') {
    return 'تعذّر التحقق من بيانات الصوت؛ لم تُستخدم النسخة. يمكنك حذف نسخة المعاينة والمحاولة متصلًا.';
  }
  return `تعذّر الاستماع. يمكنك المتابعة دون صوت. ${error instanceof Error ? error.message : String(error)}`;
}

function wordErrorMessage(error) {
  if (error?.code === 'WORD_OFFLINE') {
    return 'بيانات الكلمات غير محفوظة دون اتصال. افتح لعبة الكلمات مرة وأنت متصل أولًا.';
  }
  if (error?.code === 'WORD_UNAVAILABLE') {
    return 'تعذّر تحميل الكلمات. تحقق من الاتصال وحاول مجددًا؛ يمكنك متابعة ألعاب الحروف والمقاطع.';
  }
  if (error?.code === 'CORRUPT_RECORD') {
    return 'تعذّر التحقق من بيانات الكلمات؛ لم تُستخدم النسخة. يمكنك حذف نسخة المعاينة والمحاولة متصلًا.';
  }
  return `تعذّر فتح لعبة الكلمات. يمكنك متابعة ألعاب الحروف والمقاطع. ${error instanceof Error ? error.message : String(error)}`;
}

function isEscapeToLeave(event, section) {
  return event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !event.repeat
    && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !section.hidden
    && !event.target?.isContentEditable && !event.target?.matches?.('input, select, textarea');
}

function createInterface(document, catalog, audioOptions) {
  const byId = id => document.getElementById(id);
  const audio = createQuickAudio({ catalog, ...audioOptions });
  const state = {
    current: undefined, studyReader: undefined, resultReader: undefined,
    question: undefined, answered: false, round: 0, audioRevision: 0,
    words: undefined, wordAudio: undefined, wordReader: undefined, word: undefined,
    wordQuestion: undefined, wordStep: 0, wordRound: 0, wordComplete: false, wordLoadRevision: 0
  };
  const status = byId('snapshot-status');
  status.className = catalog.offline ? 'snapshot-status offline' : 'snapshot-status';
  status.textContent = catalog.offline
    ? 'نسخة محفوظة دون اتصال — Offline snapshot. فهرس الشبكة غير متاح وقد لا تكون هذه أحدث مسودة.'
    : 'تم التحقق من ملفَي المحتوى وحفظ نسخة للمعاينة دون اتصال.';

  function stopAudio(area) {
    state.audioRevision += 1;
    audio.stop();
    state.wordAudio?.stop();
    for (const section of ['study', 'practice', 'word']) {
      byId(`${section}-listen`).disabled = (section === 'practice' && !state.answered)
        || (section === 'word' && !state.wordComplete);
      byId(`${section}-stop`).disabled = true;
      byId(`${section}-audio-status`).textContent = section === area ? 'أُوقف الصوت.' : '';
    }
  }

  async function listen(area) {
    if (area === 'study' && byId('explore').hidden) return;
    if (area === 'practice' && (byId('practice').hidden || !state.answered || !state.question)) return;
    if (area === 'word' && (byId('word-game').hidden || !state.wordComplete || !state.word)) return;
    const item = area === 'study' ? state.current : area === 'word' ? state.word : state.question.target;
    const player = area === 'word' ? state.wordAudio : audio;
    stopAudio();
    const current = state.audioRevision;
    const message = byId(`${area}-audio-status`);
    byId(`${area}-listen`).disabled = true;
    byId(`${area}-stop`).disabled = false;
    message.textContent = 'جارٍ التحقق من بيانات الصوت والاستماع…';
    try {
      const result = await player.play({
        content: referenceOf(item), mode: area === 'practice' ? 'review' : 'guided',
        responded: area !== 'study'
      });
      if (current !== state.audioRevision) return;
      message.textContent = result === 'stopped' ? 'أُوقف الصوت.'
        : 'انتهى الاستماع. الصوت والمحتوى غير مُراجَعَين وقد يخطئ النطق.';
    } catch (error) {
      if (current !== state.audioRevision) return;
      message.textContent = audioErrorMessage(error);
      if (error?.code === 'CORRUPT_RECORD') showError(document, error);
    } finally {
      if (current === state.audioRevision) {
        byId(`${area}-listen`).disabled = false;
        byId(`${area}-stop`).disabled = true;
      }
    }
  }

  function fillItems(item) {
    const selector = byId('item-select');
    selector.replaceChildren();
    for (const record of catalog.items(item.kind)) {
      const option = document.createElement('option');
      option.value = record.id;
      option.textContent = optionLabel(record);
      selector.append(option);
    }
    byId('kind-select').value = item.kind;
    selector.value = item.id;
  }

  function showRelated(item) {
    const records = catalog.related(referenceOf(item));
    byId('related-title').textContent = item.kind === 'letter' ? 'مقاطع لهذا الحرف' : 'الحرف المرتبط';
    byId('related-empty').hidden = records.length > 0;
    const group = byId('related-items');
    group.replaceChildren();
    for (const record of records) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'related-item';
      button.lang = 'ar';
      button.dir = 'rtl';
      button.textContent = record.displayText;
      button.setAttribute('aria-label', `استكشف ${record.displayText}`);
      button.addEventListener('click', guard(document, () => {
        selectItem(record);
        byId('item-select').focus();
      }));
      group.append(button);
    }
  }

  function selectItem(item) {
    stopAudio();
    state.current = catalog.get(referenceOf(item));
    fillItems(state.current);
    state.studyReader?.destroy();
    state.studyReader = renderQuickReader(byId('study-reader'), state.current);
    presentCue(document, byId('study-detail'), practiceCue(catalog, state.current));
    configureHighlight(document, byId('study-highlight'), byId('study-highlight-status'),
      state.studyReader, state.current);
    showRelated(state.current);
  }

  function answer(option) {
    const correct = checkPracticeAnswer(state.question, referenceOf(option));
    const feedback = byId('practice-feedback');
    if (!correct) {
      feedback.textContent = 'ليست هذه المطابقة. انظر إلى الاسم أو الحركة وحاول مجددًا.';
      return;
    }
    feedback.textContent = 'هذه المطابقة صحيحة. يمكنك الآن استكشاف الرسم أو اختيار عنصر آخر.';
    state.answered = true;
    byId('practice-listen').disabled = false;
    byId('practice-options').querySelectorAll('button').forEach(button => { button.disabled = true; });
    byId('practice-result').hidden = false;
    state.resultReader = renderQuickReader(byId('practice-reader'), state.question.target);
    configureHighlight(document, byId('practice-highlight'), byId('practice-highlight-status'),
      state.resultReader, state.question.target);
    byId('practice-result-title').focus();
  }

  function presentQuestion(item) {
    stopAudio();
    state.answered = false;
    byId('practice-listen').disabled = true;
    state.resultReader?.destroy();
    state.resultReader = undefined;
    state.question = createPractice(catalog, referenceOf(item), state.round);
    byId('practice-result').hidden = true;
    byId('practice-feedback').textContent = '';
    byId('practice-question').textContent = item.kind === 'letter'
      ? 'اختر الحرف الذي يحمل هذا الاسم:'
      : 'اختر المقطع الذي يجمع هذا الحرف والحركة:';
    presentCue(document, byId('practice-cue'), state.question.cue);
    const options = byId('practice-options');
    options.replaceChildren();
    for (const record of state.question.options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'practice-option';
      button.lang = 'ar';
      button.dir = 'rtl';
      button.textContent = record.displayText;
      button.addEventListener('click', guard(document, () => answer(record)));
      options.append(button);
    }
    byId('practice-question').focus();
  }

  function presentWordStep() {
    const parts = state.words.syllables(referenceOf(state.word));
    const target = parts[state.wordStep];
    state.wordQuestion = createPractice(catalog, referenceOf(target), state.wordRound + state.wordStep);
    const question = state.wordQuestion;
    unwrap(state.wordReader.setHighlight({ start: state.wordStep, end: state.wordStep + 1 }));
    byId('word-question').textContent = `اختر المقطع رقم ${state.wordStep + 1} من ${parts.length} من اليمين (المظلّل):`;
    const options = byId('word-options');
    options.replaceChildren();
    for (const record of question.options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'practice-option';
      button.lang = 'ar';
      button.dir = 'rtl';
      button.textContent = record.displayText;
      button.addEventListener('click', guard(document, () => answerWord(question, record)));
      options.append(button);
    }
    byId('word-question').focus();
  }

  function answerWord(question, option) {
    if (question !== state.wordQuestion || state.wordComplete || byId('word-game').hidden) return;
    if (!checkPracticeAnswer(question, referenceOf(option))) {
      byId('word-feedback').textContent = 'ليس هذا المقطع. انظر إلى موضعه وحاول مجددًا.';
      return;
    }
    state.wordStep += 1;
    if (state.wordStep < state.words.syllables(referenceOf(state.word)).length) {
      byId('word-feedback').textContent = 'هذا هو المقطع! اختر المقطع التالي.';
      presentWordStep();
      return;
    }
    state.wordComplete = true;
    unwrap(state.wordReader.setHighlight(null));
    byId('word-question').textContent = 'اكتملت المقاطع؛ اقرأ الكلمة كلها.';
    byId('word-options').replaceChildren();
    byId('word-feedback').textContent = '';
    byId('word-complete').hidden = false;
    byId('word-listen').disabled = false;
    byId('word-complete-title').focus();
  }

  function presentWord(item) {
    stopAudio();
    state.wordComplete = false;
    state.wordStep = 0;
    state.word = state.words.get(referenceOf(item));
    state.wordReader?.destroy();
    state.wordReader = renderQuickReader(byId('word-reader'), state.word);
    byId('word-listen').disabled = true;
    byId('word-complete').hidden = true;
    byId('word-feedback').textContent = '';
    presentWordStep();
  }

  function cancelWordLoad() {
    state.wordLoadRevision += 1;
    byId('word-start').disabled = false;
    byId('word-load-status').textContent = '';
  }

  async function startWordGame() {
    const button = byId('word-start');
    if (button.disabled || byId('explore').hidden) return;
    stopAudio();
    const revision = ++state.wordLoadRevision;
    button.disabled = true;
    byId('word-load-status').textContent = 'جارٍ تحميل الكلمات والتحقق منها للمرة الأولى…';
    try {
      const words = await catalog.loadWords();
      if (revision !== state.wordLoadRevision || byId('explore').hidden) return;
      state.words = words;
      state.wordAudio ||= createQuickAudio({ catalog: words, kinds: ['word'], ...audioOptions });
      state.studyReader?.destroy();
      state.studyReader = undefined;
      byId('quick-actions').hidden = true;
      byId('explore').hidden = true;
      byId('word-game').hidden = false;
      state.wordRound = 0;
      presentWord(words.items('word')[0]);
      byId('word-load-status').textContent = '';
    } catch (error) {
      if (revision !== state.wordLoadRevision) return;
      state.wordReader?.destroy();
      state.wordReader = undefined;
      byId('word-game').hidden = true;
      byId('quick-actions').hidden = false;
      byId('explore').hidden = false;
      if (!state.studyReader) selectItem(state.current);
      byId('word-load-status').textContent = wordErrorMessage(error);
      if (error?.code === 'CORRUPT_RECORD') showError(document, error);
    } finally {
      if (revision === state.wordLoadRevision) button.disabled = false;
    }
  }

  byId('study-listen').onclick = () => listen('study');
  byId('practice-listen').onclick = () => listen('practice');
  byId('word-listen').onclick = () => listen('word');
  byId('study-stop').onclick = () => stopAudio('study');
  byId('practice-stop').onclick = () => stopAudio('practice');
  byId('word-stop').onclick = () => stopAudio('word');
  document.defaultView?.addEventListener('pagehide', () => { cancelWordLoad(); stopAudio(); });
  byId('kind-select').addEventListener('change', guard(document, event => {
    const kind = event.target.value;
    const item = catalog.related(referenceOf(state.current)).find(record => record.kind === kind)
      || catalog.items(kind)[0];
    selectItem(item);
  }));
  byId('item-select').addEventListener('change', guard(document, event => {
    const item = catalog.items(byId('kind-select').value).find(record => record.id === event.target.value);
    requireValid(item, 'Unknown selected content reference');
    selectItem(item);
  }));
  const startPractice = guard(document, () => {
    cancelWordLoad();
    state.studyReader?.destroy();
    state.studyReader = undefined;
    byId('quick-actions').hidden = true;
    byId('explore').hidden = true;
    byId('practice').hidden = false;
    state.round = 0;
    presentQuestion(state.current);
  });
  byId('quick-play').addEventListener('click', startPractice);
  byId('practice-start').addEventListener('click', startPractice);
  byId('practice-next').addEventListener('click', guard(document, () => {
    state.round += 1;
    presentQuestion(catalog.next(referenceOf(state.question.target)));
  }));
  const leavePractice = guard(document, () => {
    state.resultReader?.destroy();
    state.resultReader = undefined;
    byId('practice').hidden = true;
    byId('quick-actions').hidden = false;
    byId('explore').hidden = false;
    selectItem(state.question.target);
    byId('practice-start').focus();
  });
  byId('practice-back').addEventListener('click', leavePractice);
  byId('practice').addEventListener('keydown', event => {
    if (!isEscapeToLeave(event, byId('practice'))) return;
    event.preventDefault();
    leavePractice();
  });

  byId('word-start').onclick = startWordGame;
  byId('word-next').addEventListener('click', guard(document, () => {
    state.wordRound += 1;
    presentWord(state.words.next(referenceOf(state.word)));
  }));
  const leaveWordGame = guard(document, () => {
    state.wordReader?.destroy();
    state.wordReader = undefined;
    state.wordComplete = false;
    byId('word-game').hidden = true;
    byId('quick-actions').hidden = false;
    byId('explore').hidden = false;
    selectItem(state.current);
    byId('word-start').focus();
  });
  byId('word-back').addEventListener('click', leaveWordGame);
  byId('word-game').addEventListener('keydown', event => {
    if (!isEscapeToLeave(event, byId('word-game'))) return;
    event.preventDefault();
    leaveWordGame();
  });

  const initial = catalog.items('letter').find(item => catalog.related(referenceOf(item)).length > 0)
    || catalog.items('letter')[0];
  byId('app').hidden = false;
  selectItem(initial);
}

// A discarded snapshot is worthless, so a poisoned copy may be dropped and rebuilt once.
const recoverableCacheCodes = new Set(['CORRUPT_RECORD', 'STORAGE_UNAVAILABLE']);

async function loadCatalog(input, baseUrl, cacheStorage) {
  try {
    return await loadQuickCorpus({ ...input, baseUrl });
  } catch (error) {
    if (!input.recoverCache || !recoverableCacheCodes.has(error?.code)) throw error;
    const name = cacheName(contentBaseFor(baseUrl));
    try {
      await cacheStorage.delete(name);
    } catch {
      throw error;
    }
    return loadQuickCorpus({ ...input, baseUrl });
  }
}

/**
 * Starts the preview. Returns `true` when the game is usable and `false` when the corpus
 * could not be loaded, so an embedding host can offer a real retry.
 */
export async function startQuickPreview(document, input = {}) {
  const baseUrl = input.baseUrl === undefined ? new URL('../', import.meta.url).href : input.baseUrl;
  const cacheStorage = input.caches === undefined ? globalThis.caches : input.caches;
  const embedded = input.embedded === true;
  const clearButton = document.getElementById('clear-quick-cache');
  clearButton.onclick = async () => {
    try {
      requireValid(cacheStorage && typeof cacheStorage.delete === 'function', 'Quick-preview cache is unavailable');
      clearButton.disabled = true;
      await cacheStorage.delete(cacheName(contentBaseFor(baseUrl)));
      clearButton.disabled = false;
      document.getElementById('error').hidden = true;
      if (embedded) await input.onCacheCleared?.();
      else document.defaultView.location.reload();
    } catch (error) {
      clearButton.disabled = false;
      showError(document, error);
    }
  };
  try {
    const catalog = await loadCatalog(input, baseUrl, cacheStorage);
    createInterface(document, catalog, { baseUrl, synthesis: input.synthesis, Utterance: input.Utterance });
    return true;
  } catch (error) {
    document.getElementById('app').hidden = true;
    showError(document, error);
    input.onError?.(error);
    return false;
  } finally {
    document.getElementById('loading').hidden = true;
  }
}

// The standalone page starts on its own; the learner workspace imports this module instead.
if (typeof document !== 'undefined' && document.getElementById('quick-actions')) {
  startQuickPreview(document);
}
