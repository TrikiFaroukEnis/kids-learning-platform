# BrightNest — Home Page

Status: **implemented and verified**.

## Files

| File | Role |
| --- | --- |
| `../index.html` | Platform home page (site root on GitHub Pages). |
| `../english/index.html` | English "coming soon" stub with CTA back to Arabic. |

## Spec implemented

- **Logo** — "BrightNest" wordmark (`<html lang="en">`, LTR).
- **Tagline** — *Helping children discover the joy of reading.*
- **Subtitle** — *Arabic today. English tomorrow. A single learning platform built for ages 4–7.*
- **Call to action** — "Start Arabic" (primary, `./arabic/`) and "Explore English" (secondary, `./english/`).
- **Platform description** — subtitle copy explaining the multi-language plan.
- **Footer** — "BrightNest Learning Platform".

## Brand palette

| Token | Value | Where |
| --- | --- | --- |
| `--primary` | `#155f57` (deep teal, matches `arabic/theme-color` and manifest theme) | home, English stub, Arabic app |
| `--secondary` | `#f59e0b` | reserved for accents (not yet used on home) |
| `--bg` | `#f8fafc` | |
| `--text` | `#1e293b` | |

## Design

- Mobile first: single centered column, fluid width, large touch targets (≥48 px buttons).
- System font stack (`system-ui`), no external assets, no JavaScript.
- Works with zero configuration on GitHub Pages (all relative paths).

## Verified

- Served locally via `arabic/scripts/serve.js`:
  - `GET /` → 200 (home)
  - `GET /english/` → 200 (stub)
  - `GET /arabic/` → 200 (platform)

## Open items

- Root favicon: `/favicon.svg` currently 404 (no root `favicon.svg` exists and the home page does not reference one). Add a favicon later.
- Secondary/English branding is intentionally minimal (stub page) until the English content exists.
