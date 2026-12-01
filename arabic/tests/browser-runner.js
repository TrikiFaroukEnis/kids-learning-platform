import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
  ];
  const browser = candidates.find(candidate => candidate && existsSync(candidate));
  if (!browser) throw new Error('Chrome or Edge not found. Set CHROME_PATH to its executable.');
  return browser;
}

export function runBrowser(browser, profile, url) {
  return new Promise((resolve, reject) => {
    const child = spawn(browser, [
      '--headless=new',
      '--disable-gpu',
      '--disable-background-networking',
      '--disable-extensions',
      '--no-proxy-server',
      '--no-first-run',
      '--no-default-browser-check',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
      `--user-data-dir=${profile}`,
      '--dump-dom',
      url
    ]);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Browser integration tests timed out'));
    }, 120000);
    child.on('error', error => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function connectDebugger(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.addEventListener('open', () => resolve(socket), { once: true });
    socket.addEventListener('error', () => reject(new Error('Cannot connect to isolated browser')), { once: true });
  });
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
      if (message.error || message.result.exceptionDetails) {
        const detail = message.error?.message || message.result.exceptionDetails.exception?.description
          || message.result.exceptionDetails.text;
        finish(new Error(`Browser command failed: ${method}: ${detail}`));
      }
      else finish(undefined, message.result);
    }
    function closed() { finish(new Error('Browser connection closed')); }
    socket.addEventListener('message', receive);
    socket.addEventListener('close', closed);
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function verifyOffline(socket, url) {
  await command(socket, 'Network.enable');
  await command(socket, 'Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
  });
  await command(socket, 'Runtime.evaluate', {
    expression: `(() => {
      const frame = document.createElement('iframe');
      frame.id = 'real-offline-check';
      frame.src = ${JSON.stringify(url)};
      document.body.append(frame);
    })()`
  });
  let state;
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = await command(socket, 'Runtime.evaluate', {
      expression: `(() => {
        const frame = document.querySelector('#real-offline-check');
        const frameDocument = frame?.contentDocument;
        return JSON.stringify({
          ready: frameDocument?.getElementById('app')?.hidden === false,
          offline: frame?.contentWindow?.navigator.onLine === false,
          profiles: frameDocument?.querySelectorAll('#profiles-list button').length
        });
      })()`,
      returnByValue: true
    });
    state = JSON.parse(result.result.value);
    if (state.ready && state.offline) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!state?.ready || !state.offline) throw new Error('The PWA did not load with network emulation offline');
  await command(socket, 'Page.bringToFront');
  const document = "document.querySelector('#real-offline-check').contentDocument";
  await focusOfflineElement(socket, `${document}.getElementById('create-profile')`);
  await pressKey(socket, 'Enter', 'Enter', 13);
  let created = false;
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = await command(socket, 'Runtime.evaluate', {
      expression: "document.querySelector('#real-offline-check').contentDocument.querySelectorAll('#profiles-list button').length",
      returnByValue: true
    });
    if (result.result.value === state.profiles + 1) {
      created = true;
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!created) throw new Error('The PWA did not save a profile while offline');
  await focusOfflineElement(socket, `${document}.querySelector('#profiles-list li:last-child button')`);
  await pressKey(socket, 'Enter', 'Enter', 13);
  await waitForOfflineCondition(socket, `${document}.querySelector('[data-activity-id="sound-activity"]')`,
    'The listening assessment was not available offline');
  await focusOfflineElement(socket, `${document}.querySelector('[data-activity-id="sound-activity"]')`);
  await pressKey(socket, ' ', 'Space', 32);
  await waitForOfflineCondition(socket,
    `${document}.querySelector('[data-option-id="sound-yes"]')?.disabled
      && !${document}.getElementById('activity-audio').hidden`,
    'The listening stimulus was not required offline');
  await waitForOfflineCondition(socket, `${document}.activeElement.id === 'activity-title'`,
    'The listening activity did not focus its title');
  await pressKey(socket, 'Tab', 'Tab', 9);
  await waitForOfflineCondition(socket, `${document}.activeElement.id === 'activity-audio'`,
    'Keyboard focus did not reach the required audio button');
  await waitForOfflineCondition(socket, `(() => {
    const control = ${document}.activeElement;
    const style = control.ownerDocument.defaultView.getComputedStyle(control);
    return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 3;
  })()`, 'The keyboard focus indicator was not visible');
  await pressKey(socket, 'Enter', 'Enter', 13);
  await waitForOfflineCondition(socket,
    `document.querySelector('#real-offline-check').contentWindow.__testSpeech.calls.length > 0
      && !${document}.querySelector('[data-option-id="sound-yes"]').disabled
      && !${document}.getElementById('activity-audio').disabled`,
    'The listening stimulus did not play offline');
  await waitForOfflineCondition(socket, `${document}.activeElement.id === 'activity-audio'`,
    'Keyboard focus was lost after audio playback');
  await pressKey(socket, 'Escape', 'Escape', 27);
  await waitForOfflineCondition(socket,
    `!${document}.getElementById('home-page').hidden
      && ${document}.activeElement.id === 'home-title'`,
    'Escape did not pause the activity and return focus home');
  await waitForOfflineCondition(socket, `${document}.querySelector('[data-activity-id="sound-activity"]')`,
    'The paused activity was not available to resume');
  await focusOfflineElement(socket, `${document}.querySelector('[data-activity-id="sound-activity"]')`);
  await pressKey(socket, ' ', 'Space', 32);
  await waitForOfflineCondition(socket,
    `${document}.activeElement.id === 'activity-title'
      && ${document}.querySelector('[data-option-id="sound-yes"]')?.disabled === false
      && document.querySelector('#real-offline-check').contentWindow.__testSpeech.calls.length === 1`,
    'Resuming after Escape lost the recorded listening stimulus');
  await pressKey(socket, 'Tab', 'Tab', 9);
  await waitForOfflineCondition(socket, `${document}.activeElement.dataset.optionId === 'sound-yes'`,
    'Keyboard focus did not reach the answer');
  await pressKey(socket, 'Enter', 'Enter', 13);
  await waitForOfflineCondition(socket, `${document}.getElementById('activity-feedback').dataset.status === 'answered'`,
    'The listening answer was not saved offline');
  await waitForOfflineCondition(socket, `${document}.activeElement.dataset.optionId === 'sound-yes'`,
    'Keyboard focus was lost after saving the listening answer');
  await pressKey(socket, 'Tab', 'Tab', 9);
  await pressKey(socket, 'Tab', 'Tab', 9);
  await pressKey(socket, 'Tab', 'Tab', 9);
  await pressKey(socket, 'Tab', 'Tab', 9);
  await waitForOfflineCondition(socket, `${document}.activeElement.id === 'activity-next'`,
    'Keyboard focus did not reach the next-item control');
  await pressKey(socket, ' ', 'Space', 32);
  await waitForOfflineCondition(socket, `${document}.getElementById('activity-feedback').dataset.status === 'completed'`,
    'The listening activity did not complete offline');
  await waitForOfflineCondition(socket, `${document}.activeElement.id === 'activity-title'`,
    'Keyboard focus was lost after completing the listening activity');
  await pressKey(socket, 'Tab', 'Tab', 9);
  await waitForOfflineCondition(socket, `${document}.activeElement.id === 'activity-leave'`,
    'Keyboard focus did not reach the return control');
  await pressKey(socket, 'Enter', 'Enter', 13);
  await waitForOfflineCondition(socket, `!${document}.getElementById('home-page').hidden`,
    'The learner could not return home using the keyboard');

  await waitForOfflineCondition(socket, `${document}.querySelector('[data-activity-id="listening-activity"]')`,
    'The listening-comprehension activity was not available offline');
  await focusOfflineElement(socket, `${document}.querySelector('[data-activity-id="listening-activity"]')`);
  await pressKey(socket, ' ', 'Space', 32);
  await waitForOfflineCondition(socket,
    `${document}.activeElement.id === 'activity-title'
      && ${document}.querySelector('[data-option-id="listening-yes"]')?.disabled`,
    'The listening-comprehension item did not open');
  await pressKey(socket, 'Tab', 'Tab', 9);
  await pressKey(socket, 'Enter', 'Enter', 13);
  await waitForOfflineCondition(socket,
    `!${document}.querySelector('[data-option-id="listening-yes"]').disabled
      && ${document}.activeElement.id === 'activity-audio'`,
    'The listening-comprehension stimulus did not play');
  await pressKey(socket, 'Tab', 'Tab', 9, 8);
  await pressKey(socket, 'Tab', 'Tab', 9, 8);
  await pressKey(socket, 'Enter', 'Enter', 13);
  await waitForOfflineCondition(socket,
    `${document}.getElementById('activity-feedback').dataset.status === 'answered'
      && ${document}.activeElement.dataset.optionId === 'listening-yes'`,
    'The listening-comprehension answer did not retain focus');
  await pressKey(socket, 'Tab', 'Tab', 9);
  await waitForOfflineCondition(socket, `${document}.activeElement.dataset.optionId === 'listening-no'`,
    'Keyboard focus did not reach the correction');
  await pressKey(socket, ' ', 'Space', 32);
  await waitForOfflineCondition(socket,
    `${document}.getElementById('activity-feedback').dataset.status === 'corrected'
      && ${document}.activeElement.id === 'activity-next'`,
    'Keyboard focus was lost after the correction');
  await pressKey(socket, ' ', 'Space', 32);
  await waitForOfflineCondition(socket,
    `${document}.getElementById('activity-feedback').dataset.status === 'completed'
      && ${document}.activeElement.id === 'activity-title'`,
    'The corrected listening activity did not complete');
  return true;
}

