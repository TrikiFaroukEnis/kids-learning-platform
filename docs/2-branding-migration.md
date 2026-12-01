# Branding Migration Report — BrightNest

Status: **applied** (all "rename / update" items below were changed in this session).

Identity:
- Repository: `kids-learning-platform` (working folder `arabic_games-main`)
- Platform name: **BrightNest**
- Tagline: *Helping children discover the joy of reading.*

## Reference disposition

| Location | Previous value | Disposition | New value |
| --- | --- | --- | --- |
| `index.html` (root) | — (created this session) | NEW | `BrightNest` home page, tagline + CTAs, `--primary #155f57`, `--secondary #f59e0b` |
| `english/index.html` | — (created this session) | NEW | "English is coming soon" stub linking to `./arabic/` |
| `README.md` (root) | "Arabic Games"; linked `./index.html`, `./v2/index.html`, `./v2/quick-preview.html`, `./v2/corpus-dashboard.html`; `npm --prefix v2`; "V1 regression suite" | REPLACED | BrightNest README: home at `./index.html`, platform at `./arabic/`, `npm --prefix arabic`, "V2 qualification" workflow, corpus check/test/build/report commands, links to `docs/` |
| `arabic/index.html` | title `رحلة القراءة`; brand `رحلة القراءة` + `النسخة الثانية`; meta description "مساحة قراءة عربية…"; link `الألعاب الحالية`; banner `نسخة تجريبية للاستكشاف`; delete-confirm text referenced "الألعاب الحالية" | RENAME/TUNE | title `BrightNest — العربية`; brand `BrightNest` + `العربية` (brand mark `ب`); description "منصة BrightNest للقراءة العربية…"; link relabeled `الصفحة الرئيسية` (still → `../index.html`, now the BrightNest home); banner `BrightNest — نسخة الاستكشاف` (body text unchanged); delete-confirm text no longer mentions "الألعاب الحالية" |
| `arabic/manifest.webmanifest` | `name` `رحلة القراءة`, `short_name` `القراءة` | RENAME | `name` `BrightNest — العربية`, `short_name` `BrightNest ar` |
| `arabic/package.json` | `name` `arabic-reading-v2-foundation` | RENAME to a product name, cosmetic | `brightnest-arabic` |
| `arabic/picture-game.html` | title `لعبة الصور والكلمات \| رحلة القراءة`; back link `العودة إلى رحلة القراءة` | RENAME | title `لعبة الصور والكلمات \| BrightNest`; back link `العودة إلى BrightNest` (href unchanged; the game is a standalone page reached by a full-page link from the quick-preview screen) |
| `arabic/src/app.js` | error fallback `...أو العودة إلى الألعاب الحالية.` | KEEP FUNCTION / UPDATE TEXT | `...أو العودة إلى الصفحة الرئيسية.` |

## Keep (functional, unchanged)

| Reference | Reason |
| --- | --- |
| `arabic/manifest.webmanifest` — `start_url ./index.html`, icons `./assets/icon-*`, `background_color #f0f7f3`, `theme_color #155f57` | Scope-relative, theme already matches the platform `--primary` |
| `arabic/styles.css` `.previous-link` (L79) | Now serves the "الصفحة الرئيسية" link back to the BrightNest home — correct behavior |
| `arabic/service-worker.js` `CACHE_PREFIX = arabic-reading-v2-shell-<scope>-` | Deliberately NOT renamed: changing the prefix invalidates existing users' caches and the PWA prefix/update tests (`pwa` tests assert on scope-relative behaviour). Bump `RELEASE_VERSION` '39' → '40' on the next content change; the SW self-updates and cleans old-version caches automatically. |
| `arabic/tools/corpus/v1/word-data.js`, `arabic-letter-policy.js`, `package.json` | Frozen V1 fixtures; `v1SourceRevision()` is content-hashed — must never change |
| `V2_SPEC.md`, `V2_DELIVERY_PLAN.md`, `V2_PROGRESS.md` | Historical product baseline; kept as-is |
| `arabic/content/**` (word-data, lessons, activities, stories, generated corpus) | Curriculum content — out of scope for rebranding |
| `arabic/src/language/arabic.js` | Arabic UI copy is a language pack, not a brand reference |

## Removed / dead references resolved by this migration

| Item | Why it was dead |
| --- | --- |
| `v1/` (entire directory) | Deleted this session after hash-verifying its frozen fixtures into `arabic/tools/corpus/v1/` and passing the 28/28 V1 suite |
| root `tests/v1-*.test.js` (4 files) | Deleted this session after the 28/28 V1 pass; the V1 step was removed from `.github/workflows/qualification.yml` simultaneously |
| `../index.html` "الألعاب الحالية" concept | Root index is no longer a V1 games page; it is the BrightNest home. Link kept but relabeled |
| README `./v2/index.html`, `./v2/quick-preview.html`, `./v2/corpus-dashboard.html`, `npm --prefix v2` | `v2/` does not exist; the app lives in `arabic/` |

## Out of scope — flagged only

- `arabic/tests/content-dashboard.test.js` hardcodes `https://example.test/organization/repository/v2/corpus-dashboard.html` — this is a *test fixture URL* (synthetic origin, not a real path), still valid against `arabic/corpus-dashboard.html`. Do not "fix" it.
- `.idea/modules.xml` references `arabic_games-main.iml` — local IDE artifact, cosmetic only.
- `english/index.html` stub uses the same `#155f57` primary; no further branding until English ships.
