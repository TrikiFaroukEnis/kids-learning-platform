import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import {
  checkPracticeAnswer, createPractice, createQuickAudio, createQuickCatalog, createQuickWordCatalog, loadQuickCorpus,
  renderQuickReader, startQuickPreview
} from '../src/quick-preview.js';

const contentRoot = new URL('../content/', import.meta.url);
const readJson = path => JSON.parse(readFileSync(new URL(path, contentRoot), 'utf8'));
const manifest = readJson('publication/manifest.json');
const letters = readJson('letters/letters.json');
const syllables = readJson('syllables/cv.json');
const baseUrl = 'http://127.0.0.1:12345/nested/v2/';
const manifestUrl = new URL('content/publication/manifest.json', baseUrl).href;
const ref = item => ({ id: item.id, version: item.version });

function catalog() {
  return createQuickCatalog({ manifest, letters, syllables });
}

function corpusFetch({ requests = [], tamper, replacementManifest, missing, unavailable, files = new Map() } = {}) {
  return async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, new URL(baseUrl).origin);
    assert.ok(parsed.pathname.startsWith('/nested/v2/content/'));
    const path = parsed.pathname.slice('/nested/v2/content/'.length);
    requests.push({ path, options });
    if (unavailable === true || unavailable === path) throw new TypeError('Network unavailable');
    if (path === missing) return new Response('', { status: 404 });
    let bytes = path === 'publication/manifest.json' && replacementManifest
      ? Buffer.from(JSON.stringify(replacementManifest))
      : files.get(path) || await readFile(new URL(path, contentRoot));
    bytes = Buffer.from(bytes);
    if (path === tamper) bytes[bytes.length - 2] ^= 1;
    return new Response(bytes);
  };
}

function memoryCaches() {
  const stores = new Map();
  const storage = {
    stores,
    puts: [],
    failPut: undefined,
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        async match(key) {
          const entry = entries.get(String(key));
          if (!entry) return undefined;
          return new Response(entry.bytes.slice(0), {
            headers: entry.headers, status: entry.status, statusText: entry.statusText
          });
        },
        async put(key, response) {
          key = String(key);
          storage.puts.push({ name, key });
          if (storage.failPut?.(name, key)) throw new Error('Simulated cache quota failure');
          entries.set(key, {
            bytes: await response.arrayBuffer(), headers: [...response.headers],
            status: response.status, statusText: response.statusText
          });
        },
        async delete(key) { return entries.delete(String(key)); }
      };
    },
    async delete(name) { return stores.delete(name); }
  };
  return storage;
}

function quickCacheName(caches) {
  const names = [...caches.stores.keys()].filter(name => name.startsWith('arabic-reading-v2-quick-preview-'));
  assert.equal(names.length, 1);
  return names[0];
}

async function corruptCachedResponse(cache, key) {
  const original = await cache.match(key);
  assert.ok(original, key);
  const bytes = new Uint8Array(await original.arrayBuffer());
  bytes[bytes.length - 2] ^= 1;
  await cache.put(key, new Response(bytes, { headers: original.headers }));
}

async function updatedCorpus() {
  const replacementManifest = structuredClone(manifest);
  const files = new Map();
  for (const path of ['letters/letters.json', 'syllables/cv.json']) {
    const bytes = Buffer.concat([await readFile(new URL(path, contentRoot)), Buffer.from('\n')]);
    const entry = replacementManifest.files.find(item => item.path === path);
    entry.bytes = bytes.length;
    entry.sha256 = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
    files.set(path, bytes);
  }
  return { replacementManifest, files };
}

function fakeDocument() {
  const html = readFileSync(new URL('../quick-preview.html', import.meta.url), 'utf8');
  const document = {
    elements: new Map(),
    ranges: [],
    listeners: new Set(),
    defaultView: {
      addEventListener(type, listener) { document.listeners.add(listener); },
      removeEventListener(type, listener) { document.listeners.delete(listener); }
    },
    getElementById(id) { return this.elements.get(id); },
    createTextNode(text) { return { textContent: text }; },
    createRange() {
      const range = {
        setStart(node, offset) { this.start = { node, offset }; },
        setEnd(node, offset) { this.end = { node, offset }; },
        getClientRects() { return [{ left: 1, top: 2, width: 3, height: 4 }]; }
      };
      this.ranges.push(range);
      return range;
    }
  };
  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.ownerDocument = document;
      this.children = [];
      this.style = {};
      this.classList = { add() {}, remove() {} };
      this.handlers = new Map();
      this.scrollLeft = 0;
      this.scrollTop = 0;
      this.hidden = false;
      this.disabled = false;
      this.text = '';
    }

    set textContent(value) { this.text = String(value); this.children = []; }
    get textContent() { return this.text + this.children.map(node => node.textContent).join(''); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.text = ''; this.children = nodes; }
    setAttribute() {}
    getBoundingClientRect() { return { left: 0, top: 0 }; }
    addEventListener(type, handler) {
      if (!this.handlers.has(type)) this.handlers.set(type, []);
      this.handlers.get(type).push(handler);
    }
    dispatch(type, properties = {}) {
      if (this.disabled) return;
      const event = {
        target: this, defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; }, ...properties
      };
      if (type === 'click') this.onclick?.(event);
      for (const handler of this.handlers.get(type) || []) handler(event);
      return event;
    }
    focus() { document.activeElement = this; }
    querySelectorAll(selector) {
      assert.equal(selector, 'button');
      return this.children.filter(node => node.tagName === 'BUTTON');
    }
  }
  document.createElement = tag => new Element(tag);
  for (const [, tag, attributes, id] of html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*\bid="([^"]+)"[^>]*)>/giu)) {
    const element = document.createElement(tag);
    element.hidden = /(?:^|\s)hidden(?:\s|$)/u.test(attributes);
    document.elements.set(id, element);
  }
  return document;
}

function fakeReaderContainer() {
  const document = fakeDocument();
  const container = document.createElement('div');
  return { container, ranges: document.ranges, listeners: document.listeners };
}

function fakeSpeech(voices, complete = true) {
  const spoken = [];
  let cancelled = 0;
  const synthesis = {
    getVoices() { return voices; },
    speak(utterance) {
      spoken.push(utterance);
      if (complete) queueMicrotask(() => utterance.onend());
    },
    cancel() { cancelled += 1; }
  };
  class Utterance {
    constructor(text) { this.text = text; }
  }
  return { synthesis, Utterance, spoken, cancelled: () => cancelled };
}