async function pressKey(socket, key, code, windowsVirtualKeyCode, modifiers = 0) {
  const event = { key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, modifiers };
  const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined;
  await command(socket, 'Input.dispatchKeyEvent', { ...event, type: 'keyDown', text, unmodifiedText: text });
  await command(socket, 'Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
}

async function focusOfflineElement(socket, expression) {
  const result = await command(socket, 'Runtime.evaluate', {
    expression: `(() => {
      const element = ${expression};
      element.ownerDocument.defaultView.focus();
      element.focus();
      return JSON.stringify({
        element: element.ownerDocument.activeElement === element,
        document: element.ownerDocument.hasFocus()
      });
    })()`,
    returnByValue: true
  });
  const focus = JSON.parse(result.result.value);
  if (!focus.element || !focus.document) throw new Error(`An offline control could not receive keyboard focus: ${JSON.stringify(focus)}`);
}

async function waitForOfflineCondition(socket, expression, message) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = await command(socket, 'Runtime.evaluate', {
      expression: `Boolean(${expression})`, returnByValue: true
    });
    if (result.result.value) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const result = await command(socket, 'Runtime.evaluate', {
    expression: `(() => {
      const doc = document.querySelector('#real-offline-check')?.contentDocument;
      return JSON.stringify({
        focused: doc?.activeElement?.id,
        focusedOption: doc?.activeElement?.dataset.optionId,
        hasFocus: doc?.hasFocus(),
        homeHidden: doc?.getElementById('home-page')?.hidden,
        activityHidden: doc?.getElementById('activity-page')?.hidden,
        progress: doc?.getElementById('activity-progress')?.dataset.index,
        options: [...(doc?.querySelectorAll('[data-option-id]') || [])]
          .map(option => ({ id: option.dataset.optionId, disabled: option.disabled })),
        notice: doc?.getElementById('notice')?.hidden ? '' : doc?.getElementById('notice')?.textContent
      });
    })()`,
    returnByValue: true
  });
  throw new Error(`${message}: ${result.result.value}`);
}

