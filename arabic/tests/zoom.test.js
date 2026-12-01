import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { findBrowser, runControlledBrowser } from './browser-runner.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml'
};
const keys = {
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }
};

async function waitFor(action, description, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const result = await action();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${description}`);
}

async function connectDebugger(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Cannot connect to the isolated browser')), { once: true });
  });
  return socket;
}

let commandId = 0;
function command(socket, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++commandId;
    const timer = setTimeout(() => finish(new Error(`Browser command timed out: ${method}`)), 10000);
    function finish(error, value) {
      clearTimeout(timer);
      socket.removeEventListener('message', receive);
      socket.removeEventListener('close', closed);
      if (error) reject(error);
      else resolve(value);
    }
    function receive(event) {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      if (message.error || message.result?.exceptionDetails) {
        const detail = message.error?.message || message.result.exceptionDetails.exception?.description
          || message.result.exceptionDetails.text;
        finish(new Error(`Browser command failed: ${method}: ${detail}`));
      } else finish(undefined, message.result);
    }
    function closed() { finish(new Error('Browser connection closed')); }
    socket.addEventListener('message', receive);
    socket.addEventListener('close', closed);
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(socket, expression) {
  const result = await command(socket, 'Runtime.evaluate', { expression, returnByValue: true });
  return result.result.value;
}

async function pressKey(socket, name, shift = false) {
  const key = keys[name];
  if (!key) throw new Error(`Unsupported test key: ${name}`);
  const event = { ...key, nativeVirtualKeyCode: key.windowsVirtualKeyCode, modifiers: shift ? 8 : 0 };
  await command(socket, 'Input.dispatchKeyEvent', { ...event, type: 'keyDown', unmodifiedText: key.text });
  const { text, ...release } = event;
  await command(socket, 'Input.dispatchKeyEvent', { ...release, type: 'keyUp' });
}

// The setting is changed in Chromium's own appearance UI, not with CSS or page-scale emulation.
const findZoomControl = `function findZoomControl(root) {
  const select = [...root.querySelectorAll('select')].find(select => {
    if (select.id === 'zoomLevel') return true;
    const options = [...select.options];
    return options.some(option => Number(option.value) === 1)
      && options.some(option => Number(option.value) === 2)
      && options.some(option => option.textContent.includes('%'));
  });
  if (select) return { kind: 'select', control: select };
  for (const list of root.querySelectorAll('fluent-menu-list')) {
    const options = [...list.querySelectorAll('fluent-menu-item')];
    const values = options.map(option => menuZoomValue(option.textContent));
    const control = root.querySelector('fluent-menu-button');
    if (control && values.includes(1) && values.includes(2)) {
      return { kind: 'menu', control, options };
    }
  }
  for (const element of root.querySelectorAll('*')) {
    if (element.shadowRoot) {
      const control = findZoomControl(element.shadowRoot);
      if (control) return control;
    }
  }
}
function menuZoomValue(text) {
  const match = text.trim().match(/^([0-9]+(?:[.,][0-9]+)?)\\s*%$/u);
  return match ? Number(match[1].replace(',', '.')) / 100 : NaN;
}`;

function createBrowserControl(profile, browser, getTestUrl) {
  let port;
  let page;
  let settings;
  let settingsError;

  async function prepare() {
    if (page) return;
    port = await waitFor(async () => {
      try {
        return Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
      } catch (error) {
        if (!['ENOENT', 'EBUSY', 'EPERM'].includes(error.code)) throw error;
        return 0;
      }
    }, 'the isolated Chromium debugging port');
    const target = await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await response.json();
      return targets.find(candidate => candidate.type === 'page' && candidate.url === getTestUrl());
    }, 'the zoom test page');
    page = await connectDebugger(target.webSocketDebuggerUrl);
    const { windowId } = await command(page, 'Browser.getWindowForTarget', { targetId: target.id });
    await command(page, 'Browser.setWindowBounds', {
      windowId, bounds: { width: 640, height: 900, windowState: 'normal' }
    });
    await command(page, 'Page.bringToFront');
  }

  async function openSettings() {
    if (settingsError) throw settingsError;
    if (settings) return;
    const settingsUrl = path.basename(browser).toLowerCase().includes('edge')
      ? 'edge://settings/appearance' : 'chrome://settings/appearance';
    const response = await fetch(
      `http://127.0.0.1:${port}/json/new?${encodeURIComponent(settingsUrl)}`, { method: 'PUT' }
    );
    if (!response.ok) throw new Error(`Cannot open isolated browser settings: HTTP ${response.status}`);
    const target = await response.json();
    settings = await connectDebugger(target.webSocketDebuggerUrl);
    try {
      await waitFor(zoomState, 'the native browser page-zoom control');
    } catch (error) {
      settingsError = new Error(`Native page zoom could not be confirmed: ${error.message}`);
      throw settingsError;
    }
  }

  async function zoomState() {
    return evaluate(settings, `(() => {
      ${findZoomControl}
      const found = findZoomControl(document);
      if (!found) return null;
      const { control } = found;
      if (found.kind === 'select') {
        return {
          kind: found.kind,
          value: control.value,
          label: control.selectedOptions[0]?.textContent.trim(),
          disabled: control.disabled,
          options: [...control.options].map(option => option.value)
        };
      }
      const selected = found.options.find(option => option.getAttribute('aria-checked') === 'true');
      return {
        kind: found.kind,
        value: selected && String(menuZoomValue(selected.textContent)),
        label: control.textContent.trim(),
        disabled: control.hasAttribute('disabled'),
        expanded: control.getAttribute('aria-expanded') === 'true',
        focusedIndex: found.options.findIndex(option => option.matches(':focus')),
        options: found.options.map(option => String(menuZoomValue(option.textContent)))
      };
    })()`);
  }

  async function setZoom(factor) {
    await prepare();
    await openSettings();
    await command(settings, 'Page.bringToFront');
    try {
      const initial = await zoomState();
      const currentIndex = initial.options.indexOf(initial.value);
      const targetIndex = initial.options.findIndex(value => Number(value) === factor);
      if (initial.disabled || currentIndex < 0 || targetIndex < 0) {
        throw new Error(`Native browser zoom ${factor} is unavailable: ${JSON.stringify(initial)}`);
      }
      const focused = await evaluate(settings, `(() => {
        ${findZoomControl}
        const { control } = findZoomControl(document);
        control.focus();
        return control.matches(':focus');
      })()`);
      if (!focused) throw new Error('The native browser zoom control could not receive focus');
      if (initial.kind === 'menu' && currentIndex !== targetIndex) {
        await pressKey(settings, 'Enter');
        await waitFor(async () => {
          const state = await zoomState();
          return state.expanded && state.focusedIndex === currentIndex;
        }, 'the native browser zoom menu');
      }
      const direction = targetIndex > currentIndex ? 'ArrowDown' : 'ArrowUp';
      for (let index = currentIndex; index !== targetIndex;) {
        index += targetIndex > currentIndex ? 1 : -1;
        await pressKey(settings, direction);
        await waitFor(async () => {
          const state = await zoomState();
          return initial.kind === 'menu' ? state.focusedIndex === index : state.value === initial.options[index];
        }, 'the browser zoom selection');
      }
      if (initial.kind === 'menu' && currentIndex !== targetIndex) {
        await pressKey(settings, 'Enter');
        await waitFor(async () => {
          const state = await zoomState();
          return !state.expanded && Number(state.value) === factor;
        }, 'the applied browser zoom');
      }
      const selected = await zoomState();
      if (Number(selected.value) !== factor) throw new Error(`Browser zoom was not selected: ${JSON.stringify(selected)}`);
      return { factor: Number(selected.value), label: selected.label };
    } finally {
      await command(page, 'Page.bringToFront');
    }
  }

  async function handle(action) {
    if (action.type === 'prepare') return prepare();
    if (action.type === 'zoom') return setZoom(action.factor);
    await prepare();
    if (action.type === 'focus') return command(page, 'Page.bringToFront');
    if (action.type === 'key') return pressKey(page, action.key, action.shift);
    if (action.type === 'text') return command(page, 'Input.insertText', { text: action.text });
    throw new Error(`Unknown browser action: ${action.type}`);
  }

  function close() {
    for (const socket of [page, settings]) {
      if (socket?.readyState === WebSocket.OPEN) socket.close();
    }
  }

  return { handle, close };
}

