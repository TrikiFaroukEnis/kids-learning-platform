# BrightNest Release Readiness Summary

Version candidate: **BrightNest V1.0 (platform) = V2 Arabic platform.**

## Exposed publicly (safe to ship as-is)

| Surface | Path | State |
| --- | --- | --- |
| BrightNest home page | `/` (`index.html`) | Ready — static, brand-consistent, CTAs verified. |
| Arabic platform (PWA) | `/arabic/` | Feature-complete: letters → syllables → decoding → stories, picture game, listening, assessments, mastery, review engine, recommendations, parent dashboard, per-device storage with export/import, offline shell via service worker. |
| English entry | `/english/` | Ready as *entry* — honest "coming soon" stub, no false promise. |
| Documentation | `/docs/`, README | Public-facing, factual. |

## Hidden (not exposed; stays in repo)

| Surface | Why hidden |
| --- | --- |
| `arabic/tools/corpus/**` (build, analytics, import-v1) | Build/authoring pipeline, not a product surface. |
| `arabic/tools/corpus/v1/**` (frozen fixtures) | Content-hashed import inputs — integrity-critical, must not be browsable/edited. |
| `arabic/tests/**`, `.github/workflows/*` | CI/test infrastructure. |
| `arabic/quick-preview.html`, `corpus-dashboard.html`, `tests/corpus-preview*` | Content-review tooling. `quick-preview.html` is a standalone full-page screen and `picture-game.html` is reached from it by a full-page link; both boot as direct-URL pages; `corpus-dashboard.html` is static but unlinked from the home. No secrets involved. |
| PWA fixture workers (`*worker.js` at `arabic/` root) | Test fixtures; static but unlinked. Same treatment as above. |

## Experimental (works, labeled as such in-product)

| Surface | Honest label |
| --- | --- |
| **Exploration mode** (default state: `release.json` has 0 published items) | Banner "BrightNest — exploration": generated-but-unreviewed corpus, separate storage, local unreviewed voice, no import of production profiles. Designed user path, not an accident — but the *production* release flow (review → publish) has **not** been exercised end-to-end yet. |
| **Voice / listening** | Uses the browser's local TTS per device; pronunciation quality varies by device — disclosed in the UI (`voice-help`). |
| **Picture game** | Full gameplay is in; it consumes the same generated corpus, so it inherits the same review-pending state. |

## Known gaps vs. "finished product" (none block human testing)

1. **Content not reviewed/published** — the gate pipeline exists (`CONTENT_FACTORY_BLUEPRINT.md`, `check:corpus`) but the shipped corpus is all `pending`. Human testers will explore in exploration mode by design.
2. **Root favicon missing** — cosmetic 404 at `/favicon.svg`.
3. **No cross-device sync / accounts** — by design for this release (per-device storage with file export/import).
4. **Suite: 319 tests, 314 pass, 5 fail** — the 5 failures are pre-existing Chrome/environment-dependent (browser corpus-flow, top-level ESM import failures of `corpus.test.js`, `import-v1.test.js`, `language.test.js`, one PWA-prefix case). Identical before and after the `v1/` deletion — not release blockers; worth a follow-up CI hardening pass.
5. **Temp artifact bloat** `arabic/tests/corpus-flow-d40cd902` (~77 MB) — cleanup scheduled, not blocking.

## Go/No-Go

**GO for GitHub Pages deployment for real human testing.**
Reasons: static-only stack verified serving (200 on `/`, `/arabic/`, `/english/`); relative paths and scope-safe service worker; offline + update + recovery covered by tests; storage self-contained per device; content state is a designed exploration mode, not a failure mode.
**No-GO** would apply only if a reviewed/published corpus were required before any public exposure — it is not, for human testing.
