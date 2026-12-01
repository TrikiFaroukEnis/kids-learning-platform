# Arabic Reading Acquisition Platform — V2 Specification

**Status:** implementation baseline

**Audience:** product, curriculum, engineering, content review, and QA

**Learners:** children approximately 4–7 years old

**Language of instruction:** Modern Standard Arabic (MSA), with explicit
support for Arabic script and reading conventions.

This specification defines a modular, offline-capable reading platform. It is
the product and technical baseline for V2, not a claim that the current
vocabulary, pronunciation drafts, artwork, or curriculum have received expert
approval. Arabic content and recordings must pass the review gates below before
being presented as approved.

## 1. Product vision

Move from isolated letter games to a calm, evidence-informed sequence that
helps a child recognize print, map letters to sounds, decode words, read short
texts, and understand what was read. The platform teaches and records evidence;
it does not diagnose a learning difficulty or certify reading proficiency.

### Outcomes

By the end of the sequence, a learner should be able to:

1. Orient to Arabic print and track right-to-left text.
2. Recognize Arabic letters and relevant forms in context.
3. Connect letters and vowel marks to sounds.
4. Blend syllables into unfamiliar but decodable words.
5. Read short, carefully controlled sentences and texts.
6. Answer literal questions about words, sentences, and stories.
7. Retain demonstrated skills through spaced, independent review.

### Product invariants

- Guided practice, independent practice, assessment, and mastery are distinct
  activities and distinct evidence.
- A star, badge, click, elapsed time, session length, or game completion is not
  evidence of mastery.
- No countdowns, public rankings, shame language, punitive failure screens, or
  required streaks.
- A child may replay, request help, pause, or leave without losing prior
  learning evidence.
- The core learning loop works offline and requires no AI service or account.
- Deploy only as static GitHub Pages assets. Learner data, progress, review,
  recommendations and parent summaries stay on the device; there is no
  runtime backend, remote tracking or required synchronization.
- Use MSA vocabulary and child-safe everyday topics: family, home, school,
  food, animals, nature, and daily life.

## 2. Educational architecture

### Learning activity types

| Type | Purpose | Evidence use |
| --- | --- | --- |
| Model | Demonstrate a sound, letter, blend, or reading strategy | No mastery evidence |
| Guided practice | Learner responds with optional cues and feedback | Practice evidence only |
| Independent practice | Learner responds without answer-revealing cues | Can contribute to mastery |
| Assessment | One predeclared skill measured with a fixed rubric | Assessment evidence |
| Review | Revisit a previously learned skill after a delay | Retention evidence |

Activities declare exactly one `primarySkillId`. Secondary content may provide
context but must not be used to claim evidence for an unmeasured skill.

### Core components

1. **Curriculum registry:** versioned objectives, prerequisites, scope, and
   exit criteria.
2. **Language adapter:** script, normalization, segmentation, matching,
   pronunciation, and writing-system rules.
3. **Content catalog:** reviewed words, graphemes, syllables, sentences, stories,
   questions, and media with stable IDs and provenance.
4. **Activity engine:** renders activity manifests and records learner actions.
5. **Assessment engine:** selects skill-isolated items and scores observable
   responses.
6. **Mastery and review engines:** derive a skill state and next review from
   evidence, never from engagement counters.
7. **Recommendation engine:** deterministic, offline rules select the next
   suitable activity.
8. **Progress store:** versioned local records and migration logic.
9. **Parent summary:** translates evidence into clear strengths, next steps,
   and review suggestions without exposing raw scoring jargon by default.

The engines depend on interfaces, not on Arabic-specific data structures.
Language packs implement those interfaces; core engines store stable language
and content IDs and opaque evidence values.

## 3. Curriculum

Levels describe a recommended skill progression, not age-based ability bands.
Learners may practice skills at different levels in parallel. Advancement
requires prerequisite evidence, but an adult can reopen any practice activity.
Assessment should be short, low-pressure, and offered only after teaching and
practice opportunities.

