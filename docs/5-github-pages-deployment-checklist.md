# GitHub Pages Deployment Checklist — BrightNest

Target: GitHub Pages (static hosting, no backend). Site root = repository root.

Verified locally: `GET /` → 200, `GET /english/` → 200, `GET /arabic/` → 200 (via `arabic/scripts/serve.js`, repo root = site root).

## Paths & assets

- [x] **Relative paths only.** Home links `./arabic/`, `./english/`; Arabic app resolves `content/` via `import.meta.url`; no absolute `/...` URLs in `arabic/index.html` / `english/index.html`.
- [x] **GitHub Pages sub-directory safe.** `scripts/serve.js` serves the repo root as site root, which is the same layout Pages produces under `https://<user>.github.io/kids-learning-platform/`. The service worker `CACHE_PREFIX` embeds the scope pathname (`arabic-reading-v2-shell-<encodeURIComponent(scope)>::`), so cache names stay unique per scope — the `tests/pwa.test.js` prefix tests cover this.
- [x] **Static assets** `arabic/assets/icon-192.png`, `icon-512.png`, `maskable-512.png` exist and are referenced by `manifest.webmanifest` relatively.
- [ ] **Missing: root favicon.** No `favicon.svg`/`favicon.ico` at root and the home page declares none → benign 404 at `/favicon.svg` (browsers auto-probe the default). Add later (non-blocking).
- [x] **No build step required for the home/English pages.** Arabic `content/` ships prebuilt (`release.json` + JSON corpus); `npm --prefix arabic run check:corpus` validates the committed baseline.

## Routing

- [x] No client-side router, no SPA rewrites: each page is a real file (`index.html`, `arabic/index.html`, `english/index.html`). Pages needs no `404.html` or `_headers` config.
- [x] Deep links used by the app are relative (`./index.html?preview=corpus`, `./quick-preview.html`, `./picture-game.html`) — all resolve statically. The service worker serves `?…` URLs via `ignoreSearch`, so the standalone picture game works offline.
- [x] Arabic is served as a **PWA** at scope `./arabic/` (scope = its directory). Home and English stub have no manifest → they remain plain pages, which is correct for this release.

## Service worker & offline

- [x] `arabic/service-worker.js` is a classic (module) SW; registered from `arabic/src/app.js` as `./service-worker.js` with `{scope:'./', type:'module'}` → scope `…/arabic/`.
- [x] **Offline shell**: SW pre-caches the app shell (the `./index.html` precache list + `content/release.json`) and serves cache-first for same-origin, same-scope GET requests (origin + scope guards in the fetch handler).
- [x] **Update process**: `RELEASE_VERSION = '39'` gates the cache; on activation, caches with the same `CACHE_PREFIX` and an older version are deleted, and the SW self-updates via `self.registration.update()`. Bumping `RELEASE_VERSION` is the only release step (do it with the next content change).
- [x] **Recovery**: `install` failures do not take the app down — the app works online-first; the PWA tests (`pwa.browser.js`) cover conflict/update/recovery scenarios with the fixture workers.

## IndexedDB & storage

- [x] Per-device progress is stored in IndexedDB under the Arabic app scope; the restore/export UI is part of `arabic/index.html`. No server, no cross-device sync — by design for this release.

## Content state (flag, not blocker)

- `arabic/content/release.json` currently ships with **0 published items** — first visitors get the documented **"BrightNest — exploration" mode** (banner shown, exploration-mode storage, unreviewed local voice) until a reviewed release is published via `content/` + `build:corpus`. This is the designed onboarding path, not a deployment failure. If the release must ship *with* published content, run the content review/gate flow first (`CONTENT_FACTORY_BLUEPRINT.md`).
- All generated `assessments/*.json` carry `"review":{"status":"pending"}` — matches the exploration-mode expectation above.

## Deployment steps (when ready to publish)

1. Push the repo as `kids-learning-platform`.
2. Pages settings: source = `main` branch, root `/`. No build command.
3. (Optional) rename site to `brightnest` / custom domain later; nothing here depends on the site URL.
4. Verify in production: `/` 200, `/arabic/` PWA registration (DevTools → Application), offline reload of `/arabic/` after first load.
5. For each future content release: `npm --prefix arabic run build:corpus` → bump `SERVICE WORKER RELEASE_VERSION` in `arabic/service-worker.js` → push.
