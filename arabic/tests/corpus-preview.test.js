import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { createActivityRunner } from '../src/activity/runner.js';
import { selectAssessment } from '../src/assessment/assessment.js';
import { contextForContent, createPronunciationService } from '../src/audio/pronunciation.js';
import { createContentCatalog } from '../src/content/catalog.js';
import { corpusPracticeAudioPrompt, createCorpusPools, isPreviewDatabase, loadCorpusPreview } from '../src/content/corpus-preview.js';
import { createCurriculumRegistry } from '../src/curriculum/registry.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { recommendActivities } from '../src/recommendation/recommendations.js';

const root = new URL('../content/', import.meta.url);
const baseUrl = 'https://example.test/v2/';
const contentBase = new URL('content/', baseUrl);
const manifestUrl = new URL('publication/manifest.json', contentBase).href;
const legacyCacheName = `arabic-reading-v2-corpus-${encodeURIComponent(contentBase.pathname)}`;
const snapshotCacheName = `arabic-reading-v2-corpus-snapshot-v1-${encodeURIComponent(contentBase.pathname)}`;
const manifestDigestHeader = 'x-corpus-preview-manifest-sha256';
const records = path => JSON.parse(readFileSync(new URL(path, root), 'utf8')).records;
const skills = records('curriculum/skills.json');
const rubrics = records('curriculum/rubrics.json');
const sets = records('assessments/sets.json');
const reviewPools = records('reviews/review-pools.json');
const blueprints = records('assessments/blueprints.json');
const activities = records('assessments/activity-definitions.json');
const content = [...records('sentences/print-examples.json'), ...records('sentences/prompts.json')];
const languages = createLanguageRegistry();
languages.register(arabicPack);
const curriculum = createCurriculumRegistry({ skills, rubrics }).value;
const skill = skills.find(item => item.id === 'ar.print.text-vs-picture');
const rubric = rubrics.find(item => item.id === skill.masteryRuleId);
const blueprint = blueprints.find(item => item.primarySkill.id === skill.id);
const pool = sets.find(item => item.skillId === skill.id);

function recoveryManifestUrl(generation) {
  const url = new URL(manifestUrl);
  url.searchParams.set('corpus-preview-recovery', String(generation));
  return url.href;
}

async function cacheEntry(response) {
  return {
    bytes: await response.arrayBuffer(), headers: [...response.headers],
    status: response.status, statusText: response.statusText
  };
}

function entryResponse(entry) {
  return new Response(entry.bytes.slice(0), {
    headers: entry.headers, status: entry.status, statusText: entry.statusText
  });
}

function previewCache() {
  const stores = new Map();
  const storage = {
    stores,
    puts: [],
    failPut: undefined,
    has: async name => stores.has(name),
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        keys: async () => [...entries.keys()].map(key => new Request(key)),
        match: async key => {
          const entry = entries.get(String(key));
          return entry ? entryResponse(entry) : undefined;
        },
        async put(key, response) {
          key = String(key);
          storage.puts.push({ name, key });
          if (storage.failPut?.(name, key)) throw new Error('Simulated cache write failure');
          entries.set(key, await cacheEntry(response));
        }
      };
    }
  };
  return storage;
}

async function seedLegacyCache(caches, removeSnapshot = true) {
  const entries = new Map(caches.stores.get(snapshotCacheName));
  const entry = entries.get(manifestUrl);
  const headers = new Headers(entry.headers);
  headers.delete(manifestDigestHeader);
  entries.set(manifestUrl, { ...entry, headers: [...headers] });
  caches.stores.set(legacyCacheName, entries);
  if (removeSnapshot) caches.stores.delete(snapshotCacheName);
  caches.puts.length = 0;
  return entries;
}

function assertUnchangedEntries(entries, original) {
  assert.deepEqual([...entries.keys()], [...original.keys()]);
  for (const [key, response] of original) assert.equal(entries.get(key), response, key);
}