| Level | Focus and objectives | Prerequisites | Teaching and content | Independent assessment / exit evidence |
| --- | --- | --- | --- | --- |
| 0 | Print awareness: distinguish text, pictures, and page order; notice Arabic direction | None | Shared reading, book cover/page, title and line tracking; no decoding demand | Identify where a line begins and follow a short right-to-left pointer sequence in at least 8/10 trials across two sessions |
| 1 | Letter recognition: identify the 28 base letters; notice initial, medial, final, and isolated shapes | 0 recommended | A few visually distinct letters at a time; compare forms in real words; do not teach hamza carriers as interchangeable letters | Select/name target letters in mixed positions with at least 85% correct over 2 sessions |
| 2 | Letter–sound mapping: produce or select the taught consonant sound for a grapheme | 1 for assessed letters | Explicit model, listen–point–say, contrast one target against acoustically/visually distinct alternatives | At least 80% first-response accuracy for each assessed mapping over 2 sessions; pronunciation production is adult-reviewed when recorded |
| 3 | Short vowels: fathah, kasrah, dammah and consonant-vowel units | 2 for included consonants | Introduce one vowel contrast at a time; use بَ / بِ / بُ after prerequisite consonants | At least 8/10 correct across at least 2 vowel contexts, without audio replay before response |
| 4 | Long vowels: alif, waw, ya as length markers after the appropriate short vowel | 3 | Contrast short/long duration in minimal, reviewed examples; do not teach matres lectionis as independent consonant sounds in these contexts | Correctly discriminate/read 8/10 reviewed short-vs-long items; include each taught long-vowel pattern |
| 5 | Sukun: closed syllables and consonant clusters allowed by the taught sequence | 3; level 4 recommended | Model onset plus closure; progressively vary one feature; provide visual segmentation, then fade it | Decode 8/10 CVC items with no model or syllable highlight, across 2 sessions |
| 6 | Shadda: consonant length/gemination and syllable boundary | 3; level 5 recommended | Hear and see the doubled consonant; contrast singleton/geminate in reviewed examples; do not imply shadda is a separate letter | Discriminate/read 8/10 matched items with shadda in more than one position |
| 7 | Syllable blending: CV, CVC, CVV, CVVC; identify onset, vowel, and coda | Levels 3–6 as relevant to pattern | Begin CV, then CVC and CVV, then CVVC; mix only taught grapheme–sound correspondences | Blend at least 8/10 novel, decodable syllables; each pattern assessed separately before combined practice |
| 8 | Word decoding: combine taught syllables and identify a decoded word | 7 for word patterns used | Decodable, vocalized words; pictures are revealed after the response, not as a clue during decoding assessment | Read 8/10 novel decodable words and distinguish decoding from memorized word recognition |
| 9 | Advanced Arabic forms: hamza (ء، أ، إ، آ، ؤ، ئ), hamzat al-wasl/qat', ta marbuta, tanwin, contextual spelling | 2; levels 3–8 as needed | Teach each contrast explicitly in position and context; use approved examples; family-matching is never silent normalization | Skill-specific checks for each taught form; 80% first-response accuracy over 2 sessions; no composite “Arabic mastery” shortcut |
| 10 | Connected reading: phrase grouping, pause vs connected forms, short-vowel endings in context | 8; relevant level 9 skills | Model phrase boundaries and natural rereading; optional reviewed human audio; do not teach one grammatical ending as universal | Read at least 8/10 reviewed phrases across two sessions accurately enough to preserve taught word identities; record miscues by target skill |
| 11 | Sentence reading: decode/read simple, grammatical, age-appropriate sentences | 8; level 10 recommended | Controlled sentence length and vocabulary; gradually fade vocalization only when the target is not diacritic recognition | Read at least 8/10 unseen sentences across two sessions; answer a literal meaning question as a separate comprehension item |
| 12 | Comprehension: word meaning, sentence meaning, short text, story sequence and literal questions | Word recognition for assessed vocabulary; sentence reading for text-level tasks | Read-aloud support is allowed only when the task measures listening comprehension; distinguish it from independent reading comprehension | Score answers against a reviewed rubric; report reading and comprehension evidence separately |
| 13 | Fluency: accurate, appropriately phrased reading of familiar and controlled new text | 11 and 12; sufficient decoding evidence | Repeated meaningful reading, choice, and adult modeling; no speed race or minimum words-per-minute gate | Use accuracy, phrasing, and self-correction rubric across 2 passages/sessions; elapsed time is not a mastery criterion |

**Progression rule:** prerequisites unlock recommendations, not access to the
whole product. If prerequisite evidence is absent or stale, offer a brief
practice/review opportunity before a dependent assessment. Do not infer a
prerequisite from a child’s age, stars, game history, or time spent.

### Per-level data, mastery, and progression contract

Every level registry entry must include these fields: `objectives`,
`datasetIds`, `prerequisiteSkillIds`, `teachingRuleIds`,
`assessmentBlueprintIds`, `masteryRuleId`, and `nextSkillIds`. The table below
defines the minimum dataset families and level-specific interpretation of
mastery. The shared two-session demonstration rule in section 7 still applies.

