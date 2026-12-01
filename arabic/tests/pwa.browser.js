import { describe, expect, it, run } from './browser-harness.js';

const shellUrl = new URL('../index.html', location.href);
// The plain page explores the corpus while the packaged release is empty; these tests cover production mode.
const appUrl = new URL('../index.html?preview=release', location.href);
const expectedScope = new URL('../', location.href).href;
const cachePrefix = `arabic-reading-v2-shell-${encodeURIComponent(new URL(expectedScope).pathname)}-`;
let registration;
let activeCacheName;

async function waitFor(condition, message, timeout = 20000) {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeout) throw new Error(`Timed out: ${message}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

async function setServerOffline(offline) {
  const response = await fetch(offline ? '/__offline__' : '/__online__', { method: 'POST' });
  if (!response.ok) throw new Error('Could not change test server state');
}

async function openApp(url = appUrl, timeout = 20000) {
  const frame = document.createElement('iframe');
  frame.title = 'Isolated V2 test app';
  frame.src = url.href;
  document.body.append(frame);
  await waitFor(() => frame.contentDocument?.getElementById('app')?.hidden === false, 'V2 app startup', timeout);
  return frame;
}

function openPage(path) {
  const frame = document.createElement('iframe');
  frame.title = `Isolated ${path} test`;
  frame.src = new URL(`../${path}`, location.href).href;
  document.body.append(frame);
  return frame;
}

async function waitForDashboard(frame, previousDocument) {
  await waitFor(() => {
    const document = frame.contentDocument;
    return document && document !== previousDocument
      && (document.getElementById('dashboard')?.hidden === false
        || document.getElementById('dashboard-error')?.hidden === false);
  }, 'dashboard rendering', 30000);
  const document = frame.contentDocument;
  const error = document.getElementById('dashboard-error');
  expect(error.hidden, error.textContent).toBe(true);
  expect(document.getElementById('dashboard').hidden).toBe(false);
  return document;
}

async function sha256Digest(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `sha256:${Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

async function verifiedDashboardAsset(entry, response) {
  expect(Boolean(response?.ok), `Missing corpus response: ${entry.path}`).toBe(true);
  const bytes = await response.arrayBuffer();
  expect(bytes.byteLength, entry.path).toBe(entry.bytes);
  expect(await sha256Digest(bytes), entry.path).toBe(entry.sha256);
  return { bytes, document: JSON.parse(new TextDecoder().decode(bytes)) };
}

function expectDashboardBasics(document, { manifest, manifestDigest, status, pools }) {
  const number = new Intl.NumberFormat('en');
  expect(document.getElementById('corpus-id').textContent).toBe(manifest.corpusId);
  expect(document.getElementById('corpus-status').textContent).toBe(manifest.status);
  expect(document.getElementById('corpus-date').textContent).toBe(manifest.generatedAt);
  expect(document.getElementById('manifest-digest').textContent).toBe(manifestDigest);
  const inventory = [...document.querySelectorAll('#inventory-rows tr')]
    .map(row => [row.cells[0].textContent, row.cells[1].textContent]);
  expect(inventory).toEqual(Object.entries(manifest.counts).map(([kind, count]) => [kind, number.format(count)]));
  expect(document.getElementById('publication-ready').textContent)
    .toBe(status.publicationReady ? 'Yes (recorded)' : 'No (recorded)');
  expect(document.getElementById('review-ready').textContent)
    .toBe(status.reviewReady ? 'Yes — structural checks only' : 'No — structural checks only');
  expect(document.getElementById('publication-explanation').textContent).toBe(status.explanation);
  expect([...document.querySelectorAll('#gate-rows tr')].map(row => row.cells[0].textContent))
    .toEqual(status.gates.map(gate => gate.gateId));
  expect([...document.querySelectorAll('#interval-rows tr')].map(row => row.cells[0].textContent))
    .toEqual(pools.intervalsDays.map(days => `Day ${days}`));
  const skillRows = [...document.querySelectorAll('#skill-rows tr')];
  expect(skillRows.map(row => row.cells[0].textContent).sort())
    .toEqual(pools.records.map(pool => pool.skillId).sort());
  const samplePool = pools.records.find(pool => pool.cycles.some(cycle => cycle.setId === null)) || pools.records[0];
  const sampleRow = skillRows.find(row => row.cells[0].textContent === samplePool.skillId);
  expect(Boolean(sampleRow), 'Review pool').toBe(true);
  expect(sampleRow.cells[1].textContent).toBe(samplePool.status);
  const missingCycle = samplePool.cycles.find(cycle => cycle.setId === null);
  if (missingCycle) {
    const column = 2 + pools.intervalsDays.indexOf(missingCycle.intervalDays);
    expect(sampleRow.cells[column].textContent).toBe(`Missing (0/${samplePool.itemCount})`);
  }
  const missingCounts = pools.records.map(pool => pool.cycles.filter(cycle => cycle.setId === null).length);
  const missingSets = missingCounts.reduce((total, count) => total + count, 0);
  const affectedSkills = missingCounts.filter(count => count > 0).length;
  expect(document.getElementById('review-overview').textContent).toContain(
    `${number.format(missingSets)} missing sets across ${number.format(affectedSkills)} of `
    + `${number.format(pools.records.length)} skill pools`
  );
}

function expectDashboardCoverage(document, { definitions, matrix, report }) {
  const number = new Intl.NumberFormat('en');
  expect(document.getElementById('coverage-unavailable').hidden).toBe(true);
  expect(document.getElementById('coverage-section').hidden).toBe(false);
  expect(document.getElementById('coverage-verification').hidden).toBe(false);
  for (const [id, total] of [
    ['coverage-draft-summary', report.coverage.draftInventory],
    ['coverage-eligible-summary', report.coverage.approvedEligible]
  ]) {
    const percent = total.coveragePercent === 'not-applicable' ? 'Not applicable' : `${total.coveragePercent}%`;
    expect(document.getElementById(id).textContent)
      .toBe(`${number.format(total.completeCells)} / ${number.format(total.applicableCells)} complete (${percent}).`);
  }
  expect(document.querySelectorAll('#coverage-family-rows tr').length)
    .toBe(Object.keys(report.coverage.byFamily).length);
  const gaps = report.cells.filter(cell => cell.draftStatus !== 'complete');
  expect(document.querySelectorAll('#coverage-draft-gap-rows tr').length).toBe(gaps.length);
  const cellRows = [...document.querySelectorAll('#coverage-cell-rows tr')];
  expect(cellRows.length).toBe(report.cells.length);
  expect(document.querySelectorAll('#coverage-level-rows tr').length).toBe(matrix.levels.length);
  const skillRows = [...document.querySelectorAll('#coverage-skill-rows tr')];
  expect(skillRows.length).toBe(matrix.skills.length);

  const cell = gaps[0] || report.cells[0];
  const requirement = definitions.cells.find(item => item.cellId === cell.cellId);
  const cellRow = cellRows.find(row => row.cells[1].textContent === cell.cellId);
  expect(Boolean(requirement && cellRow), 'Coverage cell and requirement').toBe(true);
  expect(cellRow.cells[2].textContent).toBe(requirement.skillId);
  expect(cellRow.cells[4].textContent).toBe(cell.draftStatus);
  expect(cellRow.cells[5].textContent).toBe(`${number.format(cell.draftCount)}/${number.format(cell.requiredCount)}`);
  expect(cellRow.cells[7].textContent).toBe(cell.status);
  expect(cellRow.cells[10].textContent).toBe(requirement.mediaRequirement);
  expect(cellRow.cells[11].textContent).toBe(requirement.reviewRequirement);

  const skill = matrix.skills[0];
  const skillRow = skillRows.find(row => row.cells[0].textContent === skill.skillId);
  expect(Boolean(skillRow), 'Coverage matrix skill').toBe(true);
  expect(skillRow.cells[2].textContent).toBe(skill.construct);
  expect(skillRow.cells[4].textContent).toBe(number.format(skill.teaching));
}

async function waitForProfileList(document, count) {
  await waitFor(() => document.querySelectorAll('#profiles-list button').length === count, 'profile list');
}

async function databaseRecords(database, store) {
  return new Promise((resolve, reject) => {
    const request = database.transaction(store).objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function mutateDatabase(database, store, change) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, 'readwrite');
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
    change(transaction.objectStore(store));
  });
}

describe('installable offline shell', () => {
  it('installs only under the repository-prefixed V2 scope', async () => {
    const otherScopeCache = 'arabic-reading-v2-shell-%2Fother%2Fv2%2F-1';
    await caches.open(otherScopeCache);
    registration = await navigator.serviceWorker.register('../service-worker.js', { scope: '../', type: 'module' });
    await navigator.serviceWorker.ready;
    await waitFor(() => navigator.serviceWorker.controller !== null, 'service worker control');
    expect(registration.scope).toBe(expectedScope);
    const packageNames = (await caches.keys()).filter(name => name.startsWith(cachePrefix));
    expect(packageNames.length).toBe(1);
    [activeCacheName] = packageNames;
    const cache = await caches.open(activeCacheName);
    expect(Boolean(await cache.match(shellUrl.href))).toBe(true);
    expect(Boolean(await cache.match(new URL('../manifest.webmanifest', location.href).href))).toBe(true);
    expect(Boolean(await cache.match(new URL('../src/recommendation/recommendations.js', location.href).href))).toBe(true);
    for (const asset of ['quick-preview.html', 'src/quick-preview.js', 'corpus-dashboard.html', 'src/content-dashboard.js']) {
      expect(Boolean(await cache.match(new URL(`../${asset}`, location.href).href))).toBe(true);
    }
    expect(Boolean(await cache.match(new URL('../content/publication/manifest.json', location.href).href))).toBe(false);
    expect((await caches.keys()).includes(otherScopeCache)).toBe(true);
  });

  it('migrates a verified legacy dashboard snapshot and reopens detailed coverage offline', async () => {
    const legacyPaths = ['publication/status.json', 'reviews/review-pools.json'];
    const coveragePaths = ['coverage/matrix.json', 'coverage/report.json', 'coverage/manifest.json'];
    const dashboardUrl = new URL('../corpus-dashboard.html', location.href);
    const contentBase = new URL('./content/', dashboardUrl);
    const manifestUrl = new URL('publication/manifest.json', contentBase).href;
    const dashboardCacheName = `arabic-reading-v2-dashboard-corpus-${encodeURIComponent(contentBase.pathname)}`;
    const existingCaches = await caches.keys();
    expect(existingCaches.includes(dashboardCacheName),
      'A fresh isolated profile is required; an existing dashboard snapshot was preserved').toBe(false);
    let dashboard;
    let createdCache = false;
    try {
      const manifestResponse = await fetch(manifestUrl, { cache: 'no-store' });
      expect(manifestResponse.ok, 'Cannot fetch the real corpus manifest').toBe(true);
      const manifestBytes = await manifestResponse.arrayBuffer();
      const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
      const manifestDigest = await sha256Digest(manifestBytes);
      const entries = new Map(manifest.files.map(entry => [entry.path, entry]));
      const entryFor = path => {
        const entry = entries.get(path);
        expect(Boolean(entry), `Missing manifest entry: ${path}`).toBe(true);
        return entry;
      };
      const assetKey = path => {
        const entry = entryFor(path);
        const url = new URL(path, contentBase);
        url.searchParams.set('sha256', entry.sha256.slice(7));
        return url.href;
      };
      const legacyAssets = new Map();
      for (const path of legacyPaths) {
        const response = await fetch(new URL(path, contentBase), { cache: 'no-store' });
        legacyAssets.set(path, await verifiedDashboardAsset(entryFor(path), response));
      }

      const cache = await caches.open(dashboardCacheName);
      createdCache = true;
      if ((await cache.keys()).length !== 0) {
        createdCache = false;
        throw new Error('A dashboard snapshot appeared during setup; it was preserved');
      }
      await cache.put(manifestUrl, new Response(manifestBytes, {
        headers: { 'Content-Type': 'application/json', 'x-dashboard-manifest-sha256': manifestDigest }
      }));
      for (const path of legacyPaths) {
        await cache.put(assetKey(path), new Response(legacyAssets.get(path).bytes, {
          headers: { 'Content-Type': 'application/json' }
        }));
      }
      expect((await cache.keys()).length).toBe(3);
      for (const path of coveragePaths) expect(await cache.match(assetKey(path))).toBe(undefined);
      const legacyManifest = await cache.match(manifestUrl);
      expect(legacyManifest.headers.get('x-dashboard-manifest-sha256')).toBe(manifestDigest);
      expect(legacyManifest.headers.get('x-dashboard-snapshot-version')).toBe(null);
      expect(legacyManifest.headers.get('x-dashboard-snapshot-sha256')).toBe(null);
      const source = {
        manifest, manifestDigest,
        status: legacyAssets.get(legacyPaths[0]).document,
        pools: legacyAssets.get(legacyPaths[1]).document
      };

      await setServerOffline(true);
      expect((await fetch(manifestUrl, { cache: 'no-store' })).status).toBe(503);
      dashboard = openPage('corpus-dashboard.html');
      const legacyDocument = await waitForDashboard(dashboard);
      expect(legacyDocument.getElementById('snapshot-mode').textContent.toLowerCase()).toContain('legacy');
      expect(legacyDocument.getElementById('snapshot-mode').textContent.toLowerCase()).toContain('offline');
      expectDashboardBasics(legacyDocument, source);
      const warning = legacyDocument.getElementById('coverage-unavailable');
      expect(warning.hidden).toBe(false);
      expect(warning.textContent.toLowerCase()).toContain('coverage');
      expect(warning.textContent.toLowerCase()).toContain('unavailable');
      expect(warning.textContent.toLowerCase()).toContain('reconnect');
      expect(legacyDocument.getElementById('coverage-section').hidden).toBe(true);
      expect(legacyDocument.getElementById('coverage-verification').hidden).toBe(true);
      expect((await cache.match(manifestUrl)).headers.get('x-dashboard-snapshot-version')).toBe(null);
      expect((await cache.keys()).length).toBe(3);

      await setServerOffline(false);
      const previousDocument = dashboard.contentDocument;
      dashboard.contentWindow.location.reload();
      const onlineDocument = await waitForDashboard(dashboard, previousDocument);
      expect(onlineDocument.getElementById('snapshot-mode').textContent).toContain('Online snapshot');
      expectDashboardBasics(onlineDocument, source);
      const upgradedManifest = await cache.match(manifestUrl);
      expect(upgradedManifest.headers.get('x-dashboard-manifest-sha256')).toBe(manifestDigest);
      expect(await sha256Digest(await upgradedManifest.arrayBuffer())).toBe(manifestDigest);
      expect(upgradedManifest.headers.get('x-dashboard-snapshot-version')).toBe('2');
      expect(upgradedManifest.headers.get('x-dashboard-snapshot-sha256')).toBe(await sha256Digest(
        new TextEncoder().encode(`dashboard-snapshot:2:${manifestDigest}`)
      ));
      const coverageAssets = new Map();
      for (const path of coveragePaths) {
        const asset = await verifiedDashboardAsset(entryFor(path), await cache.match(assetKey(path)));
        coverageAssets.set(path, asset.document);
      }
      const coverage = {
        matrix: coverageAssets.get(coveragePaths[0]),
        report: coverageAssets.get(coveragePaths[1]),
        definitions: coverageAssets.get(coveragePaths[2])
      };
      expectDashboardCoverage(onlineDocument, coverage);

      await setServerOffline(true);
      expect((await fetch(manifestUrl, { cache: 'no-store' })).status).toBe(503);
      dashboard.remove();
      dashboard = openPage('corpus-dashboard.html');
      const offlineDocument = await waitForDashboard(dashboard);
      expect(offlineDocument.getElementById('snapshot-mode').textContent).toContain('Cached offline snapshot');
      expectDashboardBasics(offlineDocument, source);
      expectDashboardCoverage(offlineDocument, coverage);
    } finally {
      dashboard?.remove();
      try {
        await setServerOffline(false);
      } finally {
        if (createdCache) await caches.delete(dashboardCacheName);
      }
    }
    const remainingCaches = await caches.keys();
    expect(remainingCaches.includes(dashboardCacheName)).toBe(false);
    for (const name of existingCaches) expect(remainingCaches.includes(name), name).toBe(true);
  });

  it('reveals the first skip link and moves focus to the main content at enlarged text sizes', async () => {
    const frame = await openApp();
    try {
      frame.style.width = '320px';
      frame.style.height = '640px';
      const document = frame.contentDocument;
      const view = frame.contentWindow;
      const skip = document.querySelector('.skip-link');
      const main = document.querySelector('main');
      expect(Boolean(skip)).toBe(true);
      expect(document.querySelector('a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .toBe(skip);
      expect(skip.tabIndex).toBe(0);
      expect(skip.textContent.trim().length > 0).toBe(true);
      expect(skip.getAttribute('href')).toBe('#main');
      expect(main.id).toBe('main');
      expect(main.tabIndex).toBe(-1);
      expect(view.getComputedStyle(document.documentElement).direction).toBe('rtl');

      for (const size of ['', '200%']) {
        skip.blur();
        document.documentElement.style.fontSize = size;
        expect(skip.getBoundingClientRect().bottom <= 0).toBe(true);
        view.focus();
        skip.focus();
        expect(document.activeElement).toBe(skip);
        const bounds = skip.getBoundingClientRect();
        const style = view.getComputedStyle(skip);
        expect(bounds.top >= 0 && bounds.bottom <= view.innerHeight).toBe(true);
        expect(bounds.left >= 0 && bounds.right <= view.innerWidth).toBe(true);
        expect(bounds.right > view.innerWidth / 2).toBe(true);
        expect(style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 3).toBe(true);
        expect(style.color).not.toBe(style.backgroundColor);
        expect(style.outlineColor).not.toBe(style.backgroundColor);
        expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
      }

      skip.click();
      await waitFor(() => view.location.hash === '#main' && document.activeElement === main, 'skip to main');
      document.getElementById('new-profile-name').focus();
      expect(document.activeElement.id).toBe('new-profile-name');
      document.querySelector('.brand').focus();
      expect(document.activeElement).toBe(document.querySelector('.brand'));
    } finally {
      frame.remove();
    }
  });

  it('explores the corpus from the plain page while the packaged release is empty', async () => {
    const release = await (await fetch(new URL('../content/release.json', location.href))).json();
    expect(release.items.length, 'The packaged release is still empty').toBe(0);
    let frame;
    try {
      frame = await openApp(shellUrl, 90000);
      let document = frame.contentDocument;
      expect(frame.contentWindow.location.search).toBe('');
      const banner = document.getElementById('preview-banner');
      expect(banner.hidden).toBe(false);
      expect(banner.textContent).toContain('نسخة تجريبية للاستكشاف');
      expect(banner.querySelectorAll('a[href]')).toHaveLength(0);
      expect(document.getElementById('corpus-preview-link')).toBe(null);
      expect(document.getElementById('restore-file').disabled).toBe(true);
      expect(document.getElementById('export-profile').disabled).toBe(true);
      expect(document.getElementById('preview-skill').options.length > 0).toBe(true);
      expect(document.getElementById('free-practice').checked).toBe(true);
      expect((await indexedDB.databases())
        .some(database => database.name?.startsWith('arabic-reading-v2-corpus-preview-'))).toBe(true);
      frame.remove();

      frame = await openApp(appUrl);
      document = frame.contentDocument;
      expect(document.getElementById('preview-banner').hidden).toBe(true);
      expect(document.getElementById('restore-file').disabled).toBe(false);
      expect(document.getElementById('preview-skill').options.length).toBe(0);
      expect(document.getElementById('free-practice').checked).toBe(true);
    } finally {
      frame?.remove();
    }
  });

  it('reopens the quick practice and dashboard using their separate verified offline snapshots', async () => {
    let quick;
    let dashboard;
    async function solveWord(frame) {
      const document = frame.contentDocument;
      const text = document.querySelector('#word-reader .reader-text').textContent;
      const segmenter = new frame.contentWindow.Intl.Segmenter('ar', { granularity: 'grapheme' });
      for (const { segment } of segmenter.segment(text)) {
        const answer = [...document.querySelectorAll('#word-options button')]
          .find(button => button.textContent === segment);
        expect(Boolean(answer), `Missing syllable ${segment}`).toBe(true);
        answer.click();
      }
      expect(document.getElementById('word-complete').hidden).toBe(false);
    }
    try {
      quick = openPage('quick-preview.html');
      dashboard = openPage('corpus-dashboard.html');
      await waitFor(() => quick.contentDocument?.getElementById('app')?.hidden === false, 'quick preview online');
      await waitFor(() => dashboard.contentDocument?.getElementById('dashboard')?.hidden === false, 'dashboard online');
      const quickDocument = quick.contentDocument;
      const target = quickDocument.querySelector('#study-reader .reader-text').textContent;
      quickDocument.getElementById('practice-start').click();
      const choices = [...quickDocument.querySelectorAll('#practice-options button')];
      choices.find(button => button.textContent !== target).click();
      expect(quickDocument.getElementById('practice-result').hidden).toBe(true);
      choices.find(button => button.textContent === target).click();
      expect(quickDocument.getElementById('practice-result').hidden).toBe(false);
      quick.style.width = '320px';
      quick.style.height = '640px';
      quickDocument.documentElement.style.fontSize = '200%';
      expect(quickDocument.documentElement.scrollWidth).toBe(quickDocument.documentElement.clientWidth);
      quickDocument.getElementById('practice-back').click();
      quickDocument.getElementById('word-start').click();
      await waitFor(() => !quickDocument.getElementById('word-game').hidden, 'word game online', 30000);
      await solveWord(quick);

      await setServerOffline(true);
      quick.remove();
      dashboard.remove();
      quick = openPage('quick-preview.html');
      dashboard = openPage('corpus-dashboard.html');
      await waitFor(() => quick.contentDocument?.getElementById('app')?.hidden === false, 'quick preview offline');
      await waitFor(() => dashboard.contentDocument?.getElementById('dashboard')?.hidden === false, 'dashboard offline');
      const offlineQuick = quick.contentDocument;
      expect(offlineQuick.getElementById('snapshot-status').textContent.includes('Offline snapshot')).toBe(true);
      expect(offlineQuick.getElementById('practice-back').getAttribute('aria-keyshortcuts')).toBe('Escape');
      offlineQuick.getElementById('quick-play').click();
      const question = offlineQuick.getElementById('practice-question');
      const escape = new quick.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      question.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(true);
      expect(offlineQuick.getElementById('practice').hidden).toBe(true);
      expect(offlineQuick.getElementById('explore').hidden).toBe(false);
      expect(offlineQuick.activeElement.id).toBe('practice-start');
      offlineQuick.getElementById('word-start').click();
      await waitFor(() => !offlineQuick.getElementById('word-game').hidden, 'word game offline', 30000);
      await solveWord(quick);
      expect(dashboard.contentDocument.getElementById('snapshot-mode').textContent.includes('Cached offline snapshot')).toBe(true);
      expect(dashboard.contentDocument.getElementById('review-overview').textContent.includes('missing sets')).toBe(true);
    } finally {
      quick?.remove();
      dashboard?.remove();
      await setServerOffline(false);
    }
  });

  it('runs profile settings and recovery from the cache while the server is unavailable', async () => {
    localStorage.setItem('jh', 'untouched-v1-sentinel');
    await setServerOffline(true);
    let frame;
    try {
      frame = await openApp();
      let document = frame.contentDocument;
      document.getElementById('create-profile').click();
      await waitForProfileList(document, 1);
      expect(document.querySelector('#profiles-list button').textContent).toBe('Child 1');
      document.querySelector('#profiles-list button').click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'profile selection');
      document.querySelector('[data-page="settings"]').click();
      const form = document.getElementById('settings-form');
      await waitFor(() => document.getElementById('voice-status').textContent.length > 0, 'device voice status');
      expect(form.elements.voiceId.value).toBe('');
      form.elements.textScale.value = '1.5';
      form.elements.highContrast.checked = true;
      form.requestSubmit();
      await waitFor(() => document.getElementById('settings-message').textContent.length > 0, 'saved settings');

      frame.remove();
      frame = await openApp();
      document = frame.contentDocument;
      await waitForProfileList(document, 1);
      document.querySelector('#profiles-list button').click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'restored profile');
      document.querySelector('[data-page="settings"]').click();
      expect(document.getElementById('settings-form').elements.textScale.value).toBe('1.5');
      expect(document.getElementById('settings-form').elements.highContrast.checked).toBe(true);
      expect(document.documentElement.dataset.contrast).toBe('high');

      const view = frame.contentWindow;
      let backupBlob;
      const createObjectURL = view.URL.createObjectURL.bind(view.URL);
      view.URL.createObjectURL = blob => { backupBlob = blob; return createObjectURL(blob); };
      document.getElementById('export-profile').click();
      await waitFor(() => Boolean(backupBlob), 'profile export');
      const backup = JSON.parse(await backupBlob.text());
      expect(backup.stores.profiles.length).toBe(1);

      const dialog = document.getElementById('delete-dialog');
      document.getElementById('delete-profile').click();
      dialog.querySelector('[value="cancel"]').click();
      await waitFor(() => !dialog.open, 'cancel deletion');
      expect(document.getElementById('workspace').hidden).toBe(false);
      document.getElementById('delete-profile').click();
      dialog.close();
      await waitFor(() => !dialog.open, 'dismiss deletion');
      expect(document.getElementById('workspace').hidden).toBe(false);
      document.getElementById('delete-profile').click();
      dialog.querySelector('[value="confirm"]').click();
      await waitFor(() => !document.getElementById('profiles-page').hidden, 'delete selected profile');
      await waitForProfileList(document, 0);

      const input = document.getElementById('restore-file');
      const files = new DataTransfer();
      files.items.add(new File([backupBlob], 'profile.json', { type: 'application/json' }));
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await waitForProfileList(document, 1);
      expect(localStorage.getItem('jh')).toBe('untouched-v1-sentinel');
      expect(document.getElementById('notice').hidden).toBe(true);
    } finally {
      if (frame) frame.remove();
      await setServerOffline(false);
    }
  });

  it('keeps the active package after an incomplete update', async () => {
    const previousWorker = registration.active.scriptURL;
    const updated = await navigator.serviceWorker.register('../failing-worker.js', {
      scope: '../', updateViaCache: 'none', type: 'module'
    });
    const worker = updated.installing;
    if (worker) await waitFor(() => worker.state === 'redundant', 'failed update');
    expect(updated.active.scriptURL).toBe(previousWorker);
    const names = await caches.keys();
    expect(names.includes(activeCacheName)).toBe(true);
    expect(names.includes(`${cachePrefix}failed-test`)).toBe(false);
  });

  it('keeps the active package if a new content release fails integrity validation', async () => {
    const previousWorker = registration.active.scriptURL;
    await fetch('/__bad_content__', { method: 'POST' });
    try {
      const updated = await navigator.serviceWorker.register('../invalid-content-worker.js', {
        scope: '../', updateViaCache: 'none', type: 'module'
      });
      if (updated.installing) await waitFor(() => updated.installing?.state === 'redundant'
        || updated.installing === null, 'invalid release rejection', 8000);
      expect(updated.active.scriptURL).toBe(previousWorker);
      expect((await caches.keys()).includes(`${cachePrefix}bad-content-test`)).toBe(false);
    } finally {
      await fetch('/__good_content__', { method: 'POST' });
    }
  });

  it('rejects an update when packaged media bytes differ from the signed manifest', async () => {
    const previousWorker = registration.active.scriptURL;
    await fetch('/__bad_media__', { method: 'POST' });
    try {
      const updated = await navigator.serviceWorker.register('../invalid-media-worker.js', {
        scope: '../', updateViaCache: 'none', type: 'module'
      });
      if (updated.installing) await waitFor(() => updated.installing?.state === 'redundant'
        || updated.installing === null, 'invalid media rejection', 8000);
      expect(updated.active.scriptURL).toBe(previousWorker);
      expect((await caches.keys()).includes(`${cachePrefix}bad-media-test`)).toBe(false);
    } finally {
      await fetch('/__good_content__', { method: 'POST' });
    }
  });

  it('caches a reviewed media file and serves it offline after activation', async () => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('arabic-reading-v2');
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('The isolated test database is still open'));
    });
    await fetch('/__valid_content__', { method: 'POST' });
    try {
      const updated = await navigator.serviceWorker.register('../valid-content-worker.js', {
        scope: '../', updateViaCache: 'none', type: 'module'
      });
      await waitFor(() => updated.active?.scriptURL.endsWith('/valid-content-worker.js')
        && navigator.serviceWorker.controller?.scriptURL.endsWith('/valid-content-worker.js'), 'verified update activation');
      const cache = await caches.open(`${cachePrefix}valid-content-test`);
      expect(Boolean(await cache.match(new URL('../audio.ogg', location.href).href))).toBe(true);
      const frame = await openApp();
      frame.remove();
      await setServerOffline(true);
      try {
        const response = await fetch(new URL('../audio.ogg', location.href));
        expect(await response.text()).toBe('audio fixture');
      } finally {
        await setServerOffline(false);
      }
    } finally {
      await fetch('/__good_content__', { method: 'POST' });
    }
  });

  it('keeps the active package when an update changes an installed immutable revision', async () => {
    const previousWorker = registration.active.scriptURL;
    await fetch('/__conflict_content__', { method: 'POST' });
    try {
      const updated = await navigator.serviceWorker.register('../conflict-worker.js', {
        scope: '../', updateViaCache: 'none', type: 'module'
      });
      if (updated.installing) await waitFor(() => updated.installing?.state === 'redundant'
        || updated.installing === null, 'immutable content conflict rejection', 8000);
      expect(updated.active.scriptURL).toBe(previousWorker);
      expect((await caches.keys()).includes(`${cachePrefix}conflict-test`)).toBe(false);
    } finally {
      await fetch('/__good_content__', { method: 'POST' });
    }
  });

  it('resumes and completes a reviewed assessment offline without replacing the first answer', async () => {
    await fetch('/__activity_content__', { method: 'POST' });
    const updated = await navigator.serviceWorker.register('../activity-worker.js', {
      scope: '../', updateViaCache: 'none', type: 'module'
    });
    await waitFor(() => updated.active?.scriptURL.endsWith('/activity-worker.js')
      && navigator.serviceWorker.controller?.scriptURL.endsWith('/activity-worker.js'), 'activity package activation');
    let frame = await openApp();
    try {
      let document = frame.contentDocument;
      document.getElementById('create-profile').click();
      await waitForProfileList(document, 1);
      document.querySelector('#profiles-list button').click();
      await waitFor(() => document.querySelector('[data-activity-id="model-activity"]'), 'available model');
      const recommended = document.querySelector('[data-recommendation-activity-id="guided activity"]');
      expect(Boolean(recommended), 'Recommendation with a spaced activity ID is available').toBe(true);
      const descriptionId = recommended.getAttribute('aria-describedby');
      expect(typeof descriptionId, 'Recommendation has an accessible description').toBe('string');
      expect(descriptionId.trim().split(/\s+/).length, 'Recommendation has one valid description reference').toBe(1);
      const description = document.getElementById(descriptionId);
      expect(Boolean(description && description.textContent.includes('نحتاج إلى مزيد من التدريب أو الأدلة.')),
        'The accessible description reaches the recommendation reason').toBe(true);
      const practice = document.querySelector('[data-activity-id="guided activity"]');
      expect(Boolean(practice), 'Activity with a spaced ID is available').toBe(true);
      const practiceDescriptionId = practice.getAttribute('aria-describedby');
      expect(typeof practiceDescriptionId, 'Activity has an accessible description').toBe('string');
      expect(practiceDescriptionId.trim().split(/\s+/).length, 'Activity has one valid description reference').toBe(1);
      const practiceDescription = document.getElementById(practiceDescriptionId);
      expect(Boolean(practiceDescription && practiceDescription.textContent.includes('استكشاف حر بلا تقييم؛ لا يُحتسب دليلًا على الإتقان.')),
        'The accessible description reaches the default free-exploration guidance').toBe(true);
      const publishedActivityIds = ['assessment-activity', 'guided activity', 'guided-activity', 'model-activity'];
      const publishedEligibility = publishedActivityIds.map(id => {
        const activity = document.querySelector(`[data-activity-id="${id}"]`);
        expect(Boolean(activity), `Published activity ${id} is available`).toBe(true);
        return [id, activity.disabled];
      });
      expect(document.querySelector('[data-activity-id="adult-activity"]')).not.toBe(null);
      expect(publishedEligibility.find(([id]) => id === 'assessment-activity')[1]).toBe(false);
      document.querySelector('[data-page="dashboard"]').click();
      await waitFor(() => document.querySelector('[data-family-recommendation-activity-id="guided activity"]'),
        'family recommendation');
      const publishedSkill = document.querySelector('#dashboard-summary details [data-family-skill-id="activity-skill"]');
      expect(Boolean(publishedSkill), 'Unstarted published skill is available in the family summary').toBe(true);
      expect(publishedSkill.disabled).toBe(false);
      expect(publishedSkill.closest('li').textContent.includes('لم تُقدَّم بعد')).toBe(true);
      publishedSkill.closest('details').open = true;
      publishedSkill.click();
      await waitFor(() => !document.getElementById('home-page').hidden
        && !document.getElementById('activity-chooser').hidden
        && document.querySelector('[data-activity-id="model-activity"]'), 'published family skill choices');
      expect([...document.querySelectorAll('#activity-list [data-activity-id]')]
        .map(button => button.dataset.activityId).sort()).toEqual(publishedActivityIds);
      expect(publishedActivityIds.map(id => [id, document.querySelector(`[data-activity-id="${id}"]`).disabled]))
        .toEqual(publishedEligibility);
      expect([...document.querySelectorAll('#recommendations [data-recommendation-activity-id]')]
        .every(button => publishedActivityIds.includes(button.dataset.recommendationActivityId))).toBe(true);
      const freeChoice = document.getElementById('free-practice');
      expect(freeChoice.checked, 'Family skill navigation keeps the free-exploration default').toBe(true);
      freeChoice.checked = false;
      freeChoice.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      await waitFor(() => {
        const button = document.querySelector('[data-activity-id="guided activity"]');
        const note = button && document.getElementById(button.getAttribute('aria-describedby'));
        return note?.textContent.includes('تدريب بمساعدة، وليس دليلًا على الإتقان.');
      }, 'learning-path guidance without free exploration');
      document.querySelector('[data-page="home"]').click();
      expect(freeChoice.checked, 'Home navigation restores free exploration').toBe(true);
      await waitFor(() => document.querySelector('[data-activity-id="adult-activity"]'), 'all published activities');
      document.querySelector('[data-page="dashboard"]').click();
      await waitFor(() => document.querySelector('[data-family-recommendation-activity-id="guided activity"]'),
        'family recommendation after skill navigation');
      const familyRecommendation = document.querySelector('[data-family-recommendation-activity-id="guided activity"]');
      expect(familyRecommendation.disabled).toBe(false);
      expect(document.getElementById(familyRecommendation.getAttribute('aria-describedby')).textContent
        .includes('نحتاج إلى مزيد من التدريب أو الأدلة.')).toBe(true);
      familyRecommendation.click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1',
        'launch family recommendation');
      document.getElementById('activity-leave').click();
      await waitFor(() => document.querySelector('[data-activity-id="model-activity"]'), 'return from family recommendation');
      document.querySelector('[data-activity-id="model-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'first model item');
      document.getElementById('activity-highlight').click();
      await waitFor(() => document.getElementById('activity-highlight').dataset.used === 'true', 'guided highlight');
      document.getElementById('activity-next').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '2', 'second model item');
      document.getElementById('activity-next').click();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed', 'completed model');
      document.getElementById('activity-leave').click();
      await waitFor(() => document.querySelector('[data-activity-id="guided-activity"]'), 'available guided practice');
      document.querySelector('[data-activity-id="guided-activity"]').click();
      for (let index = 1; index <= 2; index++) {
        await waitFor(() => document.getElementById('activity-progress').dataset.index === String(index), 'guided item');
        document.getElementById('activity-acknowledge').click();
        await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered', 'guided response');
        document.getElementById('activity-next').click();
      }
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed', 'completed practice');
      document.getElementById('activity-leave').click();
      await waitFor(() => document.querySelector('[data-activity-id="assessment-activity"]'), 'available assessment');
      document.querySelector('[data-activity-id="assessment-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'first item');
      const answerGroup = document.getElementById('activity-options');
      expect(answerGroup.closest('[hidden]')).toBe(null);
      expect(answerGroup.getAttribute('role')).toBe('group');
      expect(answerGroup.getAttribute('aria-label')).toBe('خيارات الإجابة');
      expect(answerGroup.querySelectorAll('button[data-option-id]')).toHaveLength(2);
      expect(Boolean(answerGroup.querySelector('[data-option-id="activity-yes"]'))).toBe(true);
      document.querySelector('[data-option-id="activity-no"]').click();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered', 'first response');
      document.querySelector('[data-option-id="activity-yes"]').click();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'corrected', 'correction');
      document.getElementById('activity-next').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '2', 'second item');
      frame.remove();

      await setServerOffline(true);
      frame = await openApp();
      document = frame.contentDocument;
      await waitForProfileList(document, 1);
      document.querySelector('#profiles-list button').click();
      await waitFor(() => document.querySelector('[data-activity-id="assessment-activity"]'), 'offline activity');
      document.querySelector('[data-activity-id="assessment-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '2', 'resumed item');
      for (let index = 2; index <= 10; index++) {
        document.querySelector('[data-option-id="activity-yes"]').click();
        await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered', 'saved response');
        document.getElementById('activity-next').click();
        if (index < 10) {
          await waitFor(() => document.getElementById('activity-progress').dataset.index === String(index + 1), 'next item');
        }
      }
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed', 'completed activity');
      expect(document.getElementById('activity-feedback').textContent.includes('24 ساعة')).toBe(true);
      const backupButton = document.querySelector('[data-page="dashboard"]');
      backupButton.click();
      await waitFor(() => document.getElementById('dashboard-summary').textContent.includes('قيد التعلم'), 'local evidence');
      expect(document.getElementById('dashboard-summary').textContent.includes('10 إجابات مستقلة')).toBe(true);
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('arabic-reading-v2');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const attempts = await new Promise((resolve, reject) => {
        const request = db.transaction('attempts').objectStore('attempts').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      expect(attempts).toHaveLength(12);
      expect(attempts.filter(attempt => attempt.mode === 'guided')).toHaveLength(2);
      expect(attempts.filter(attempt => attempt.firstResponse.value === 'activity-no')).toHaveLength(1);
    } finally {
      frame.remove();
      await setServerOffline(false);
      await fetch('/__good_content__', { method: 'POST' });
    }
  });

  it('does not reopen or refill an activity after the learner navigates away', async () => {
    const frame = await openApp();
    let releaseWriteLock;
    try {
      const document = frame.contentDocument;
      document.querySelector('#profiles-list button').click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'available sound activity');
      await waitFor(() => document.getElementById('dashboard-summary').textContent.length > 0, 'initial dashboard');
      const indexPrototype = frame.contentWindow.IDBIndex.prototype;
      const storePrototype = frame.contentWindow.IDBObjectStore.prototype;
      const indexGetAll = indexPrototype.getAll;
      const storeGetAll = storePrototype.getAll;
      const pendingReads = [];
      const completedReads = [];
      const delayedGetAll = getAll => function (...args) {
        const request = getAll.apply(this, args);
        completedReads.push(new Promise((resolve, reject) => {
          request.transaction.addEventListener('complete', resolve, { once: true });
          request.transaction.addEventListener('abort', () => reject(request.transaction.error), { once: true });
        }));
        return {
          get result() { return request.result; },
          get error() { return request.error; },
          set onsuccess(callback) { request.onsuccess = () => pendingReads.push(callback); },
          set onerror(callback) { request.onerror = callback; }
        };
      };
      indexPrototype.getAll = delayedGetAll(indexGetAll);
      storePrototype.getAll = delayedGetAll(storeGetAll);
      try {
        document.querySelector('[data-page="settings"]').click();
        document.querySelector('[data-page="home"]').click();
        expect(document.querySelector('[data-activity-id="sound-activity"]')).toBe(null);
        await waitFor(() => pendingReads.length === 5, 'delayed home refresh');
        await Promise.all(completedReads);
        document.querySelector('[data-page="settings"]').click();
        indexPrototype.getAll = indexGetAll;
        storePrototype.getAll = storeGetAll;
        pendingReads.forEach(callback => callback());
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(document.getElementById('settings-page').hidden).toBe(false);
        expect(document.querySelector('[data-activity-id="sound-activity"]')).toBe(null);
      } finally {
        indexPrototype.getAll = indexGetAll;
        storePrototype.getAll = storeGetAll;
        pendingReads.forEach(callback => callback());
      }
      document.querySelector('[data-page="home"]').click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'refreshed home activities');

      async function holdWrites() {
        let acquired;
        const ready = new Promise(resolve => { acquired = resolve; });
        const released = new Promise(resolve => { releaseWriteLock = resolve; });
        const held = navigator.locks.request('arabic-reading-v2:write', async () => {
          acquired();
          await released;
        });
        await ready;
        return { held };
      }

      let { held } = await holdWrites();
      const sound = document.querySelector('[data-activity-id="sound-activity"]');
      sound.click();
      document.querySelector('[data-page="settings"]').click();
      releaseWriteLock();
      releaseWriteLock = undefined;
      await held;
      await waitFor(() => !sound.disabled, 'delayed activity start');
      expect(document.getElementById('settings-page').hidden).toBe(false);
      expect(document.getElementById('activity-page').hidden).toBe(true);

      document.querySelector('[data-page="home"]').click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'resumable sound activity');
      const locks = frame.contentWindow.navigator.locks;
      const requestLock = locks.request;
      let releasePresentation;
      let requests = 0;
      locks.request = function (...args) {
        requests++;
        if (requests === 2) {
          return new Promise(resolve => {
            releasePresentation = () => resolve(requestLock.apply(locks, args));
          });
        }
        return requestLock.apply(locks, args);
      };
      try {
        const resumedSound = document.querySelector('[data-activity-id="sound-activity"]');
        resumedSound.click();
        await waitFor(() => Boolean(releasePresentation), 'delayed item presentation');
        expect(document.getElementById('activity-page').hidden).toBe(false);
        document.getElementById('activity-leave').click();
        releasePresentation();
        releasePresentation = undefined;
        await waitFor(() => !resumedSound.disabled, 'delayed presentation completed');
        expect(document.getElementById('activity-reader').textContent).toBe('');
        expect(document.getElementById('activity-progress').dataset.index).toBe(undefined);
      } finally {
        if (releasePresentation) releasePresentation();
        locks.request = requestLock;
      }

      await waitFor(() => document.querySelector('[data-activity-id="model-activity"]'), 'available model activity');
      document.querySelector('[data-activity-id="model-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'first model item');
      ({ held } = await holdWrites());
      const next = document.getElementById('activity-next');
      next.click();
      document.getElementById('activity-leave').click();
      releaseWriteLock();
      releaseWriteLock = undefined;
      await held;
      await waitFor(() => !next.disabled, 'delayed model advance');
      expect(document.getElementById('activity-reader').textContent).toBe('');
      expect(document.getElementById('activity-progress').dataset.index).toBe(undefined);
      expect(document.getElementById('notice').hidden).toBe(true);
    } finally {
      if (releaseWriteLock) releaseWriteLock();
      frame.remove();
    }
  });

  it('does not show an older child’s family summary after switching profiles', async () => {
    const frame = await openApp();
    const document = frame.contentDocument;
    const indexPrototype = frame.contentWindow.IDBIndex.prototype;
    const getAll = indexPrototype.getAll;
    const pendingReads = [];
    const completedReads = [];
    const releaseReads = () => pendingReads.splice(0).forEach(callback => callback());
    try {
      let count = document.querySelectorAll('#profiles-list button').length;
      for (const name of ['Family race A', 'Family race B']) {
        document.getElementById('new-profile-name').value = name;
        document.getElementById('create-profile-form').requestSubmit();
        await waitForProfileList(document, ++count);
      }
      const profile = name => [...document.querySelectorAll('#profiles-list button')]
        .find(button => button.textContent === name);
      profile('Family race A').click();
      await waitFor(() => document.querySelector('[data-activity-id="model-activity"]'), 'first child activity');
      document.querySelector('[data-activity-id="model-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'first model item');
      document.getElementById('activity-next').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '2', 'second model item');
      document.getElementById('activity-next').click();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed', 'first child progress');
      document.querySelector('[data-page="dashboard"]').click();
      const summary = document.getElementById('dashboard-summary');
      await waitFor(() => summary.textContent.includes('مقدمة'), 'first child family summary');

      indexPrototype.getAll = function (...args) {
        const request = getAll.apply(this, args);
        completedReads.push(new Promise((resolve, reject) => {
          request.transaction.addEventListener('complete', resolve, { once: true });
          request.transaction.addEventListener('abort', () => reject(request.transaction.error), { once: true });
        }));
        return {
          get result() { return request.result; },
          get error() { return request.error; },
          set onsuccess(callback) { request.onsuccess = () => pendingReads.push(callback); },
          set onerror(callback) { request.onerror = callback; }
        };
      };
      document.querySelector('[data-page="dashboard"]').click();
      await waitFor(() => pendingReads.length === 3, 'delayed first child family summary');
      await Promise.all(completedReads);
      indexPrototype.getAll = getAll;

      document.getElementById('switch-profile').click();
      await waitFor(() => !document.getElementById('profiles-page').hidden, 'profile switch');
      profile('Family race B').click();
      await waitFor(() => document.getElementById('selected-profile').textContent === 'Family race B',
        'second child selected');
      expect(summary.textContent.includes('مقدمة')).toBe(false);
      document.querySelector('[data-page="dashboard"]').click();
      await waitFor(() => !summary.textContent.includes('مقدمة') && summary.textContent.includes('لم تُقدَّم بعد'),
        'second child family summary');
      const expected = summary.textContent;
      releaseReads();
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(summary.textContent).toBe(expected);
      expect(summary.textContent.includes('مقدمة')).toBe(false);
    } finally {
      indexPrototype.getAll = getAll;
      releaseReads();
      frame.remove();
    }
  });

  it('saves an on-device voice preference without bypassing audio review, including offline', async () => {
    let frame = await openApp();
    try {
      let document = frame.contentDocument;
      const count = document.querySelectorAll('#profiles-list button').length;
      document.getElementById('create-profile').click();
      await waitForProfileList(document, count + 1);
      document.querySelectorAll('#profiles-list button')[count].click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'voice test profile');

      const save = async form => {
        document.getElementById('settings-message').textContent = '';
        form.requestSubmit();
        await waitFor(() => document.getElementById('settings-message').textContent.length > 0, 'saved voice preference');
      };
      let speech = frame.contentWindow.__testSpeech;
      speech.available = false;
      document.querySelector('[data-page="settings"]').click();
      let settings = document.getElementById('settings-form');
      let voices = settings.elements.voiceId;
      await waitFor(() => document.getElementById('voice-status').textContent.includes('لا تتوفر'), 'voices loading');
      expect([...voices.options].map(option => option.value)).toEqual(['']);

      speech.available = true;
      speech.notifyVoicesChanged();
      await waitFor(() => voices.options.length === 3, 'late local voice discovery');
      expect([...voices.options].map(option => option.value)).toEqual(['', 'fixture-local', 'fixture-other']);
      expect(document.getElementById('voice-help').textContent.includes('مراجع')).toBe(true);
      voices.value = 'fixture-other';
      await save(settings);

      document.querySelector('[data-page="home"]').click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'sound activity with voice preference');
      document.querySelector('[data-activity-id="sound-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'voice-gated item');
      document.getElementById('activity-audio').click();
      await waitFor(() => document.getElementById('activity-audio-status').textContent.includes('غير متاح')
        && !document.getElementById('activity-audio').disabled, 'unreviewed voice fallback');
      expect(speech.calls).toHaveLength(0);
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(true);

      document.querySelector('[data-page="settings"]').click();
      await waitFor(() => voices.options.length === 3, 'local voice choices');
      voices.value = 'fixture-local';
      await save(settings);
      document.querySelector('[data-page="home"]').click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'reviewed voice activity');
      document.querySelector('[data-activity-id="sound-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'reviewed voice item');
      document.getElementById('activity-audio').click();
      await waitFor(() => !document.querySelector('[data-option-id="sound-yes"]').disabled, 'reviewed voice playback');
      expect(speech.calls).toHaveLength(1);

      frame.remove();
      await setServerOffline(true);
      frame = await openApp();
      document = frame.contentDocument;
      await waitForProfileList(document, count + 1);
      document.querySelectorAll('#profiles-list button')[count].click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'offline voice profile');
      document.querySelector('[data-page="settings"]').click();
      settings = document.getElementById('settings-form');
      voices = settings.elements.voiceId;
      await waitFor(() => voices.options.length === 3, 'offline local voices');
      expect(voices.value).toBe('fixture-local');
      speech = frame.contentWindow.__testSpeech;
      speech.available = false;
      speech.notifyVoicesChanged();
      await waitFor(() => voices.selectedOptions[0]?.disabled, 'saved voice temporarily unavailable');
      expect(voices.value).toBe('fixture-local');
      settings.elements.highContrast.checked = true;
      await save(settings);

      frame.remove();
      frame = await openApp();
      document = frame.contentDocument;
      await waitForProfileList(document, count + 1);
      document.querySelectorAll('#profiles-list button')[count].click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'restored voice profile');
      document.querySelector('[data-page="settings"]').click();
      settings = document.getElementById('settings-form');
      voices = settings.elements.voiceId;
      await waitFor(() => voices.options.length === 3, 'restored local voices');
      expect(voices.value).toBe('fixture-local');
      expect(settings.elements.highContrast.checked).toBe(true);
      voices.value = '';
      speech = frame.contentWindow.__testSpeech;
      speech.available = false;
      speech.notifyVoicesChanged();
      await waitFor(() => voices.options.length === 1, 'automatic preference after voice change');
      expect(voices.value).toBe('');
      await save(settings);

      frame.remove();
      frame = await openApp();
      document = frame.contentDocument;
      await waitForProfileList(document, count + 1);
      document.querySelectorAll('#profiles-list button')[count].click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'automatic voice profile');
      document.querySelector('[data-page="settings"]').click();
      settings = document.getElementById('settings-form');
      voices = settings.elements.voiceId;
      await waitFor(() => voices.options.length === 3, 'automatic local voice choices');
      expect(voices.value).toBe('');
      const synthesis = frame.contentWindow.speechSynthesis;
      delete synthesis.getVoices;
      frame.contentWindow.__testSpeech.notifyVoicesChanged();
      await waitFor(() => document.getElementById('voice-status').textContent.includes('المتصفح'), 'unsupported voices');
      expect(voices.value).toBe('');
      expect(document.getElementById('notice').hidden).toBe(true);
    } finally {
      frame.remove();
      await setServerOffline(false);
    }
  });

  it('does not apply a delayed voice preference save to a newly selected profile', async () => {
    const frame = await openApp();
    let releaseWriteLock;
    let held;
    try {
      const document = frame.contentDocument;
      const count = document.querySelectorAll('#profiles-list button').length;
      document.getElementById('create-profile').click();
      await waitForProfileList(document, count + 1);
      let buttons = document.querySelectorAll('#profiles-list button');
      const firstLabel = buttons[0].textContent;
      const secondLabel = buttons[count].textContent;
      buttons[count].click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'first voice profile');
      document.querySelector('[data-page="settings"]').click();
      const form = document.getElementById('settings-form');
      await waitFor(() => form.elements.voiceId.options.length === 3, 'voice options before delayed save');
      form.elements.voiceId.value = 'fixture-other';

      let acquired;
      const ready = new Promise(resolve => { acquired = resolve; });
      const released = new Promise(resolve => { releaseWriteLock = resolve; });
      held = navigator.locks.request('arabic-reading-v2:write', async () => {
        acquired();
        await released;
      });
      await ready;
      const saveButton = form.querySelector('button[type="submit"]');
      saveButton.click();
      await waitFor(() => saveButton.disabled, 'pending preference write');
      document.getElementById('switch-profile').click();
      await waitFor(() => !document.getElementById('profiles-page').hidden, 'profile switch while saving');
      buttons = document.querySelectorAll('#profiles-list button');
      buttons[0].click();
      await waitFor(() => !document.getElementById('workspace').hidden
        && document.getElementById('selected-profile').textContent === firstLabel, 'newly selected profile');
      releaseWriteLock();
      releaseWriteLock = undefined;
      await held;
      await waitFor(() => !saveButton.disabled, 'delayed preference saved');

      document.querySelector('[data-page="settings"]').click();
      await waitFor(() => form.elements.voiceId.options.length === 3, 'second profile voice options');
      expect(form.elements.voiceId.value).toBe('');
      form.elements.voiceId.value = 'fixture-local';
      form.elements.highContrast.checked = true;
      document.getElementById('settings-message').textContent = '';
      form.requestSubmit();
      await waitFor(() => document.getElementById('settings-message').textContent.length > 0, 'second profile saved');

      document.getElementById('switch-profile').click();
      await waitFor(() => !document.getElementById('profiles-page').hidden, 'return to profiles');
      buttons = document.querySelectorAll('#profiles-list button');
      [...buttons].find(button => button.textContent === secondLabel).click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'original profile restored');
      document.querySelector('[data-page="settings"]').click();
      await waitFor(() => form.elements.voiceId.options.length === 3, 'original voice restored');
      expect(form.elements.voiceId.value).toBe('fixture-other');
      expect(form.elements.highContrast.checked).toBe(false);

      document.getElementById('switch-profile').click();
      await waitFor(() => !document.getElementById('profiles-page').hidden, 'return to second profile');
      buttons = document.querySelectorAll('#profiles-list button');
      [...buttons].find(button => button.textContent === firstLabel).click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'second profile restored');
      document.querySelector('[data-page="settings"]').click();
      await waitFor(() => form.elements.voiceId.options.length === 3, 'second voice restored');
      expect(form.elements.voiceId.value).toBe('fixture-local');
      expect(form.elements.highContrast.checked).toBe(true);
    } finally {
      if (releaseWriteLock) releaseWriteLock();
      if (held) await held;
      frame.remove();
    }
  });

  it('records reviewed adult observations and resumes offline without recording speech', async () => {
    let frame = await openApp();
    try {
      let document = frame.contentDocument;
      const count = document.querySelectorAll('#profiles-list button').length;
      document.getElementById('create-profile').click();
      await waitForProfileList(document, count + 1);
      document.querySelectorAll('#profiles-list button')[count].click();
      await waitFor(() => document.querySelector('[data-activity-id="adult-activity"]'), 'adult assessment');
      document.querySelector('[data-activity-id="adult-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'first adult item');
      expect(document.getElementById('activity-observation-form')).toBe(null);
      expect(document.getElementById('activity-audio').hidden).toBe(true);
      document.getElementById('activity-observation').click();
      const form = document.getElementById('activity-observation-form');
      expect(form.querySelectorAll('select')).toHaveLength(3);
      expect(document.getElementById('activity-leave').getAttribute('aria-keyshortcuts')).toBe('Escape');
      const select = form.querySelector('select');
      select.focus();
      const escape = new frame.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      select.dispatchEvent(escape);
      expect(document.getElementById('activity-page').hidden).toBe(false);
      expect(escape.defaultPrevented).toBe(false);
      form.requestSubmit();
      expect(document.getElementById('activity-feedback').dataset.status).toBe('');
      for (const select of form.querySelectorAll('select')) {
        select.value = select.dataset.dimensionId === 'accuracy' ? 'not-yet' : 'met';
      }
      form.requestSubmit();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered', 'adult observation');
      for (const select of form.querySelectorAll('select')) select.value = 'met';
      form.requestSubmit();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'corrected', 'adult retry');

      frame.remove();
      await setServerOffline(true);
      frame = await openApp();
      document = frame.contentDocument;
      await waitForProfileList(document, count + 1);
      document.querySelectorAll('#profiles-list button')[count].click();
      await waitFor(() => document.querySelector('[data-activity-id="adult-activity"]'), 'offline adult assessment');
      document.querySelector('[data-activity-id="adult-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '2', 'resumed adult item');
      document.getElementById('activity-observation').click();
      const resumed = document.getElementById('activity-observation-form');
      for (const select of resumed.querySelectorAll('select')) select.value = 'met';
      resumed.querySelector('[data-observation-support] input[value="hint"]').checked = true;
      resumed.requestSubmit();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered', 'offline observation');
      document.getElementById('activity-next').click();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed', 'completed observation');

      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('arabic-reading-v2');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const records = await Promise.all(['attempts', 'sessions'].map(store => new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      })));
      db.close();
      const attempts = records[0].filter(attempt => attempt.skill.id === 'adult-skill');
      expect(attempts).toHaveLength(2);
      const first = attempts.find(attempt => attempt.item.id === 'adult-item-0');
      expect(first.scoringSource).toBe('adult-observed');
      expect(first.rubricVersion).toBe(1);
      expect(first.firstResponse.outcome).toBe('incorrect');
      expect(first.rubricDimensions.find(dimension => dimension.id === 'accuracy').value).toBe('not-yet');
      expect(Object.hasOwn(first, 'recording')).toBe(false);
      const supported = attempts.find(attempt => attempt.item.id === 'adult-item-1');
      expect(supported.independence).toBe('supported');
      expect(supported.helpBeforeFirst.hints).toBe(1);
      const session = records[1].find(record => record.skillId === 'adult-skill');
      expect(session.followUps[0].response.outcome).toBe('correct');
    } finally {
      frame.remove();
      await setServerOffline(false);
    }
  });

  it('records an adult accuracy observation using the reviewed outcomes', async () => {
    const frame = await openApp();
    try {
      const document = frame.contentDocument;
      const profiles = document.querySelectorAll('#profiles-list button');
      profiles[profiles.length - 1].click();
      await waitFor(() => document.querySelector('[data-activity-id="adult-accuracy-activity"]'), 'adult accuracy activity');
      document.querySelector('[data-activity-id="adult-accuracy-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'adult accuracy item');
      document.getElementById('activity-observation').click();
      const form = document.getElementById('activity-observation-form');
      expect(form.querySelectorAll('select')).toHaveLength(1);
      form.querySelector('select').value = 'incorrect';
      form.requestSubmit();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered', 'accuracy observation');
      document.getElementById('activity-next').click();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed', 'completed accuracy');
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('arabic-reading-v2');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const attempts = await new Promise((resolve, reject) => {
        const request = db.transaction('attempts').objectStore('attempts').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      const attempt = attempts.find(record => record.skill.id === 'adult-accuracy-skill');
      expect(attempt.firstResponse).toEqual({ value: 'adult-observed', outcome: 'incorrect' });
      expect(attempt.scoringSource).toBe('adult-observed');
      expect(attempt.independence).toBe('independent');
    } finally {
      frame.remove();
    }
  });

  it('requires reviewed listening playback, preserves it offline and never exposes the audio source', async () => {
    let frame = await openApp();
    try {
      let document = frame.contentDocument;
      const count = document.querySelectorAll('#profiles-list button').length;
      document.getElementById('create-profile').click();
      await waitForProfileList(document, count + 1);
      document.querySelectorAll('#profiles-list button')[count].click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'sound assessment');

      document.querySelector('[data-page="settings"]').click();
      let settings = document.getElementById('settings-form');
      settings.elements.audioEnabled.checked = false;
      settings.requestSubmit();
      await waitFor(() => document.getElementById('settings-message').textContent.length > 0, 'disabled audio setting');
      document.querySelector('[data-page="home"]').click();
      await waitFor(() => document.querySelector('[data-activity-id="assessment-activity"]'), 'available prior activity');
      document.querySelector('[data-activity-id="assessment-activity"]').click();
      await waitFor(() => !document.getElementById('activity-page').hidden
        && document.getElementById('activity-reader').textContent === 'ب'
        && document.querySelector('[data-option-id="activity-yes"]'), 'prior visible reading item');
      document.getElementById('activity-leave').click();
      await waitFor(() => !document.getElementById('home-page').hidden, 'returned home');
      const contentsAtOpening = [];
      const activityPage = document.getElementById('activity-page');
      const observer = new frame.contentWindow.MutationObserver(() => {
        if (!activityPage.hidden) contentsAtOpening.push({
          reader: document.getElementById('activity-reader').textContent,
          options: document.getElementById('activity-options').textContent
        });
      });
      observer.observe(activityPage, { attributes: true, attributeFilter: ['hidden'] });
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'refreshed sound activity');
      document.querySelector('[data-activity-id="sound-activity"]').click();
      await waitFor(() => !activityPage.hidden && document.getElementById('activity-audio-status').textContent.includes('استمع')
        && document.getElementById('activity-progress').dataset.index === '1', 'sound item');
      observer.disconnect();
      expect(contentsAtOpening).toHaveLength(1);
      expect(contentsAtOpening[0]).toEqual({ reader: '', options: '' });
      expect(document.getElementById('activity-prompt').textContent).toBe('');
      expect(document.getElementById('activity-reader').textContent.includes('ب')).toBe(false);
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(true);
      document.getElementById('activity-audio').click();
      await waitFor(() => document.getElementById('activity-audio-status').textContent.includes('غير متاح'),
        'disabled audio notice');
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(true);
      document.querySelector('[data-option-id="sound-yes"]').disabled = false;
      document.querySelector('[data-option-id="sound-yes"]').focus();
      document.querySelector('[data-option-id="sound-yes"]').click();
      await waitFor(() => !document.getElementById('notice').hidden, 'required stimulus notice');
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(true);
      expect(document.activeElement.id).toBe('notice');

      document.querySelector('[data-page="settings"]').click();
      settings = document.getElementById('settings-form');
      settings.elements.audioEnabled.checked = true;
      document.getElementById('settings-message').textContent = '';
      settings.requestSubmit();
      await waitFor(() => document.getElementById('settings-message').textContent.length > 0, 'enabled audio setting');
      document.querySelector('[data-page="home"]').click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'resumable sound activity');
      document.querySelector('[data-activity-id="sound-activity"]').click();
      await waitFor(() => !document.getElementById('activity-page').hidden
        && document.getElementById('activity-audio-status').textContent.includes('استمع')
        && document.getElementById('activity-progress').dataset.index === '1', 'resumed sound item');
      frame.contentWindow.__testSpeech.available = false;
      document.getElementById('activity-audio').click();
      await waitFor(() => document.getElementById('activity-audio-status').textContent.includes('غير متاح')
        && !document.getElementById('activity-audio').disabled,
        'missing voice notice');
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(true);

      frame.contentWindow.__testSpeech.available = true;
      frame.contentWindow.__testSpeech.fail = true;
      document.getElementById('activity-audio').click();
      await waitFor(() => !document.getElementById('notice').hidden
        && document.getElementById('notice').textContent.includes('تعذر تشغيل الصوت المعتمد')
        && !document.getElementById('activity-audio').disabled, 'failed playback notice');
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(true);
      expect(document.activeElement.id).toBe('notice');
      frame.contentWindow.__testSpeech.fail = false;
      frame.contentWindow.__testSpeech.hold = true;
      const previousCalls = frame.contentWindow.__testSpeech.calls.length;
      document.getElementById('activity-audio').click();
      await waitFor(() => frame.contentWindow.__testSpeech.calls.length > previousCalls
        && document.getElementById('activity-audio').disabled, 'pending sound playback');
      document.getElementById('activity-stop-audio').click();
      await waitFor(() => !document.getElementById('activity-audio').disabled
        && document.getElementById('activity-audio-status').textContent.includes('غير متاح'), 'stopped sound playback');
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(true);

      const beforePause = frame.contentWindow.__testSpeech.calls.length;
      document.getElementById('activity-audio').click();
      await waitFor(() => frame.contentWindow.__testSpeech.calls.length > beforePause
        && document.getElementById('activity-audio').disabled, 'playback before keyboard pause');
      const escape = new frame.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(true);
      await waitFor(() => !document.getElementById('home-page').hidden
        && document.querySelector('[data-activity-id="sound-activity"]'), 'paused sound activity');
      document.querySelector('[data-activity-id="sound-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1'
        && document.querySelector('[data-option-id="sound-yes"]'), 'resumed sound after pause');
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(true);

      frame.contentWindow.__testSpeech.hold = false;
      document.getElementById('activity-audio').click();
      await waitFor(() => !document.querySelector('[data-option-id="sound-yes"]').disabled, 'recorded sound stimulus');
      expect(frame.contentWindow.__testSpeech.calls.at(-1)).toBe('بَ');
      await waitFor(() => !document.getElementById('activity-audio').disabled, 'completed sound playback');
      frame.contentWindow.__testSpeech.fail = true;
      document.getElementById('activity-audio').click();
      await waitFor(() => !document.getElementById('notice').hidden
        && !document.getElementById('activity-audio').disabled, 'failed replay notice');
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(false);
      expect(document.getElementById('activity-audio-status').textContent.includes('يمكنك الإجابة')).toBe(true);

      frame.remove();
      await setServerOffline(true);
      frame = await openApp();
      document = frame.contentDocument;
      await waitForProfileList(document, count + 1);
      document.querySelectorAll('#profiles-list button')[count].click();
      await waitFor(() => document.querySelector('[data-activity-id="sound-activity"]'), 'offline sound activity');
      document.querySelector('[data-activity-id="sound-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'offline sound item');
      expect(document.querySelector('[data-option-id="sound-yes"]').disabled).toBe(false);
      document.getElementById('activity-audio').click();
      await waitFor(() => frame.contentWindow.__testSpeech.calls.length === 1
        && !document.getElementById('activity-audio').disabled, 'offline sound replay');
      document.querySelector('[data-option-id="sound-yes"]').click();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered', 'sound answer');
      let releaseCorrection;
      let acquired;
      const ready = new Promise(resolve => { acquired = resolve; });
      const released = new Promise(resolve => { releaseCorrection = resolve; });
      const held = navigator.locks.request('arabic-reading-v2:write', async () => {
        acquired();
        await released;
      });
      await ready;
      try {
        document.querySelector('[data-option-id="sound-no"]').click();
        document.getElementById('activity-next').click();
        await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed', 'sound completion');
      } finally {
        releaseCorrection();
      }
      await held;
      await navigator.locks.request('arabic-reading-v2:write', () => {});
      expect(document.getElementById('activity-feedback').dataset.status).toBe('completed');
      document.getElementById('activity-leave').click();

      await waitFor(() => document.querySelector('[data-activity-id="listening-activity"]'), 'offline listening activity');
      document.querySelector('[data-activity-id="listening-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'listening question');
      expect(document.getElementById('activity-prompt').textContent).toBe('');
      expect(document.getElementById('activity-reader').textContent).toBe('؟');
      expect(document.querySelector('[data-option-id="listening-yes"]').disabled).toBe(true);
      document.getElementById('activity-audio').click();
      await waitFor(() => !document.querySelector('[data-option-id="listening-yes"]').disabled,
        'offline listening stimulus');
      expect(frame.contentWindow.__testSpeech.calls.at(-1)).toBe('بَ');
      document.querySelector('[data-option-id="listening-yes"]').click();
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered', 'listening answer');

      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('arabic-reading-v2');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const records = await Promise.all(['attempts', 'sessions'].map(store => new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      })));
      db.close();
      const [attempts, sessions] = records;
      const sound = attempts.find(attempt => attempt.skill.id === 'sound-skill');
      const listening = attempts.find(attempt => attempt.skill.id === 'listening-skill');
      expect(attempts.filter(attempt => attempt.skill.id === 'sound-skill')).toHaveLength(1);
      expect(attempts.filter(attempt => attempt.skill.id === 'listening-skill')).toHaveLength(1);
      expect(sound.requiredStimulus).toEqual({ type: 'audio', presentations: 2 });
      expect(sound.independence).toBe('independent');
      expect(sound.helpBeforeFirst.answerAudioReplays).toBe(0);
      expect(sessions.find(session => session.id === sound.sessionId).followUps[0].response.value).toBe('sound-no');
      expect(listening.requiredStimulus).toEqual({ type: 'audio', presentations: 1 });
      expect(listening.independence).toBe('independent');
    } finally {
      frame.remove();
      await setServerOffline(false);
    }
  });

  it('preserves older skill evidence without showing it as the current revision', async () => {
    const frame = await openApp();
    try {
      const document = frame.contentDocument;
      const buttons = document.querySelectorAll('#profiles-list button');
      const button = buttons[buttons.length - 1];
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('arabic-reading-v2');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const profiles = await new Promise((resolve, reject) => {
        const request = db.transaction('profiles').objectStore('profiles').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const profile = profiles.find(record => record.displayName === button.textContent);
      expect(Boolean(profile)).toBe(true);
      const transaction = db.transaction(['skills', 'skillStates'], 'readwrite');
      const request = transaction.objectStore('skills').get(['adult-accuracy-skill', 1]);
      request.onsuccess = () => {
        transaction.objectStore('skills').put({ ...request.result, version: 2 });
        transaction.objectStore('skillStates').put({
          profileId: profile.id, skillId: 'adult-accuracy-skill', skillVersion: 2,
          state: 'practicing', confidence: 'low', independentAttemptIds: [], sessionIds: [],
          reasonCodes: ['practice-only'], engineVersion: '1', computedAt: new Date().toISOString()
        });
      };
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
      db.close();
      button.click();
      await waitFor(() => document.getElementById('content-status').textContent.includes('إصدار مختلف'), 'revision warning');
      expect(document.querySelector('[data-activity-id="adult-accuracy-activity"]')).toBe(null);
      expect(Boolean(document.querySelector('[data-activity-id="adult-activity"]'))).toBe(true);
      document.querySelector('[data-page="dashboard"]').click();
      await waitFor(() => document.getElementById('dashboard-summary').textContent.includes('إصدار مختلف'), 'retained evidence warning');
      expect(document.querySelector('#dashboard-summary > ul').textContent.includes('إصدار مختلف')).toBe(true);
      expect(document.getElementById('notice').hidden).toBe(true);
    } finally {
      frame.remove();
    }
  });

  it('reflows learner and settings screens at maximum text size on a narrow viewport', async () => {
    const frame = await openApp();
    frame.style.width = '320px';
    frame.style.height = '720px';
    try {
      const document = frame.contentDocument;
      const noHorizontalOverflow = name => {
        const root = document.documentElement;
        const right = frame.contentWindow.innerWidth;
        const left = right - root.clientWidth;
        const overflowing = [...document.body.querySelectorAll('*')].filter(element => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && (rect.left < left - 1 || rect.right > right + 1
            || element.scrollWidth > element.clientWidth + 1);
        }).map(element => ({
          tag: element.tagName, id: element.id, className: element.className,
          left: Math.round(element.getBoundingClientRect().left),
          right: Math.round(element.getBoundingClientRect().right),
          scrollWidth: element.scrollWidth, clientWidth: element.clientWidth
        }));
        expect(root.scrollWidth, `${name} width, viewport ${left}-${right}: ${JSON.stringify(overflowing)}`).toBe(root.clientWidth);
      };
      noHorizontalOverflow('profiles');
      const profiles = document.querySelectorAll('#profiles-list button');
      profiles[profiles.length - 1].click();
      await waitFor(() => document.querySelector('[data-activity-id="model-activity"]'), 'available practice');
      const standardFontSize = Number.parseFloat(frame.contentWindow.getComputedStyle(document.documentElement).fontSize);
      document.querySelector('[data-page="settings"]').click();
      const settings = document.getElementById('settings-form');
      settings.elements.textScale.value = '2';
      settings.elements.highContrast.checked = true;
      settings.elements.reducedMotion.checked = true;
      settings.requestSubmit();
      await waitFor(() => document.getElementById('settings-message').textContent.length > 0, 'large text settings');
      expect(Number.parseFloat(frame.contentWindow.getComputedStyle(document.documentElement).fontSize))
        .toBe(standardFontSize * 2);
      expect(document.documentElement.dataset.contrast).toBe('high');
      expect(document.documentElement.dataset.motion).toBe('reduced');
      noHorizontalOverflow('settings');

      document.querySelector('[data-page="home"]').click();
      await waitFor(() => document.querySelector('[data-activity-id="model-activity"]'), 'available large text practice');
      noHorizontalOverflow('home');
      document.querySelector('.profile-editor summary').click();
      expect(document.querySelector('.profile-editor').open).toBe(true);
      noHorizontalOverflow('expanded profile rename');
      document.querySelector('[data-activity-id="model-activity"]').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'large text activity');
      noHorizontalOverflow('activity');
      document.getElementById('activity-leave').click();
      await waitFor(() => document.querySelector('[data-activity-id="adult-activity"]'), 'large text observation');
      document.querySelector('[data-activity-id="adult-activity"]').click();
      await waitFor(() => document.getElementById('activity-observation'), 'adult observation control');
      document.getElementById('activity-observation').click();
      noHorizontalOverflow('observation form');
      document.querySelector('[data-page="dashboard"]').click();
      const familySummary = document.getElementById('dashboard-summary');
      await waitFor(() => familySummary.querySelector('details') || familySummary.querySelector(':scope > ul')
        || familySummary.textContent.includes('لا توجد مهارات منشورة'), 'large text dashboard');
      noHorizontalOverflow('dashboard');
      const remainingSkills = familySummary.querySelector('details');
      if (remainingSkills) {
        remainingSkills.open = true;
        noHorizontalOverflow('expanded dashboard skills');
      }
      document.querySelector('[data-page="settings"]').click();
      document.getElementById('delete-profile').click();
      expect(document.getElementById('delete-dialog').open).toBe(true);
      noHorizontalOverflow('confirmation dialog');
      document.getElementById('delete-dialog').querySelector('[value="cancel"]').click();
    } finally {
      frame.remove();
    }
  });
  it('creates and renames a child profile without displaying its internal ID', async () => {
    let frame = await openApp();
    try {
      let document = frame.contentDocument;
      const count = document.querySelectorAll('#profiles-list button').length;
      document.getElementById('new-profile-name').value = '  ليلى  ';
      document.getElementById('create-profile-form').requestSubmit();
      await waitForProfileList(document, count + 1);
      let name = [...document.querySelectorAll('#profiles-list button')].find(button => button.textContent === 'ليلى');
      expect(Boolean(name)).toBe(true);
      expect(document.getElementById('new-profile-name').value).toBe('');
      name.click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'named child selected');
      expect(document.getElementById('selected-profile').textContent).toBe('ليلى');
      document.querySelector('.profile-editor summary').click();
      expect(document.querySelector('.profile-editor').open).toBe(true);
      document.getElementById('profile-display-name').value = '  مريم  ';
      document.getElementById('rename-profile-form').requestSubmit();
      await waitFor(() => document.getElementById('selected-profile').textContent === 'مريم', 'child renamed');
      expect(document.getElementById('profile-name-status').textContent.length > 0).toBe(true);
      document.getElementById('switch-profile').click();
      await waitFor(() => !document.getElementById('profiles-page').hidden, 'renamed profile list');
      name = [...document.querySelectorAll('#profiles-list button')].find(button => button.textContent === 'مريم');
      expect(Boolean(name)).toBe(true);
      frame.remove();

      frame = await openApp();
      document = frame.contentDocument;
      name = [...document.querySelectorAll('#profiles-list button')].find(button => button.textContent === 'مريم');
      expect(Boolean(name)).toBe(true);
      name.click();
      await waitFor(() => document.getElementById('selected-profile').textContent === 'مريم', 'saved child name');
      document.getElementById('profile-display-name').value = '';
      document.getElementById('rename-profile-form').requestSubmit();
      await waitFor(() => document.getElementById('profile-name-status').textContent.length > 0, 'default name restored');
      expect(/^Child \d+$/u.test(document.getElementById('selected-profile').textContent)).toBe(true);
      expect(document.getElementById('notice').hidden).toBe(true);
    } finally {
      frame.remove();
    }
  });

  it('keeps legacy default names stable when another profile is deleted', async () => {
    let frame = await openApp();
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('arabic-reading-v2');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const readProfile = id => new Promise((resolve, reject) => {
      const request = database.transaction('profiles').objectStore('profiles').get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const example = await new Promise((resolve, reject) => {
        const request = database.transaction('profiles').objectStore('profiles').getAll();
        request.onsuccess = () => resolve(request.result[0]);
        request.onerror = () => reject(request.error);
      });
      expect(Boolean(example)).toBe(true);
      const legacy = ['legacy-ui-a', 'legacy-ui-b'].map((id, index) => {
        const profile = { ...structuredClone(example), id, createdAt: `2020-01-0${index + 1}T00:00:00.000Z`,
          updatedAt: `2020-01-0${index + 1}T00:00:00.000Z` };
        delete profile.displayName;
        return profile;
      });
      const transaction = database.transaction('profiles', 'readwrite');
      for (const profile of legacy) transaction.objectStore('profiles').add(profile);
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
      frame.remove();
      frame = await openApp();
      const document = frame.contentDocument;
      const first = await readProfile(legacy[0].id);
      const second = await readProfile(legacy[1].id);
      expect(/^Child \d+$/u.test(first.displayName)).toBe(true);
      expect(/^Child \d+$/u.test(second.displayName)).toBe(true);
      expect(first.displayName === second.displayName).toBe(false);
      expect(first.updatedAt).toBe(legacy[0].updatedAt);
      expect(second.updatedAt).toBe(legacy[1].updatedAt);

      const firstButton = [...document.querySelectorAll('#profiles-list button')]
        .find(button => button.textContent === first.displayName);
      expect(Boolean(firstButton)).toBe(true);
      firstButton.click();
      await waitFor(() => !document.getElementById('workspace').hidden, 'legacy profile selection');
      document.querySelector('[data-page="settings"]').click();
      document.getElementById('delete-profile').click();
      document.getElementById('delete-dialog').querySelector('[value="confirm"]').click();
      await waitFor(() => !document.getElementById('profiles-page').hidden, 'legacy profile deletion');
      expect((await readProfile(legacy[1].id)).displayName).toBe(second.displayName);
      expect([...document.querySelectorAll('#profiles-list button')]
        .some(button => button.textContent === second.displayName)).toBe(true);
    } finally {
      database.close();
      frame.remove();
    }
  });

  it('uses the saved name when another tab renamed a profile after the list was shown', async () => {
    const first = await openApp();
    let second;
    try {
      const firstDocument = first.contentDocument;
      const count = firstDocument.querySelectorAll('#profiles-list button').length;
      firstDocument.getElementById('new-profile-name').value = 'Before rename';
      firstDocument.getElementById('create-profile-form').requestSubmit();
      await waitForProfileList(firstDocument, count + 1);
      const staleButton = [...firstDocument.querySelectorAll('#profiles-list button')]
        .find(button => button.textContent === 'Before rename');
      expect(Boolean(staleButton)).toBe(true);

      second = await openApp();
      const secondDocument = second.contentDocument;
      const profileButton = [...secondDocument.querySelectorAll('#profiles-list button')]
        .find(button => button.textContent === 'Before rename');
      expect(Boolean(profileButton)).toBe(true);
      profileButton.click();
      await waitFor(() => !secondDocument.getElementById('workspace').hidden, 'second tab profile');
      secondDocument.getElementById('profile-display-name').value = 'After rename';
      secondDocument.getElementById('rename-profile-form').requestSubmit();
      await waitFor(() => secondDocument.getElementById('selected-profile').textContent === 'After rename',
        'name changed in second tab');

      staleButton.click();
      await waitFor(() => !firstDocument.getElementById('workspace').hidden, 'first tab profile');
      expect(firstDocument.getElementById('selected-profile').textContent).toBe('After rename');
      expect(firstDocument.getElementById('profile-display-name').value).toBe('After rename');
    } finally {
      if (second) second.remove();
      first.remove();
    }
  });

  it('runs real corpus practice in an isolated preview and resumes it offline', async () => {
    const [setFile, letters, syllables, stories] = await Promise.all([
      fetch(new URL('../content/assessments/sets.json', location.href)).then(response => response.json()),
      fetch(new URL('../content/letters/letters.json', location.href)).then(response => response.json()),
      fetch(new URL('../content/syllables/cvc.json', location.href)).then(response => response.json()),
      fetch(new URL('../content/stories/stories.json', location.href)).then(response => response.json())
    ]);
    const pool = setFile.records.find(record => record.skillId === 'ar.recognize.ba');
    const firstItem = letters.records.find(record => record.id === pool.teachingSet[0].content.id);
    const freePool = setFile.records.find(record => record.skillId === 'ar.blend.cvc');
    const firstFreeItem = syllables.records.find(record => record.id === freePool.practiceSet[0].content.id);
    const storyPool = setFile.records.find(record => record.skillId === 'ar.fluency.familiar-passage');
    const firstStory = stories.records.find(record => record.id === storyPool.teachingSet[0].content.id);
    const previewUrl = new URL(appUrl);
    previewUrl.searchParams.set('preview', 'corpus');
    const productionNames = (await indexedDB.databases()).map(database => database.name);
    let frame;
    try {
      frame = await openApp(previewUrl, 90000);
      let document = frame.contentDocument;
      expect(document.getElementById('preview-banner').hidden).toBe(false);
      expect(document.getElementById('restore-file').disabled).toBe(true);
      expect(document.getElementById('export-profile').disabled).toBe(true);
      expect(document.querySelectorAll('#profiles-list button')).toHaveLength(0);
      document.getElementById('create-profile').click();
      await waitForProfileList(document, 1);
      expect(document.querySelector('#profiles-list button').textContent).toBe('Child 1');
      document.querySelector('#profiles-list button').click();
      const modelSelector = '[data-activity-id="ar.activity.recognize.ba.model"]';
      await waitFor(() => document.querySelector(modelSelector), 'corpus model activity', 30000);
      expect(document.getElementById('home-choices').hidden).toBe(false);
      expect(document.getElementById('activity-chooser').hidden).toBe(true);
      expect(document.getElementById('choose-play').tagName).toBe('A');
      expect(document.getElementById('choose-play').getAttribute('href')).toBe('./quick-preview.html');
      expect(document.getElementById('choose-free').tagName).toBe('BUTTON');
      expect(document.getElementById('choose-free').getAttribute('aria-controls')).toBe('activity-chooser');
      expect(document.getElementById('choose-free').getAttribute('aria-expanded')).toBe('false');
      expect(document.querySelector('#preview-banner details').open).toBe(false);
      expect(document.querySelector('.profile-editor').open).toBe(false);
      document.querySelector('[data-page="dashboard"]').click();
      const familySummary = document.getElementById('dashboard-summary');
      await waitFor(() => familySummary.textContent.includes('لا توجد مراجعات'), 'family summary', 30000);
      const unstarted = familySummary.querySelector('details');
      expect(Boolean(unstarted)).toBe(true);
      expect(unstarted.open).toBe(false);
      expect(unstarted.querySelectorAll('li').length).toBe(109);
      expect(familySummary.querySelector(':scope > ul')).toBe(null);
      expect(familySummary.textContent.includes('لم تبدأ أي مهارة في الحزمة الحالية')).toBe(true);
      unstarted.querySelector('summary').click();
      expect(unstarted.open).toBe(true);
      unstarted.querySelector('summary').click();
      document.querySelector('.profile-editor summary').click();
      document.getElementById('profile-display-name').value = 'ليلى';
      document.getElementById('rename-profile-form').requestSubmit();
      await waitFor(() => document.getElementById('selected-profile').textContent === 'ليلى', 'family profile rename');
      document.querySelector('.profile-editor summary').click();
      document.querySelector('[data-page="home"]').click();
      await waitFor(() => !document.getElementById('home-choices').hidden, 'home after family summary', 30000);
      frame.style.width = '320px';
      frame.style.height = '720px';
      document.documentElement.style.fontSize = '200%';
      expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
      document.getElementById('choose-letters').click();
      await waitFor(() => !document.getElementById('activity-chooser').hidden
        && !document.getElementById('choose-letters').disabled, 'letter choices', 30000);
      expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
      document.documentElement.style.fontSize = '';
      expect(document.getElementById('preview-skill').options.length).toBe(109);
      expect(document.getElementById('preview-skill').value).toBe('ar.recognize.ba');
      expect(document.getElementById('preview-skill').selectedOptions[0].textContent.includes('Recognize')).toBe(false);
      expect(document.getElementById('free-practice').checked, 'Letters open in free exploration by default').toBe(true);
      expect(document.querySelector('#activity-list button').dataset.activityId).toBe('ar.activity.recognize.ba.model');
      expect(document.querySelector('#activity-list button bdi').dir).toBe('auto');
      const letterCheck = document.querySelector('[data-activity-id="ar.activity.recognize.ba.assessment"]');
      expect(letterCheck.disabled).toBe(true);
      expect(letterCheck.closest('li').textContent.includes('أدلة مستقلة')).toBe(true);
      document.querySelector('.profile-editor summary').click();
      expect(document.querySelector('.profile-editor').open).toBe(true);
      document.getElementById('profile-display-name').value = 'أحمد';
      document.getElementById('rename-profile-form').requestSubmit();
      await waitFor(() => document.getElementById('selected-profile').textContent === 'أحمد', 'preview child renamed');
      document.querySelector(modelSelector).click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'first corpus item');
      expect(document.getElementById('activity-title').dir).toBe('auto');
      expect(document.getElementById('activity-reader').textContent).toBe(firstItem.displayText);
      const names = (await indexedDB.databases()).map(database => database.name);
      const previewName = names.find(name => name?.startsWith('arabic-reading-v2-corpus-preview-'));
      expect(Boolean(previewName)).toBe(true);
      expect(productionNames.includes('arabic-reading-v2')).toBe(true);
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open(previewName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const sessions = await new Promise((resolve, reject) => {
        const request = database.transaction('sessions').objectStore('sessions').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      database.close();
      expect(sessions[0].selection.items.map(item => item.content.id))
        .toEqual(pool.teachingSet.map(item => item.content.id));

      document.getElementById('activity-next').click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '2', 'second corpus item');
      document.querySelector('[data-page="dashboard"]').click();
      await waitFor(() => document.querySelector('#dashboard-summary > ul')?.textContent.includes('بدأ نشاط'),
        'in-progress family skill', 30000);
      expect(document.querySelector('#dashboard-summary > details li').textContent.includes('لم تُقدَّم بعد')).toBe(true);
      frame.remove();
      await setServerOffline(true);
      frame = await openApp(previewUrl, 90000);
      document = frame.contentDocument;
      expect(document.getElementById('preview-cache-status').textContent.includes('دون اتصال')).toBe(true);
      await waitForProfileList(document, 1);
      expect(document.querySelector('#profiles-list button').textContent).toBe('أحمد');
      document.querySelector('#profiles-list button').click();
      await waitFor(() => document.querySelector(modelSelector), 'offline corpus model', 30000);
      document.getElementById('choose-letters').click();
      await waitFor(() => !document.getElementById('activity-chooser').hidden
        && !document.getElementById('choose-letters').disabled, 'offline letter choices', 30000);
      document.querySelector(modelSelector).click();
      await waitFor(() => document.getElementById('activity-progress').dataset.index === '2', 'resumed corpus item');
      for (let index = 2; index <= pool.teachingSet.length; index++) {
        document.getElementById('activity-next').click();
        if (index < pool.teachingSet.length) {
          await waitFor(() => document.getElementById('activity-progress').dataset.index === String(index + 1),
            'next offline corpus item');
        }
      }
      await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed',
        'completed offline corpus model');
      expect(document.getElementById('notice').hidden).toBe(true);

      document.getElementById('activity-leave').click();
      await waitFor(() => !document.getElementById('activity-chooser').hidden
        && document.querySelector(modelSelector), 'return to letter choices', 30000);
      document.getElementById('chooser-back').click();
      await waitFor(() => !document.getElementById('home-choices').hidden
        && !document.getElementById('chooser-back').disabled, 'return to choices', 30000);
      document.querySelector('[data-page="dashboard"]').click();
      const offlineFamily = document.getElementById('dashboard-summary');
      await waitFor(() => offlineFamily.querySelector(':scope > ul')?.textContent.includes('التعرّف على الحرف ب'),
        'started family skill', 30000);
      expect(offlineFamily.querySelector(':scope > ul').textContent.includes('مقدمة')).toBe(true);
      expect(offlineFamily.querySelector('details').open).toBe(false);
      expect(offlineFamily.querySelector('details').querySelectorAll('li').length).toBe(108);
      document.querySelector('[data-page="home"]').click();
      await waitFor(() => !document.getElementById('home-choices').hidden, 'home after offline family summary', 30000);
      document.getElementById('choose-review').click();
      await waitFor(() => !document.getElementById('review-panel').hidden
        && !document.getElementById('choose-review').disabled, 'review choices', 30000);
      expect(document.getElementById('review-status').textContent.includes('لا توجد مراجعة')).toBe(true);
      expect(document.getElementById('due-review-list').children).toHaveLength(0);
      document.getElementById('repeat-free').click();
      await waitFor(() => !document.getElementById('activity-chooser').hidden
        && !document.getElementById('repeat-free').disabled, 'free practice from review', 30000);
      expect(document.getElementById('free-practice').checked).toBe(true);

      const category = document.getElementById('preview-category');
      category.value = 'syllables';
      category.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      const skill = document.getElementById('preview-skill');
      skill.value = 'ar.blend.cvc';
      skill.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      const guidedSelector = '[data-activity-id="ar.activity.blend.cvc.guided"]';
      const checkSelector = '[data-activity-id="ar.activity.blend.cvc.assessment"]';
      await waitFor(() => document.querySelector(guidedSelector) && !document.querySelector(guidedSelector).disabled,
        'free advanced practice', 30000);
      expect(document.querySelector(checkSelector).disabled).toBe(true);
      expect(document.querySelector(checkSelector).closest('li').textContent.includes('أدلة مستقلة')).toBe(true);
      const freeChoice = document.getElementById('free-practice');
      freeChoice.checked = false;
      freeChoice.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      await waitFor(() => document.querySelector(guidedSelector)?.disabled, 'standard prerequisites', 30000);
      expect(document.querySelector(guidedSelector).closest('li').textContent.includes('الاستكشاف الحر')).toBe(true);
      freeChoice.checked = true;
      freeChoice.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
      await waitFor(() => document.querySelector(guidedSelector) && !document.querySelector(guidedSelector).disabled,
        'free practice enabled', 30000);

      const freeDatabase = await new Promise((resolve, reject) => {
        const request = indexedDB.open(previewName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const schedulesBefore = await databaseRecords(freeDatabase, 'reviewSchedules');
        const reviewsBefore = await databaseRecords(freeDatabase, 'reviewEvents');
        document.querySelector(guidedSelector).click();
        await waitFor(() => document.getElementById('activity-progress').dataset.index === '1'
          && document.getElementById('activity-acknowledge'), 'free real corpus item', 30000);
        expect(document.getElementById('activity-reader').textContent).toBe(firstFreeItem.displayText);
        expect(document.getElementById('activity-mode-description').textContent.includes('لا يُحتسب')).toBe(true);
        const freeSession = (await databaseRecords(freeDatabase, 'sessions'))
          .find(session => session.skillId === 'ar.blend.cvc' && session.mode === 'guided');
        expect(freeSession.bypassPrerequisites).toBe(true);
        expect(freeSession.selection.items.map(item => item.content.id))
          .toEqual(freePool.practiceSet.map(item => item.content.id));
        document.getElementById('activity-acknowledge').click();
        await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'answered',
          'unscored free response', 30000);
        const attempt = (await databaseRecords(freeDatabase, 'attempts'))
          .find(record => record.sessionId === freeSession.id);
        expect(attempt.firstResponse.outcome).toBe('unscored');
        expect(attempt.independence).toBe('not-applicable');
        const state = (await databaseRecords(freeDatabase, 'skillStates'))
          .find(record => record.skillId === 'ar.blend.cvc');
        expect(state.independentAttemptIds).toHaveLength(0);
        expect(await databaseRecords(freeDatabase, 'reviewSchedules')).toEqual(schedulesBefore);
        expect(await databaseRecords(freeDatabase, 'reviewEvents')).toEqual(reviewsBefore);

        document.getElementById('activity-leave').click();
        await waitFor(() => !document.getElementById('activity-chooser').hidden
          && document.querySelector(guidedSelector), 'return from free practice', 30000);
        category.value = 'print';
        category.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
        skill.value = 'ar.print.line-direction';
        skill.dispatchEvent(new frame.contentWindow.Event('change', { bubbles: true }));
        const printCheck = '[data-activity-id="ar.activity.print.line-direction.assessment"]';
        await waitFor(() => document.querySelector(printCheck) && !document.querySelector(printCheck).disabled,
          'eligible independent check', 30000);
        expect(freeChoice.checked).toBe(true);
        document.getElementById('checks-disclosure').open = true;
        document.querySelector(printCheck).click();
        await waitFor(() => document.getElementById('activity-progress').dataset.index === '1',
          'independent check from free chooser', 30000);
        const checkSession = (await databaseRecords(freeDatabase, 'sessions'))
          .find(session => session.skillId === 'ar.print.line-direction' && session.mode === 'assessment');
        expect(checkSession.bypassPrerequisites).toBe(undefined);

        document.getElementById('activity-leave').click();
        await waitFor(() => !document.getElementById('activity-chooser').hidden, 'return from check', 30000);
        document.getElementById('chooser-back').click();
        await waitFor(() => !document.getElementById('home-choices').hidden, 'home for reading', 30000);
        document.getElementById('choose-reading').click();
        const storySelector = '[data-activity-id="ar.activity.fluency.familiar-passage.model"]';
        await waitFor(() => document.getElementById('preview-skill').value === 'ar.fluency.familiar-passage'
          && document.querySelector(storySelector) && !document.querySelector(storySelector).disabled,
        'free story choice', 30000);
        expect(freeChoice.checked).toBe(true);
        document.querySelector(storySelector).click();
        await waitFor(() => document.getElementById('activity-progress').dataset.index === '1', 'offline story', 30000);
        expect(document.getElementById('activity-reader').textContent).toBe(firstStory.displayText);
        const storySession = (await databaseRecords(freeDatabase, 'sessions'))
          .find(session => session.skillId === 'ar.fluency.familiar-passage' && session.mode === 'model');
        expect(storySession.bypassPrerequisites).toBe(true);
        expect(await databaseRecords(freeDatabase, 'reviewSchedules')).toEqual(schedulesBefore);
        expect(await databaseRecords(freeDatabase, 'reviewEvents')).toEqual(reviewsBefore);

        const familySkillId = 'ar.recognize.ta';
        const incompatibleSkillId = 'ar.recognize.jim';
        const familyPool = setFile.records.find(record => record.skillId === familySkillId);
        const firstFamilyItem = letters.records.find(record => record.id === familyPool.teachingSet[0].content.id);
        const familySessionsBefore = await databaseRecords(freeDatabase, 'sessions');
        const familyAttemptsBefore = await databaseRecords(freeDatabase, 'attempts');
        const familyStatesBefore = await databaseRecords(freeDatabase, 'skillStates');
        for (const id of [familySkillId, incompatibleSkillId]) {
          expect(familySessionsBefore.some(session => session.skillId === id), `${id} has not started`).toBe(false);
          expect(familyAttemptsBefore.some(attempt => attempt.skill.id === id), `${id} has no attempts`).toBe(false);
          expect(familyStatesBefore.some(state => state.skillId === id), `${id} has no state`).toBe(false);
        }

        const familyDashboard = document.getElementById('dashboard-summary');
        const incompatibleName = [...skill.options].find(option => option.value === incompatibleSkillId).textContent;
        const futureEvent = {
          id: `family-future-${crypto.randomUUID()}`, profileId: storySession.profileId,
          skillId: incompatibleSkillId, ruleVersion: 'future-rule', futurePayload: 'preserve-opaque-evidence'
        };
        await mutateDatabase(freeDatabase, 'reviewEvents', store => store.add(futureEvent));
        try {
          document.querySelector('[data-page="dashboard"]').click();
          const incompatibleItem = () => [...familyDashboard.querySelectorAll(':scope > ul > li')]
            .find(item => item.textContent.startsWith(`${incompatibleName}:`)
              && item.textContent.includes('إصدار مختلف'));
          await waitFor(incompatibleItem, 'incompatible family skill', 30000);
          expect(incompatibleItem().querySelector('button, a[href], [role="button"], [role="link"]')).toBe(null);
          expect(familyDashboard.querySelector(`[data-family-skill-id="${incompatibleSkillId}"]`)).toBe(null);
          expect((await databaseRecords(freeDatabase, 'reviewEvents')).find(event => event.id === futureEvent.id))
            .toEqual(futureEvent);
        } finally {
          await mutateDatabase(freeDatabase, 'reviewEvents', store => store.delete(futureEvent.id));
        }
        expect(await databaseRecords(freeDatabase, 'reviewEvents')).toEqual(reviewsBefore);

        document.querySelector('[data-page="dashboard"]').click();
        const familySelector = `[data-family-skill-id="${familySkillId}"]`;
        await waitFor(() => familyDashboard.querySelector(`details ${familySelector}`)
          && familyDashboard.querySelector(`details [data-family-skill-id="${incompatibleSkillId}"]`),
        'unstarted family skills after removing incompatible evidence', 30000);
        const familySkill = familyDashboard.querySelector(`details ${familySelector}`);
        const familySkillName = familySkill.textContent;
        expect(familySkill.disabled).toBe(false);
        expect(familySkill.closest('li').textContent.includes('لم تُقدَّم بعد')).toBe(true);
        const familyDetails = familySkill.closest('details');
        expect(familyDetails.open).toBe(false);
        familyDetails.querySelector('summary').click();
        expect(familyDetails.open).toBe(true);
        familySkill.click();

        const familyModelSelector = '[data-activity-id="ar.activity.recognize.ta.model"]';
        const familyCheckSelector = '[data-activity-id="ar.activity.recognize.ta.assessment"]';
        await waitFor(() => !document.getElementById('home-page').hidden
          && !document.getElementById('activity-chooser').hidden && skill.value === familySkillId
          && document.querySelector(familyModelSelector), 'family skill activity chooser', 30000);
        expect(document.getElementById('home-choices').hidden).toBe(true);
        expect(category.value).toBe('letters');
        expect(skill.value).toBe(familySkillId);
        expect(freeChoice.checked, 'Family skill navigation resets to free exploration').toBe(true);
        const practiceIds = ['ar.activity.recognize.ta.guided', 'ar.activity.recognize.ta.model'];
        const checkIds = ['ar.activity.recognize.ta.assessment', 'ar.activity.recognize.ta.review'];
        const activityIds = container => [...document.querySelectorAll(`${container} [data-activity-id]`)]
          .map(button => button.dataset.activityId).sort();
        expect(activityIds('#activity-list')).toEqual(practiceIds);
        expect(activityIds('#checks-list')).toEqual(checkIds);
        expect([...document.querySelectorAll('#recommendations [data-recommendation-activity-id]')]
          .every(button => [...practiceIds, ...checkIds].includes(button.dataset.recommendationActivityId))).toBe(true);
        const blockedCheck = document.querySelector(familyCheckSelector);
        expect(blockedCheck.disabled).toBe(true);
        expect(blockedCheck.closest('li').textContent.includes('أدلة مستقلة')).toBe(true);
        document.getElementById('checks-disclosure').open = true;
        blockedCheck.click();
        expect(document.getElementById('home-page').hidden).toBe(false);
        expect(document.getElementById('activity-page').hidden).toBe(true);
        expect(await databaseRecords(freeDatabase, 'sessions')).toEqual(familySessionsBefore);
        expect(await databaseRecords(freeDatabase, 'attempts')).toEqual(familyAttemptsBefore);

        const familyModel = document.querySelector(familyModelSelector);
        expect(familyModel.disabled).toBe(false);
        familyModel.click();
        await waitFor(() => document.getElementById('activity-progress').dataset.index === '1',
          'first family model item', 30000);
        expect(document.getElementById('activity-reader').textContent).toBe(firstFamilyItem.displayText);
        expect(document.getElementById('activity-mode-description').textContent.includes('لا يُحتسب')).toBe(true);
        const familySessions = (await databaseRecords(freeDatabase, 'sessions'))
          .filter(session => session.skillId === familySkillId);
        expect(familySessions).toHaveLength(1);
        const familySession = familySessions[0];
        expect(familySession.mode).toBe('model');
        expect(familySession.activity.id).toBe('ar.activity.recognize.ta.model');
        expect(familySession.bypassPrerequisites).toBe(true);
        expect(familySession.selection.items.map(item => item.content))
          .toEqual(familyPool.teachingSet.map(item => item.content));
        for (let index = 1; index <= familyPool.teachingSet.length; index++) {
          await waitFor(() => document.getElementById('activity-progress').dataset.index === String(index)
            && !document.getElementById('activity-next').disabled, 'family model item', 30000);
          document.getElementById('activity-next').click();
        }
        await waitFor(() => document.getElementById('activity-feedback').dataset.status === 'completed',
          'completed family model', 30000);
        const completedFamilySession = (await databaseRecords(freeDatabase, 'sessions'))
          .find(session => session.id === familySession.id);
        expect(completedFamilySession.modelEvents.map(event => event.item))
          .toEqual(familyPool.teachingSet.map(item => item.content));
        expect(Boolean(completedFamilySession.completedAt)).toBe(true);
        const familyStatesAfter = await databaseRecords(freeDatabase, 'skillStates');
        const familyState = familyStatesAfter.find(state => state.skillId === familySkillId);
        expect(familyState.state).toBe('introduced');
        expect(familyState.independentAttemptIds).toEqual([]);
        expect(familyState.demonstratedAt).toBe(undefined);
        expect(familyStatesAfter.filter(state => state.skillId !== familySkillId)).toEqual(familyStatesBefore);
        expect(await databaseRecords(freeDatabase, 'attempts')).toEqual(familyAttemptsBefore);
        expect(await databaseRecords(freeDatabase, 'reviewSchedules')).toEqual(schedulesBefore);
        expect(await databaseRecords(freeDatabase, 'reviewEvents')).toEqual(reviewsBefore);

        document.querySelector('[data-page="dashboard"]').click();
        await waitFor(() => [...familyDashboard.querySelectorAll(':scope > ul > li')]
          .some(item => item.textContent.startsWith(`${familySkillName}:`) && item.textContent.includes('مقدمة')),
        'family skill marked as started', 30000);
        expect(familyDashboard.querySelector(`details ${familySelector}`)).toBe(null);
        const startedFamilySkill = familyDashboard.querySelector(`:scope > ul > li ${familySelector}`);
        expect(Boolean(startedFamilySkill), 'Started skill remains clickable in the family summary').toBe(true);
        expect(startedFamilySkill.disabled).toBe(false);
        startedFamilySkill.click();
        await waitFor(() => !document.getElementById('home-page').hidden
          && !document.getElementById('activity-chooser').hidden && skill.value === familySkillId
          && document.querySelector(familyModelSelector), 'continue started family skill', 30000);
        expect(category.value).toBe('letters');
        expect(activityIds('#activity-list')).toEqual(practiceIds);
        expect(activityIds('#checks-list')).toEqual(checkIds);
        expect(document.querySelector(familyCheckSelector).disabled).toBe(true);
        expect(await databaseRecords(freeDatabase, 'attempts')).toEqual(familyAttemptsBefore);
      } finally {
        freeDatabase.close();
      }
    } finally {
      frame?.remove();
      await setServerOffline(false);
    }
  });
});

run();
