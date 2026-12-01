# Arabic Reading Corpus (draft 1)

Generated, review-pending content for V2 curriculum levels 0–13. Every file
here except `release.json` and `reports/` is produced by `tools/corpus/build.js`
from the authored sources in [`../tools/corpus/source/`](../tools/corpus/source/).
The existing corpus is the source for this V2 delivery; do not edit, replace,
or rebuild it during delivery. The commands below are for future content
maintenance, not a required delivery step.

```sh
npm --prefix v2 run build:corpus    # regenerate every file below
npm --prefix v2 run check:corpus    # fail if any generated file is stale
npm --prefix v2 run report:corpus   # write reports/corpus-analytics.{md,json} from the built corpus
node v2/tools/corpus/build.js --draft-release <new-draft.json>
```

The build is deterministic (fixed timestamps, hash-ordered allocation), uses
the live V2 validators (`src/content`, `src/curriculum`, `src/assessment`,
`src/mastery`, `src/storage`) and never approves anything. `release.json`, the
package the app loads, is not touched.

## Inventory

| Kind | Records | Files |
| --- | ---: | --- |
| Letters | 36 | `letters/letters.json` |
| Graphemes (letter + marks) | 378 | `graphemes/graphemes.json` |
| Syllables | 908 | `syllables/{cv,cvv,cvc,cvvc,cvcc,diphthongs}.json` |
| Words | 6,043 (1,771 lemmas, 4,272 inflected/definite/pausal forms) | `words/{lemmas,surface-forms}.json` |
| Phrases | 375 | `sentences/phrases.json` |
| Sentences | 407 | `sentences/sentences.json` |
| Spoken prompts (instructions and sound-position questions) | 2,762 | `sentences/prompts.json` |
| Print-awareness examples | 317 | `sentences/print-examples.json` |
| Stories (micro, short, learning; reading, listening, fluency) | 73 | `stories/stories.json` |
| Comprehension questions | 373 | `questions/questions.json` |
| Skills / rubrics | 109 / 10 | `curriculum/*.json` |
| Check blueprints, item sets, activities | 109, 436 activities | `assessments/*.json` |
| Review blueprints and 1/3/7/14/30-day review pools | 109 + 109 | `reviews/*.json` |
| Illustration briefs (no emoji) | 904 | `illustrations/library.json` |
| Audio asset inventory (isolated, connected, syllable, phrase) | 12,748 | `audio/assets.json` |

The 130 V1 words keep their bare V1 IDs and source revision, exactly as
`scripts/import-v1.js` does.

## Records and roles

Content records are V2 `ContentItem`s (one JSON record per line). Factory
metadata — lifecycle, level, role, decoding requirements, language-agnostic
descriptors, pronunciation model, audit trail — lives in `authoring`, which
the content hash (`scripts/content-hash.js`) excludes.

- **Stimulus** items (citation words, letters, prompts, answer options) have
  no selection prerequisites.
- **Reading** items (`.read` twins and derived forms) carry their decoding
  requirements minus their own target skills, so the selector only offers
  them after those skills are demonstrated.

Audio-stimulus items play their prompt, so the prompt is the heard item itself
(syllable, letter, story) or a spoken sound-position prompt (the word, a pause,
then the question), and that prompt links its speech asset in `mediaIds`.
Familiar V1 words are read aloud at sight and adult-observed, because
recognition may not use an audio or picture stimulus.

Each skill has disjoint teaching, practice, two assessment sets and up to five
review sets. Check blueprints draw from the assessment sets plus alternates;
review blueprints from the review sets. Both are allocated so that the live
selector can pick two disjoint balanced sessions, and review sets supply fresh
items for each retention interval.

## Validation and publication

| File | Contents |
| --- | --- |
| `schemas/*.schema.json` | JSON Schema 2020-12 per record type, with a valid example and invalid examples |
| `validators/*-rules.json` | Integrity, curriculum and quality rules (INFO, WARNING, ERROR, BLOCKER) |
| `coverage/manifest.json`, `report.json`, `matrix.json` | Required coverage cells, `{coverage, warnings, blockers}` report, skill × use matrix |
| `publication/gates.json`, `validation-report.json`, `status.json` | Gates, rule results and readiness |
| `publication/manifest.json` | Counts and SHA-256 of every generated file |
| `mappings/*.json` | English mapping matrix and language-agnostic concepts |
| [`reports/corpus-analytics.md`](reports/corpus-analytics.md) | Analytics: composition, word families, skill/assessment/review sufficiency, stories, sentences, heatmaps, weakest skills, risks and data recommendations (`.json` alongside) |

Current status: schema, integrity, curriculum, structural assessment/review
and draft coverage are 100% with no blockers, including a simulation of the
live release graph with approvals set in memory (`reviewReady=true`).
`publicationReady=false` until people approve the content:

1. Review each item dimension (spelling, vocalization, grammar, age
   suitability, decodability, illustration, pronunciation), rubrics,
   blueprints and activities against the hashes from
   `node scripts/publish-content.js --hash <draft.json>`.
2. Review the Arabic TTS voice and pronunciation for each used item and
   context. Human recordings are optional and are not required for V2. If a
   suitable voice is unavailable, use silent practice; do not score a
   listening assessment without its reviewed audio. Review illustrations and
   their rights when they are included in the release.
3. Add content, QA and product sign-offs, then run
   `node scripts/publish-content.js --publish <draft.json> <new-release.json>`.

## Known gaps (reported as warnings)

- Some skills cannot fill review cycles 3–5 with fresh items: level 3 vowel
  contrasts are limited to CV syllables, and a few letters, long-vowel and
  rare-form inventories are small. Required assessment and first two review
  sets are complete for every skill.
- `ar.form.alif-madda` and `ar.form.hamza-waw` have fewer practice and teaching
  items than targeted.
- Homographs (QUA-003) and sentences differing by one word (QUA-004) are
  listed for reviewers; fluency follow-up questions are not yet assigned.