| Level | Minimum dataset families | Mastery evidence and progression |
| --- | --- | --- |
| 0 | Arabic book/page samples, line starts, text-vs-picture examples | Demonstrate print-orientation objectives separately; then recommend letter recognition. No letter-reading prerequisite. |
| 1 | Each base letter, isolated and connected forms, reviewed near/far visual contrasts | Demonstrate only the letters tested with sufficient positional coverage; recommend sound mapping for those letters, not for the whole alphabet by implication. |
| 2 | Reviewed grapheme–sound pairs and non-answer-leaking sound choices | Track each correspondence independently; recommend short-vowel units only for demonstrated mappings. |
| 3 | CV units for each taught consonant × short vowel; balanced fathah/kasrah/dammah examples | Demonstrate each short-vowel contrast independently; move to long vowels or sukun only for the corresponding mastered consonant/vowel set. |
| 4 | Matched short/long contrasts for alif, waw, and ya; contexts reviewed for the intended reading | Demonstrate each long-vowel pattern separately; expose CVV syllables and decodable words using only those correspondences. |
| 5 | CVC syllables and controlled word examples with one new closure feature at a time | Demonstrate CVC blending separately from open-syllable reading; unlock CVC word decoding only when component mappings are demonstrated. |
| 6 | Singleton/geminate contrasts, shadda at reviewed positions, minimal examples | Demonstrate shadda recognition and decoding as separate skills; unlock shadda-bearing words after both relevant sound mappings and the pattern are demonstrated. |
| 7 | CV, CVC, CVV, and CVVC syllable sets with explicit pattern metadata | Demonstrate each pattern separately before mixed-pattern assessment; unlock words whose full grapheme/syllable sequence is covered. |
| 8 | Vocalized decodable words, unfamiliar recombinations, controlled familiar-word contrasts | Demonstrate decoding separately from recognition; unlock sentence decoding only when every required pattern has evidence. |
| 9 | Reviewed examples for each taught hamza form, wasl/qat', ta marbuta, tanwin, sukun, and shadda | Maintain separate skill states for each contrast; one form never grants mastery of a whole family. Recommend connected reading only for reviewed forms used in context. |
| 10 | Reviewed phrases with pause/connection contexts and optional aligned recordings | Demonstrate phrase reading on fresh items; unlock sentence reading when the component word forms are covered. |
| 11 | Short grammatical sentences with a controlled vocabulary and vocalization policy | Reading accuracy and sentence meaning are separate skills; unlock text-level reading from reading evidence, not comprehension answers. |
| 12 | Word-definition items, literal sentence questions, short texts, story sequences, acceptable-answer variants | Keep each comprehension type distinct; recommend the next text complexity only after sufficient evidence for that specific type. |
| 13 | Familiar and controlled-new passages with reviewed phrase boundaries and rubric metadata | Retain accuracy/phrasing/self-correction as separate evidence dimensions; recommend ongoing choice-based reading, never a speed threshold. |

### Syllable engine

Represent a syllable as an ordered sequence of grapheme groups plus its
reviewed phonological pattern; the pattern is not inferred solely from the
number of written letters. Support at minimum:

| Pattern | Shape | Illustrative Arabic forms |
| --- | --- | --- |
| CV | consonant + short vowel | بَ، بُ، بِ |
| CVV | consonant + long vowel | بَا، بُو، بِي (the learning UI may use the short display forms با، بو، بي when that convention has been reviewed) |
| CVC | consonant + short vowel + consonant | بَتْ as a constructed practice syllable only if reviewed; use natural word-final examples in production content |
| CVVC | consonant + long vowel + consonant | بَاب، بَيْت، نُور |

The table gives instructional examples, not automatic production content. Every
example requires reviewed vocalization, syllabification, and an explicit
pronunciation context. In particular, do not treat **بيت** as a simple /iː/
long-vowel example when its intended MSA pronunciation is /bayt/; tag its
diphthong feature and introduce it only after that feature is taught.

Difficulty increases by changing one dimension at a time: (1) known consonant
and short vowel, (2) contrast among short vowels, (3) open vs closed syllable,
(4) long vowel, (5) final consonant/coda complexity, (6) shadda, (7) hamza or
other advanced form, (8) mixed patterns, then (9) unfamiliar recombination.
Store pattern, grapheme familiarity, vowel type, coda type, special-form
features, and item novelty for each syllable. Assess one pattern at a time
before mixed practice; use fresh items and no model/replay before a decoding
response. Guided segmentation may be faded but is not independent evidence
while visible.

### Content review contract

Each item has an author, source/provenance, language-pack version, review state,
and review date. Arabic spelling, vocalization, grammar, age suitability,
decodability, illustration match, and pronunciation are separate review
dimensions. An unreviewed item may appear only in a clearly labeled
predeployment authoring preview; it cannot be published for learner use until
the applicable checks are approved by a qualified reviewer. Maintain an
audit trail when a reviewed item changes.

Datasets are organized by level, skill, pattern, and child-safe theme, with
coverage targets for family, home, school, food, animals, nature, and daily
life. Each release includes reviewed examples plus non-example/distractor
metadata for assessment construction. The V1 vocabulary is a source pool, not
an automatically approved V2 curriculum; preserve its stable IDs and exact
forms when importing, and do not assign decodability or age suitability without
review.

