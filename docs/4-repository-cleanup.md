# Repository Cleanup Report

Status: **cleaned (deletions executed this session)** + **REMOVE LATER items** (not deleted — need a future pass).

## Removed (this session, with pre-deletion verification)

| Item | Why removed | Verification before deletion |
| --- | --- | --- |
| `v1/` (entire directory) | Superseded by `arabic/` V2; its two frozen fixtures are the only load-bearing pieces | 1) `arabic/tools/corpus/v1/word-data.js` and `arabic-letter-policy.js` are byte-identical copies of the V1 originals (same source hash `758a81a9335e048619828e72157c4129c0a23115a15954b421486e56f23c79b9` as `v1SourceRevision()`). 2) The 4 root `tests/v1-*.test.js` ran against the `v1/` path BEFORE deletion: **28/28 pass** (run in `v1/` with a sibling `package.json = {"type":"commonjs"}` so Node 22 treated them as CJS). 3) Root suite afterwards unchanged at **319 tests / 314 pass / 5 fail** — no regressions introduced by the deletion. |
| `tests/v1-cdp-harness.test.js`, `tests/v1-cdp-live-browser.test.js`, `tests/v1-import.test.js`, `tests/v1-revision-gates.test.js` (root) | Test the V1 app (`v1/index.html`), which no longer exists | Same 28/28 green run in `v1/` immediately before deletion |
| V1 step in `.github/workflows/qualification.yml` | CI step ran the deleted root `tests/v1-*.test.js` | `check:corpus` still PASSES after the edit; workflow renamed to "V2 qualification" (Chrome prereq → corpus check → V2 root suite) |
| Stale root `README.md` (old "Arabic Games" content) | Documented `./index.html` (V1), `./v2/...` pages, `npm --prefix v2` — paths that do not exist | README rewritten for BrightNest (see `2-branding-migration.md`) |

**Note on the frozen fixtures** (`arabic/tools/corpus/v1/`): `word-data.js` + `arabic-letter-policy.js` are content-addressed by `v1SourceRevision()` — they are inputs to the V1→V2 import and MUST keep their exact bytes. Their neighboring `package.json` (`"type":"commonjs"`) is a deliberate override so Node loads them as CJS even though `arabic/package.json` declares ESM. Do not "clean" these.

## REMOVE LATER (not deleted this session — flagged for a future pass)

| Item | Reason | Action |
| --- | --- | --- |
| `arabic/tests/corpus-flow-d40cd902/` (~77 MB, 378 files incl. `*.log` Chrome profiles) | Stale local test-profile artifacts; regenerated automatically if `corpus-flow.test.js` is re-run | Delete the directory; tests re-bootstrap it (verified: the other profile `corpus-flow-06a16783` was auto-regenerated after deletion) |
| `.idea/` (IntelliJ/IDE workspace files) | Local IDE state | Remove from the repo (gitignore), never commit |
| Local test profile dirs under `arabic/tests/corpus-flow-*` | Same as above | Delete after any future browser test run that is no longer needed |

## Kept deliberately (looks like cruft, is load-bearing)

- `arabic/failing-worker.js`, `arabic/invalid-content-worker.js`, `arabic/invalid-media-worker.js`, `arabic/conflict-worker.js`, `arabic/valid-content-worker.js` — **PWA update-conflict test fixtures** (`tests/pwa.browser.js`).
- `arabic/tools/import-v1.js` + `arabic/tools/corpus/v1/` — the V1→V2 import pipeline (frozen).
- `arabic/content/` generated corpus + `release.json` — rebuilt by `npm --prefix arabic run build:corpus`, but the committed baseline is the deploy payload.
- `arabic/quick-preview.html`, `arabic/corpus-dashboard.html` — operational tooling used by content review; kept. `quick-preview.html` is a standalone full-page screen; `picture-game.html` is reached from it by a full-page link; both boot standalone as direct-URL pages.

## Result

- No dead code path pointing at `v1/` remains in `arabic/src` (grep-verified).
- Root of the repo now holds only: `index.html` (home), `arabic/`, `english/`, `docs/`, `*.md` (product docs: README, V2_SPEC, V2_DELIVERY_PLAN, V2_PROGRESS, CONTENT_FACTORY_BLUEPRINT), `.github/`, `.idea/` (flagged).
- Working tree: zero tracked files in git (repo root is the parent `WorkSpace`; the project folder is untracked) — nothing to commit for this pass; filesystem changes only.