async function waitForSpeech(speech, count) {
  const deadline = Date.now() + 5000;
  while (speech.spoken.length < count) {
    if (Date.now() >= deadline) throw new Error('Speech did not start');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

const localVoice = { voiceURI: 'local-ar', name: 'Local Arabic', lang: 'ar-SA', localService: true };
const remoteVoice = { voiceURI: 'remote-ar', name: 'Remote Arabic', lang: 'ar-SA', localService: false };
const englishVoice = { voiceURI: 'local-en', name: 'Local English', lang: 'en-US', localService: true };

describe('quick corpus preview', () => {
  it('loads the real two corpus documents relative to a nested V2 base and verifies their manifest', async () => {
    const requests = [];
    const loaded = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ requests }), caches: memoryCaches() });
    assert.deepEqual(new Set(requests.map(request => request.path)), new Set([
      'publication/manifest.json', 'letters/letters.json', 'syllables/cv.json'
    ]));
    assert.equal(requests.length, 3);
    assert.ok(requests.every(request => request.options.cache === 'no-store'));
    assert.equal(loaded.items('letter').length, letters.count);
    assert.equal(loaded.items('syllable').length, syllables.count);
    assert.deepEqual(loaded.get({ id: 'ar.letter.ba', version: 1 }),
      letters.records.find(item => item.id === 'ar.letter.ba'));
    assert.deepEqual(loaded.get({ id: 'ar.syl.b-a', version: 1 }),
      syllables.records.find(item => item.id === 'ar.syl.b-a'));
  });

  it('rejects altered bytes for either corpus file before exposing records', async () => {
    for (const tamper of ['letters/letters.json', 'syllables/cv.json']) {
      await assert.rejects(loadQuickCorpus({ baseUrl, fetch: corpusFetch({ tamper }), caches: memoryCaches() }),
        error => error.message.includes(tamper) && /checksum/i.test(error.message));
    }
  });

  it('rejects missing, duplicate, or unreachable manifest references', async () => {
    const path = 'letters/letters.json';
    const missingEntry = structuredClone(manifest);
    missingEntry.files = missingEntry.files.filter(entry => entry.path !== path);
    await assert.rejects(loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ replacementManifest: missingEntry }), caches: memoryCaches()
    }), /manifest/i);
    const duplicateEntry = structuredClone(manifest);
    duplicateEntry.files.push(duplicateEntry.files.find(entry => entry.path === path));
    await assert.rejects(loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ replacementManifest: duplicateEntry }), caches: memoryCaches()
    }), /manifest/i);
    await assert.rejects(loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ missing: path }), caches: memoryCaches()
    }), /letters\/letters\.json/u);
  });

  it('reloads a verified snapshot offline without touching the full-preview cache', async () => {
    const caches = memoryCaches();
    const fullName = 'arabic-reading-v2-corpus-%2Fnested%2Fv2%2Fcontent%2F';
    const full = await caches.open(fullName);
    await full.put(manifestUrl, new Response('full-preview manifest'));
    const online = await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    assert.equal(online.offline, false);
    const name = quickCacheName(caches);
    const entries = caches.stores.get(name);
    for (const path of ['letters/letters.json', 'syllables/cv.json']) {
      const digest = manifest.files.find(entry => entry.path === path).sha256.slice(7);
      assert.ok([...entries.keys()].some(key => key.includes(path) && key.includes(digest)), path);
    }
    assert.equal(caches.puts.filter(put => put.name === name).at(-1).key, manifestUrl);
    const requests = [];
    const offline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true, requests }), caches });
    assert.equal(offline.offline, true);
    assert.deepEqual(offline.get({ id: 'ar.syl.b-i', version: 1 }), online.get({ id: 'ar.syl.b-i', version: 1 }));
    assert.deepEqual(requests.map(request => request.path), ['publication/manifest.json']);
    const unavailableManifest = await loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ missing: 'publication/manifest.json' }), caches
    });
    assert.equal(unavailableManifest.offline, true);
    assert.equal(await (await full.match(manifestUrl)).text(), 'full-preview manifest');

    const document = fakeDocument();
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    assert.equal(document.getElementById('app').hidden, false);
    assert.match(document.getElementById('snapshot-status').textContent, /دون اتصال|offline/i);
  });

  it('surfaces unexpected manifest and corpus fetch errors instead of hiding them as network failures', async () => {
    const caches = memoryCaches();
    const fetchCorpus = corpusFetch();
    await loadQuickCorpus({ baseUrl, fetch: fetchCorpus, caches });
    for (const path of ['publication/manifest.json', 'letters/letters.json']) {
      const unexpected = new RangeError(`Unexpected failure: ${path}`);
      const fetch = async (url, options) => {
        if (new URL(url).pathname.endsWith(path)) throw unexpected;
        return fetchCorpus(url, options);
      };
      await assert.rejects(loadQuickCorpus({ baseUrl, fetch, caches }), error => error === unexpected);
      const document = fakeDocument();
      await startQuickPreview(document, { baseUrl, fetch, caches });
      assert.equal(document.getElementById('app').hidden, true);
      assert.equal(document.getElementById('error').hidden, false);
      assert.equal(document.getElementById('error-detail').textContent, unexpected.message);
    }
  });

  it('does not fall back when a fresh manifest or corpus file is corrupt or its file is unavailable', async () => {
    const caches = memoryCaches();
    await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    for (const tamper of ['publication/manifest.json', 'letters/letters.json', 'syllables/cv.json']) {
      const document = fakeDocument();
      await startQuickPreview(document, { baseUrl, fetch: corpusFetch({ tamper }), caches });
      assert.equal(document.getElementById('app').hidden, true, tamper);
      assert.equal(document.getElementById('error').hidden, false, tamper);
      assert.match(document.getElementById('error-detail').textContent, /checksum|json/i);
    }
    await assert.rejects(loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ unavailable: 'letters/letters.json' }), caches
    }), /letters\/letters\.json/u);
    const offline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    assert.equal(offline.offline, true);
  });

  it('reports corrupt cached corpus or manifest bytes rather than switching snapshots', async () => {
    for (const target of ['letters/letters.json', 'syllables/cv.json', 'publication/manifest.json']) {
      const caches = memoryCaches();
      await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
      const name = quickCacheName(caches);
      const cache = await caches.open(name);
      const key = target === 'publication/manifest.json' ? manifestUrl
        : [...caches.stores.get(name).keys()].find(value => value.includes(target));
      await corruptCachedResponse(cache, key);
      const requests = [];
      const document = fakeDocument();
      await startQuickPreview(document, { baseUrl, fetch: corpusFetch({ unavailable: true, requests }), caches });
      assert.equal(document.getElementById('app').hidden, true, target);
      assert.equal(document.getElementById('error').hidden, false, target);
      assert.match(document.getElementById('error-detail').textContent, /cached.*checksum/i);
      assert.deepEqual(requests.map(request => request.path), ['publication/manifest.json']);
      await assert.rejects(loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches }), /cached.*checksum/i);
    }
  });

  it('keeps the previous complete snapshot if an updated snapshot cannot be cached', async () => {
    const caches = memoryCaches();
    await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    const name = quickCacheName(caches);
    const cache = await caches.open(name);
    const previousManifest = await (await cache.match(manifestUrl)).text();
    const updated = await updatedCorpus();
    const newSyllableHash = updated.replacementManifest.files
      .find(entry => entry.path === 'syllables/cv.json').sha256.slice(7);
    caches.failPut = (cacheName, key) => cacheName === name && key.includes(newSyllableHash);
    await assert.rejects(loadQuickCorpus({ baseUrl, fetch: corpusFetch(updated), caches }), /cache|quota/i);
    assert.equal(await (await cache.match(manifestUrl)).text(), previousManifest);
    const offline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    assert.equal(offline.offline, true);
    assert.deepEqual(offline.get({ id: 'ar.letter.ba', version: 1 }),
      letters.records.find(item => item.id === 'ar.letter.ba'));
    caches.failPut = (cacheName, key) => cacheName === name && key === manifestUrl;
    await assert.rejects(loadQuickCorpus({ baseUrl, fetch: corpusFetch(updated), caches }), /cache|quota/i);
    assert.equal(await (await cache.match(manifestUrl)).text(), previousManifest);
    caches.failPut = undefined;
    const refreshed = await loadQuickCorpus({ baseUrl, fetch: corpusFetch(updated), caches });
    assert.equal(refreshed.offline, false);
    assert.notEqual(await (await cache.match(manifestUrl)).text(), previousManifest);
    const refreshedOffline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    assert.equal(refreshedOffline.offline, true);
    assert.deepEqual(refreshedOffline.get({ id: 'ar.letter.ba', version: 1 }), refreshed.get({ id: 'ar.letter.ba', version: 1 }));
  });

  it('only clears the quick-preview cache when the user explicitly requests it', async () => {
    const caches = memoryCaches();
    const fullName = 'arabic-reading-v2-corpus-%2Fnested%2Fv2%2Fcontent%2F';
    const full = await caches.open(fullName);
    await full.put(manifestUrl, new Response('full-preview manifest'));
    await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    const name = quickCacheName(caches);
    const document = fakeDocument();
    let reloaded = false;
    document.defaultView.location = { reload() { reloaded = true; } };
    await startQuickPreview(document, {
      baseUrl, fetch: corpusFetch({ tamper: 'syllables/cv.json' }), caches
    });
    await document.getElementById('clear-quick-cache').onclick();
    assert.equal(caches.stores.has(name), false);
    assert.equal(await (await full.match(manifestUrl)).text(), 'full-preview manifest');
    assert.equal(reloaded, true);
  });

  it('loads real audio metadata only on demand and reuses its verified quick-only cache offline', async () => {
    const caches = memoryCaches();
    const requests = [];
    const data = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ requests }), caches });
    assert.ok(!requests.some(request => request.path === 'audio/assets.json'));
    const speech = fakeSpeech([remoteVoice, englishVoice, localVoice]);
    const player = createQuickAudio({ catalog: data, baseUrl, ...speech });
    const target = data.get({ id: 'ar.syl.b-i', version: 1 });
    assert.equal(await player.play({ content: ref(target), mode: 'guided', responded: false }), 'tts-preview');
    assert.equal(speech.spoken[0].text, target.pronunciationText);
    assert.equal(speech.spoken[0].voice.voiceURI, localVoice.voiceURI);
    assert.ok(requests.some(request => request.path === 'audio/assets.json'));
    const digest = manifest.files.find(entry => entry.path === 'audio/assets.json').sha256.slice(7);
    assert.ok([...caches.stores.get(quickCacheName(caches)).keys()]
      .some(key => key.includes('audio/assets.json') && key.includes(digest)));
    const offlineRequests = [];
    const offline = await loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ unavailable: true, requests: offlineRequests }), caches
    });
    const offlineSpeech = fakeSpeech([localVoice]);
    const offlinePlayer = createQuickAudio({ catalog: offline, baseUrl, ...offlineSpeech });
    assert.equal(await offlinePlayer.play({ content: ref(target), mode: 'guided', responded: false }), 'tts-preview');
    assert.deepEqual(offlineRequests.map(request => request.path), ['publication/manifest.json']);
  });

  it('reports absent offline metadata and rejects remote or non-Arabic voices', async () => {
    const caches = memoryCaches();
    await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    const offline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    const target = offline.get({ id: 'ar.letter.ba', version: 1 });
    const player = createQuickAudio({ catalog: offline, baseUrl, ...fakeSpeech([localVoice]) });
    await assert.rejects(player.play({ content: ref(target), mode: 'guided', responded: false }),
      { code: 'AUDIO_METADATA_OFFLINE' });
    const document = fakeDocument();
    await startQuickPreview(document, {
      baseUrl, fetch: corpusFetch({ unavailable: true }), caches, ...fakeSpeech([localVoice])
    });
    await document.getElementById('study-listen').onclick();
    assert.match(document.getElementById('study-audio-status').textContent, /بيانات الصوت.*دون اتصال/u);
    assert.equal(document.getElementById('app').hidden, false);

    const online = await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    const speech = fakeSpeech([remoteVoice, englishVoice]);
    const noVoice = createQuickAudio({ catalog: online, baseUrl, ...speech });
    await assert.rejects(noVoice.play({ content: ref(target), mode: 'guided', responded: false }),
      { code: 'AUDIO_VOICE_UNAVAILABLE' });
    assert.equal(speech.spoken.length, 0);
  });

  it('shows an unexpected audio metadata error without blocking play', async () => {
    const fetchCorpus = corpusFetch();
    const unexpected = new RangeError('Unexpected audio metadata failure');
    const fetch = async (url, options) => {
      if (new URL(url).pathname.endsWith('/audio/assets.json')) throw unexpected;
      return fetchCorpus(url, options);
    };
    const document = fakeDocument();
    await startQuickPreview(document, { baseUrl, fetch, caches: memoryCaches(), ...fakeSpeech([localVoice]) });
    await document.getElementById('study-listen').onclick();
    assert.match(document.getElementById('study-audio-status').textContent, /Unexpected audio metadata failure/u);
    assert.equal(document.getElementById('app').hidden, false);
  });

  it('surfaces corrupt fresh and cached audio metadata without switching snapshots', async () => {
    const caches = memoryCaches();
    const target = { id: 'ar.letter.ba', version: 1 };
    const corrupted = await loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ tamper: 'audio/assets.json' }), caches
    });
    await assert.rejects(createQuickAudio({ catalog: corrupted, baseUrl, ...fakeSpeech([localVoice]) })
      .play({ content: target, mode: 'guided', responded: false }), { code: 'CORRUPT_RECORD' });
    const online = await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    await createQuickAudio({ catalog: online, baseUrl, ...fakeSpeech([localVoice]) })
      .play({ content: target, mode: 'guided', responded: false });
    const name = quickCacheName(caches);
    const cache = await caches.open(name);
    const key = [...caches.stores.get(name).keys()].find(value => value.includes('audio/assets.json'));
    await corruptCachedResponse(cache, key);
    const offline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    const document = fakeDocument();
    await startQuickPreview(document, {
      baseUrl, fetch: corpusFetch({ unavailable: true }), caches, ...fakeSpeech([localVoice])
    });
    await document.getElementById('study-listen').onclick();
    assert.match(document.getElementById('study-audio-status').textContent, /التحقق|checksum/i);
    await assert.rejects(createQuickAudio({ catalog: offline, baseUrl, ...fakeSpeech([localVoice]) })
      .play({ content: target, mode: 'guided', responded: false }), { code: 'CORRUPT_RECORD' });
  });

  it('never plays or fetches a hint for an unanswered question and cancels pending audio on entry',
    { timeout: 10000 }, async () => {
    const caches = memoryCaches();
    const requests = [];
    const baseFetch = corpusFetch({ requests });
    const requested = Promise.withResolvers();
    const release = Promise.withResolvers();
    const fetch = async (url, options) => {
      if (new URL(url).pathname.endsWith('/audio/assets.json')) {
        requested.resolve();
        await release.promise;
      }
      return baseFetch(url, options);
    };
    const speech = fakeSpeech([localVoice]);
    const document = fakeDocument();
    await startQuickPreview(document, { baseUrl, fetch, caches, ...speech });
    const pending = document.getElementById('study-listen').onclick();
    await requested.promise;
    document.getElementById('practice-start').dispatch('click');
    release.resolve();
    await pending;
    assert.equal(speech.spoken.length, 0);
    const count = requests.length;
    await document.getElementById('study-listen').onclick();
    await document.getElementById('practice-listen').onclick();
    assert.equal(requests.length, count);
    assert.equal(speech.spoken.length, 0);
    const data = catalog();
    const target = data.get({ id: 'ar.letter.ba', version: 1 });
    const player = createQuickAudio({ catalog: await loadQuickCorpus({ baseUrl, fetch: baseFetch, caches }), baseUrl, ...speech });
    await assert.rejects(player.play({ content: ref(target), mode: 'review', responded: false }),
      { code: 'CUE_PROHIBITED' });
    assert.equal(speech.spoken.length, 0);
  });

  it('starts matching immediately and lets the learner return to exploring', async () => {
    const document = fakeDocument();
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch(), caches: memoryCaches() });
    const selected = letters.records.find(item => item.id === document.getElementById('item-select').value);
    assert.ok(selected);
    document.getElementById('quick-play').dispatch('click');
    assert.equal(document.getElementById('quick-actions').hidden, true);
    assert.equal(document.getElementById('explore').hidden, true);
    assert.equal(document.getElementById('practice').hidden, false);
    assert.ok(document.getElementById('practice-options').children.some(
      button => button.textContent === selected.displayText
    ));
    document.getElementById('practice-back').dispatch('click');
    assert.equal(document.getElementById('quick-actions').hidden, false);
    assert.equal(document.getElementById('explore').hidden, false);
    assert.equal(document.getElementById('practice').hidden, true);
  });

  it('stops local speech on item changes and permits listening only after a correct answer',
    { timeout: 15000 }, async () => {
    const caches = memoryCaches();
    const speech = fakeSpeech([localVoice], false);
    const document = fakeDocument();
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch(), caches, ...speech });
    const pending = document.getElementById('study-listen').onclick();
    await waitForSpeech(speech, 1);
    document.getElementById('kind-select').value = 'syllable';
    document.getElementById('kind-select').dispatch('change');
    await pending;
    assert.equal(speech.cancelled(), 1);
    assert.equal(speech.spoken.length, 1);

    document.getElementById('practice-start').dispatch('click');
    const target = catalog().get({ id: 'ar.syl.b-a', version: 1 });
    const options = document.getElementById('practice-options').children;
    options.find(button => button.textContent !== target.displayText).dispatch('click');
    await document.getElementById('practice-listen').onclick();
    assert.equal(speech.spoken.length, 1);
    options.find(button => button.textContent === target.displayText).dispatch('click');
    const afterAnswer = document.getElementById('practice-listen').onclick();
    await waitForSpeech(speech, 2);
    document.getElementById('practice-next').dispatch('click');
    await afterAnswer;
    assert.equal(speech.cancelled(), 2);
  });

  it('supports an explicit stop and shows playback errors without blocking practice', async () => {
    const speech = fakeSpeech([localVoice], false);
    const document = fakeDocument();
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch(), caches: memoryCaches(), ...speech });
    const pending = document.getElementById('study-listen').onclick();
    await waitForSpeech(speech, 1);
    document.getElementById('study-stop').dispatch('click');
    await pending;
    assert.equal(speech.cancelled(), 1);
    assert.match(document.getElementById('study-audio-status').textContent, /أُوقف/u);

    speech.synthesis.speak = utterance => queueMicrotask(() => utterance.onerror());
    await document.getElementById('study-listen').onclick();
    assert.match(document.getElementById('study-audio-status').textContent, /تعذّر الاستماع/u);
    assert.equal(document.getElementById('study-listen').disabled, false);
    document.getElementById('practice-start').dispatch('click');
    assert.equal(document.getElementById('practice').hidden, false);
  });

  it('selects versioned corpus records and resolves only their actual letter/CV relationships', () => {
    const data = catalog();
    const ba = data.get({ id: 'ar.letter.ba', version: 1 });
    const related = data.related(ref(ba));
    assert.deepEqual(related.map(item => item.id), ['ar.syl.b-a', 'ar.syl.b-i', 'ar.syl.b-u']);
    assert.equal(data.related(ref(related[0]))[0], ba);
    assert.deepEqual(data.related({ id: 'ar.letter.alif', version: 1 }), []);
    assert.throws(() => data.items('word'), /kind/i);
    assert.throws(() => data.get({ id: 'ar.letter.missing', version: 1 }), /reference/i);
    assert.throws(() => data.get({ id: ba.id, version: ba.version + 1 }), /reference/i);
    assert.throws(() => data.related({ id: ba.id }), /reference/i);
    const last = data.items('letter').at(-1);
    assert.equal(data.next(ref(last)), data.items('letter')[0]);
  });

  it('rejects a broken corpus letter reference and material marked for correction', () => {
    const brokenSyllables = structuredClone(syllables);
    const syllable = brokenSyllables.records.find(item => item.id === 'ar.syl.b-a');
    syllable.features = syllable.features.map(feature => feature === 'letter:ba' ? 'letter:missing' : feature);
    assert.throws(() => createQuickCatalog({ manifest, letters, syllables: brokenSyllables }), /letter reference/i);
    syllable.features = syllable.features.map(feature => feature === 'letter:missing' ? 'letter:ta' : feature);
    assert.throws(() => createQuickCatalog({ manifest, letters, syllables: brokenSyllables }), /reference mismatch/i);
    syllable.features = syllable.features.map(feature => feature === 'letter:ta' ? 'letter:ba' : feature);
    syllable.authoring.nucleus = 'i';
    syllable.features = syllable.features.map(feature => feature === 'vowel:a' ? 'vowel:i' : feature);
    assert.throws(() => createQuickCatalog({ manifest, letters, syllables: brokenSyllables }), /CV syllable/i);
    const correctedLetters = structuredClone(letters);
    correctedLetters.records.find(item => item.id === 'ar.letter.ba').review.spelling.status = 'needs-correction';
    assert.throws(() => createQuickCatalog({ manifest, letters: correctedLetters, syllables }), /correction/i);
  });

  it('builds letter and vowel-contrast practice entirely from real records and checks chosen references', () => {
    const data = catalog();
    const letter = data.get({ id: 'ar.letter.ba', version: 1 });
    const letterQuestion = createPractice(data, ref(letter), 0);
    assert.equal(letterQuestion.cue.letterName, letter.pronunciationText);
    assert.equal(letterQuestion.options.length, 3);
    assert.ok(letterQuestion.options.every(option => option.kind === 'letter' && data.get(ref(option)) === option));
    assert.equal(new Set(letterQuestion.options.map(option => option.displayText)).size, 3);
    assert.equal(checkPracticeAnswer(letterQuestion, ref(letter)), true);
    assert.equal(checkPracticeAnswer(letterQuestion, ref(letterQuestion.options.find(option => option !== letter))), false);
    const reordered = createPractice(data, ref(letter), 1);
    assert.notEqual(letterQuestion.options.indexOf(letter), reordered.options.indexOf(letter));

    const target = data.get({ id: 'ar.syl.b-i', version: 1 });
    const question = createPractice(data, ref(target), 0);
    assert.equal(question.cue.letterName, letter.pronunciationText);
    assert.equal(question.cue.nucleus, target.authoring.nucleus);
    assert.equal(question.cue.vowelName, 'الكسرة');
    assert.equal(question.cue.ipa, target.authoring.ipa);
    assert.equal(createPractice(data, { id: 'ar.syl.b-a', version: 1 }).cue.vowelName, 'الفتحة');
    assert.equal(createPractice(data, { id: 'ar.syl.b-u', version: 1 }).cue.vowelName, 'الضمة');
    assert.deepEqual(new Set(question.options.map(item => item.id)),
      new Set(data.related(ref(letter)).map(item => item.id)));
    assert.ok(question.options.every(option => data.get(ref(option)) === option));
    assert.equal(checkPracticeAnswer(question, ref(target)), true);
    assert.equal(checkPracticeAnswer(question, ref(question.options.find(option => option !== target))), false);
    const outside = data.items('syllable').find(item => !question.options.includes(item));
    assert.throws(() => checkPracticeAnswer(question, ref(outside)), /reference/i);
    assert.throws(() => checkPracticeAnswer(question, { id: target.id, version: target.version + 1 }), /reference/i);
    assert.throws(() => createPractice(data, { id: 'ar.syl.missing', version: 1 }, 0), /reference/i);
    assert.ok(Object.values(target.review).every(decision => decision.status === 'pending'));
  });

  it('can make an unambiguous question from every available corpus item', () => {
    const data = catalog();
    for (const kind of ['letter', 'syllable']) {
      for (const item of data.items(kind)) {
        const question = createPractice(data, ref(item));
        assert.equal(question.options.length, 3, item.id);
        assert.equal(new Set(question.options.map(option => option.displayText)).size, 3, item.id);
        assert.ok(question.options.every(option => data.get(ref(option)) === option), item.id);
        assert.equal(checkPracticeAnswer(question, ref(item)), true, item.id);
        assert.equal(question.options.filter(option => checkPracticeAnswer(question, ref(option))).length, 1, item.id);
        for (const option of question.options.filter(candidate => candidate !== item)) {
          if (kind === 'letter') assert.notEqual(option.pronunciationText, question.cue.letterName, item.id);
          else assert.ok(data.related(ref(option))[0].pronunciationText !== question.cue.letterName
            || option.authoring.nucleus !== question.cue.nucleus, item.id);
        }
      }
    }
  });

  it('uses the real reading engine to highlight the complete shaped Arabic grapheme', () => {
    const target = catalog().get({ id: 'ar.syl.b-a', version: 1 });
    const { container, ranges, listeners } = fakeReaderContainer();
    const reader = renderQuickReader(container, target);
    const textNode = container.children[0].children[0];
    assert.equal(textNode.textContent, target.displayText);
    assert.equal(container.children[0].children.length, 1);
    assert.equal(reader.setHighlight({ start: 0, end: 1 }).ok, true);
    assert.equal(ranges[0].start.node, textNode);
    assert.equal(ranges[0].start.offset, 0);
    assert.equal(ranges[0].end.offset, target.displayText.length);
    assert.equal(container.children[1].children.length, 1);
    assert.equal(reader.setHighlight(null).ok, true);
    assert.equal(container.children[1].children.length, 0);
    assert.equal(listeners.size, 1);
    reader.destroy();
    assert.equal(listeners.size, 0);
    assert.equal(container.children.length, 0);
  });

  it('lets a learner select, practice, retry, reveal, highlight, and return without saving', async () => {
    const data = catalog();
    const document = fakeDocument();
    const element = id => document.getElementById(id);
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch(), caches: memoryCaches() });
    const initial = data.get({ id: 'ar.letter.ba', version: 1 });
    assert.equal(element('app').hidden, false);
    assert.equal(element('loading').hidden, true);
    assert.equal(element('item-select').value, initial.id);
    assert.equal(element('study-reader').textContent, initial.displayText);

    const syllable = data.get({ id: 'ar.syl.b-i', version: 1 });
    element('related-items').children.find(button => button.textContent === syllable.displayText).dispatch('click');
    assert.equal(element('kind-select').value, 'syllable');
    assert.equal(element('item-select').value, syllable.id);
    const syllableOption = element('item-select').children.find(option => option.value === syllable.id);
    assert.ok(syllableOption.textContent.includes('الكسرة'));
    assert.ok(!syllableOption.textContent.includes(syllable.authoring.ipa));
    assert.equal(document.activeElement, element('item-select'));
    element('practice-start').dispatch('click');
    assert.equal(element('explore').hidden, true);
    assert.equal(element('practice').hidden, false);
    assert.equal(element('study-reader').children.length, 0);
    assert.equal(element('practice-result').hidden, true);
    assert.equal(document.activeElement, element('practice-question'));
    assert.ok(element('practice-cue').textContent.includes(initial.pronunciationText));
    assert.ok(element('practice-cue').textContent.includes('الكسرة'));
    assert.ok(!element('practice-cue').textContent.includes(syllable.authoring.ipa));
    const choices = element('practice-options').children;
    choices.find(button => button.textContent !== syllable.displayText).dispatch('click');
    assert.equal(element('practice-result').hidden, true);
    assert.ok(element('practice-feedback').textContent);
    choices.find(button => button.textContent === syllable.displayText).dispatch('click');
    assert.equal(element('practice-result').hidden, false);
    assert.equal(element('practice-reader').textContent, syllable.displayText);
    assert.ok(choices.every(button => button.disabled));
    assert.equal(document.activeElement, element('practice-result-title'));
    element('practice-highlight').dispatch('click');
    assert.equal(document.ranges.at(-1).end.offset, syllable.displayText.length);

    const next = data.next(ref(syllable));
    element('practice-next').dispatch('click');
    assert.equal(element('practice-result').hidden, true);
    assert.ok(element('practice-options').children.every(button => !button.disabled));
    element('practice-back').dispatch('click');
    assert.equal(element('explore').hidden, false);
    assert.equal(element('practice').hidden, true);
    assert.equal(element('item-select').value, next.id);
    assert.equal(element('study-reader').textContent, next.displayText);
    assert.equal(document.activeElement, element('practice-start'));

    element('kind-select').value = 'letter';
    element('kind-select').dispatch('change');
    assert.equal(element('item-select').value, initial.id);
    element('kind-select').value = 'syllable';
    element('kind-select').dispatch('change');
    assert.equal(element('item-select').value, data.related(ref(initial))[0].id);
    element('item-select').value = 'unknown-reference';
    element('item-select').dispatch('change');
    assert.equal(element('error').hidden, false);
    assert.match(element('error-detail').textContent, /reference/i);
    assert.equal(document.activeElement, element('error'));
    element('kind-select').value = 'letter';
    element('kind-select').dispatch('change');
    assert.equal(element('error').hidden, true);
  });

  it('lets the learner close the quick matching game with Escape', async () => {
    const document = fakeDocument();
    const element = id => document.getElementById(id);
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch(), caches: memoryCaches() });
    element('quick-play').dispatch('click');
    for (const properties of [
      { shiftKey: true }, { isComposing: true }, { repeat: true },
      { target: { isContentEditable: true } }, { target: { matches: () => true } }
    ]) {
      const ignored = element('practice').dispatch('keydown', { key: 'Escape', ...properties });
      assert.equal(ignored.defaultPrevented, false);
      assert.equal(element('practice').hidden, false);
    }
    const escape = element('practice').dispatch('keydown', { key: 'Escape' });
    assert.equal(escape.defaultPrevented, true);
    assert.equal(element('practice').hidden, true);
    assert.equal(element('explore').hidden, false);
    assert.equal(document.activeElement, element('practice-start'));
  });

  it('stops quick-game audio when Escape returns to exploration', { timeout: 15000 }, async () => {
    const speech = fakeSpeech([localVoice], false);
    const document = fakeDocument();
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch(), caches: memoryCaches(), ...speech });
    const selected = letters.records.find(item => item.id === document.getElementById('item-select').value);
    document.getElementById('quick-play').dispatch('click');
    document.getElementById('practice-options').children
      .find(button => button.textContent === selected.displayText).dispatch('click');
    const playback = document.getElementById('practice-listen').onclick();
    await waitForSpeech(speech, 1);
    document.getElementById('practice').dispatch('keydown', { key: 'Escape' });
    await playback;
    assert.equal(speech.cancelled(), 1);
    assert.equal(document.getElementById('explore').hidden, false);
  });

  it('shows a checksum failure and keeps the preview hidden', async () => {
    const document = fakeDocument();
    await startQuickPreview(document, {
      baseUrl, fetch: corpusFetch({ tamper: 'syllables/cv.json' }), caches: memoryCaches()
    });
    assert.equal(document.getElementById('app').hidden, true);
    assert.equal(document.getElementById('loading').hidden, true);
    assert.equal(document.getElementById('error').hidden, false);
    assert.match(document.getElementById('error-detail').textContent, /checksum.*syllables\/cv\.json/i);
    assert.equal(document.activeElement, document.getElementById('error'));
  });
});