## 4. Data model and storage

### Domain entities

- `LanguagePack`: language code, script/direction, normalization and
  segmentation adapter IDs, version.
- `Skill`: stable ID, language-pack scope, level, objective, prerequisites,
  assessment rubric ID.
- `ContentItem`: stable ID, kind, language, text/media references, skill tags,
  difficulty features, review status, provenance, version.
- `ActivityDefinition`: stable ID, mode, primary skill, item-selection
  constraints, hint policy, assessment flag.
- `Attempt`: activity/session IDs, skill and item IDs, timestamp, response
  outcome, first-response outcome, hint/replay counts, independence, scoring
  rubric/version. Never store microphone recordings in V2.
- `SkillEvidence`: derived evidence window and provenance references; source
  attempts remain inspectable and are not overwritten by later summaries.
- `SkillState`: derived state, confidence band, last demonstrated time, due
  review date, engine version.
- `ReviewEvent`: due date, completion, result, interval decision, rule version.
- `LearnerProfile`: random local ID, preferences, accessibility settings, data
  schema version. No name, birth date, location, or other identifying fields
  are required.

### Content record shape

Use JSON-compatible records; the example is illustrative and must not be
treated as approved Arabic content:

```json
{
  "id": "ar.word.example",
  "kind": "word",
  "language": "ar",
  "displayText": "باب",
  "vocalizedText": "بَابٌ",
  "exactGraphemes": ["ب", "ا", "ب"],
  "skillIds": ["ar.decode.cvv"],
  "features": ["initial:ب", "pattern:CVV-C"],
  "media": [],
  "review": {
    "spelling": "pending",
    "vocalization": "pending",
    "pronunciation": "pending",
    "ageSuitability": "pending",
    "illustration": "not-applicable"
  },
  "version": 1
}
```

### Persistence and migration

- Use IndexedDB for V2 profiles, content cache, attempts, and derived state;
  keep data local and usable offline. A small versioned settings store may use
  localStorage.
- Do not alter, clear, reinterpret, or recalculate existing V1 `jh` storage.
  V1 remains frozen. V2 uses a separate database name and schema.
- Importing V1 progress is opt-in and limited to explicitly mapped, non-mastery
  activity history. Preserve source values; imported stars/completions are
  historical engagement and never create V2 mastery evidence.
- Every migration is versioned, idempotent, transactional where supported,
  tested from each shipped schema, and preserves a recoverable pre-migration
  export. If migration fails, retain the previous database and report the
  failure; never silently reset progress.
- Content releases are immutable versions. A corrected item gets a new
  revision; attempts retain the content/rubric version under which they were
  collected.
- Export and clear-data controls are available to the parent. No cloud
  synchronization or analytics upload is part of V2.
- Publish content before deployment as versioned static assets. IndexedDB may
  cache those assets, but the learner application does not edit or publish
  content at runtime.
- The installable PWA caches the V2 shell, content and selected audio after
  the first online visit. Use relative manifest URLs and service-worker scope
  under the GitHub Pages project/V2 path, without intercepting V1 routes.

## 5. Reading engine

### Rendering contract

- Render Arabic in logical Unicode order inside an explicit RTL container:
  `dir="rtl"` and `lang="ar"`. Let the browser shape Arabic; do not manually
  reverse strings or synthesize presentation forms.
- Store and exchange text in Unicode NFC. Preserve all written forms and
  diacritics; normalization for storage must not strip marks.
- Segment graphemes using `Intl.Segmenter` when available, with a tested
  Unicode combining-mark fallback. A base letter and its marks form one
  selectable/highlightable unit. Never split a grapheme across DOM spans,
  keyboard focus, or animation frames.
- Keep display spelling, vocalized spelling, pronunciation text, and matching
  keys as distinct fields. Matching policy is explicit and activity-scoped.
  V1 alif-family and ta-family behavior must not be broadened implicitly.
- Use semantic buttons and text; do not make color, shape, audio, or dragging
  the sole response channel. Respect reduced motion and system text scaling.

### Reading presentation

Support letter, syllable, word, phrase, sentence, and story views. The reader
accepts immutable content and a presentation mode; it does not decide the
assessment answer. Highlight only the current grapheme/syllable/word requested
by the activity. Provide learner-controlled replay, pause, and repeat; no
auto-advance during a child response.

### Audio and highlighting contract

Audio selection order is reviewed on-device Arabic TTS for the exact
item/context and approved voice configuration, then a reviewed human recording
where available for educationally critical content, then silent text with an
optional adult prompt. A missing voice or audio error is announced and never
blocks reading. Do not select a network-dependent voice.
Audio playback never reveals the answer before an assessment response unless
the assessment explicitly measures listening. Text/audio synchronization is
available only where reviewed word/segment timings exist; otherwise highlight
on learner action, not guessed TTS timing.

