# BrightNest

Helping children discover the joy of reading.

BrightNest is a local-first learning platform for children aged 4–7. It runs
entirely in the browser: profiles, progress and content live on the device
(IndexedDB + service-worker cache), there is no backend and no cloud account.

## Home

The active platform home is [index.html](./index.html). It introduces
BrightNest and links to the per-language entries:

- [Arabic](./arabic/index.html) — the reading platform (current release).
- [English](./english/index.html) — coming soon.

## Running the app

With Node.js 22 installed, from this folder:

    npm --prefix arabic run serve

then open `http://127.0.0.1:8000/`. The development server binds only to the
local machine and is not part of the deployed app.

The deployed form of the site is static: the repository root is the site root,
`/arabic/` is the platform, and every path is relative.

## Tests

    npm --prefix arabic test

Test files run sequentially so the isolated browser suites do not compete for
resources. The browser tests require Chrome or Edge, or a browser path in
`CHROME_PATH`.

## Corpus

The Arabic reading corpus (levels 0–13) is generated, versioned and content-
hash sealed. It is currently in the `pending` review state. Commands:

- `npm --prefix arabic run check:corpus` — verify the generated corpus is up to date.
- `npm --prefix arabic run build:corpus` — regenerate the corpus outputs.
- `npm --prefix arabic run report:corpus` — corpus analytics report.

The corpus is not published to the learner app until it is reviewed and signed
off; until then the app runs its exploration mode with the local pending
corpus.

## Continuous qualification

The project-level [qualification workflow](./.github/workflows/qualification.yml)
("V2 qualification") runs the corpus check and the full Arabic test suite when
this folder is the GitHub repository root. GitHub does not discover it when
the repository root is a parent folder.

## Documentation

Release engineering documents live in [docs/](./docs/). The V2 product
baseline, delivery plan and progress notes remain in
[V2_SPEC.md](V2_SPEC.md), [V2_DELIVERY_PLAN.md](V2_DELIVERY_PLAN.md) and
[V2_PROGRESS.md](V2_PROGRESS.md).