function createServer(control) {
  return http.createServer(async (request, response) => {
    try {
      let pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      if (pathname === '/__zoom_control__' && request.method === 'POST') {
        let body = '';
        for await (const chunk of request) body += chunk;
        const result = await control.handle(JSON.parse(body));
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result ?? null));
        return;
      }
      if (pathname === '/__test_done__' && request.method === 'POST') {
        response.writeHead(204).end();
        return;
      }
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405).end();
        return;
      }
      if (pathname === '/') pathname = '/index.html';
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
      else createReadStream(file).on('error', error => response.destroy(error)).pipe(response);
    } catch (error) {
      if (!response.headersSent) {
        const status = request.url.startsWith('/__zoom_control__') ? 500 : 404;
        response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(error.stack || String(error));
      } else response.destroy(error);
    }
  });
}

test('native 200% zoom reflows the preview, family summary and quick game with a keyboard', {
  timeout: 150000
}, async () => {
  const browser = findBrowser();
  const profile = path.relative(process.cwd(), path.join(root, 'tests', `zoom-${randomUUID().slice(0, 8)}`));
  assert.ok(!profile.startsWith('..') && !path.isAbsolute(profile), 'Run from the project directory');
  await mkdir(profile);
  const profilePath = path.resolve(profile);
  const previousTemp = { TMP: process.env.TMP, TEMP: process.env.TEMP };
  process.env.TMP = profilePath;
  process.env.TEMP = profilePath;
  let control;
  let server;
  try {
    let testUrl;
    control = createBrowserControl(profilePath, browser, () => testUrl);
    server = createServer({ handle: action => control.handle(action) });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    testUrl = `http://127.0.0.1:${server.address().port}/tests/zoom.html?automated=1`;
    const result = await runControlledBrowser(browser, profilePath, testUrl);
    assert.equal(result.status, 'passed', `Zoom browser tests failed:\n${result.report}\n${result.stderr}`);
    console.log(result.report);
  } finally {
    control?.close();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    for (const [name, value] of Object.entries(previousTemp)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(profilePath, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
