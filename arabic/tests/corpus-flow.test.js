import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { findBrowser } from './browser-runner.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const simulatedAppPath = '/__test_corpus_app__.html';
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

const simulatedSpeech = `<script>
  window.__testCorpusSpeech = { available: true, fail: false, hold: false, calls: [], cancelled: 0 };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices() {
      return window.__testCorpusSpeech.available
        ? [{ voiceURI: 'local-ar', name: 'Local Arabic', lang: 'ar-SA', localService: true }] : [];
    },
    addEventListener() {},
    speak(utterance) {
      window.__testCorpusSpeech.calls.push(utterance.text);
      if (!window.__testCorpusSpeech.hold) setTimeout(() => {
        if (window.__testCorpusSpeech.fail) utterance.onerror();
        else utterance.onend();
      }, 0);
    },
    cancel() { window.__testCorpusSpeech.cancelled++; }
  } });
</script>`;

const simulatedManifestOffline = `<script>
  const originalFetch = window.fetch.bind(window);
  window.__testCorpusManifestOffline = { blockedRequests: 0 };
  window.fetch = (input, options) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.pathname.endsWith('/content/publication/manifest.json')) {
      window.__testCorpusManifestOffline.blockedRequests++;
      return Promise.reject(new TypeError('Simulated offline manifest'));
    }
    return originalFetch(input, options);
  };
</script>`;

const simulatedLegacyOffline = `<script>
  const originalOpen = window.caches.open.bind(window.caches);
  window.caches.open = name => name.startsWith('arabic-reading-v2-corpus-snapshot-v1-')
    ? Promise.resolve({ match: async () => undefined })
    : originalOpen(name);
</script>`;

function createServer() {
  let finished = false;
  let waitingResponse;
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === '/__test_wait__') {
        if (finished) response.writeHead(204).end();
        else waitingResponse = response;
        return;
      }
      if (pathname === '/__test_done__' && request.method === 'POST') {
        finished = true;
        if (waitingResponse && !waitingResponse.writableEnded) waitingResponse.writeHead(204).end();
        response.writeHead(204).end();
        return;
      }
      if (pathname === '/__test_progress__' && request.method === 'POST') {
        let message = '';
        for await (const chunk of request) message += chunk;
        console.log(message);
        response.writeHead(204).end();
        return;
      }
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405).end();
        return;
      }
      const simulatedApp = pathname === simulatedAppPath;
      if (pathname === '/') pathname = '/index.html';
      else if (simulatedApp) pathname = '/index.html';
      const file = path.resolve(root, `.${pathname.replaceAll('/', path.sep)}`);
      if (!file.startsWith(`${root}${path.sep}`) || !(await stat(file)).isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      if (request.method === 'HEAD') response.end();
      else if (simulatedApp) {
        const html = await readFile(file, 'utf8');
        if (!html.includes('</head>')) throw new Error('Application head is missing');
        const scripts = [
          url.searchParams.has('simulated-speech') ? simulatedSpeech : '',
          url.searchParams.has('legacy-offline') || url.searchParams.has('manifest-offline')
            ? simulatedManifestOffline : '',
          url.searchParams.has('legacy-offline') ? simulatedLegacyOffline : ''
        ].join('');
        response.end(html.replace('</head>', `${scripts}</head>`));
      } else createReadStream(file).on('error', error => response.destroy(error)).pipe(response);
    } catch (error) {
      if (!response.headersSent) response.writeHead(404).end();
      else response.destroy(error);
    }
  });
  return {
    server,
    closeLatch() { if (waitingResponse && !waitingResponse.writableEnded) waitingResponse.end(); }
  };
}

function runCorpusBrowser(browser, profile, url) {
  return new Promise((resolve, reject) => {
    const child = spawn(browser, [
      '--headless=new', '--disable-gpu', '--disable-background-networking',
      '--disable-extensions', '--no-proxy-server', '--no-first-run', '--no-default-browser-check',
      '--disable-breakpad', '--disable-crash-reporter',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
      `--user-data-dir=${path.resolve(profile)}`, '--dump-dom', url
    ], { env: { ...process.env, TMP: path.resolve(profile), TEMP: path.resolve(profile) } });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, 240000);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (timedOut) reject(new Error(`Corpus browser timed out:\n${stderr}`));
      else resolve({ code, stdout, stderr });
    });
  });
}