export async function runControlledBrowser(browser, profile, url, offlineUrl) {
  const child = spawn(browser, [
    '--headless=new', '--disable-gpu', '--disable-background-networking', '--disable-extensions',
    '--no-proxy-server', '--no-first-run', '--no-default-browser-check',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'
  ]);
  let stderr = '';
  let exited = false;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { stderr += chunk; });
  const exit = new Promise(resolve => {
    child.once('error', error => { exited = true; resolve(error); });
    child.once('exit', code => { exited = true; resolve(code); });
  });
  let socket;
  try {
    let port;
    for (let attempt = 0; attempt < 200 && !port && !exited; attempt++) {
      try {
        port = Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
      } catch (error) {
        if (!['ENOENT', 'EBUSY', 'EPERM'].includes(error.code)) throw error;
      }
      if (!port) await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (!port) throw new Error(`Isolated browser did not start: ${stderr}`);
    const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
    if (!response.ok) throw new Error(`Cannot open test page: ${response.status}`);
    const target = await response.json();
    socket = await connectDebugger(target.webSocketDebuggerUrl);
    for (let attempt = 0; attempt < 1200 && !exited; attempt++) {
      const result = await command(socket, 'Runtime.evaluate', {
        expression: "JSON.stringify({status: document.body?.dataset.status, report: document.querySelector('#results')?.textContent})",
        returnByValue: true
      });
      const state = JSON.parse(result.result.value);
      if (state.status === 'passed' || state.status === 'failed') {
        const offlineVerified = state.status === 'passed' && offlineUrl ? await verifyOffline(socket, offlineUrl) : false;
        return { ...state, stderr, offlineVerified };
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Browser integration tests timed out: ${stderr}`);
  } finally {
    if (socket?.readyState === WebSocket.OPEN) {
      try {
        await command(socket, 'Browser.close');
      } catch (error) {
        if (!exited) child.kill();
      }
      socket.close();
    }
    await Promise.race([exit, new Promise(resolve => setTimeout(resolve, 5000))]);
    if (!exited) {
      child.kill();
      await exit;
    }
  }
}
