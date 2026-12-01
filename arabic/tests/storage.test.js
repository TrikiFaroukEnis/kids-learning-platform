import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { findBrowser, runBrowser } from './browser-runner.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let finished = false;
let waitingResponse;

function serveFiles(request, response) {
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
  const file = path.resolve(root, `.${pathname}`);
  if (!file.startsWith(`${root}${path.sep}`)
    || (!pathname.startsWith('/src/') && !pathname.startsWith('/tests/') && pathname !== '/styles.css')) {
    response.writeHead(404);
    response.end('Not found');
    return;
  }
  readFile(file).then(content => {
    response.writeHead(200, {
      'Content-Type': file.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8'
    });
    response.end(content);
  }, () => {
    response.writeHead(404);
    response.end('Not found');
  });
}

test('IndexedDB, migration, backup and profile isolation in a real browser', { timeout: 150000 }, async () => {
  const browser = findBrowser();
  const profile = await mkdtemp(path.join(os.tmpdir(), 'arabic-v2-test-'));
  const server = http.createServer(serveFiles);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const url = `http://127.0.0.1:${server.address().port}/tests/storage.html?automated=1`;
    const result = await runBrowser(browser, profile, url);
    const report = result.stdout.match(/<pre id="results">([\s\S]*?)<\/pre>/);
    assert.equal(result.code, 0, `Browser exited with ${result.code}: ${result.stderr}`);
    assert.ok(result.stdout.includes('data-status="passed"'),
      `Browser tests failed:\n${report ? report[1] : result.stdout}\n${result.stderr}`);
  } finally {
    if (waitingResponse && !waitingResponse.writableEnded) waitingResponse.end();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