describe('quick word discovery', () => {
  it('loads real words only on request, matches their documented CV syllables, and reuses them offline', async () => {
    const caches = memoryCaches();
    const requests = [];
    const data = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ requests }), caches });
    assert.ok(!requests.some(request => request.path === 'words/surface-forms.json'));
    assert.ok(!requests.some(request => request.path === 'audio/assets.json'));

    const [words, shared] = await Promise.all([data.loadWords(), data.loadWords()]);
    assert.equal(words, shared);
    assert.equal(requests.filter(request => request.path === 'words/surface-forms.json').length, 1);
    assert.ok(!requests.some(request => request.path === 'audio/assets.json'));
    const realWords = readJson('words/surface-forms.json');
    const byId = new Map(realWords.records.map(item => [item.id, item]));
    const candidates = words.items('word');
    assert.ok(candidates.length >= 3);
    assert.ok(candidates.some(item => item.id === 'ar.word.sat.read'));
    for (const word of candidates) {
      assert.deepEqual(word, byId.get(word.id));
      const parts = words.syllables(ref(word));
      assert.equal(parts.length, word.exactGraphemes.length);
      parts.forEach((part, index) => {
        assert.equal(data.get(ref(part)), part);
        assert.equal(part.displayText, word.exactGraphemes[index]);
        assert.equal(word.authoring.writtenSyllables[index].pattern, 'CV');
        assert.equal(part.authoring.ipa, `/${word.authoring.writtenSyllables[index].ipa}/`);
        assert.ok(part.authoring.sourceWordIds.includes(word.authoring.lemmaId));
        const question = createPractice(data, ref(part), index);
        assert.equal(new Set(question.options.map(option => option.displayText)).size, 3);
        assert.ok(question.options.every(option => data.get(ref(option)) === option));
        assert.equal(question.options.filter(option => checkPracticeAnswer(question, ref(option))).length, 1);
      });
    }
    assert.throws(() => words.get({ id: candidates[0].id, version: candidates[0].version + 1 }), /reference/i);

    const offlineRequests = [];
    const offline = await loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ unavailable: true, requests: offlineRequests }), caches
    });
    const offlineWords = await offline.loadWords();
    assert.deepEqual(offlineWords.get(ref(candidates[0])), candidates[0]);
    assert.deepEqual(offlineRequests.map(request => request.path), ['publication/manifest.json']);
    const digest = manifest.files.find(entry => entry.path === 'words/surface-forms.json').sha256.slice(7);
    assert.ok([...caches.stores.get(quickCacheName(caches)).keys()]
      .some(key => key.includes('words/surface-forms.json') && key.includes(digest)));
  });

  it('omits unsupported word segmentation and rejects unsafe eligible records', () => {
    const data = catalog();
    const document = readJson('words/surface-forms.json');
    const word = document.records.find(item => item.id === 'ar.word.sat.read');
    const valid = structuredClone(word);
    const incompatible = structuredClone(word);
    incompatible.id = 'fixture.incompatible';
    incompatible.authoring.writtenSyllables[0].ipa = 'different';
    const fixture = { ...document, count: 2, records: [valid, incompatible] };
    const words = createQuickWordCatalog({ manifest, words: fixture, catalog: data });
    assert.deepEqual(words.items('word').map(item => item.id), [valid.id]);
    assert.throws(() => words.get(ref(incompatible)), /reference/i);
    fixture.records[1] = structuredClone(valid);
    assert.throws(() => createQuickWordCatalog({ manifest, words: fixture, catalog: data }), /duplicate/i);
    fixture.records = [structuredClone(valid)];
    fixture.count = 1;
    fixture.records[0].review.decodability.status = 'needs-correction';
    assert.throws(() => createQuickWordCatalog({ manifest, words: fixture, catalog: data }), /correction/i);
    fixture.records[0].review.decodability.status = 'pending';
    fixture.records[0].authoring.lemmaId = 'not-a-source-word';
    assert.throws(() => createQuickWordCatalog({ manifest, words: fixture, catalog: data }), /word|syllable/i);
  });

  it('leaves letters playable when word data is missing offline or fails integrity verification', async () => {
    const caches = memoryCaches();
    await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    const offline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    await assert.rejects(offline.loadWords(), { code: 'WORD_OFFLINE' });
    const document = fakeDocument();
    const element = id => document.getElementById(id);
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    await element('word-start').onclick();
    assert.match(element('word-load-status').textContent, /دون اتصال/u);
    assert.equal(element('word-game').hidden, true);
    element('quick-play').dispatch('click');
    assert.equal(element('practice').hidden, false);

    const corrupted = await loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ tamper: 'words/surface-forms.json' }), caches
    });
    await assert.rejects(corrupted.loadWords(), { code: 'CORRUPT_RECORD' });
    const corruptDocument = fakeDocument();
    await startQuickPreview(corruptDocument, {
      baseUrl, fetch: corpusFetch({ tamper: 'words/surface-forms.json' }), caches
    });
    await corruptDocument.getElementById('word-start').onclick();
    assert.equal(corruptDocument.getElementById('app').hidden, false);
    assert.equal(corruptDocument.getElementById('word-game').hidden, true);
    assert.equal(corruptDocument.getElementById('error').hidden, false);
    assert.match(corruptDocument.getElementById('error-detail').textContent, /checksum.*surface-forms/i);
    corruptDocument.getElementById('quick-play').dispatch('click');
    assert.equal(corruptDocument.getElementById('practice').hidden, false);
    const online = await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    await online.loadWords();
    const cache = await caches.open(quickCacheName(caches));
    const key = [...caches.stores.get(quickCacheName(caches)).keys()]
      .find(value => value.includes('words/surface-forms.json'));
    await corruptCachedResponse(cache, key);
    const cachedCorrupt = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    await assert.rejects(cachedCorrupt.loadWords(), { code: 'CORRUPT_RECORD' });
    const stillOnline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    await assert.rejects(stillOnline.loadWords(), { code: 'CORRUPT_RECORD' });
  });

  it('keeps the existing snapshot and permits retry when saving the lazy word cache fails', async () => {
    const caches = memoryCaches();
    const data = await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    const cacheName = quickCacheName(caches);
    caches.failPut = (name, key) => name === cacheName && key.includes('words/surface-forms.json');
    await assert.rejects(data.loadWords(), /cache|quota/i);
    const offline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    assert.equal(offline.items('letter').length, letters.count);
    await assert.rejects(offline.loadWords(), { code: 'WORD_OFFLINE' });
    caches.failPut = undefined;
    assert.ok((await data.loadWords()).items('word').length >= 3);
    const warmed = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    assert.ok((await warmed.loadWords()).items('word').length >= 3);
  });

  it('never substitutes a word file from a different manifest revision', async () => {
    const caches = memoryCaches();
    const old = await loadQuickCorpus({ baseUrl, fetch: corpusFetch(), caches });
    await old.loadWords();
    const path = 'words/surface-forms.json';
    const bytes = Buffer.concat([await readFile(new URL(path, contentRoot)), Buffer.from('\n')]);
    const replacementManifest = structuredClone(manifest);
    const entry = replacementManifest.files.find(item => item.path === path);
    entry.bytes = bytes.length;
    entry.sha256 = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
    await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ replacementManifest }), caches });
    const offline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    await assert.rejects(offline.loadWords(), { code: 'WORD_OFFLINE' });
    const updated = await loadQuickCorpus({
      baseUrl, fetch: corpusFetch({ replacementManifest, files: new Map([[path, bytes]]) }), caches
    });
    assert.ok((await updated.loadWords()).items('word').length >= 3);
    const updatedOffline = await loadQuickCorpus({ baseUrl, fetch: corpusFetch({ unavailable: true }), caches });
    assert.ok((await updatedOffline.loadWords()).items('word').length >= 3);
  });

  it('lets a child discover a real word by matching its highlighted syllables, without saving', async () => {
    const requests = [];
    const speech = fakeSpeech([localVoice]);
    const document = fakeDocument();
    const element = id => document.getElementById(id);
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch({ requests }), caches: memoryCaches(), ...speech });
    const selected = element('item-select').value;
    assert.ok(!requests.some(request => request.path === 'words/surface-forms.json'));
    await element('word-start').onclick();
    assert.equal(element('word-game').hidden, false);
    assert.equal(element('explore').hidden, true);
    assert.equal(element('practice').hidden, true);
    const skipped = element('word-reader').textContent;
    element('word-next').dispatch('click');
    assert.notEqual(element('word-reader').textContent, skipped);
    const word = readJson('words/surface-forms.json').records.find(item =>
      item.displayText === element('word-reader').textContent);
    assert.ok(word);
    assert.equal(document.activeElement, element('word-question'));
    assert.ok(!requests.some(request => request.path === 'audio/assets.json'));

    for (let index = 0; index < word.exactGraphemes.length; index += 1) {
      const options = element('word-options').children;
      assert.equal(options.length, 3);
      if (index === 0) {
        options.find(button => button.textContent !== word.exactGraphemes[index]).dispatch('click');
        assert.match(element('word-feedback').textContent, /حاول/u);
        assert.equal(element('word-complete').hidden, true);
        assert.equal(element('word-options').children, options);
      }
      assert.match(element('word-question').textContent, new RegExp(String(index + 1)));
      const correct = options.find(button => button.textContent === word.exactGraphemes[index]);
      correct.dispatch('click');
      if (index === 0) {
        const nextQuestion = element('word-question').textContent;
        correct.dispatch('click');
        assert.equal(element('word-question').textContent, nextQuestion);
        assert.equal(element('error').hidden, true);
      }
    }
    assert.equal(element('word-complete').hidden, false);
    assert.equal(document.activeElement, element('word-complete-title'));
    await element('word-listen').onclick();
    assert.equal(speech.spoken[0].text, word.pronunciationText);
    assert.ok(requests.some(request => request.path === 'audio/assets.json'));
    element('word-next').dispatch('click');
    assert.notEqual(element('word-reader').textContent, word.displayText);
    assert.equal(element('word-complete').hidden, true);
    element('word-back').dispatch('click');
    assert.equal(element('explore').hidden, false);
    assert.equal(element('word-game').hidden, true);
    assert.equal(element('item-select').value, selected);
    assert.equal(document.activeElement, element('word-start'));
    element('quick-play').dispatch('click');
    assert.equal(element('practice').hidden, false);
  });

  it('plays optional word speech after letter speech and from verified offline metadata', async () => {
    const caches = memoryCaches();
    const speech = fakeSpeech([localVoice]);
    const document = fakeDocument();
    const element = id => document.getElementById(id);
    await startQuickPreview(document, { baseUrl, fetch: corpusFetch(), caches, ...speech });
    await element('study-listen').onclick();
    await element('word-start').onclick();
    const words = readJson('words/surface-forms.json').records;
    const word = words.find(item => item.displayText === element('word-reader').textContent);
    await element('word-listen').onclick();
    assert.equal(speech.spoken.length, 1);
    for (const grapheme of word.exactGraphemes) {
      element('word-options').children.find(button => button.textContent === grapheme).dispatch('click');
    }
    await element('word-listen').onclick();
    assert.equal(speech.spoken[1].text, word.pronunciationText);

    const requests = [];
    const offlineSpeech = fakeSpeech([localVoice]);
    const offlineDocument = fakeDocument();
    const offlineElement = id => offlineDocument.getElementById(id);
    await startQuickPreview(offlineDocument, {
      baseUrl, fetch: corpusFetch({ unavailable: true, requests }), caches, ...offlineSpeech
    });
    await offlineElement('word-start').onclick();
    assert.equal(offlineElement('word-reader').textContent, word.displayText);
    for (const grapheme of word.exactGraphemes) {
      offlineElement('word-options').children.find(button => button.textContent === grapheme).dispatch('click');
    }
    await offlineElement('word-listen').onclick();
    assert.equal(offlineSpeech.spoken[0].text, word.pronunciationText);
    assert.deepEqual(requests.map(request => request.path), ['publication/manifest.json']);
  });

  it('does not open a stale word load over another game and Escape stops word audio', { timeout: 15000 }, async () => {
    const requested = Promise.withResolvers();
    const release = Promise.withResolvers();
    const fetchCorpus = corpusFetch();
    const fetch = async (url, options) => {
      if (new URL(url).pathname.endsWith('/words/surface-forms.json')) {
        requested.resolve();
        await release.promise;
      }
      return fetchCorpus(url, options);
    };
    const speech = fakeSpeech([localVoice], false);
    const document = fakeDocument();
    const element = id => document.getElementById(id);
    await startQuickPreview(document, { baseUrl, fetch, caches: memoryCaches(), ...speech });
    const pending = element('word-start').onclick();
    await requested.promise;
    element('quick-play').dispatch('click');
    release.resolve();
    await pending;
    assert.equal(element('practice').hidden, false);
    assert.equal(element('word-game').hidden, true);
    element('practice-back').dispatch('click');
    assert.equal(element('word-start').disabled, false);
    await element('word-start').onclick();
    const word = readJson('words/surface-forms.json').records.find(item =>
      item.displayText === element('word-reader').textContent);
    for (const grapheme of word.exactGraphemes) {
      element('word-options').children.find(button => button.textContent === grapheme).dispatch('click');
    }
    const playback = element('word-listen').onclick();
    await waitForSpeech(speech, 1);
    const escape = element('word-game').dispatch('keydown', { key: 'Escape' });
    await playback;
    assert.equal(escape.defaultPrevented, true);
    assert.equal(speech.cancelled(), 1);
    assert.equal(element('word-game').hidden, true);
    assert.equal(element('explore').hidden, false);
    assert.equal(document.activeElement, element('word-start'));
  });
});