test('test simulations survive cached-shell navigations', { timeout: 10000 }, async () => {
  const { server, closeLatch } = createServer();
  const previousSelf = globalThis.self;
  const previousCaches = globalThis.caches;
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const cachedIndex = await readFile(path.join(root, 'index.html'), 'utf8');
    const handlers = {};
    globalThis.self = {
      registration: { scope: `${origin}/` },
      addEventListener(type, handler) { handlers[type] = handler; }
    };
    globalThis.caches = { open: async () => ({
      match: async (url, options) => new URL(url).pathname === '/index.html' && options.ignoreSearch
        ? new Response(cachedIndex) : undefined
    }) };
    await import('../service-worker.js');
    async function throughWorker(url) {
      let response;
      handlers.fetch({
        request: new Request(url),
        respondWith(result) { response = result; }
      });
      assert.ok(response, 'The service worker handles the navigation');
      return response;
    }
    function injectedScript(html, marker) {
      const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
        .find(match => match[1].includes(marker));
      assert.ok(script, `${marker} is injected`);
      assert.ok(script.index < html.indexOf('</head>'), `${marker} is installed in the head`);
      assert.ok(html.indexOf('</head>') < html.indexOf('src="./src/app.js"'), 'App starts after the head');
      return script[1];
    }

    const cached = await throughWorker(`${origin}/index.html?preview=corpus&manifest-offline=1`);
    assert.doesNotMatch(await cached.text(), /__testCorpusManifestOffline/,
      'The cached canonical shell ignores the simulation query');
    for (const snapshot of ['', '&snapshot=recover-network', '&snapshot=legacy-cache']) {
      const url = `${origin}${simulatedAppPath}?preview=corpus&manifest-offline=1${snapshot}`;
      const response = await throughWorker(url);
      assert.equal(response.status, 200);
      const script = injectedScript(await response.text(), '__testCorpusManifestOffline');
      const window = { fetch: async () => 'network' };
      runInNewContext(script, { window, location: new URL(url), URL, TypeError });
      await assert.rejects(window.fetch(`${origin}/content/publication/manifest.json`),
        /Simulated offline manifest/);
      assert.equal(window.__testCorpusManifestOffline.blockedRequests, 1);
      assert.equal(await window.fetch(`${origin}/styles.css`), 'network');
    }
    const legacy = await throughWorker(`${origin}${simulatedAppPath}?preview=corpus&legacy-offline=1`);
    const legacyScript = injectedScript(await legacy.text(), 'window.caches.open');
    const originalCache = {};
    const legacyWindow = { caches: { open: async () => originalCache } };
    runInNewContext(legacyScript, { window: legacyWindow });
    const hiddenSnapshot = await legacyWindow.caches.open('arabic-reading-v2-corpus-snapshot-v1-test');
    assert.equal(await hiddenSnapshot.match('manifest'), undefined);
    assert.equal(await legacyWindow.caches.open('other'), originalCache);

    const speech = await throughWorker(`${origin}${simulatedAppPath}?preview=corpus&simulated-speech=1`);
    const speechScript = injectedScript(await speech.text(), '__testCorpusSpeech');
    const speechWindow = {};
    runInNewContext(speechScript, { window: speechWindow, setTimeout });
    assert.ok(speechWindow.speechSynthesis.getVoices().some(voice => voice.localService && voice.lang === 'ar-SA'));
    const utterance = new speechWindow.SpeechSynthesisUtterance('test prompt');
    const ended = new Promise(resolve => { utterance.onend = resolve; });
    speechWindow.speechSynthesis.speak(utterance);
    await ended;
    assert.equal(speechWindow.__testCorpusSpeech.calls[0], 'test prompt');
  } finally {
    if (previousSelf === undefined) delete globalThis.self;
    else globalThis.self = previousSelf;
    if (previousCaches === undefined) delete globalThis.caches;
    else globalThis.caches = previousCaches;
    closeLatch();
    if (server.listening) await new Promise(resolve => server.close(resolve));
  }
});

test('real corpus preview flows in an isolated browser', { timeout: 270000 }, async () => {
  const browser = findBrowser();
  // Keep Chromium's nested CacheStorage paths below the Windows path limit.
  const profile = path.relative(process.cwd(), path.join(root, 'tests', `corpus-flow-${randomUUID().slice(0, 8)}`));
  assert.ok(!profile.startsWith('..') && !path.isAbsolute(profile), 'Run from the project directory');
  await mkdir(profile);
  const { server, closeLatch } = createServer();
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const url = `http://127.0.0.1:${server.address().port}/tests/corpus-flow.html?automated=1`;
    const result = await runCorpusBrowser(browser, profile, url);
    const report = result.stdout.match(/<pre id="results">([\s\S]*?)<\/pre>/);
    assert.equal(result.code, 0, `Browser exited with ${result.code}:\n${result.stderr}`);
    assert.ok(result.stdout.includes('data-status="passed"'),
      `Corpus browser tests failed:\n${report ? report[1] : result.stdout}\n${result.stderr}`);
    console.log(report?.[1] || 'Browser reported success');
  } finally {
    closeLatch();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