Tracking records item presented, learner response, whether a hint/audio replay
occurred before response, and outcome. Do not log eye movement, continuous
audio, or fine-grained reading behavior.

## 6. Assessment engine

Each assessment definition contains one `primarySkillId`, eligibility
prerequisites, item blueprint, response mode, answer key, rubric version,
hint policy, and evidence fields. Assessment items must not include a picture,
audio cue, answer-revealing highlight, or distractor pattern that gives away
the target unless that cue is the skill being assessed.

| Construct | Example evidence | Do not conflate with |
| --- | --- | --- |
| Recognition | Select a taught grapheme among controlled alternatives | Sound production, decoding |
| Letter–sound mapping | Match a grapheme to a sound or approved recording | Visual recognition alone |
| Decoding | Read an unseen, decodable syllable/word | Picture naming or memorized word recognition |
| Fluency | Accuracy, phrasing, and self-correction on a passage | Speed alone |
| Comprehension | Answer a text-grounded question | Word decoding when text was read aloud |
| Listening comprehension | Answer after a standardized read-aloud | Independent reading comprehension |

### Default evidence rubric

- Record each first response, correctness, allowed retry, hint/audio access,
  independence, item/version, and skill. A first response is never replaced by
  a corrected response.
- In guided practice, feedback and retries are teaching actions, not
  assessment evidence.
- In independent practice and assessment, provide neutral feedback after
  recording the first response. Do not expose the answer before the response.
- Use 10-item checks where feasible. Fewer items require an explicit
  small-sample confidence label and cannot alone create `Demonstrated`.
- Default accuracy thresholds are 80% for foundational recognition/mapping and
  decoding checks; require evidence across at least two sessions for mastery.
  Fluency and comprehension use their own rubric, not the accuracy threshold.
- Report `limited evidence` when the sample is too small, the skill is
  confounded, or approved items are unavailable. Do not fabricate a score.

## 7. Mastery engine

### States and transitions

| State | Meaning |
| --- | --- |
| Not Introduced | No teaching event for this skill in this profile |
| Introduced | A model/lesson was completed; no independent evidence yet |
| Practicing | Learner has attempts, but evidence is insufficient or supported |
| Learning | Repeated independent evidence is emerging but has not met demonstration criteria |
| Demonstrated | Skill met its rubric using independent evidence in at least two sessions on different days |
| Retain | A demonstrated skill remains supported by successful delayed review |
| Review Needed | A demonstrated/retained skill is due, missed, or has meaningful decline evidence |

Transitions are derived, versioned, and explainable. `Not Introduced` moves to
`Introduced` after a model; independent attempts move to `Practicing` then
`Learning`; only the demonstration rule can create `Demonstrated`. A successful
delayed review may set `Retain`. Due date, missed review, or evidence of
declining performance sets `Review Needed`; a successful review returns to
`Retain`. `Review Needed` is a current action state, not deletion of the
historical demonstrated evidence; a missed date does not erase or invalidate
that evidence. A failed due review sets `Review Needed`; only subsequent
independent evidence showing the skill no longer meets its demonstration rule
can move the current state to `Learning`. Never infer state from points, stars,
badges, time, or total interactions.

### Demonstration rule (default)

For a skill with an approved 10-item rubric, require at least 8 correct
independent first responses in each of two sessions separated by at least 24
hours, with no answer-revealing help before response. Sessions must use
different item instances and cover the required feature blueprint. The skill
definition may set a stricter, construct-specific rubric; it may not weaken
the two-session independence rule without documented educator approval.

Use confidence bands `low`, `moderate`, and `high`, based on sample size,
session separation, item coverage, and independence. Do not display a
probability of ability. When evidence conflicts, keep the lower state and
recommend practice/review rather than hiding uncertainty.

## 8. Spaced review and retention

After demonstration, schedule default review at **1, 3, 7, 14, and 30 days**
after the previous successful review. Successful independent evidence advances
one interval. Partial/low evidence returns the skill to `Review Needed` and
recommends guided practice followed by a fresh independent check. A missed due
date only marks the skill due; it does not lower mastery or penalize the child.

The review model stores interval index, due date, result, evidence count, and
rule version. Do not infer retention from app-open frequency. A successful
review uses the skill's original construct-specific rubric and fresh or
approved alternate items. Repeated failure triggers a supportive
recommendation and review of item quality; it does not erase historical
evidence.

## 9. Adaptive learning engine

The offline rule engine consumes skill states, recent independent evidence,
prerequisites, due reviews, and available approved content. It returns an
ordered list of `{activityId, skillId, reasonCode}` recommendations plus
human-readable parent wording. Deterministic ordering makes choices testable
and reproducible.

