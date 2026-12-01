import { afterEach, beforeEach, describe, expect, it, run } from './browser-harness.js';

let frame;

async function browserAction(type, options = {}) {
  const response = await fetch('/__zoom_control__', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, ...options })
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

async function waitFor(condition, description, timeout = 20000) {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeout) throw new Error(`Timed out waiting for ${description}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

async function openPage(path) {
  frame = document.createElement('iframe');
  frame.title = `Zoom test: ${path}`;
  frame.src = new URL(`../${path}`, location.href).href;
  document.body.append(frame);
  await waitFor(() => {
    const doc = frame.contentDocument;
    const error = doc?.getElementById('error') || doc?.getElementById('notice');
    if (error && !error.hidden) throw new Error(`Page failed to load: ${error.textContent}`);
    return doc?.getElementById('app')?.hidden === false;
  }, `${path} startup`, 90000);
  await waitFor(() => frame.contentWindow.innerWidth >= 600 && frame.contentWindow.innerWidth <= 640,
    'the 640px browser window');
  return frame.contentDocument;
}

function measureZoom(sampleSelector) {
  const doc = frame.contentDocument;
  const view = frame.contentWindow;
  const rootStyle = view.getComputedStyle(doc.documentElement);
  const sample = doc.querySelector(sampleSelector);
  const walker = doc.createTreeWalker(sample, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode()) && !node.textContent.trim()) {}
  if (!node) throw new Error(`No rendered text sample: ${sampleSelector}`);
  const index = node.textContent.search(/\S/u);
  const range = doc.createRange();
  range.setStart(node, index);
  range.setEnd(node, index + 1);
  return {
    width: view.innerWidth,
    clientWidth: doc.documentElement.clientWidth,
    devicePixelRatio: view.devicePixelRatio,
    visualScale: view.visualViewport.scale,
    rootFontSize: rootStyle.fontSize,
    textScale: rootStyle.getPropertyValue('--text-scale').trim(),
    glyphHeight: range.getBoundingClientRect().height
  };
}

async function applyAndVerifyZoom(label, sampleSelector) {
  const before = measureZoom(sampleSelector);
  const setting = await browserAction('zoom', { factor: 2 });
  expect(setting.factor, 'Native browser zoom setting').toBe(2);
  await waitFor(() => Math.abs(frame.contentWindow.devicePixelRatio / before.devicePixelRatio - 2) < 0.02,
    'actual 200% browser zoom', 10000);
  const after = measureZoom(sampleSelector);
  expect(before.width >= 600 && before.width <= 640, 'Baseline window width').toBe(true);
  expect(after.width <= 320, '200% layout width').toBe(true);
  expect(Math.abs(after.width * 2 - before.width) <= 2, 'The CSS viewport must halve').toBe(true);
  expect(after.visualScale, 'Page zoom is not pinch zoom').toBe(1);
  expect(after.rootFontSize, 'The app text-size setting must not simulate zoom').toBe(before.rootFontSize);
  expect(!after.textScale || Number(after.textScale) === 1, 'App text scale remains at its default').toBe(true);
  expect(before.glyphHeight > 0 && after.glyphHeight > 0, 'Rendered text sample').toBe(true);
  const physicalTextRatio = after.glyphHeight * after.devicePixelRatio
    / (before.glyphHeight * before.devicePixelRatio);
  expect(Math.abs(physicalTextRatio - 2) < 0.1, 'Rendered text must double in physical pixels').toBe(true);
  document.getElementById('results').textContent +=
    `ZOOM ${label}: ${JSON.stringify({ setting, before, after, physicalTextRatio })}\n`;
}

function isVisible(element) {
  for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor.tagName === 'DETAILS' && !ancestor.open) {
      const summary = [...ancestor.children].find(child => child.tagName === 'SUMMARY');
      if (!summary?.contains(element)) return false;
    }
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0
    && element.ownerDocument.defaultView.getComputedStyle(element).visibility !== 'hidden';
}

function controlsOverlap(first, second) {
  return [...first.getClientRects()].some(a => [...second.getClientRects()].some(b =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
      && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
}

function controlName(element) {
  return `${element.tagName}${element.id ? `#${element.id}` : ''}:${element.textContent.trim().slice(0, 40)}`;
}

function assertReflow(label) {
  const doc = frame.contentDocument;
  const view = frame.contentWindow;
  const root = doc.documentElement;
  const left = view.innerWidth - root.clientWidth;
  const right = view.innerWidth;
  const offenders = [...doc.body.querySelectorAll('*')].filter(isVisible).filter(element => {
    const rect = element.getBoundingClientRect();
    return rect.left < left - 1 || rect.right > right + 1
      || (element.tagName === 'BUTTON' && (element.scrollWidth > element.clientWidth + 2
        || element.scrollHeight > element.clientHeight + 2));
  }).map(element => {
    const rect = element.getBoundingClientRect();
    return { element: element.id || element.className || element.tagName, left: rect.left, right: rect.right };
  });
  expect(root.scrollWidth <= root.clientWidth + 1,
    `${label}: horizontal page overflow ${root.scrollWidth}/${root.clientWidth}`).toBe(true);
  expect(offenders.length, `${label}: clipped elements ${JSON.stringify(offenders.slice(0, 10))}`).toBe(0);

  const controls = [...doc.querySelectorAll('button, a[href], select, input:not([type="hidden"]), summary')]
    .filter(isVisible).filter(element => !element.matches('.skip-link, .skip'));
  const overlapping = [];
  for (let index = 0; index < controls.length; index++) {
    for (const other of controls.slice(index + 1)) {
      const element = controls[index];
      if (element.contains(other) || other.contains(element)) continue;
      if (controlsOverlap(element, other)) {
        overlapping.push([controlName(element), controlName(other)]);
      }
    }
  }
  expect(overlapping.length, `${label}: overlapping controls ${JSON.stringify(overlapping.slice(0, 10))}`).toBe(0);
}

function assertKeyboardFocus(selector) {
  const doc = frame.contentDocument;
  const view = frame.contentWindow;
  const element = doc.activeElement;
  expect(Boolean(element?.matches(selector)), `Expected focus on ${selector}; got ${element?.outerHTML}`).toBe(true);
  expect(doc.hasFocus(), `${selector}: document focus`).toBe(true);
  expect(element.matches(':focus-visible'), `${selector}: keyboard focus`).toBe(true);
  const style = view.getComputedStyle(element);
  expect(style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 3,
    `${selector}: visible focus indicator`).toBe(true);
  const rect = element.getBoundingClientRect();
  const left = view.innerWidth - doc.documentElement.clientWidth;
  expect(rect.left >= left - 1 && rect.right <= view.innerWidth + 1
    && rect.top >= -1 && rect.bottom <= view.innerHeight + 1,
  `${selector}: focused control outside the viewport ${JSON.stringify(rect.toJSON())}`).toBe(true);
}

async function press(key, shift = false) {
  await browserAction('key', { key, shift });
}

async function tabTo(selector, reverse = false) {
  const doc = frame.contentDocument;
  const visited = [];
  for (let step = 0; step < 100; step++) {
    if (doc.activeElement?.matches(selector)) {
      assertKeyboardFocus(selector);
      return;
    }
    await press('Tab', reverse);
    visited.push(doc.activeElement?.id || doc.activeElement?.tagName);
  }
  throw new Error(`Cannot reach ${selector} using Tab: ${visited.join(', ')}`);
}

async function startKeyboardNavigation(skipSelector) {
  await browserAction('focus');
  frame.contentWindow.focus();
  await press('Tab');
  assertKeyboardFocus(skipSelector);
}

beforeEach(async () => {
  await browserAction('prepare');
  const setting = await browserAction('zoom', { factor: 1 });
  expect(setting.factor, 'Native baseline browser zoom').toBe(1);
});

afterEach(() => {
  frame?.remove();
  frame = undefined;
});

describe('real browser zoom at 200%', () => {
  it('reflows the corpus preview and family summary and keeps their controls keyboard-accessible', async () => {
    const doc = await openPage('index.html?preview=corpus');
    expect(doc.getElementById('preview-banner').hidden).toBe(false);
    await applyAndVerifyZoom('family-preview', '.brand-mark');
    assertReflow('preview profiles');
    await startKeyboardNavigation('.skip-link');
    await tabTo('#preview-banner details > summary');
    await press('Enter');
    expect(doc.querySelector('#preview-banner details').open).toBe(true);
    expect(doc.querySelector('#preview-banner details').textContent).toContain('Exploration build');
    assertReflow('expanded preview information');
    assertKeyboardFocus('#preview-banner details > summary');
    await press('Enter');
    expect(doc.querySelector('#preview-banner details').open).toBe(false);

    await tabTo('#new-profile-name');
    await browserAction('text', { text: 'ليلى' });
    expect(doc.getElementById('new-profile-name').value).toBe('ليلى');
    await tabTo('#create-profile');
    await press('Enter');
    await waitFor(() => doc.querySelectorAll('#profiles-list button').length === 1, 'local profile creation');
    await tabTo('#profiles-list button', true);
    await press('Enter');
    await waitFor(() => !doc.getElementById('workspace').hidden
      && doc.activeElement.id === 'workspace-title', 'profile selection');
    expect(doc.getElementById('selected-profile').textContent).toBe('ليلى');
    assertReflow('learner home');

    await tabTo('[data-page="dashboard"]');
    await press('Enter');
    await waitFor(() => !doc.getElementById('dashboard-page').hidden
      && doc.querySelector('#dashboard-summary > details'), 'family summary');
    assertReflow('family summary');
    await tabTo('#dashboard-summary > details > summary');
    await press('Enter');
    expect(doc.querySelector('#dashboard-summary > details').open).toBe(true);
    expect(doc.querySelectorAll('#dashboard-summary > details li').length > 0).toBe(true);
    assertReflow('expanded family summary');
    await press('Enter');
    expect(doc.querySelector('#dashboard-summary > details').open).toBe(false);

    await tabTo('[data-page="home"]', true);
    await press('Enter');
    await waitFor(() => !doc.getElementById('home-page').hidden && !doc.getElementById('choose-letters').disabled,
      'preview home');
    await tabTo('#choose-play');
    expect(doc.activeElement.tagName).toBe('A');
    expect(doc.activeElement.getAttribute('href')).toBe('./quick-preview.html');
    await tabTo('#choose-letters');
    await press('Enter');
    await waitFor(() => !doc.getElementById('activity-chooser').hidden
      && doc.querySelector('#activity-list button:not(:disabled)'), 'preview activities', 30000);
    assertReflow('preview activity chooser');
    await tabTo('#preview-skill');
    await tabTo('#activity-list button:not(:disabled)');
    await press('Enter');
    await waitFor(() => !doc.getElementById('activity-page').hidden
      && doc.activeElement.id === 'activity-title', 'preview activity', 30000);
    assertReflow('preview activity');
    await tabTo('#activity-leave');
    await press('Enter');
    await waitFor(() => !doc.getElementById('home-page').hidden && doc.activeElement.id === 'home-title',
      'return from preview activity');
  });

  it('reflows the quick game and supports playing and returning with the keyboard', async () => {
    const doc = await openPage('quick-preview.html');
    await applyAndVerifyZoom('quick-game', '.brand');
    assertReflow('quick exploration');
    await startKeyboardNavigation('.skip');
    await tabTo('#quick-play');
    await press('Enter');
    await waitFor(() => !doc.getElementById('practice').hidden
      && doc.activeElement.id === 'practice-question', 'quick game');
    assertReflow('quick question');
    await tabTo('#practice-options button');
    const count = doc.querySelectorAll('#practice-options button').length;
    for (let index = 0; index < count && doc.getElementById('practice-result').hidden; index++) {
      assertKeyboardFocus('#practice-options button');
      await press('Enter');
      if (doc.getElementById('practice-result').hidden) {
        expect(doc.getElementById('practice-feedback').textContent.length > 0, 'Wrong-answer feedback').toBe(true);
        await press('Tab');
      }
    }
    expect(doc.getElementById('practice-result').hidden, 'A keyboard answer completes the match').toBe(false);
    expect(doc.activeElement.id, 'Result receives focus').toBe('practice-result-title');
    assertReflow('quick result');
    await tabTo('#practice-highlight');
    await press('Space');
    expect(doc.getElementById('practice-highlight-status').textContent.length > 0).toBe(true);
    assertReflow('highlighted quick result');
    await tabTo('#practice-listen');
    await tabTo('#practice-next');
    await press('Space');
    await waitFor(() => doc.activeElement.id === 'practice-question'
      && doc.getElementById('practice-result').hidden, 'next quick question');
    assertReflow('next quick question');
    await tabTo('#practice-back');
    await press('Enter');
    await waitFor(() => !doc.getElementById('explore').hidden
      && doc.activeElement.id === 'practice-start', 'return to exploration');
    assertKeyboardFocus('#practice-start');
    assertReflow('returned quick exploration');

    await tabTo('#kind-select', true);
    await press('ArrowDown');
    await waitFor(() => doc.getElementById('kind-select').value === 'syllable', 'keyboard selection of syllables');
    assertReflow('syllable exploration');
    await tabTo('#practice-start');
    await press('Enter');
    await waitFor(() => !doc.getElementById('practice').hidden
      && doc.activeElement.id === 'practice-question', 'syllable game');
    await press('Escape');
    await waitFor(() => !doc.getElementById('explore').hidden
      && doc.activeElement.id === 'practice-start', 'Escape returns to exploration');
    assertKeyboardFocus('#practice-start');
  });
});

run();
