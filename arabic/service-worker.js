import { verifyRelease } from './src/content/release.js';
import { sha256Bytes } from './src/core/json.js';
import { DEFAULT_DATABASE_NAME } from './src/storage/database.js';
import { checkReleaseCompatibility } from './src/storage/release.js';

const RELEASE_VERSION = '43';
const CACHE_PREFIX = `arabic-reading-v2-shell-${encodeURIComponent(new URL(self.registration.scope).pathname)}-`;
const CACHE_NAME = `${CACHE_PREFIX}${RELEASE_VERSION}`;
const ASSETS = [
  './', './index.html', './quick-preview.html', './corpus-dashboard.html', './picture-game.html', './styles.css',
  './manifest.webmanifest',
  './assets/icon-192.png', './assets/icon-512.png',
  './assets/brand-logo.png', './assets/brand-emblem.png', './content/release.json',
  './src/app.js', './src/core/clock.js', './src/core/contracts.js', './src/core/json.js', './src/core/result.js',
  './src/core/validation.js', './src/quick-preview.js', './src/content-dashboard.js',
  './src/language/registry.js', './src/language/arabic/arabic-pack.js',
  './src/language/arabic/graphemes.js', './src/language/arabic/matching.js',
  './src/language/arabic/normalization.js', './src/content/catalog.js', './src/content/corpus-preview.js', './src/content/release.js',
  './src/content/release-graph.js',
  './src/content/validate-content.js', './src/curriculum/registry.js', './src/family/insights.js',
  './src/media/pictograms.js', './src/media/print-illustration.js', './src/media/picture-words.js',
  './src/games/picture-game.js', './src/games/picture-game-page.js', './src/games/embed.js',
  './src/activity/runner.js', './src/assessment/assessment.js', './src/assessment/observation.js',
  './src/mastery/mastery.js', './src/review/review.js',
  './src/review/scheduling.js', './src/recommendation/recommendations.js', './src/reading/reader.js',
  './src/audio/pronunciation.js',
  './src/storage/backup.js', './src/storage/database.js', './src/storage/corpus-preview.js',
  './src/storage/release.js', './src/storage/repositories.js',
  './src/storage/transactions.js', './src/storage/validate-record.js',
  './src/storage/migrations/runner.js', './src/storage/migrations/v1.js'
];

function openExistingDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DEFAULT_DATABASE_NAME);
    let absent = false;
    let blocked = false;
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) {
        absent = true;
        request.transaction.abort();
      }
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Cannot check the existing V2 database'));
    };
    request.onerror = () => {
      if (absent && request.error?.name === 'AbortError') resolve(undefined);
      else if (!blocked) reject(request.error || new Error('Cannot open the V2 database'));
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

async function checkInstalledContent(release) {
  const database = await openExistingDatabase();
  if (!database) return;
  try {
    const result = await checkReleaseCompatibility({ database, release });
    if (!result.ok) throw new Error(`Content update is incompatible: ${result.error.message}`);
  } finally {
    database.close();
  }
}

async function cacheReleaseAssets(cache) {
  const scope = new URL(self.registration.scope);
  const response = await cache.match(new URL('./content/release.json', scope).href);
  if (!response) throw new Error('Content release is missing');
  const checked = await verifyRelease(await response.json());
  if (!checked.ok) throw new Error(`Content release is invalid: ${checked.error.message}`);
  if (checked.value.id === null) return;
  await checkInstalledContent(checked.value);
  const assets = [
    ...checked.value.pronunciationAssets.filter(asset => asset.source === 'human-recording'),
    ...checked.value.illustrations
  ];
  const files = new Map();
  for (const asset of assets) {
    const url = new URL(asset.uri, scope);
    if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname) || url.search || url.hash
      || (files.has(url.href) && files.get(url.href) !== asset.checksum)) {
      throw new Error('Invalid packaged asset URL or checksum');
    }
    files.set(url.href, asset.checksum);
  }
  await cache.addAll([...files.keys()].map(url => new Request(url, { cache: 'reload' })));
  for (const [url, expected] of files) {
    const cached = await cache.match(url);
    if (!cached || `sha256:${await sha256Bytes(await cached.arrayBuffer())}` !== expected) {
      throw new Error('Packaged asset checksum does not match');
    }
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const existed = await caches.has(CACHE_NAME);
    if (existed && self.registration.active) throw new Error('A new shell requires a new cache version');
    const cache = await caches.open(CACHE_NAME);
    try {
      await cache.addAll(ASSETS.map(asset => new Request(new URL(asset, self.registration.scope), { cache: 'reload' })));
      await cacheReleaseAssets(cache);
    } catch (error) {
      if (!existed) await caches.delete(CACHE_NAME);
      throw error;
    }
    // A verified shell must replace an older one immediately; a stale shell would keep
    // serving outdated modules to a page that already expects the current release.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (event.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(url.href, { ignoreSearch: true });
    if (cached) return cached;
    if (ASSETS.some(asset => new URL(asset, scope).pathname === url.pathname)) {
      return new Response('Offline package is incomplete.', { status: 503 });
    }
    return fetch(event.request);
  })());
});