Rules, in order:

1. If a demonstrated skill is due, offer one brief review, unless the learner
   chooses another activity.
2. If a prerequisite is not demonstrated, recommend its next appropriate
   practice; do not gate all play.
3. If recent evidence identifies a weak letter, sound, syllable, word, or
   concept, offer a short targeted model and guided practice for that skill.
4. After guided practice, offer a distinct independent check; never label
   guided success as mastery.
5. Interleave a known skill after a new/weak skill when approved content allows.
6. If evidence is insufficient or conflicting, recommend more evidence or
   adult-supported practice, not a definitive weakness label.

The user can dismiss or change any recommendation. The rules require no network,
generative AI, child profiling, or timed behavioral signals.

## 10. Pronunciation system

### Architecture and API

Separate authored pronunciation from playback:

```ts
type SpeechContext = "isolated" | "connected" | "phrase" | "syllable";
type AudioStatus = "draft" | "reviewed" | "rejected";

interface PronunciationAsset {
  id: string;
  version: number;
  contentId: string;
  contentVersion: number;
  context: SpeechContext;
  locale: string;
  source: "human-recording" | "browser-tts";
  status: AudioStatus;
  voiceId?: string;
  uri?: string;
  transcriptVersion: number;
  reviewerId?: string;
  reviewedAt?: string;
  segmentTimings?: Array<{ startMs: number; endMs: number; segmentId: string }>;
}

interface PronunciationService {
  listVoices(locale: string): Promise<Array<{ id: string; name: string }>>;
  speak(request: {
    contentId: string;
    text: string;
    context: SpeechContext;
    voiceId?: string;
  }): Promise<"human" | "tts" | "unavailable">;
  stop(): void;
}
```

Asset references resolve to packaged local audio or local cache. Never upload
learner speech. Reviewed TTS means a person has checked the exact text/context
with the identified on-device voice and supported configuration; it is not a
human recording. Re-review when relevant text, voice, or environment changes.
Human recordings require consent, documented rights, language/context metadata,
and reviewer sign-off before assessment use. Voice selection is a parent
preference, not a learning score.

### Arabic-specific validation and fallback

- Keep graphemic text, vocalized form, broad phonemic transcription, and actual
  recording as separate fields. IPA is a reviewer aid, not a runtime speech
  source.
- Explicitly validate hamza/alif forms: ا، أ، إ، آ، ؤ، ئ; hamzat al-wasl and
  hamzat al-qat'; madd, harakat, tanwin, sukun, shadda, and ta marbuta.
- Maintain distinct isolated/pausal and connected contexts. For ة, do not
  assume pausal /h/ is the only natural realization. Do not infer grammatical
  case endings beyond the authored context.
- Allow word, syllable, and phrase assets only when the corresponding content
  segmentation and context have been reviewed.
- Prefer reviewed, locally available TTS for the exact content and context;
  use a reviewed packaged recording for educationally critical cases when
  needed. Otherwise show text and provide silent continuation. Report
  playback failure accessibly.
- Never substitute an unreviewed or different-language voice silently, claim
  TTS is a human recording, or autoplay speech in an assessment that measures
  decoding.

## 11. Comprehension engine

Progress from word meaning to sentence meaning, short text, story sequence, and
literal question answering. Each prompt stores its source span, correct answer,
acceptable variants, question type, vocabulary prerequisites, and review state.

Question templates:

- **Word:** “أين [الكلمة]؟” with picture choice only if measuring word meaning.
- **Sentence:** “ماذا [فعل/حدث]؟” where the answer is explicitly stated.
- **Text:** “من [فعل]؟” / “أين [حدث]؟” / “ماذا حدث أولًا؟”
- **Story:** character, setting, first/next/last event, and simple causal
  relation only when directly supported by the story.
- **Vocabulary in context:** choose a reviewed image/definition; distinguish
  recognition from decoding by controlling whether text is read aloud.

All distractors must be plausible, age-appropriate, and unambiguous. Do not use
trick questions, unsupported inference, cultural assumptions, or an answer
revealed by layout/audio. Score text comprehension separately from listening
comprehension and reading accuracy.

## 12. Parent dashboard

Show:

- skills demonstrated and skills being practiced;
- strengths with the evidence date and a plain-language explanation;
- one or two next recommendations with a reason;
- upcoming reviews and reviews that are ready, without overdue penalties;
- skills not introduced, clearly distinguished from skills the child found
  difficult;
- data export, local-data deletion, and accessibility/settings controls.

Example wording: “Your child is recognizing ب and ت. Next, try hearing the
short vowel in a few syllables.” Avoid raw percentages as the default view,
diagnostic labels, deficit comparisons, streaks, and unsupported “mastered
Arabic” claims. Detailed evidence is available as an optional adult view and
must identify sample size and support level.

