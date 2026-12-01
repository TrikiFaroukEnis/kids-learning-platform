import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { findBrowser, runControlledBrowser } from './browser-runner.js';
import { buildRelease } from '../scripts/publish-content.js';
import { contentDigest } from '../scripts/content-hash.js';
import {
  addAdultAccuracyAssessment, addAdultAssessment, addListeningAssessment, addRecording, publicationFixture, sign
} from './fixtures/publication.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const prefix = '/project/v2/';
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png'
};
const testSpeech = `<script>
  const voiceListeners = new Set();
  window.__testSpeech = {
    available: true, fail: false, hold: false, calls: [],
    notifyVoicesChanged() { for (const listener of voiceListeners) listener(); }
  };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices() {
      return window.__testSpeech.available
        ? [
          { voiceURI: 'fixture-local', name: 'Fixture voice', lang: 'ar-SA', localService: true },
          { voiceURI: 'fixture-other', name: 'A very long local Arabic voice name '.repeat(5), lang: 'ar-EG', localService: true },
          { voiceURI: 'fixture-remote', name: 'Remote voice', lang: 'ar-SA', localService: false },
          { voiceURI: 'fixture-english', name: 'English voice', lang: 'en-US', localService: true }
        ] : [];
    },
    addEventListener(type, listener) { if (type === 'voiceschanged') voiceListeners.add(listener); },
    speak(utterance) {
      window.__testSpeech.calls.push(utterance.text);
      if (!window.__testSpeech.hold) setTimeout(() => {
        if (window.__testSpeech.fail) utterance.onerror();
        else utterance.onend();
      }, 0);
    },
    cancel() {}
  } });
</script>`;

function activityPublicationFixture() {
  const draft = publicationFixture();
  draft.id = 'activity-test-release';
  const skill = { ...draft.skills[0], id: 'activity-skill', level: 2, masteryRuleId: 'activity-rubric',
    assessmentBlueprintIds: ['activity-assessment'] };
  const rubric = { ...draft.rubrics[0], id: 'activity-rubric',
    evidence: { type: 'accuracy', itemsPerSession: 10, minimumCorrect: 8 } };
  rubric.review.contentHash = contentDigest(rubric);
  const makeItem = (id, text, feature) => {
    const item = { ...structuredClone(draft.items[0]), id, displayText: text, exactGraphemes: [text],
      skillIds: [skill.id], features: [feature] };
    for (const decision of Object.values(item.review)) decision.contentHash = contentDigest(item);
    return item;
  };
  const items = Array.from({ length: 20 }, (_, index) =>
    makeItem(`activity-item-${index}`, 'ب', index % 2 ? 'final' : 'initial'));
  const blueprint = {
    id: 'activity-assessment', version: 1, languagePackId: 'ar', primarySkill: { id: skill.id, version: 1 },
    construct: 'recognition', prerequisiteSkillIds: [], datasetIds: [], rubricId: rubric.id, rubricVersion: 1,
    responseMode: 'choice', itemCount: 10, featureRequirements: [
      { feature: 'initial', minCount: 1 }, { feature: 'final', minCount: 1 }
    ],
    hintPolicy: 'no-answer-cues-before-response', allowedStimuli: ['text'],
    items: items.map(item => ({
      content: { id: item.id, version: 1 }, prompt: { id: item.id, version: 1 },
      optionIds: ['activity-yes', 'activity-no'], correctOptionIds: ['activity-yes'],
      stimulus: 'text', featureTags: item.features
    }))
  };
  blueprint.review = { status: 'approved', reviewerId: 'reviewer', reviewedAt: draft.publishedAt,
    contentHash: contentDigest(blueprint) };
  draft.skills = [skill];
  draft.rubrics = [rubric];
  draft.items = [...items, makeItem('activity-yes', 'ب', 'initial'), makeItem('activity-no', 'ت', 'final')];
  draft.assessments = [blueprint];
  draft.activityDefinitions = [
    { id: 'model-activity', version: 1, primarySkillId: skill.id, mode: 'model', contentKind: 'letter', itemCount: 2 },
    { id: 'guided activity', version: 1, primarySkillId: skill.id, mode: 'guided', contentKind: 'letter', itemCount: 2 },
    { id: 'guided-activity', version: 1, primarySkillId: skill.id, mode: 'guided', contentKind: 'letter', itemCount: 2 },
    { id: 'assessment-activity', version: 1, primarySkillId: skill.id, mode: 'assessment',
      assessment: { id: blueprint.id, version: 1 }, contentKind: 'letter' }
  ];
  for (const activity of draft.activityDefinitions) {
    activity.review = { status: 'approved', reviewerId: 'reviewer', reviewedAt: draft.publishedAt,
      contentHash: contentDigest(activity) };
  }
  addListeningAssessment(draft);
  addListeningAssessment(draft, 'listening-comprehension');
  return sign(addAdultAccuracyAssessment(addAdultAssessment(draft)));
}

