# Multi-Language Structure — BrightNest

Status: **structure in place; Arabic live, English stub, French planned.**

## Principle

One directory per language at the repository root. The repository root = the BrightNest brand home. Language directories are self-contained static apps (HTML + `src/` modules + `content/` corpus + `manifest.webmanifest` + `service-worker.js`), served under a scope-relative base so the platform works whether deployed at the site root or under a GitHub Pages subdirectory (e.g. `https://<user>.github.io/kids-learning-platform/`).

```
/                        BrightNest home (brand page, language CTAs)
├── index.html           brand home — "Start Arabic" / "Explore English"
├── arabic/              BrightNest Arabic — live platform (PWA)
│   ├── index.html       app entry (RTL)
│   ├── picture-game.html
│   ├── manifest.webmanifest
│   ├── service-worker.js
│   ├── content/         Arabic corpus + release.json (build:corpus output)
│   └── src/             app modules
└── english/             BrightNest English — planned
    └── index.html       "coming soon" stub → links to ./arabic/
```

## Conventions (keep for French and beyond)

1. **Relative paths only** inside a language package (`./`, `../content/release.json`, `../index.html`). No absolute `/...` URLs: the SW prefix already embeds the scope pathname, and `app.js` resolves `content/` via `new URL('../content/release.json', import.meta.url)`.
2. **Per-language `manifest.webmanifest`** (`scope: ./`, name "BrightNest — <lang>", icon set `./assets/icon-*`). PWA scope stays per-language; the home page is a plain static page (no manifest yet — fine for v1).
3. **Per-language content corpus** under `<lang>/content/`; build pipeline tools can be shared (`arabic/tools/corpus/…` is the reference implementation; a French pack reuses the same pipeline shape with `fr/*` sources).
4. **Shared brand tokens**: primary `#155f57`, secondary `#f59e0b`, background `#f8fafc`.
5. **Home page CTA per language**: add a button only once the language directory serves a real entry (English currently gets the secondary "coming soon" treatment; French gets none until it exists).
6. **CI**: one `qualification` workflow runs the Arabic package tests. Each new language gets its own test command entry (same shape: `npm --prefix <lang> run check:corpus` then `test`).

## Not done (intentionally)

- No `fr/` directory yet (no French content/corpus).
- No shared framework/monorepo extraction — per V2 decision the platform is plain static modules; no redesign now.