## 13. Accessibility and child-safe UX

- **ADHD / attention:** brief, predictable activity steps; one primary prompt
  at a time; no forced transitions; optional pause and repeat.
- **Dyslexia / reading differences:** configurable text size/spacing where
  linguistically safe; avoid unnecessary visual clutter; optional reviewed
  audio in practice; never use color alone to distinguish marks.
- **Motor access:** keyboard and switch-operable controls; large targets;
  avoid drag-only tasks; provide click/tap alternatives.
- **Low vision / color vision:** high contrast, zoom/reflow, labels plus shape
  or text, no color-only correctness cues.
- **Screen readers:** semantic controls, Arabic language/direction metadata,
  meaningful accessible names, announced feedback, and no focus traps. Test
  representative screen-reader/browser combinations.
- **Keyboard:** logical focus order, visible focus, Enter/Space activation,
  Escape to pause/close non-modal prompts, and no keyboard-only dead ends.
- **Reduced motion:** honor `prefers-reduced-motion`; provide non-animated
  state changes.
- **Text and RTL:** support 200% zoom without clipping or overlap; test Arabic
  shaping, mixed Arabic/Latin IDs, punctuation, and diacritic rendering.
- **Feedback:** neutral, specific, growth-oriented language (for example,
  “Let’s try that sound together”); no red/green-only feedback, shame, lives,
  countdowns, or public comparison.

Accessibility checks are release gates, not optional polish. Record manual
review findings and known limitations; do not claim a disability-specific
intervention or guaranteed outcome.

## 14. Quality assurance

### Test layers

1. **Unit:** language adapters, grapheme segmentation, exact/family matching,
   skill transitions, evidence aggregation, review scheduling, and migration
   functions.
2. **Curriculum/data:** stable IDs, valid prerequisite DAG, one primary skill
   per assessment, content coverage, feature balance, decodability, answer
   uniqueness, metadata completeness, review status, and forbidden-topic
   checks.
3. **Pedagogical:** guided evidence never promotes mastery; no assessment
   answer leakage; separate listening/reading evidence; recognition, decoding,
   fluency, and comprehension remain distinct.
4. **Integration:** IndexedDB offline use, interrupted/failed migration,
   content-version retention, audio fallback, export/delete, and legacy V1
   storage untouched.
5. **Accessibility:** automated DOM checks plus keyboard, zoom, contrast,
   reduced-motion, screen-reader, and Arabic shaping manual checks.
6. **Playwright:** onboarding, resume after reload, recommendation flow,
   assessment response capture, review due behavior, offline reload, and
   parent controls.
7. **Regression:** run all existing V1 word-data, policy, and integration tests
   unchanged; compare V1 storage and game behavior before/after any shared
   deployment.

Target **at least 95% statement coverage across V2 production logic**, including
the deterministic core engines (mastery, scheduling, curriculum validation,
language adapter, and migrations). Report branch coverage for safety-critical
rules. Coverage is not a substitute for educator review, test quality, or
end-to-end testing. Test meaningful behavior and edge cases rather than
constants or trivial accessors.

Required edge cases include NFC/NFD input, combining marks, all hamza forms,
ta marbuta vs ta, missing TTS voice, audio rejection, duplicate/outdated
content, insufficient assessment sample, same-day sessions, clock changes,
missed reviews, interrupted migration, and corrupted local records.

## 15. Migration and compatibility plan

1. Freeze V1 source, vocabulary order, matching behavior, `jh` storage, and
   existing game mechanics. Keep the current V1 tests as immutable regression
   guards.
2. Build V2 beside V1 with separate entry point, module namespace, database,
   and versioned content package. Do not replace active V1 automatically.
3. Reuse V1 `word-data.js` only through a read-only import adapter. Preserve
   stable IDs and source revisions; mark all unapproved spellings,
   vocalizations, pronunciation drafts, and imagery as pending review.
4. Map only explicit learning objectives and content references into V2
   skills. Do not convert V1 stars, badges, seen indices, or completions into
   V2 evidence/mastery.
5. Pilot V2 behind an explicit route/launch choice. Roll back by switching the
   entry point; no destructive V1 migration is required.
6. Promote a V2 content release only after curriculum, Arabic, pronunciation,
   child-safety, accessibility, and QA sign-offs are recorded.

## 16. Future English strategy

Core engines consume language-neutral `SkillId`, `ContentId`, rubric and
evidence interfaces. An English pack supplies alphabet/grapheme inventory,
phoneme mappings, spelling patterns, syllable rules, segmentation,
normalization, locale, voice/audio assets, and its own curriculum/content
review.