async function corpusFetch(url, corrupt = false) {
  const path = new URL(url).pathname.replace(/^\/v2\/content\//u, '');
  const bytes = await readFile(new URL(path, root));
  if (corrupt && path === 'letters/letters.json') bytes[0] ^= 1;
  return new Response(bytes);
}

async function offlineFetch() {
  throw new TypeError('network unavailable');
}

function interruptedResponse() {
  return new Response(new ReadableStream({
    start(controller) { controller.error(new TypeError('network dropped')); }
  }));
}

describe('unreviewed corpus preview', () => {
  it('resolves audio only from the exact real practice pool entry', () => {
    const pools = createCorpusPools({ sets, reviewPools });
    for (const skillId of ['ar.comp.listening', 'ar.sound.ba', 'ar.comp.sentence-meaning']) {
      for (const mode of ['model', 'guided']) {
        const entries = pools.practice(skillId, mode);
        for (const entry of entries) {
          const selected = structuredClone({ content: entry.content, prompt: entry.prompt });
          const before = structuredClone(selected);
          const audio = corpusPracticeAudioPrompt(pools, { skillId, mode }, selected);
          assert.deepEqual(audio, entry.stimulus === 'audio' ? entry.prompt : undefined, `${skillId} ${mode}`);
          assert.deepEqual(selected, before);
        }
      }
    }

    const listening = sets.find(record => record.skillId === 'ar.comp.listening');
    const teaching = listening.teachingSet[0];
    const selected = { content: teaching.content, prompt: teaching.prompt };
    assert.throws(() => corpusPracticeAudioPrompt(pools, { skillId: listening.skillId, mode: 'model' }, {
      ...selected, prompt: { ...selected.prompt, version: selected.prompt.version + 1 }
    }), { code: 'CORRUPT_RECORD' });
    assert.throws(() => corpusPracticeAudioPrompt(pools, { skillId: listening.skillId, mode: 'model' }, {
      ...selected, content: { ...selected.content, version: selected.content.version + 1 }
    }), { code: 'CORRUPT_RECORD' });
    assert.throws(() => corpusPracticeAudioPrompt(pools, { skillId: listening.skillId, mode: 'guided' }, selected),
      { code: 'CORRUPT_RECORD' });
    const assessment = blueprints.find(record => record.primarySkill.id === listening.skillId)
      .items.find(item => item.stimulus === 'audio');
    for (const mode of ['assessment', 'independent', 'review']) {
      assert.equal(corpusPracticeAudioPrompt(pools, { skillId: listening.skillId, mode }, assessment), undefined);
    }
  });

  it('speaks the real listening source in model and guided practice and preserves explicit fallback', async () => {
    const pools = createCorpusPools({ sets, reviewPools });
    const questions = records('questions/questions.json');
    const stories = records('stories/stories.json');
    const audio = records('audio/assets.json');
    for (const mode of ['model', 'guided']) {
      const entry = pools.practice('ar.comp.listening', mode)[0];
      const selected = { content: entry.content, prompt: entry.prompt };
      const prompt = corpusPracticeAudioPrompt(pools, { skillId: 'ar.comp.listening', mode }, selected);
      const question = questions.find(record => record.id === entry.content.id);
      const source = stories.find(record => record.id === prompt.id);
      const asset = audio.find(record => record.contentId === source.id
        && record.contentVersion === source.version && record.context === contextForContent(source));
      assert.deepEqual(prompt, question.question.source);
      assert.equal(asset.status, 'draft');
      const catalog = createContentCatalog({
        items: [question, source], languages, skills: curriculum, unreviewedPreview: true
      }).value;
      const spoken = [];
      let action = 'finish';
      let voices = [{ voiceURI: 'local-ar', name: 'Local Arabic', lang: 'ar-SA', localService: true }];
      const synthesis = {
        getVoices: () => voices,
        speak(utterance) {
          spoken.push(utterance.text);
          if (action === 'finish') queueMicrotask(() => utterance.onend());
          if (action === 'fail') queueMicrotask(() => utterance.onerror());
        },
        cancel() {}
      };
      class Utterance {
        constructor(text) { this.text = text; }
      }
      const service = createPronunciationService({
        catalog, assets: [asset], synthesis, Utterance, unreviewedPreview: true, baseUrl: 'https://example.test/v2/'
      });
      const request = {
        content: prompt, text: source.pronunciationText, context: contextForContent(source), locale: 'ar', mode,
        construct: 'listening-comprehension', responded: false, allowedStimuli: [], audioEnabled: true
      };
      assert.equal((await service.speak(request)).value, 'tts-preview');
      assert.equal(spoken.at(-1), source.pronunciationText);
      assert.notEqual(spoken.at(-1), question.pronunciationText);
      assert.equal((await service.speak({ ...request, audioEnabled: false })).value, 'unavailable');
      voices = [];
      assert.equal((await service.speak(request)).value, 'unavailable');
      voices = [{ voiceURI: 'local-ar', name: 'Local Arabic', lang: 'ar-SA', localService: true }];
      action = 'fail';
      assert.equal((await service.speak(request)).error.code, 'PLAYBACK_FAILED');
      action = 'hold';
      const pending = service.speak(request);
      assert.equal(service.stop().value.stopped, true);
      assert.equal((await pending).value, 'unavailable');
      action = 'finish';
      assert.equal((await service.speak(request)).value, 'tts-preview');
      assert.equal(asset.status, 'draft');
    }
  });

  it('pins real corpus bytes, works offline and never caches an incomplete snapshot', async () => {
    const caches = previewCache();
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    const online = await loadCorpusPreview(input);
    assert.equal(online.offline, false);
    assert.equal(online.manifestIntegrity, 'network');
    assert.equal(online.recoveredFromCorruption, false);
    assert.equal(online.legacySnapshotPresent, false);
    assert.equal(online.skills.length, 109);
    assert.equal(isPreviewDatabase(online.databaseName), true);
    const snapshot = await caches.open(snapshotCacheName);
    assert.equal((await snapshot.match(manifestUrl)).headers.get(manifestDigestHeader), `sha256:${online.digest}`);
    assert.equal(caches.stores.has(legacyCacheName), false);
    const offline = await loadCorpusPreview({ ...input, fetch: offlineFetch });
    assert.equal(offline.offline, true);
    assert.equal(offline.manifestIntegrity, 'verified-cache');
    assert.equal(offline.recoveredFromCorruption, false);
    assert.equal(offline.legacySnapshotPresent, false);
    assert.equal(offline.digest, online.digest);
    assert.equal(offline.databaseName, online.databaseName);
    assert.equal(offline.items.length, online.items.length);
    assert.equal(offline.manifest.status, 'draft-pending-human-review');
    assert.equal(offline.manifest.publicationReady, false);

    const incomplete = previewCache();
    await assert.rejects(loadCorpusPreview({
      ...input, caches: incomplete, fetch: url => corpusFetch(url, true)
    }), { code: 'CORRUPT_RECORD' });
    assert.equal(incomplete.stores.get(snapshotCacheName).has(manifestUrl), false);
    await assert.rejects(loadCorpusPreview({ ...input, caches: incomplete, fetch: offlineFetch }),
      { code: 'STORAGE_UNAVAILABLE' });
  });

  it('rejects valid cached manifest corruption instead of switching the profile database', async () => {
    const caches = previewCache();
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    const online = await loadCorpusPreview(input);
    const cache = await caches.open(snapshotCacheName);
    const cached = await cache.match(manifestUrl);
    const corrupted = await cached.json();
    corrupted.counts.letter += 1;
    const corruptedBytes = JSON.stringify(corrupted);
    const corruptedDigest = createHash('sha256').update(corruptedBytes).digest('hex');
    assert.notEqual(corruptedDigest, online.digest);
    await cache.put(manifestUrl, new Response(corruptedBytes, { headers: cached.headers }));
    const writes = caches.puts.length;

    await assert.rejects(loadCorpusPreview({ ...input, fetch: offlineFetch }),
      { code: 'CORRUPT_RECORD', snapshotRecovery: 'recover-network', legacySnapshotPresent: false });
    await assert.rejects(loadCorpusPreview(input), {
      code: 'CORRUPT_RECORD', snapshotRecovery: 'recover-network', legacySnapshotPresent: false
    });
    await assert.rejects(loadCorpusPreview({ ...input, fetch: offlineFetch, snapshotSource: 'recover-network' }), {
      code: 'STORAGE_UNAVAILABLE', snapshotRecovery: 'recover-network', legacySnapshotPresent: false
    });
    assert.equal(caches.puts.length, writes);
    assert.equal(await (await cache.match(manifestUrl)).text(), corruptedBytes);
  });

  it('rejects missing or invalid integrity metadata on a new snapshot', async () => {
    const caches = previewCache();
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    await loadCorpusPreview(input);
    const cache = await caches.open(snapshotCacheName);
    const original = await cache.match(manifestUrl);
    const bytes = await original.arrayBuffer();
    for (const value of [null, '', 'bad-digest', `sha256:${'0'.repeat(64)}`]) {
      const headers = new Headers(original.headers);
      if (value === null) headers.delete(manifestDigestHeader);
      else headers.set(manifestDigestHeader, value);
      await cache.put(manifestUrl, new Response(bytes, { headers }));
      await assert.rejects(loadCorpusPreview({ ...input, fetch: offlineFetch }),
        { code: 'CORRUPT_RECORD', snapshotRecovery: 'recover-network', legacySnapshotPresent: false });
      await assert.rejects(loadCorpusPreview(input),
        { code: 'CORRUPT_RECORD', snapshotRecovery: 'recover-network', legacySnapshotPresent: false });
    }
  });

  it('explicitly recovers online without replacing corrupted or legacy snapshots', async () => {
    const caches = previewCache();
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    const original = await loadCorpusPreview(input);
    const legacy = await seedLegacyCache(caches, false);
    const oldEntries = new Map(legacy);
    const cache = await caches.open(snapshotCacheName);
    const response = await cache.match(manifestUrl);
    const headers = new Headers(response.headers);
    headers.set(manifestDigestHeader, `sha256:${'0'.repeat(64)}`);
    await cache.put(manifestUrl, new Response(await response.arrayBuffer(), { headers }));
    const entries = caches.stores.get(snapshotCacheName);
    const corrupted = entries.get(manifestUrl);
    const writes = caches.puts.length;

    await assert.rejects(loadCorpusPreview(input),
      { code: 'CORRUPT_RECORD', snapshotRecovery: 'recover-network', legacySnapshotPresent: true });
    await assert.rejects(loadCorpusPreview({ ...input, fetch: offlineFetch, snapshotSource: 'recover-network' }),
      { code: 'STORAGE_UNAVAILABLE', snapshotRecovery: 'recover-network', legacySnapshotPresent: true });
    await assert.rejects(loadCorpusPreview({
      ...input, fetch: async () => new Response('', { status: 503 }), snapshotSource: 'recover-network'
    }), { code: 'STORAGE_UNAVAILABLE', snapshotRecovery: 'recover-network', legacySnapshotPresent: true });
    await assert.rejects(loadCorpusPreview({
      ...input, fetch: async () => interruptedResponse(), snapshotSource: 'recover-network'
    }), { code: 'STORAGE_UNAVAILABLE', snapshotRecovery: 'recover-network', legacySnapshotPresent: true });

    const interruptedManifest = JSON.parse(await readFile(new URL('publication/manifest.json', root), 'utf8'));
    const revisedLetters = Buffer.concat([await readFile(new URL('letters/letters.json', root)), Buffer.from('\n')]);
    const letterEntry = interruptedManifest.files.find(entry => entry.path === 'letters/letters.json');
    letterEntry.bytes = revisedLetters.length;
    letterEntry.sha256 = `sha256:${createHash('sha256').update(revisedLetters).digest('hex')}`;
    const lettersUrl = new URL('letters/letters.json', contentBase).href;
    await assert.rejects(loadCorpusPreview({
      ...input, snapshotSource: 'recover-network',
      fetch: url => {
        if (url === manifestUrl) return new Response(JSON.stringify(interruptedManifest));
        if (url === lettersUrl) throw new TypeError('network dropped');
        return corpusFetch(url);
      }
    }), { code: 'STORAGE_UNAVAILABLE', snapshotRecovery: 'recover-network', legacySnapshotPresent: true });
    await assert.rejects(loadCorpusPreview({
      ...input, snapshotSource: 'recover-network',
      fetch: url => {
        if (url === manifestUrl) return new Response(JSON.stringify(interruptedManifest));
        if (url === lettersUrl) return interruptedResponse();
        return corpusFetch(url);
      }
    }), { code: 'STORAGE_UNAVAILABLE', snapshotRecovery: 'recover-network', legacySnapshotPresent: true });
    assert.equal(caches.puts.length, writes);
    assert.equal(entries.get(manifestUrl), corrupted);
    assertUnchangedEntries(legacy, oldEntries);

    const invalidManifest = JSON.parse(await readFile(new URL('publication/manifest.json', root), 'utf8'));
    invalidManifest.files.find(entry => entry.path === 'letters/letters.json').sha256 = `sha256:${'0'.repeat(64)}`;
    await assert.rejects(loadCorpusPreview({
      ...input, snapshotSource: 'recover-network',
      fetch: url => url === manifestUrl ? new Response(JSON.stringify(invalidManifest)) : corpusFetch(url)
    }), error => {
      assert.equal(error.code, 'CORRUPT_RECORD');
      assert.equal(error.snapshotRecovery, undefined);
      return true;
    });
    assert.equal(entries.has(recoveryManifestUrl(1)), false);
    assert.equal(entries.get(manifestUrl), corrupted);
    assertUnchangedEntries(legacy, oldEntries);

    caches.failPut = (name, key) => name === snapshotCacheName && key === recoveryManifestUrl(1);
    await assert.rejects(loadCorpusPreview({ ...input, snapshotSource: 'recover-network' }),
      /Simulated cache write failure/u);
    caches.failPut = undefined;
    assert.equal(entries.has(recoveryManifestUrl(1)), false);
    assert.equal(entries.get(manifestUrl), corrupted);
    assertUnchangedEntries(legacy, oldEntries);

    const recovered = await loadCorpusPreview({ ...input, snapshotSource: 'recover-network' });
    assert.equal(recovered.offline, false);
    assert.equal(recovered.manifestIntegrity, 'network');
    assert.equal(recovered.recoveredFromCorruption, true);
    assert.equal(recovered.databaseName, original.databaseName);
    assert.equal(entries.get(manifestUrl), corrupted);
    assert.ok(entries.has(recoveryManifestUrl(1)));
    assertUnchangedEntries(legacy, oldEntries);
    assert.equal(caches.puts.some(put => put.name === legacyCacheName), false);

    const onlineAgain = await loadCorpusPreview(input);
    assert.equal(onlineAgain.recoveredFromCorruption, true);
    assert.equal(entries.has(recoveryManifestUrl(2)), false);

    const revised = JSON.parse(await readFile(new URL('publication/manifest.json', root), 'utf8'));
    revised.counts.letter += 1;
    const firstRecovery = entries.get(recoveryManifestUrl(1));
    const updated = await loadCorpusPreview({
      ...input, fetch: url => url === manifestUrl ? new Response(JSON.stringify(revised)) : corpusFetch(url)
    });
    assert.equal(updated.recoveredFromCorruption, true);
    assert.notEqual(updated.databaseName, original.databaseName);
    assert.equal(entries.get(recoveryManifestUrl(1)), firstRecovery);
    assert.ok(entries.has(recoveryManifestUrl(2)));
    const offline = await loadCorpusPreview({ ...input, fetch: offlineFetch });
    assert.equal(offline.manifestIntegrity, 'verified-cache');
    assert.equal(offline.recoveredFromCorruption, true);
    assert.equal(offline.databaseName, updated.databaseName);

    const latestRecovery = await cache.match(recoveryManifestUrl(2));
    const corruptHeaders = new Headers(latestRecovery.headers);
    corruptHeaders.delete(manifestDigestHeader);
    await cache.put(recoveryManifestUrl(2), new Response(await latestRecovery.arrayBuffer(), { headers: corruptHeaders }));
    const corruptedRecovery = entries.get(recoveryManifestUrl(2));
    await assert.rejects(loadCorpusPreview(input),
      { code: 'CORRUPT_RECORD', snapshotRecovery: 'recover-network', legacySnapshotPresent: true });
    const recoveredAgain = await loadCorpusPreview({ ...input, snapshotSource: 'recover-network' });
    assert.equal(recoveredAgain.recoveredFromCorruption, true);
    assert.equal(entries.get(manifestUrl), corrupted);
    assert.equal(entries.get(recoveryManifestUrl(1)), firstRecovery);
    assert.equal(entries.get(recoveryManifestUrl(2)), corruptedRecovery);
    assert.ok(entries.has(recoveryManifestUrl(3)));
    assert.equal((await loadCorpusPreview({ ...input, fetch: offlineFetch })).databaseName, original.databaseName);
    assertUnchangedEntries(legacy, oldEntries);
  });

  it('reports a corrupt cached corpus file online without replacing it or silently using legacy', async () => {
    const caches = previewCache();
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    const original = await loadCorpusPreview(input);
    const legacy = await seedLegacyCache(caches, false);
    const oldEntries = new Map(legacy);
    const entries = caches.stores.get(snapshotCacheName);
    const assetKey = [...entries.keys()].find(key => key.includes('/letters/letters.json?'));
    const cache = await caches.open(snapshotCacheName);
    const response = await cache.match(assetKey);
    const text = await response.text();
    const corruptedText = text.replace('"type": "letters"', '"type": "letterx"');
    assert.notEqual(corruptedText, text);
    assert.equal(Buffer.byteLength(corruptedText), Buffer.byteLength(text));
    assert.doesNotThrow(() => JSON.parse(corruptedText));
    await cache.put(assetKey, new Response(corruptedText, { headers: response.headers }));
    const corrupted = entries.get(assetKey);
    const writes = caches.puts.length;
    const requests = [];

    await assert.rejects(loadCorpusPreview({
      ...input, fetch: url => { requests.push(url); return corpusFetch(url); }
    }), error => {
      assert.equal(error.code, 'CORRUPT_RECORD');
      assert.equal(error.snapshotRecovery, undefined);
      assert.match(error.message, /letters\/letters\.json/u);
      return true;
    });
    assert.ok(requests.includes(manifestUrl));
    assert.equal(requests.includes(new URL('letters/letters.json', contentBase).href), false);
    assert.equal(caches.puts.length, writes);
    assert.equal(entries.get(assetKey), corrupted);
    assertUnchangedEntries(legacy, oldEntries);
    await assert.rejects(loadCorpusPreview({ ...input, snapshotSource: 'recover-network' }), { code: 'INVALID_INPUT' });

    const recovered = await loadCorpusPreview({ ...input, fetch: offlineFetch, snapshotSource: 'legacy-cache' });
    assert.equal(recovered.manifestIntegrity, 'unverified-legacy');
    assert.equal(recovered.databaseName, original.databaseName);
    assertUnchangedEntries(legacy, oldEntries);
    assert.equal(entries.get(assetKey), corrupted);
  });

  it('preserves legacy snapshots and permits explicit access after a new snapshot is saved', async () => {
    const caches = previewCache();
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    const original = await loadCorpusPreview(input);
    const legacy = await seedLegacyCache(caches);
    const oldEntries = new Map(legacy);
    const legacyOffline = await loadCorpusPreview({ ...input, fetch: offlineFetch });
    assert.equal(legacyOffline.offline, true);
    assert.equal(legacyOffline.manifestIntegrity, 'unverified-legacy');
    assert.equal(legacyOffline.legacySnapshotPresent, true);
    assert.equal(legacyOffline.databaseName, original.databaseName);
    assertUnchangedEntries(legacy, oldEntries);
    assert.equal(caches.puts.some(put => put.name === legacyCacheName), false);

    const revised = await (await (await caches.open(legacyCacheName)).match(manifestUrl)).json();
    revised.counts.letter += 1;
    const revisedBytes = JSON.stringify(revised);
    const refreshed = await loadCorpusPreview({
      ...input, fetch: url => url === manifestUrl ? new Response(revisedBytes) : corpusFetch(url)
    });
    assert.equal(refreshed.manifestIntegrity, 'network');
    assert.equal(refreshed.legacySnapshotPresent, true);
    assert.notEqual(refreshed.databaseName, original.databaseName);
    assertUnchangedEntries(legacy, oldEntries);
    assert.equal(caches.puts.some(put => put.name === legacyCacheName), false);
    assert.deepEqual([...caches.stores.get(snapshotCacheName).keys()], [manifestUrl]);

    const newOffline = await loadCorpusPreview({ ...input, fetch: offlineFetch });
    assert.equal(newOffline.manifestIntegrity, 'verified-cache');
    assert.equal(newOffline.databaseName, refreshed.databaseName);
    const recovered = await loadCorpusPreview({ ...input, fetch: offlineFetch, snapshotSource: 'legacy-cache' });
    assert.equal(recovered.manifestIntegrity, 'unverified-legacy');
    assert.equal(recovered.databaseName, original.databaseName);
    assertUnchangedEntries(legacy, oldEntries);

    const assetKey = [...legacy.keys()].find(key => key.includes('/letters/letters.json?'));
    const oldAsset = legacy.get(assetKey);
    const alteredAsset = Buffer.concat([Buffer.from(oldAsset.bytes), Buffer.from('\n')]);
    legacy.set(assetKey, { ...oldAsset, bytes: alteredAsset });
    await assert.rejects(loadCorpusPreview({ ...input, fetch: offlineFetch }), { code: 'CORRUPT_RECORD' });
    legacy.set(assetKey, oldAsset);

    const cache = await caches.open(snapshotCacheName);
    const protectedManifest = await cache.match(manifestUrl);
    const altered = await protectedManifest.json();
    altered.counts.letter += 1;
    await cache.put(manifestUrl, new Response(JSON.stringify(altered), { headers: protectedManifest.headers }));
    await assert.rejects(loadCorpusPreview({ ...input, fetch: offlineFetch }), { code: 'CORRUPT_RECORD' });
    const explicitLegacy = await loadCorpusPreview({ ...input, fetch: offlineFetch, snapshotSource: 'legacy-cache' });
    assert.equal(explicitLegacy.databaseName, original.databaseName);
    assert.equal(explicitLegacy.manifestIntegrity, 'unverified-legacy');
    assertUnchangedEntries(legacy, oldEntries);
  });

  it('does not claim a corrupted legacy manifest is verified or write fetched files to the legacy cache', async () => {
    const caches = previewCache();
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    const original = await loadCorpusPreview(input);
    const legacy = await seedLegacyCache(caches);
    const originalManifest = legacy.get(manifestUrl);
    const altered = await entryResponse(originalManifest).json();
    altered.counts.letter += 1;
    legacy.set(manifestUrl, await cacheEntry(new Response(JSON.stringify(altered), { headers: originalManifest.headers })));
    const missingFile = [...legacy.keys()].find(key => key.includes('/letters/letters.json?'));
    assert.ok(missingFile);
    legacy.delete(missingFile);
    const oldEntries = new Map(legacy);

    const loaded = await loadCorpusPreview({
      ...input,
      fetch: url => url === manifestUrl ? new Response('', { status: 503 }) : corpusFetch(url)
    });
    assert.equal(loaded.offline, true);
    assert.equal(loaded.manifestIntegrity, 'unverified-legacy');
    assert.equal(loaded.legacySnapshotPresent, true);
    assert.notEqual(loaded.databaseName, original.databaseName);
    assertUnchangedEntries(legacy, oldEntries);
    assert.equal(caches.puts.some(put => put.name === legacyCacheName), false);
  });

  it('retains the previous protected snapshot if committing a refreshed manifest fails', async () => {
    const caches = previewCache();
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    const original = await loadCorpusPreview(input);
    const cache = await caches.open(snapshotCacheName);
    const savedManifest = await (await cache.match(manifestUrl)).text();
    const revised = JSON.parse(savedManifest);
    revised.counts.letter += 1;
    caches.failPut = (name, key) => name === snapshotCacheName && key === manifestUrl;
    await assert.rejects(loadCorpusPreview({
      ...input, fetch: url => url === manifestUrl ? new Response(JSON.stringify(revised)) : corpusFetch(url)
    }), /Simulated cache write failure/u);
    assert.equal(await (await cache.match(manifestUrl)).text(), savedManifest);
    const offline = await loadCorpusPreview({ ...input, fetch: offlineFetch });
    assert.equal(offline.manifestIntegrity, 'verified-cache');
    assert.equal(offline.databaseName, original.databaseName);
  });

  it('does not hide unexpected fetch errors or silently substitute a missing legacy snapshot', async () => {
    const caches = previewCache();
    const open = caches.open.bind(caches);
    caches.open = async name => {
      const cache = await open(name);
      delete cache.keys;
      return cache;
    };
    const input = { baseUrl, fetch: url => corpusFetch(url), caches };
    await loadCorpusPreview(input);
    await assert.rejects(loadCorpusPreview({
      ...input, fetch: async () => { throw new Error('unexpected fetch failure'); }
    }), /unexpected fetch failure/u);
    await assert.rejects(loadCorpusPreview({ ...input, snapshotSource: 'legacy-cache' }),
      { code: 'STORAGE_UNAVAILABLE' });
    await assert.rejects(loadCorpusPreview({ ...input, snapshotSource: 'recover-network' }), { code: 'INVALID_INPUT' });
    await assert.rejects(loadCorpusPreview({ ...input, snapshotSource: 'other' }), { code: 'INVALID_INPUT' });
  });

  it('keeps pending material inaccessible by default and rejects material marked for correction', () => {
    const item = content.find(record => record.id === pool.teachingSet[0].content.id);
    const normal = createContentCatalog({ items: [item], languages, skills: curriculum }).value;
    assert.equal(normal.get({ id: item.id, version: item.version }).error.code, 'REVIEW_REQUIRED');

    const preview = createContentCatalog({ items: [item], languages, skills: curriculum, unreviewedPreview: true }).value;
    assert.equal(preview.get({ id: item.id, version: item.version }).ok, true);
    const correction = structuredClone(item);
    correction.review.spelling.status = 'needs-correction';
    const rejected = createContentCatalog({
      items: [correction], languages, skills: curriculum, unreviewedPreview: true
    }).value;
    assert.equal(rejected.get({ id: item.id, version: item.version }).error.code, 'REVIEW_REQUIRED');
    assert.throws(() => createActivityRunner({
      database: { name: 'arabic-reading-v2' }, registry: languages, catalog: preview,
      corpusPools: createCorpusPools({ sets, reviewPools })
    }), { code: 'INVALID_INPUT' });
  });

  it('selects the actual, distinct assessment sets without treating the draft rubric as approved', () => {
    const catalog = createContentCatalog({ items: content, languages, skills: curriculum, unreviewedPreview: true }).value;
    const input = { blueprint, skill, rubric, catalog, demonstratedSkillIds: [], usedItemIds: [] };
    assert.equal(selectAssessment(input).error.code, 'REVIEW_REQUIRED');
    assert.equal(selectAssessment({
      ...input, unreviewedPreview: true, catalog: { get: catalog.get }
    }).error.code, 'INVALID_INPUT');
    assert.equal(selectAssessment({
      ...input, unreviewedPreview: true, rubric: { ...rubric, review: { status: 'needs-correction' } }
    }).error.code, 'REVIEW_REQUIRED');
    const first = selectAssessment({
      ...input, unreviewedPreview: true, allowedItemIds: pool.assessmentSets[0].contentIds
    });
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.deepEqual(new Set(first.value.items.map(item => item.content.id)), new Set(pool.assessmentSets[0].contentIds));
    const second = selectAssessment({
      ...input, unreviewedPreview: true, allowedItemIds: pool.assessmentSets[1].contentIds,
      usedItemIds: first.value.items.map(item => item.content.id)
    });
    assert.equal(second.ok, true, JSON.stringify(second));
    assert.deepEqual(new Set(second.value.items.map(item => item.content.id)), new Set(pool.assessmentSets[1].contentIds));
    assert.equal(rubric.review.status, 'pending');
  });

  it('uses the prescribed review interval and reports missing later sets', () => {
    const pools = createCorpusPools({ sets, reviewPools });
    const selected = pools.review(skill.id, 0);
    const actual = reviewPools.find(item => item.skillId === skill.id);
    assert.equal(selected.setId, actual.cycles[0].setId);
    assert.deepEqual(selected.contentIds, actual.sets.find(item => item.setId === selected.setId).contentIds);
    const missing = reviewPools.find(item => item.cycles.some(cycle => cycle.setId === null));
    const interval = missing.cycles.find(cycle => cycle.setId === null).intervalIndex;
    assert.throws(() => pools.review(missing.skillId, interval), { code: 'INSUFFICIENT_CONTENT' });
    const overlapping = structuredClone(sets);
    const changed = overlapping.find(item => item.skillId === skill.id);
    changed.assessmentSets[0].contentIds[0] = changed.teachingSet[0].content.id;
    assert.throws(() => createCorpusPools({ sets: overlapping, reviewPools }), { code: 'INVALID_INPUT' });
  });

  it('only recommends a review when the actual interval has a corpus pool', () => {
    const catalog = createContentCatalog({ items: content, languages, skills: curriculum, unreviewedPreview: true }).value;
    const corpusPools = createCorpusPools({ sets, reviewPools });
    const activity = activities.find(item => item.primarySkillId === skill.id && item.mode === 'review');
    const state = {
      profileId: 'preview-profile', skillId: skill.id, skillVersion: skill.version,
      state: 'demonstrated', confidence: 'high', independentAttemptIds: [], sessionIds: [],
      reasonCodes: ['two-independent-sessions'], engineVersion: '1', computedAt: '2026-01-02T00:00:00Z',
      demonstratedAt: '2026-01-01T00:00:00Z'
    };
    const schedule = {
      profileId: state.profileId, skillId: skill.id, skillVersion: skill.version, intervalIndex: 0,
      dueAt: '2026-01-02T00:00:00Z', lastSuccessfulAt: '2026-01-01T00:00:00Z',
      status: 'scheduled', ruleVersion: '1'
    };
    const input = {
      profileId: state.profileId, now: '2026-01-03T00:00:00Z', skills, activities: [activity],
      states: [state], schedules: [schedule], sessions: [], attempts: [], dismissedActivityIds: [], catalog, corpusPools
    };
    const available = recommendActivities(input);
    assert.equal(available.ok, true, JSON.stringify(available));
    assert.equal(available.value[0].reasonCode, 'review-due');
    const missingInterval = reviewPools.find(item => item.skillId === skill.id).cycles
      .find(cycle => cycle.setId === null).intervalIndex;
    const missing = recommendActivities({ ...input, schedules: [{ ...schedule, intervalIndex: missingInterval }] });
    assert.equal(missing.error.code, 'INSUFFICIENT_CONTENT');
  });

  it('only plays draft audio inventory in the explicitly unreviewed preview', async () => {
    const item = records('letters/letters.json')[0];
    const context = contextForContent(item);
    const asset = records('audio/assets.json').find(record =>
      record.contentId === item.id && record.context === context);
    assert.equal(context, 'isolated');
    const spoken = [];
    const synthesis = {
      getVoices: () => [{ voiceURI: 'local-ar', name: 'Local Arabic', lang: 'ar-SA', localService: true }],
      speak: utterance => { spoken.push(utterance.text); queueMicrotask(() => utterance.onend()); },
      cancel() {}
    };
    class Utterance {
      constructor(text) { this.text = text; }
    }
    const catalog = createContentCatalog({ items: [item], languages, skills: curriculum, unreviewedPreview: true }).value;
    const service = createPronunciationService({
      catalog, assets: [asset], synthesis, Utterance, unreviewedPreview: true, baseUrl: 'https://example.test/v2/'
    });
    const request = {
      content: { id: item.id, version: item.version }, text: item.pronunciationText, context,
      locale: 'ar', mode: 'model', construct: 'recognition', responded: false,
      allowedStimuli: ['text'], audioEnabled: true
    };
    assert.equal((await service.speak(request)).value, 'tts-preview');
    assert.deepEqual(spoken, [item.pronunciationText]);
    assert.equal((await service.speak({ ...request, voiceId: 'unavailable' })).value, 'unavailable');
    assert.equal((await service.speak({ ...request, mode: 'assessment', construct: 'decoding' })).error.code,
      'CUE_PROHIBITED');
    const normal = createPronunciationService({
      catalog, assets: [asset], synthesis, Utterance, baseUrl: 'https://example.test/v2/'
    });
    assert.equal((await normal.speak(request)).value, 'unavailable');
    assert.equal(asset.status, 'draft');
  });

  it('matches the phrase-context inventory for every real unreviewed question', () => {
    const questions = records('questions/questions.json');
    const byId = new Map(questions.map(question => [question.id, question]));
    const audio = records('audio/assets.json').filter(asset => byId.has(asset.contentId));
    const seen = new Set();
    assert.ok(questions.length > 0);
    assert.equal(audio.length, questions.length);
    for (const asset of audio) {
      const question = byId.get(asset.contentId);
      assert.equal(seen.has(question.id), false, question.id);
      seen.add(question.id);
      assert.equal(asset.context, contextForContent(question), question.id);
      assert.equal(asset.context, 'phrase', question.id);
      assert.equal(asset.contentVersion, question.version, question.id);
      assert.equal(asset.transcriptVersion, question.version, question.id);
      assert.equal(asset.status, 'draft', question.id);
      assert.equal(asset.authoring.transcript, question.pronunciationText, question.id);
    }
  });

  it('uses the real question pronunciation asset in its phrase context', async () => {
    const item = records('questions/questions.json').find(record => record.id === 'ar.question.sentence.nominal.046');
    const source = records('sentences/sentences.json').find(record => record.id === item.question.source.id);
    const asset = records('audio/assets.json').find(record => record.contentId === item.id && record.context === 'phrase');
    const catalog = createContentCatalog({ items: [item, source], languages, skills: curriculum, unreviewedPreview: true }).value;
    const spoken = [];
    const synthesis = {
      getVoices: () => [{ voiceURI: 'local-ar', name: 'Local Arabic', lang: 'ar-SA', localService: true }],
      speak: utterance => { spoken.push(utterance.text); queueMicrotask(() => utterance.onend()); },
      cancel() {}
    };
    class Utterance {
      constructor(text) { this.text = text; }
    }
    const service = createPronunciationService({
      catalog, assets: [asset], synthesis, Utterance, unreviewedPreview: true, baseUrl: 'https://example.test/v2/'
    });
    const request = {
      content: { id: item.id, version: item.version }, text: item.pronunciationText, context: contextForContent(item),
      locale: 'ar', mode: 'model', construct: 'reading-comprehension', responded: false,
      allowedStimuli: ['text'], audioEnabled: true
    };
    const result = await service.speak(request);
    assert.equal(result.value, 'tts-preview');
    assert.deepEqual(spoken, [item.pronunciationText]);
    const normal = createPronunciationService({
      catalog, assets: [asset], synthesis, Utterance, baseUrl: 'https://example.test/v2/'
    });
    assert.equal((await normal.speak(request)).value, 'unavailable');
    assert.deepEqual(spoken, [item.pronunciationText]);
    assert.equal(asset.status, 'draft');
  });
});