function createServer({ workers, release, conflict, activityRelease, audio }) {
  let offline = false;
  let contentMode = 'normal';
  let finished = false;
  let waitingResponse;
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/__test_wait__') {
      if (finished) response.writeHead(204).end();
      else waitingResponse = response;
      return;
    }
    if (pathname === '/__test_done__' && request.method === 'POST') {
      finished = true;
      if (waitingResponse) waitingResponse.writeHead(204).end();
      response.writeHead(204).end();
      return;
    }
    if (['/__offline__', '/__online__'].includes(pathname) && request.method === 'POST') {
      offline = pathname === '/__offline__';
      response.writeHead(204).end();
      return;
    }
    if (['/__bad_content__', '/__bad_media__', '/__good_content__', '/__valid_content__',
      '/__conflict_content__', '/__activity_content__'].includes(pathname)
      && request.method === 'POST') {
      contentMode = pathname === '/__bad_content__' ? 'bad'
        : pathname === '/__bad_media__' ? 'bad-media' : pathname === '/__valid_content__' ? 'valid'
          : pathname === '/__conflict_content__' ? 'conflict' : pathname === '/__activity_content__' ? 'activity' : 'normal';
      response.writeHead(204).end();
      return;
    }
    if (offline) {
      response.writeHead(503).end('Simulated network failure');
      return;
    }
    if (pathname.startsWith(prefix) && Object.hasOwn(workers, pathname.slice(prefix.length))) {
      response.writeHead(200, { 'Content-Type': types['.js'], 'Cache-Control': 'no-store' })
        .end(workers[pathname.slice(prefix.length)]);
      return;
    }
    if (contentMode !== 'normal' && pathname === `${prefix}content/release.json`) {
      const body = contentMode === 'conflict' ? conflict : contentMode === 'activity' ? activityRelease
        : contentMode !== 'bad' ? release : {
        formatVersion: 1, id: null, skills: [{ id: 'invalid' }], rubrics: [], items: []
      };
      response.writeHead(200, { 'Content-Type': types['.json'] }).end(JSON.stringify(body));
      return;
    }
    if (['valid', 'bad-media', 'conflict'].includes(contentMode) && pathname === `${prefix}audio.ogg`) {
      response.writeHead(200, { 'Content-Type': 'audio/ogg' })
        .end(contentMode === 'bad-media' ? Buffer.from('altered fixture') : audio);
      return;
    }
    if (!pathname.startsWith(prefix)) {
      response.writeHead(404).end('Not found');
      return;
    }
    const relative = decodeURIComponent(pathname.slice(prefix.length)) || 'index.html';
    const file = path.resolve(root, relative);
    if (!file.startsWith(`${root}${path.sep}`)) {
      response.writeHead(404).end('Not found');
      return;
    }
    readFile(file).then(content => {
      if (contentMode === 'activity' && relative === 'index.html') {
        content = Buffer.from(content.toString('utf8').replace('</head>', `${testSpeech}</head>`));
      }
      response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
      response.end(content);
    }, () => response.writeHead(404).end('Not found'));
  });
  return { server, closeLatch: () => { if (waitingResponse && !waitingResponse.writableEnded) waitingResponse.end(); } };
}

test('V2 PWA works under a repository prefix and preserves its cache on failed update', { timeout: 240000 }, async () => {
  const browser = findBrowser();
  const profile = await mkdtemp(path.join(os.tmpdir(), 'arabic-v2-pwa-'));
  const assetRoot = await mkdtemp(path.join(os.tmpdir(), 'arabic-v2-pwa-assets-'));
  const source = await readFile(path.join(root, 'service-worker.js'), 'utf8');
  const failingWorker = source.replace(/const RELEASE_VERSION = '[^']+';/u, "const RELEASE_VERSION = 'failed-test';")
    .replace("'./', './index.html'", "'./missing-test-asset.png', './', './index.html'");
  const badContentWorker = source.replace(/const RELEASE_VERSION = '[^']+';/u, "const RELEASE_VERSION = 'bad-content-test';");
  const badMediaWorker = source.replace(/const RELEASE_VERSION = '[^']+';/u, "const RELEASE_VERSION = 'bad-media-test';");
  const conflictWorker = source.replace(/const RELEASE_VERSION = '[^']+';/u, "const RELEASE_VERSION = 'conflict-test';");
  const validContentWorker = `${source.replace(/const RELEASE_VERSION = '[^']+';/u,
    "const RELEASE_VERSION = 'valid-content-test';")}\nself.addEventListener('install', () => self.skipWaiting());\n`;
  const activityWorker = `${source.replace(/const RELEASE_VERSION = '[^']+';/u,
    "const RELEASE_VERSION = 'activity-test';")}\nself.addEventListener('install', () => self.skipWaiting());\n`;
  assert.notEqual(failingWorker, source, 'Failed-update fixture must modify the worker');
  const audio = Buffer.from('audio fixture');
  await writeFile(path.join(assetRoot, 'audio.ogg'), audio);
  const published = await buildRelease({ draft: sign(addRecording(publicationFixture(), audio)), assetRoot });
  assert.equal(published.ok, true, JSON.stringify(published));
  const conflictingDraft = addRecording(publicationFixture(), audio);
  conflictingDraft.id = 'release-conflict';
  conflictingDraft.skills[0].objective = 'Changed without a new revision';
  const conflict = await buildRelease({ draft: sign(conflictingDraft), assetRoot });
  assert.equal(conflict.ok, true, JSON.stringify(conflict));
  const activity = await buildRelease({ draft: activityPublicationFixture(), assetRoot });
  assert.equal(activity.ok, true, JSON.stringify(activity));
  const { server, closeLatch } = createServer({
    workers: {
      'failing-worker.js': failingWorker, 'invalid-content-worker.js': badContentWorker,
      'invalid-media-worker.js': badMediaWorker, 'valid-content-worker.js': validContentWorker,
      'conflict-worker.js': conflictWorker, 'activity-worker.js': activityWorker
    },
    release: published.value, conflict: conflict.value, activityRelease: activity.value, audio
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const url = `http://127.0.0.1:${server.address().port}${prefix}tests/pwa.html`;
    const result = await runControlledBrowser(browser, profile, url,
      `http://127.0.0.1:${server.address().port}${prefix}index.html`);
    assert.equal(result.status, 'passed', `PWA browser tests failed:\n${result.report}\n${result.stderr}`);
    assert.equal(result.offlineVerified, true, 'PWA did not work under real browser offline emulation');
  } finally {
    closeLatch();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await rm(assetRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