Do not encode Arabic assumptions in shared engines: Unicode mark stripping,
Arabic letter-family folding, Arabic syllable patterns, tanwin, hamza, ta
marbuta, Arabic RTL layout, or hamzat al-wasl. English phonics is not a
character-for-character adapter; it needs separate grapheme–phoneme
correspondence and decoding progression. Shared mastery, review, assessment,
dashboard, storage, and analytics interfaces can be reused without sharing
language-specific scoring rules.

## 17. Implementation roadmap

| Phase | Deliverable | Exit gate |
| --- | --- | --- |
| 0. Baseline | V1 regression inventory; content review workflow; stable IDs and schema decisions | Existing tests pass; V1 source/storage frozen |
| 1. Foundations | V2 shell, language-pack interface, NFC/grapheme RTL rendering, IndexedDB and migration framework | Offline reload, keyboard navigation, and V1 storage isolation pass |
| 2. Content/curriculum | Versioned skills, reviewed initial datasets, progression registry and validators | Arabic educator approves all assessment-eligible content |
| 3. Practice/assessment | Activity runner, independent response capture, construct-specific assessment rubrics | No answer leakage; practice cannot create mastery |
| 4. Mastery/review/adaptation | Explainable state machine, spaced schedule, deterministic offline recommendations | Evidence and transition tests meet coverage target |
| 5. Reading/comprehension/audio | Syllable/word/sentence reader, comprehension templates, pronunciation fallback | Human listening review and distinct reading/listening evidence |
| 6. Parent/accessibility | Parent dashboard, data controls, accessibility settings and manual audit | Accessibility release gates pass |
| 7. Pilot/release | Playwright/regression suite, review sign-offs, controlled V2 launch and rollback | No open critical defects; content and migration versions documented |

Deliver in vertical slices: one fully reviewed skill from teaching through
independent assessment, evidence, dashboard explanation, and review before
expanding breadth.

## 18. Risks and mitigations

| Risk | Mitigation / release gate |
| --- | --- |
| Incorrect Arabic spelling, grammar, or vocalization | Independent Arabic educator review; item-level status; assessment exclusion until approved |
| TTS mispronounces Arabic or varies across devices | Review the exact local voice/content on supported devices; use selected reviewed recordings for critical cases; provide silent fallback |
| Mastery overclaimed from small or supported samples | Two-session independent rule; confidence/sample disclosure; engine tests |
| Pictures/audio leak assessment answers | Blueprint and adversarial answer-leakage tests; reveal media only after response |
| Child data loss during upgrade | Separate V2 DB, transactional/idempotent migrations, recoverable export, failure tests |
| Existing V1 regressions | Frozen entry point and `jh` data; unchanged regression tests and side-by-side rollout |
| Overly rigid curriculum frustrates learner | Recommendations rather than hard play gates; child choice and adult override |
| Accessibility barrier in Arabic rendering | RTL/grapheme acceptance tests across supported browsers and assistive technologies |
| Future language pack inherits Arabic assumptions | Language-specific adapters and contract tests; no normalization/scoring in shared core |
| Unreviewed content appears authoritative | Visible review metadata internally; production assessment allow-list only |
| Privacy exposure | Local-only storage, no required account, no recording/upload, parent export/delete controls |

## 19. Recommended defaults

- Modern Standard Arabic; all authored content explicitly marked as MSA.
- Local-first, offline-capable, no login, no AI dependency, no cloud analytics.
- V1 remains the default until V2 release gates are satisfied.
- Arabic text stored in NFC; grapheme-safe display; explicit RTL and `lang`.
- Exact written spelling is the default matching mode. Any family equivalence
  is named, visible, and limited to a teaching activity.
- Reviewed on-device TTS is preferred; selected human recordings cover
  educationally critical cases, with an accessible silent fallback.
- Guided practice allows replay/hints; assessment records the first response
  before neutral feedback.
- Demonstration requires two independent sessions on different days and
  construct-appropriate evidence.
- Review intervals default to 1, 3, 7, 14, and 30 days.
- No time pressure; response latency never contributes to mastery.
- Keep content revisions and attempt evidence; do not retroactively recalculate
  prior records silently.

## 20. Non-blocking open decisions and launch approvals

These are governance/review tasks, not unresolved product choices. The defaults
above apply until a recorded decision changes them:

1. Which Arabic educators review curriculum, MSA wording, vocalization, and
   pronunciation, and what credentials/independence are required?
2. Which browser/OS/assistive-technology combinations are in the supported
   release matrix?
3. Which recording voices and artwork are commissioned, and what consent and
   usage rights apply?
4. Which exact decodable words, sentences, and stories pass the curriculum and
   age-suitability review?
5. Is any V1 progress import desired after the V2 pilot? Default is no import;
   if enabled, import engagement history only, never mastery.

No answer to these items should block engineering of the modular engines or
draft content tools. They do block labeling affected content reviewed,
publishing it in scored assessment, or making claims of validated learning
outcomes.
