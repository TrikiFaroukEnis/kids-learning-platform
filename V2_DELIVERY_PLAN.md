# Arabic Reading Platform V2 — Delivery Program

**Baseline:** [V2 specification](./V2_SPEC.md). This is an execution plan,
not a revision of the approved product or architecture. V1 remains frozen;
V2 is a separate, local-first browser application.

## 0. Delivery conventions

- Production is a static GitHub Pages PWA: no backend, remote APIs, accounts,
  telemetry, cloud learner storage, or mandatory multi-device synchronization.
  Node and authoring tools run only before deployment or in development.
- Content is authored, reviewed and published before deployment as static
  repository assets; the learner runtime has no content editor or publisher.
- IDs are stable: `EPIC-001`, `ST-001`, etc. Story dependencies below refer
  to stories, not release dates. A dependency must be accepted before its
  dependent story starts, unless work is limited to a separately agreed mock.
- **P0** is a safety, compatibility, or foundation gate; **P1** is essential
  for the complete V2 learning loop; **P2** expands approved curriculum and
  accessibility/experience; **P3** is optional future-readiness. Priority is
  not an instruction to bypass prerequisites.
- **S** = 1–2, **M** = 3–5, **L** = 6–10 person-days of focused work. These are
  planning ranges, not elapsed dates or commitments. Estimate includes
  implementation and automated tests, but not waiting for external reviewers.
  Split any story that exceeds L without changing its acceptance criteria.
- Roles: FE = frontend engineer; CE = curriculum/content engineer;
  QA = QA engineer; AR = qualified Arabic educator/reviewer; AX =
  accessibility reviewer; PO = product owner; DO = delivery owner.
  The first role named on each story is accountable for delivery; human
  review/sign-off remains with the named reviewer.
- Every story inherits the **common Definition of Done**: acceptance criteria
  and listed tests pass; new code is reviewed; user-facing text is localized;
  accessibility, offline behavior, and error states relevant to the change
  are checked; documentation and migration/release notes are updated; V1
  code, ordering, matching, and `jh` data are unchanged; CI evidence is linked.
  Each story below adds its own DoD to this common baseline.
- Content marked `pending` may be shown only in clearly identified
  predeployment authoring previews, never in the learner runtime. A technical
  test cannot confer expert approval. No child recordings are stored;
  adult-observed scoring is local.
- Dates are ISO 8601 UTC instants; use an injected clock in domain logic.
  IDs are stable strings, while learner/session/attempt IDs are random UUIDs.
  Versions are positive integers unless explicitly identified as a release
  or engine version.

## 1. Implementation streams

| Stream | Objective | Depends on | Principal risk | Deliverables |
| --- | --- | --- | --- | --- |
| A. Platform and compatibility | Deliver an isolated, offline V2 shell without altering V1 | None | Shared-origin storage or deployment breaks V1 | V2 entry, service worker, build/CI, V1 regression evidence |
| B. Storage and privacy | Persist recoverable, versioned local learner data | A | Corruption, quota, migration loss | IndexedDB stores, migrations, backup/export/delete |
| C. Language and reading | Deliver reusable language contract, Arabic adapter, safe rendering and syllables | A | Arabic shaping or normalization changes meaning | Pack contract, Arabic adapter, reader, syllabus-aware syllables |
| D. Curriculum and content | Ship versioned, reviewable skill and content packages | C contracts; B for cache | Unreviewed material enters assessment | Registry, validators, import adapter, review/publication workflow |
| E. Activities and assessment | Deliver supported practice and interpretable independent evidence | B, C, D | Answer leakage or first response overwritten | Activity runner, assessment blueprints, scoring/evidence |
| F. Mastery and adaptation | Calculate explainable skill states, reviews and recommendations | E evidence; D registry | False mastery or punishment for missed reviews | Mastery, scheduling, recommendation services |
| G. Speech, comprehension and fluency | Deliver context-specific audio, reading and comprehension | C, D, E | Incorrect voice/wording or construct confusion | Audio service, question templates, adult-observed rubric |
| H. Experience and accessibility | Provide child/parent UI and accessible controls | A; E/F/G as applicable | Inaccessible or misleading feedback | Pages, dashboard, accessibility settings and manual audit |
| I. Quality and release | Verify V1, V2, content, accessibility, and rollout | All shipping streams | Incomplete release evidence | Coverage reports, Playwright, sign-offs, rollback runbook |

## 2. Epics

Epic acceptance requires all listed stories and the global release gates in
section 12; it is not evidence that unavailable content is approved.

| Epic | Description and value | Dependencies | Acceptance criteria | Stories |
| --- | --- | --- | --- | --- |
| EPIC-001 Platform isolation | Standalone offline V2 entry protects the existing game | None | V1 remains default; V2 opens/resumes offline after install; V1 regressions pass | ST-001–003 |
| EPIC-002 Persistence | Recoverable local data and privacy controls | EPIC-001 | Transactional state changes, versioned export/migrations, safe failure | ST-004–006 |
| EPIC-003 Language and rendering | Reuse engines without hard-coding Arabic rules | EPIC-001 | Arabic pack, grapheme-safe RTL reader and explicit matching verified | ST-007–009 |
| EPIC-004 Curriculum/content | Reliable skill graph and assessment-eligible content | EPIC-003 | Registry and review pipeline validate; no pending content scores | ST-010–013 |
| EPIC-005 Practice and assessment | Record interpretable independent evidence | EPIC-002–004 | Modes separated, first response immutable, single-skill blueprints enforced | ST-014–017 |
| EPIC-006 Mastery/review/adaptation | Give accurate progress and supportive next steps | EPIC-005 | Evidence-driven states, review intervals and deterministic recommendations | ST-018–020 |
| EPIC-007 Speech | Enable context-aware accessible listening | EPIC-003–005 | Reviewed local TTS, selected critical recordings, silent fallback and no decoding leakage | ST-021 |
| EPIC-008 Reading and comprehension | Extend reading from syllables to stories | EPIC-003–007 | Pattern-aware syllables, text/question flow and separate comprehension evidence | ST-022–024 |
| EPIC-009 Parent and inclusion | Make progress usable and accessible | EPIC-002, EPIC-006 | Parent explanation, data controls and accessibility audit pass | ST-025–026 |
| EPIC-010 Full curriculum and future readiness | Cover approved levels and verify extensibility | EPIC-004–009 | Levels 0–13 are review-gated; English contract fixture passes without shipping English curriculum | ST-027–029 |
| EPIC-011 Release assurance | Provide reproducible, reversible releases | All shipping epics | CI, manual sign-offs, offline update and rollback evidence exist per release | ST-030–031 |

## 3. User stories

Each story's **Done** is additional to the common DoD. Cases listed are
minimums, not exhaustive test suites. ST-027 and ST-028 are parent stories;
their individually estimable level work packages in section 11 inherit the
parent user story, acceptance criteria, DoD and test cases. See section 11 for
priority, estimates, release, owner, and dependency references.

### ST-001 — V2 shell and entry

**As a** family, **I want** to choose V2 separately, **so that** the current
game remains available.

- **Acceptance:** Add a separate V2 entry and local navigation; V1 remains
  default, unchanged, and usable without a V2 profile. Show an accessible
  recoverable loading/error state.
- **Done:** Separate entry and deployment paths are documented; no V1 source
  or `jh` writes are introduced.
- **Tests:** Open both entries; compare V1 storage bytes and gameplay before and
  after visiting V2; verify failure screen is keyboard reachable.

### ST-002 — Offline package and upgrade

**As a** learner, **I want** the installed V2 content to work offline,
**so that** a connection is not required for learning.

- **Acceptance:** Cache versioned V2 app shell and published content/assets
  after first successful online install; navigation, reload, and previously
  cached activities work without network. Updates keep the previous usable
  package until a complete new package is available.
- **Done:** Document first-install requirement, cache version, failure state,
  scope, update and rollback; relative manifest and service-worker URLs work
  beneath a GitHub Pages repository path and never intercept V1 routes.
- **Tests:** Install online then reload/navigate offline; fail an asset update
  and verify prior version works; test a non-root repository path and ensure
  V1 network/storage remains unchanged.

### ST-003 — Build and baseline regression

**As a** maintainer, **I want** repeatable checks, **so that** V1 and V2 can be
released safely.

- **Acceptance:** Document supported Node/browser commands; run existing V1
  tests unchanged and V2 unit/integration suites in CI; publish coverage and
  test results. Node/tool installation follows an explicit dependency manifest.
- **Done:** CI fails on test or coverage-gate failure; no modification to
  existing V1 test expectations.
- **Tests:** Deliberately fail one V2 test in an isolated CI trial; verify V1
  suite executes and artifacts show both results.

### ST-004 — IndexedDB repositories

**As a** learner, **I want** my progress saved locally, **so that** I can resume.

- **Acceptance:** Implement section 4 stores/indexes with profile-scoped reads,
  immutable versioned content, and atomic attempt/state/review writes; surface
  quota, unavailable storage and corruption errors without claiming success.
- **Done:** Repository contracts, schema version and transaction boundaries
  documented; no profile identifiers leave the device.
- **Tests:** Reload round trip; two-profile isolation; duplicate attempt ID;
  abort transaction; quota/unavailable and malformed record errors.

### ST-005 — Migration and recovery

**As a** parent, **I want** upgrades to preserve progress, **so that** data is
not lost after an update.

- **Acceptance:** Versioned idempotent migrations preserve a recoverable
  pre-migration export, commit atomically where supported, and retain prior
  data on failure. Never modify `jh`.
- **Done:** Recovery and rollback runbook covers each shipped schema and
  browser inability to create backup.
- **Tests:** Upgrade from every shipped schema; repeat upgrade; inject failure
  at each migration boundary; recover exported data; compare V1 `jh`.

### ST-006 — Parent data controls

**As a** parent, **I want** to export or delete V2 data, **so that** I control
local progress.

- **Acceptance:** Export a versioned, validated local backup; confirm before
  deletion; delete only the selected V2 profile and its dependent records,
  or explicitly selected all-V2 data. Report errors and leave V1 untouched.
- **Done:** State exactly what export/delete includes and excludes; no cloud
  transport is introduced.
- **Tests:** Export then restore via the recovery flow; cancel and confirm
  deletion; verify other profiles and `jh` survive; simulate failed export.

### ST-007 — Language-pack framework

**As a** developer, **I want** a versioned language adapter, **so that**
shared engines do not encode Arabic-specific rules.

- **Acceptance:** Implement section 7 interface, explicit matching modes and
  validation; pack versions and IDs are persisted with content/evidence.
  Unsupported operations fail explicitly.
- **Done:** Contract tests run against Arabic and a non-production English
  fixture; no English content is shipped as a learning product.
- **Tests:** Pack registration/version conflict; unavailable mode; verify shared
  logic handles both RTL and LTR fixture without Arabic assumptions.

### ST-008 — Arabic script and matching

**As a** learner, **I want** Arabic forms displayed and matched correctly,
**so that** I see and distinguish the intended written forms.

- **Acceptance:** NFC storage preserves marks and exact hamza/ta forms;
  exact and explicitly named family modes follow V1 policy. Segment graphemes
  with `Intl.Segmenter` or tested fallback, including combining marks.
- **Done:** Adapter tests include ء، ا، أ، إ، آ، ؤ، ئ، ة and vowel marks;
  no general-purpose pronunciation is inferred from orthography.
- **Tests:** NFC/NFD equivalents; vowel/shadda cluster integrity; ؤ≠و,
  ئ≠ي, ة≠ت/ه under exact mode; family mode constraints and invalid target.

### ST-009 — Accessible reader

**As a** learner, **I want** clear Arabic text with controllable highlights,
**so that** I can follow without broken letters.

- **Acceptance:** Render letter, syllable, word, phrase, sentence and story in
  logical order with `lang`/`dir`; preserve shaping and grapheme clusters;
  highlights must not change Arabic joining or expose an assessment answer.
- **Done:** Provide keyboard-accessible pause/repeat, 200% zoom and reduced
  motion; document cross-browser shaping approach.
- **Tests:** Mixed RTL/LTR/punctuation; combining marks and joined letters
  before/after highlight; keyboard, 200% zoom, no automatic response advance.

### ST-010 — Skill registry

**As a** curriculum editor, **I want** a validated prerequisite graph,
**so that** learning recommendations follow approved progression.

- **Acceptance:** Store level 0–13 metadata and skill references from the
  specification; validate unique IDs, references, prerequisite DAG, one
  primary skill and rubric compatibility.
- **Done:** Registry release version and migration policy are documented.
- **Tests:** Valid graph; cycles, missing prerequisites, unknown rubric,
  duplicate IDs, and missing level fields are rejected explicitly.

### ST-011 — Content and V1 import

**As a** content editor, **I want** versioned items and a read-only V1 import,
**so that** existing vocabulary can be reviewed without changing V1.

- **Acceptance:** Import preserves V1 IDs, spelling, source revision, and
  pending statuses; V2 items include required provenance, feature, review,
  media and version fields. No V1 progress is converted to mastery.
- **Done:** Source mappings are documented; approved changes create new
  content revisions.
- **Tests:** Import all canonical V1 records; compare IDs/text; reject
  duplicate ID/version and invalid NFC; pending item cannot score.

### ST-012 — Authoring and review pipeline

**As an** Arabic reviewer, **I want** item-level review and publishing,
**so that** only approved material reaches assessments.

- **Acceptance:** Capture separate spelling, vocalization, grammar, age,
  decodability, illustration and pronunciation decisions where relevant;
  record reviewer, date, provenance and changes. Publish immutable static
  packages before deployment only after required approvals and validation.
- **Done:** Provide reproducible author/review/build commands or workflow and
  a release manifest with content versions and reviewer sign-offs.
- **Tests:** Reject missing required review, stale approval after text change,
  invalid references, ambiguous distractors and unlicensed asset metadata.

### ST-013 — Initial reviewed vertical-slice content

**As a** learner, **I want** an approved first learning pathway, **so that**
practice and assessment use appropriate material.

- **Acceptance:** AR supplies reviewed model, guided practice, independent
  assessment and alternate delayed-review sets for at least one level-1
  letter skill. Each assessment session has 10 distinct eligible items and
  sessions have distinct item instances; each blueprint covers the required
  positional features. Review the initial dataset before scored use.
- **Done:** AR signs off content and distractors; manifest documents item
  coverage and approved alternatives. If insufficient, the release explicitly
  offers limited practice and disables scored assessment for that skill.
- **Tests:** Check counts, session disjointness, required features, review
  status and item uniqueness; attempt selection with insufficient inventory.

### ST-014 — Activity runner

**As a** learner, **I want** clear modeling and practice, **so that** I can
learn without pressure.

- **Acceptance:** Render model, guided and independent activity definitions;
  allow pause/leave/replay; use neutral feedback; record help before first
  response. No timer, lives, punitive feedback or forced next activity.
- **Done:** Activity mode and single primary skill are persisted with attempts.
- **Tests:** Hints/replay in guided mode; independent response before feedback;
  exit/resume; keyboard-only completion; no promotion from guided activity.

### ST-015 — Assessment blueprint and selection

**As an** educator, **I want** one skill assessed at a time, **so that**
results are interpretable.

- **Acceptance:** Validate blueprint, prerequisites, approved inventory,
  construct, answer key and hint policy; choose fresh items with balanced
  features and no answer-revealing cues. If insufficient, return an explicit
  unavailable/limited-evidence result instead of fabricating a score.
- **Done:** Blueprint version and selected immutable item versions are saved
  with the session; no TTS answer audio in decoding assessment before response.
- **Tests:** Pending item, duplicate item, missing balance, leak via image or
  highlight, insufficient stock, and listening-vs-decoding audio policy.

### ST-016 — Attempt capture and scoring

**As an** educator, **I want** the first response and support recorded,
**so that** evidence remains honest.

- **Acceptance:** Save immutable first response/outcome, subsequent correction,
  hints, audio access, mode, item/version, rubric and independence. For oral
  reading, an adult scores the observable response; do not capture microphone
  recordings. Persist scoring and downstream state atomically.
- **Done:** Distinguish required test stimulus from optional answer-revealing
  audio; supported responses cannot become independent evidence.
- **Tests:** Wrong then correct remains first-wrong; duplicate submission;
  hint before vs after response; adult scoring; interrupted transaction.

### ST-017 — Construct-specific assessment

**As a** parent, **I want** recognition, decoding, fluency and comprehension
reported separately, **so that** one activity does not imply another ability.

- **Acceptance:** Implement recognition, mapping, decoding, fluency,
  reading-comprehension and listening-comprehension rubrics with one primary
  skill each. Small/confounded samples return limited evidence.
- **Done:** AR approves initial rubric definitions; manual scoring workflow has
  accessible labels and records its rubric version.
- **Tests:** Picture naming cannot score decoding; read-aloud comprehension
  cannot score independent reading; low sample and confounded responses;
  fluency is not scored from elapsed time.

### ST-018 — Evidence and mastery

**As a** parent, **I want** demonstrated skills backed by independent evidence,
**so that** progress is not confused with game rewards.

- **Acceptance:** Implement all seven specified states and confidence bands;
  require two eligible sessions at least 24 hours apart, blueprint coverage,
  distinct item instances and rubric thresholds. For 10-item checks require
  at least 8 correct per session, or stricter skill rubric (e.g. 85% = 9/10).
- **Done:** State derivation and reasons are versioned and reproducible;
  existing stars and guided successes never contribute.
- **Tests:** 7/10, 8/10 and 9/10; 23h59m vs 24h; same items reused;
  supported response; insufficient sample; stricter recognition threshold;
  fluency rubric and conflicting evidence.

### ST-019 — Spaced review

**As a** learner, **I want** gentle reminders to revisit skills, **so that**
I can retain them without penalty.

- **Acceptance:** Schedule 1, 3, 7, 14 and 30 days after demonstration/last
  successful review; successful independent reviewed-rubric result advances
  interval; failed/partial result sets `Review Needed`; an overdue item does
  not erase demonstration or reduce ability.
- **Done:** Record each schedule/event and engine version; handle clock rollback
  explicitly without silently marking a skill failed.
- **Tests:** All interval boundaries, success/failure, missed date, no
  duplicate advancement, timezone/DST and backward-clock cases.

### ST-020 — Offline recommendations

**As a** learner, **I want** an optional next activity, **so that** I can
practice what is useful.

- **Acceptance:** Deterministically apply ordered rules: due review,
  prerequisites, targeted weak skill, independent check after guided work,
  interleaving, and insufficient-evidence guidance; allow dismissal/choice.
- **Done:** Return reason codes and parent-readable explanations; never
  require network, AI, timing or forced progression.
- **Tests:** Competing rules and deterministic ties; missing approved content;
  due review dismissed; insufficient/conflicting evidence; no gated play.

### ST-021 — Pronunciation service

**As a** learner, **I want** appropriate audio or a silent alternative,
**so that** I can continue when a voice is unavailable.

- **Acceptance:** Prefer a reviewed on-device TTS voice for the exact item,
  revision, locale and context; use a reviewed packaged recording for
  educationally critical cases where needed; otherwise show silent text with
  an accessible notice. Forbid network voices and answer leakage.
- **Done:** Voice review and recording rights, consent, transcript version
  and review are checked; TTS is not represented as a human recording.
- **Tests:** Reviewed vs draft/wrong-context voices and recordings; offline
  voice availability, missing voice, wrong locale, rejected playback,
  stop/replay, no early decoding audio, and reviewed timings.

### ST-022 — Syllable learning

**As a** learner, **I want** to blend syllables in a controlled order,
**so that** I can build decoding skills.

- **Acceptance:** Support separately reviewed CV, CVC, CVV and CVVC patterns,
  tagged features, grapheme-safe presentation and prerequisite-aware item
  selection. Diphthongs such as /bayt/ are explicitly tagged, not treated as
  simple /iː/. Fade guided segmentation before assessment.
- **Done:** AR reviews syllabification, vocalization and context; independent
  assessment is separate per pattern.
- **Tests:** Pattern and prerequisite filters; unknown pattern; guided
  highlights excluded from independent assessment; diphthong classification.

### ST-023 — Word, sentence and connected reading

**As a** learner, **I want** to read progressively longer text, **so that**
I can apply decoding to sentences.

- **Acceptance:** Select reviewed, decodable words, phrases and sentences
  using skill prerequisites and authored pause/connected forms; pictures do
  not reveal answers in decoding checks.
- **Done:** Record adult-observed reading rubric and version; content retains
  accurate word/phrase context.
- **Tests:** Word outside prerequisite set rejected; isolated vs connected
  audio; sentence feedback after response; unseen-item assessment.

### ST-024 — Comprehension and fluency

**As a** learner, **I want** short stories and questions, **so that** I can
show understanding and phrased reading.

- **Acceptance:** Support reviewed word/sentence/text/story questions with
  source spans, answer variants and plausible distractors; distinguish
  independent reading from read-aloud comprehension. Adult-observed fluency
  captures accuracy, phrasing and self-correction, never speed as mastery.
- **Done:** AR signs off source-grounded questions and fluency rubric; no
  audio recording or speech-recognition service is required.
- **Tests:** Unsupported answer or ambiguous distractor rejected; read-aloud
  scores listening only; different fluency dimensions retained; no timer gate.

### ST-025 — Parent dashboard

**As a** parent, **I want** a plain-language progress summary, **so that**
I know what to practice next.

- **Acceptance:** Show demonstrated, learning, not introduced, due review,
  strengths with dates and 1–2 explained recommendations; detail view exposes
  sample and support level. No jargon, leaderboard or diagnostic label.
- **Done:** Empty/limited/conflicting evidence states and localization reviewed.
- **Tests:** New profile; demonstration vs overdue review; limited evidence;
  no stars or V1 history treated as mastery; keyboard and screen-reader labels.

### ST-026 — Accessibility and inclusion audit

**As a** learner with different access needs, **I want** usable controls,
**so that** I can participate without a single required input modality.

- **Acceptance:** Meet section 13 requirements: keyboard/switch alternatives,
  visible focus, semantic announcements, 200% zoom, reflow, no color-only
  information, reduced motion and Arabic shaping. Audio is not the sole
  response channel except when sound perception is the actual assessed skill;
  offer an explicitly different accessible activity instead of mis-scoring.
- **Done:** AX records browser/screen-reader manual audit and defects; no
  unresolved critical blockers in shipped flows.
- **Tests:** Automated accessibility checks; keyboard-only/switch path;
  screen reader, zoom, high contrast, reduced motion, drag alternative.

### ST-027 — Curriculum levels 0–9

**As a** learner, **I want** a complete foundational path, **so that** I can
move from print awareness through word decoding and advanced forms.

- **Acceptance:** Implement level 0–9 skill/blueprint/dataset entries and
  practice/assessment flows from the approved curriculum, including all
  base letters and specified Arabic forms; each skill has explicit
  prerequisites and a reviewed, sufficient assessment/review inventory.
- **Done:** AR approves each skill/content set; availability is per skill and
  unavailable skills never masquerade as assessed.
- **Tests:** Level 0–9 inventory and graph coverage; each pattern/form has
  reviewed eligible items; prohibit family-mode implicit spelling folding.

### ST-028 — Curriculum levels 10–13

**As a** learner, **I want** connected reading through comprehension and
fluency, **so that** I can practice meaningful short texts.

- **Acceptance:** Implement level 10–13 skill/blueprint/dataset entries and
  practice/assessment flows; questions and adult-scored rubrics are reviewed;
  separate reading and listening evidence, and no fluency speed criterion.
- **Done:** AR signs off per-skill passages/questions/rubrics and release
  manifest lists required, approved and unavailable skills.
- **Tests:** Level 10–13 coverage; context-specific audio; literal answer
  support; fresh alternate passages; no time-derived mastery.

### ST-029 — Future-language contract fixture

**As a** future language-pack author, **I want** an English contract fixture,
**so that** shared engines can be reused without Arabic assumptions.

- **Acceptance:** Exercise LTR direction, English grapheme/phonics examples and
  pack-specific matching through the same contracts; no production English
  curriculum or assessment claims are made.
- **Done:** Fixture is isolated from released learner content; adapter
  extension instructions and compatibility tests are documented.
- **Tests:** Shared engine with RTL Arabic and LTR fixture; no Arabic folding
  or Arabic syllable inference in English; unsupported operation error.

### ST-030 — Automated QA and coverage

**As a** delivery owner, **I want** reproducible regression and coverage gates,
**so that** releases are verifiable.

- **Acceptance:** Execute section 10 unit/integration/Playwright checks,
  immutable V1 tests and ≥95% statement coverage across all V2 production
  logic; report safety-critical branches by module.
- **Done:** CI artifacts include test, coverage, browser versions and failure
  diagnostics; coverage excludes no production module without documented
  approval.
- **Tests:** CI detects a seeded transition/normalization failure; offline
  Playwright and V1 `jh` snapshot pass; coverage gate fails below 95%.

### ST-031 — Release and rollback

**As a** delivery owner, **I want** signed release and rollback procedures,
**so that** families receive only verified content and functionality.

- **Acceptance:** Each release has scope, dependency-complete stories,
  content manifest, V1/V2 regression evidence, AX/AR/QA sign-off as applicable,
  backup/recovery drill, and documented route/package rollback.
- **Done:** PO approves scope; DO records blockers and package version; no
  scored assessment ships with pending material.
- **Tests:** Rehearse interrupted deployment, rollback to prior V2 package,
  V1 continued availability, and offline behavior after rollback.

## 4. Final local database model

IndexedDB database name: `arabic-reading-v2`; database schema version starts
at `1`. Stores have inline keys, with compound keys shown as arrays. No
server database or remote API is required. `?` means optional; arrays are
ordered. An absent optional value is omitted, not encoded as a sentinel.
All references to content/rubric versions are immutable snapshots. UTC
timestamps are validated ISO 8601; IDs are nonempty stable strings.

```ts
type Id = string;
type Instant = string;
type Version = number;
type ContentRef = { id: Id; version: Version };
type SkillRef = { id: Id; version: Version };
type ReviewStatus = "pending" | "approved" | "needs-correction" | "not-applicable";
type ActivityMode = "model" | "guided" | "independent" | "assessment" | "review";
type Construct = "print-awareness" | "recognition" | "sound-mapping" |
  "decoding" | "connected-reading" | "fluency" |
  "reading-comprehension" | "listening-comprehension";
type MasteryState = "not-introduced" | "introduced" | "practicing" |
  "learning" | "demonstrated" | "retain" | "review-needed";
type Confidence = "low" | "moderate" | "high";
type ReviewDecision = {
  status: ReviewStatus; reviewerId?: Id; reviewedAt?: Instant;
  contentVersion: Version; note?: string;
};

interface LearnerProfile {
  id: Id; schemaVersion: Version; createdAt: Instant; updatedAt: Instant;
  languagePackId: Id; languagePackVersion: Version;
  preferences: {
    textScale: number; reducedMotion: boolean; highContrast: boolean;
    audioEnabled: boolean; voiceId?: string;
  };
}
interface Skill {
  id: Id; version: Version; languagePackId: Id; languagePackVersion: Version;
  level: number; objective: string; construct: Construct;
  prerequisiteSkillIds: Id[]; teachingRuleIds: Id[];
  datasetIds: Id[]; assessmentBlueprintIds: Id[];
  masteryRuleId: Id; nextSkillIds: Id[];
}
interface Assessment {
  id: Id; version: Version; languagePackId: Id; primarySkill: SkillRef;
  construct: Construct; prerequisiteSkillIds: Id[]; datasetIds: Id[];
  rubricId: Id; rubricVersion: Version; responseMode: "choice" | "adult-observed";
  itemCount: number; featureRequirements: Array<{ feature: string; minCount: number }>;
  hintPolicy: "no-answer-cues-before-response";
  allowedStimuli: Array<"text" | "image" | "audio">;
  items: Array<{
    content: ContentRef; prompt: ContentRef; optionIds: Id[];
    correctOptionIds: Id[]; stimulus: "text" | "image" | "audio";
    featureTags: string[];
  }>;
}
interface ContentItem {
  id: Id; version: Version; kind: "letter" | "syllable" | "word" |
    "phrase" | "sentence" | "story" | "question" | "print-example";
  languagePackId: Id; languagePackVersion: Version;
  displayText: string; vocalizedText?: string; pronunciationText?: string;
  exactGraphemes: string[]; skillIds: Id[]; datasetIds: Id[];
  theme: "family" | "home" | "school" | "food" | "animals" | "nature" | "daily-life";
  features: string[]; prerequisiteSkillIds: Id[];
  mediaIds: Id[]; source: { authorId: Id; provenance: string; sourceRevision?: string };
  review: {
    spelling: ReviewDecision; vocalization: ReviewDecision; grammar: ReviewDecision;
    ageSuitability: ReviewDecision; decodability: ReviewDecision;
    illustration: ReviewDecision; pronunciation: ReviewDecision;
  };
  question?: {
    type: "word-meaning" | "sentence-meaning" | "literal" | "sequence";
    source: ContentRef; sourceStart: number; sourceEnd: number;
    correctAnswerIds: Id[]; acceptableText: string[]; distractorIds: Id[];
  };
}
interface Attempt {
  id: Id; profileId: Id; sessionId: Id; activityId: Id; mode: ActivityMode;
  skill: SkillRef; construct: Construct; item: ContentRef;
  assessment?: ContentRef; rubricId: Id; rubricVersion: Version;
  presentedAt: Instant; respondedAt: Instant;
  firstResponse: { value: string; outcome: "correct" | "incorrect" | "unscored" };
  correction?: { value: string; outcome: "correct" | "incorrect" | "unscored" };
  helpBeforeFirst: { hints: number; answerAudioReplays: number; guidedHighlight: boolean };
  helpAfterFirst: { hints: number; answerAudioReplays: number };
  independence: "independent" | "supported" | "not-applicable";
  scoringSource: "automatic" | "adult-observed";
  rubricDimensions?: Array<{ id: Id; value: string }>;
  languagePackId: Id; languagePackVersion: Version;
}
interface SkillState {
  profileId: Id; skillId: Id; skillVersion: Version; state: MasteryState;
  confidence: Confidence; independentAttemptIds: Id[]; sessionIds: Id[];
  introducedAt?: Instant; demonstratedAt?: Instant; lastEvidenceAt?: Instant;
  reviewDueAt?: Instant; reasonCodes: string[]; engineVersion: string;
  computedAt: Instant;
}
interface ReviewSchedule {
  profileId: Id; skillId: Id; skillVersion: Version; intervalIndex: number;
  dueAt: Instant; lastSuccessfulAt: Instant; status: "scheduled" | "due";
  ruleVersion: string;
}
```

**Storage keys and indexes**

| Store | Primary key | Required indexes | Constraints |
| --- | --- | --- | --- |
| `profiles` | `id` | none | Random UUID; no required name, DOB or contact |
| `skills` | `[id, version]` | `languagePackId`, `level` | Versioned immutable registry |
| `assessments` | `[id, version]` | `primarySkill.id`, `construct` | Exactly one primary skill |
| `content` | `[id, version]` | `kind`, `languagePackId`; `skillIds` and `datasetIds` multi-entry | Published revision immutable; NFC; review version matches item |
| `attempts` | `id` | `[profileId, skill.id, respondedAt]`, `[profileId, sessionId]`, `item.id` | Append-only; a retry adds correction, never replaces first response |
| `skillStates` | `[profileId, skillId]` | `profileId`, `[profileId, state]` | Derived; references evidence and rule version |
| `reviewSchedules` | `[profileId, skillId]` | `[profileId, dueAt]` | One active schedule per profile/skill |
| `reviewEvents` | `id` | `[profileId, skillId, completedAt]` | Append-only outcome, due date, evidence IDs, previous/next interval, rule version |
| `activityDefinitions` | `[id, version]` | `primarySkillId`, `mode` | One primary skill; approved item-selection and cue policy |
| `sessions` | `id` | `[profileId, startedAt]`, `[profileId, skillId]` | Blueprint/version, item refs, started/completed timestamps, session mode |
| `rubrics` | `[id, version]` | `construct` | Approved scoring dimensions, thresholds, required features, session/sample minimums and review metadata |
| `pronunciationAssets` | `[id, version]` | `[contentId, contentVersion, context, locale]` | Reviewed local TTS identifies its voice; human audio requires packaged URI, rights, consent and review |
| `contentReleases` | `id` | `languagePackId` | Manifest of content/skill/rubric/asset versions, checksums and sign-offs |

Persist `ReviewEvent` with `id`, `profileId`, `skillId`, `dueAt`,
`completedAt`, `outcome` (`success`, `partial`, `failure`), `attemptIds`,
`previousIntervalIndex`, `nextIntervalIndex`, and `ruleVersion`. Persist
session-selected item revisions so repeated work cannot be silently reselected
after a reload. Store adult-observed rubric results, not voice recordings.
Store audio bytes in the offline package/cache rather than as child data.

**Validation:** versions > 0; level 0–13; text is NFC; graphemes reconstruct
their source text when supplied; review approvals have reviewer/date and match
the current content version; questions have valid grapheme-indexed source
spans (`start` inclusive, `end` exclusive), unique valid answer/distractor
references and an approved source. An assessment item must satisfy all
applicable review dimensions. An `Attempt` refers to an existing profile,
session, skill, content and matching rubric revisions; verify timestamp order
and nonnegative counters. Never mutate a first response: correction is recorded
as an append-only event or immutable attempt revision with the original intact.
`intervalIndex` is 0–4 for 1/3/7/14/30-day intervals; after a successful
30-day review it stays at 4 and next due date is 30 days later.
Assessment answer keys remain in the local package for scoring, but are never
rendered or exposed in the learner's pre-response UI. Adult-observed items
use reviewed rubric dimensions instead of option answers. Rubrics must define
their scoring and evidence unit, not infer fluency from a stopwatch.

Transaction boundary: completing a response writes the attempt, recalculates
skill state, and creates a first review schedule on demonstration in one
IndexedDB transaction. A review session's finalization is a separate,
idempotent transaction that commits the session completion, resulting state,
schedule, and review event together; the preceding attempts remain recorded
even if finalization fails and may be finalized again. If a transaction aborts,
report failure and do not display persisted success. Recalculation uses pinned
engine/rubric versions; historical source attempts are never rewritten.
Before a migration, store the validated snapshot in a separate V2 backup
database, outside the database being upgraded; if that backup cannot be
created, do not start the migration. Recovery/export uses that snapshot and
never touches V1 storage.

## 5. Local service APIs

These are in-process browser APIs, not HTTP endpoints. All operations return
`Promise<Result<T>>` unless marked pure. `Result<T>` is
`{ok:true,value:T}` or `{ok:false,error:{code,message,details?}}`; errors
are surfaced to the UI and never converted into empty-success results.
Methods validate profile ownership and pinned versions before mutation. Calls
accept objects to allow forward-compatible optional fields.

| API | Input → output | Validation | Errors |
| --- | --- | --- | --- |
| `profiles.create` | `{languagePackId, languagePackVersion, preferences}` → `LearnerProfile` | Registered pack/version; valid settings; UUID generated locally | `INVALID_INPUT`, `PACK_UNAVAILABLE`, `STORAGE_UNAVAILABLE`, `QUOTA_EXCEEDED` |
| `profiles.get` | `{profileId}` → `LearnerProfile` | Valid ID | `NOT_FOUND`, `STORAGE_UNAVAILABLE`, `CORRUPT_RECORD` |
| `profiles.export` | `{profileId}` → versioned backup blob | All referenced records serialize; include format/schema versions | `NOT_FOUND`, `STORAGE_UNAVAILABLE`, `EXPORT_FAILED` |
| `profiles.restore` | `{backup, conflictPolicy}` → `{profileId}` | Schema, references, checksum and explicit conflict policy validated before transaction | `INVALID_BACKUP`, `VERSION_UNSUPPORTED`, `CONFLICT`, `QUOTA_EXCEEDED`, `MIGRATION_FAILED` |
| `profiles.delete` | `{profileId, confirmed:true}` → `{deleted:true}` | Explicit confirmation; delete only dependent V2 profile records | `INVALID_INPUT`, `NOT_FOUND`, `STORAGE_UNAVAILABLE` |
| `curriculum.getSkill` | `{skillId, version}` → `Skill` | Known published revision | `NOT_FOUND`, `VERSION_UNSUPPORTED`, `CORRUPT_RECORD` |
| `content.get` | `{contentId, version}` → `ContentItem` | Known immutable revision | `NOT_FOUND`, `VERSION_UNSUPPORTED`, `CORRUPT_RECORD` |
| `authoring.publish` | `{manifest, items, reviews, assets}` → `{releaseId}` | Predeployment authoring tool only: schema, references, rights, approvals, uniqueness and checksums; emits static assets | `INVALID_CONTENT`, `REVIEW_REQUIRED`, `RIGHTS_REQUIRED`, `CONFLICT` |
| `activities.start` | `{profileId, activityId, mode}` → `{sessionId, skill, items}` | Mode allowed; item inventory and prerequisites checked; missing prerequisite offers practice, not a global lock | `NOT_FOUND`, `INSUFFICIENT_CONTENT`, `REVIEW_REQUIRED`, `STORAGE_UNAVAILABLE` |
| `assessments.start` | `{profileId, assessmentId, version}` → `{sessionId, items}` | Single primary skill, approved rubric/items, feature coverage, independent cue policy and fresh item selection | `NOT_FOUND`, `PREREQUISITE_UNMET`, `INSUFFICIENT_CONTENT`, `REVIEW_REQUIRED` |
| `attempts.submit` | `{profileId, sessionId, item, firstResponse, helpBeforeFirst, scoringSource, rubricDimensions?}` → `{attemptId, outcome, skillState}` | Item is selected and unanswered; automatic answer or adult rubric matches assessment; support/independence derived | `INVALID_INPUT`, `CONFLICT`, `VERSION_UNSUPPORTED`, `STORAGE_UNAVAILABLE` |
| `attempts.recordCorrection` | `{profileId, attemptId, correction, helpAfterFirst}` → `{attemptId}` | Existing attempt; original first response immutable; authorized profile | `NOT_FOUND`, `CONFLICT`, `INVALID_INPUT`, `STORAGE_UNAVAILABLE` |
| `mastery.get` | `{profileId, skillId}` → `SkillState` | State derived from pinned eligible evidence; absent evidence yields not-introduced | `NOT_FOUND`, `CORRUPT_RECORD`, `VERSION_UNSUPPORTED` |
| `reviews.listDue` | `{profileId, now}` → `ReviewSchedule[]` | Injected valid instant; deterministic due order | `INVALID_INPUT`, `STORAGE_UNAVAILABLE`, `CLOCK_ANOMALY` |
| `reviews.complete` | `{profileId, skillId, sessionId}` → `{state, schedule}` | Independent completed session meets same rubric; idempotently consumes review once | `NOT_FOUND`, `INSUFFICIENT_EVIDENCE`, `CONFLICT`, `CLOCK_ANOMALY` |
| `recommendations.list` | `{profileId, now}` → `{activityId, skillId, reasonCode, explanation}[]` | Available approved content, ordered rules and deterministic tie-breaks | `INVALID_INPUT`, `STORAGE_UNAVAILABLE`, `CORRUPT_RECORD` |
| `pronunciation.listVoices` | `{locale}` → `{id,name,locale}[]` | Browser capability; filter requested language and local voices | `INVALID_INPUT`, `AUDIO_UNAVAILABLE` |
| `pronunciation.speak` | `{contentId, version, text, context, voiceId?}` → `"human" \\| "tts" \\| "unavailable"` | Match pinned text/context; prefer reviewed local voice, then selected critical recording; cue policy applies | `NOT_FOUND`, `INVALID_INPUT`, `CUE_PROHIBITED`, `PLAYBACK_FAILED` |
| `pronunciation.stop` | `{}` → `{stopped:true}` | Stops current playback | `PLAYBACK_FAILED` |

`unavailable` is an explicit audio outcome with an accessible UI notice, not
a claim that audio played. The approved specification's `speak` request is
extended with content version to prevent stale audio selection. On quota,
corruption, permission, and version failures, preserve existing data and show
a recoverable error. No broad catch may turn failures into success.

## 6. Frontend modules

The following are planned module boundaries; choose file names during
implementation without changing V1 files.

| Category | Module | Responsibility |
| --- | --- | --- |
| Pages | V2 launch/profile | Create/select local profile and show offline/install state |
| Pages | Learning home | Optional recommendations, activity choice, due review |
| Pages | Activity/assessment | Present current mode and controlled response flow |
| Pages | Reader | Letter through story display and learner controls |
| Pages | Parent dashboard | Evidence summaries, due reviews, next steps |
| Pages | Settings/data | Voice, text/contrast/motion, export/restore/delete |
| Components | GraphemeReader, Highlight | Arabic shaping-safe text and permitted highlights |
| Components | Prompt, Choice, Feedback | Single-skill task, accessible controls and neutral feedback |
| Components | AudioControls | Play/stop/replay, fallback notice, reviewed timing |
| Components | ParentSkillCard, ReviewCard | Plain-language progress and review explanations |
| Components | ErrorNotice, ConfirmDialog | Accessible error, destructive-action confirmation |
| Services | LanguagePackRegistry, ArabicAdapter | Section 7 pack contract and Arabic rules |
| Services | ContentCatalog, CurriculumRegistry | Versioned item/skill/assessment lookup and validation |
| Services | ActivityRunner, AssessmentService | Session setup, cue policy, scoring and immutable evidence |
| Services | MasteryService, ReviewService, RecommendationService | Pure rule evaluation and persistence orchestration |
| Services | PronunciationService | Reviewed local TTS/critical recording/silent selection and playback |
| Services | StorageRepository, MigrationService, BackupService | IndexedDB transactions and recovery |
| Stores | ProfileSettingsStore | Current profile and local accessibility preferences |
| Stores | ActivitySessionStore | Ephemeral current prompt, response and pause state; resume from persisted session |
| Stores | ProgressStore | Read-only derived skill/review/recommendation view, refreshed after committed writes |
| Stores | ContentStore | Published package metadata and pinned revisions |

State rules: domain services own validation and transitions; UI stores never
write mastery directly. Persist only intentional domain events/settings, not
transient focus or animation. Scope every progress query to a profile. Clear
ephemeral session data when changing profiles. No runtime server, remote
telemetry, microphone recording, or generative AI is used.

## 7. Language-pack contract

This is a typed contract for implementation, not a requirement to migrate V1
to TypeScript. Unicode segmentation outputs are grapheme groups in logical
order; matching mode is explicit and never inferred from locale.

```ts
type MatchMode = string;
type MatchPosition = "start" | "contains";
type PackError = { code: "INVALID_TEXT" | "INVALID_TARGET" |
  "UNSUPPORTED_MODE" | "UNSUPPORTED_FEATURE"; message: string };
type PackResult<T> = { ok: true; value: T } | { ok: false; error: PackError };
interface LanguagePack {
  readonly id: string;
  readonly version: number;
  readonly locale: string;
  readonly direction: "rtl" | "ltr";
  readonly supportedMatchModes: readonly MatchMode[];
  normalizeForStorage(text: string): PackResult<string>;
  segmentGraphemes(text: string): PackResult<string[]>;
  match(input: { text: string; target: string; mode: MatchMode;
    position: MatchPosition }): PackResult<boolean>;
  validateContent(item: ContentItem): PackResult<void>;
  supportsFeature(featureId: string): boolean;
}
```

Mode identifiers are pack-defined; the shared engine treats them as opaque and
rejects an identifier not listed by the pack. Arabic supports `exact`,
`alif-family`, and `ta-family`; a future pack can supply its own modes.

**Arabic implementation:** `id=ar`, `locale=ar`, `direction=rtl`; normalize
to NFC without discarding marks; segment with `Intl.Segmenter` or tested
fallback; exact matching may ignore explicitly configured vowel marks for the
specified activity but must preserve letters and spelling. Expose alif and ta
family modes only in explicitly identified activities consistent with V1.
Validate Arabic forms, reviewed pattern/context, harakat and pronunciation
metadata without pretending automatic validation replaces linguistic review.
Syllables and connected pronunciation are authored and reviewed, not guessed
solely from text.

**Future English implementation:** separate `id=en`, `locale=en`,
`direction=ltr`; implement English-specific grapheme/phonics, normalization,
matching and curriculum; reject Arabic-family modes with `UNSUPPORTED_MODE`.
ST-029 supplies a contract fixture only; no English learning content or
production phonics curriculum is promised in V2.

## 8. Content production pipeline

1. **Plan:** CE selects level/skill, prerequisites, themes, pattern/construct,
   blueprint and required number of distinct practice, assessment and
   delayed-review items. Track inventory against the 14-level registry.
2. **Author word/item:** Assign stable ID/revision, NFC text, vocalization,
   ordered graphemes, contextual pronunciation, theme, source, skill IDs,
   prerequisite features, distractors and age suitability. Import V1 only
   read-only with pending status; do not overwrite V1 or assume its images
   and speech models are approved.
3. **Automated validation:** Check schema, uniqueness, grapheme boundaries,
   references, prerequisite coverage, answer uniqueness, prohibited topics,
   asset rights metadata and release completeness. Fail closed on missing
   required review.
4. **Curriculum and Arabic review:** AR independently checks spelling,
   vocalization, grammar, sound/segmentation, decodability, age suitability,
   pedagogy, distractors and item/illustration fit. Record reviewer/date and
   content revision separately per applicable dimension.
5. **Audio creation/review:** AR reviews the exact local TTS voice, text,
   context and supported device configuration. For educationally critical
   recordings, obtain consent and rights; validate the file, transcript
   revision and optional timings, and review the actual recording. Changes
   invalidate affected reviews; TTS is never labeled a human recording.
6. **Publication:** Build immutable manifest with item/skill/rubric/audio
   revisions, checksums and sign-offs. QA runs dataset and leakage tests;
   AR/PO approve relevant content. Deploy static assets to GitHub Pages;
   clients retain their prior verified cache until the new package is complete.
   Pending items may appear only in clearly labeled authoring previews.
7. **Correction/withdrawal:** Create a new revision and review again; mark a
   faulty item unavailable for new sessions. Preserve historical attempts
   against their original revision; expose correction notice to parent rather
   than silently rewriting evidence.

No automatic validator proves linguistic correctness, copyright permission,
age suitability or medical effectiveness. Unavailable experts/assets block the
affected scored content release, not independent engine development.

## 9. QA program and coverage

**Unit:** pack normalization/segmentation/matching; curriculum graph and
content validators; item selection and cue controls; scoring/first response;
state transitions and confidence; all review interval boundaries; deterministic
recommendations; audio asset selection; migrations and backup validation.

**Integration:** IndexedDB transaction rollback, multi-profile isolation,
restore/migration from every shipped schema, offline package update failure,
content revision pinning, reviewed audio fallback, adult-observed assessment,
and V1 `jh` byte-for-byte preservation.

**Playwright:** first online load and offline reload; choose V2 while V1
continues to work; onboarding → model → guided → independent → later review;
hinted vs unhinted first responses; parent export/restore/delete; audio
failure, keyboard-only navigation, RTL/zoom/reduced motion and content update
rollback. Use isolated browser profiles and fixture clocks.

| Module | Minimum statement coverage | Critical branches / checks |
| --- | --- | --- |
| Language packs and segmentation | 95% | NFC/NFD, combining marks, all hamza forms, exact/family rejection |
| Curriculum/content/authoring validation | 95% | Cycles, missing approval, stale version, duplicate/ambiguous items |
| Activity and assessment | 95% | Cue leakage, independent vs supported, first response, low sample |
| Mastery/evidence | 95% | All states, 24-hour boundary, threshold, freshness, conflict |
| Review/recommendation | 95% | All intervals, missed review, clock rollback, ordered rule ties |
| Storage/migration/backup | 95% | Abort, quota, corrupt record, rollback, profile isolation, V1 preservation |
| Pronunciation | 95% | Reviewed exact asset, wrong locale/context, missing voice, playback error |
| Reader/UI orchestration | 95% | RTL shaping, accessible fallback, no answer highlight, error states |

CI gate: **≥95% statement coverage over all V2 production logic**, not just
per-module averages. Module targets above are planning gates; measure
safety-critical branch coverage and investigate any uncovered branch. Browser
rendering and human learning quality also require manual testing; coverage is
not approval.

**Manual gates:** AR reviews every scored content/rubric/audio release; AX
records keyboard, switch alternative, screen reader, 200% zoom, contrast,
reduced motion, RTL and no color-only feedback; QA records target browser/OS
versions; PO accepts child-safe wording and release scope. A target support
matrix must be recorded before external release.

## 10. Release plan

Releases are dependency-ordered increments. V1 remains the default throughout
until approved V2 release gates are satisfied; release labels below do not
imply a calendar commitment. Each external release requires section 12 gates.
Estimates are summed ranges of story person-days and exclude reviewer waiting,
coordination, contingency and parallelism; do not interpret as dates.

| Release | Scope and stories | Key risk / mitigation | Effort |
| --- | --- | --- | --- |
| V2.1 — isolated foundation | ST-001–012, ST-031. Separate shell, offline cache, local storage/backup, language adapter/reader, registry and authoring pipeline. Internal only: no scored learner release. | Storage migration or shaping regressions; V1 baseline and transaction/RTL tests gate progression. | 38–64 person-days |
| V2.2 — reviewed vertical slice | ST-013–021, ST-025–026, ST-030. One reviewed level-1 skill end-to-end, mastery/review/recommendations, speech and parent/accessibility controls; limited pilot only if sign-offs pass. | Insufficient approved distinct items or false mastery; disable scored flow rather than relax review/thresholds. | 39–65 person-days |
| V2.3 — foundational reading | ST-022–023, ST-027.00–.09. Reviewed levels 0–9, syllable/word/connected foundations and skill-specific assessments. | Content and review capacity; release only skills with approved inventory and report coverage explicitly. | 42–70 engineering person-days plus content/reviewer effort |
| V2.4 — full reading pathway | ST-024, ST-028.10–.13, ST-029. Levels 10–13, stories, comprehension, fluency and English contract fixture; complete V2 scope only after all level/content gates pass. | Unsupported comprehension/fluency claims; distinct rubrics, adult observation and independent review. | 21–35 engineering person-days plus content/reviewer effort |

Release overhead: rerun ST-030 tests and ST-031 release/sign-off procedures
for every release even though those stories are initially delivered earlier.
V2.3/2.4 estimates include each level's engineering integration and automated
validation, not the creation, recording, and expert review of the complete
corpus. The approved specification does not specify the full number of
skills, passages, or recordings, so a defensible total content/reviewer
estimate is not yet available. CE and AR must inventory each skill's
required items and capacity before committing dates; this is a delivery
dependency, not permission to redesign the approved curriculum.

## 11. Prioritized, estimated backlog

The sequence within a priority is dependency-aware; release assignment and
dependencies are explicit. `—` means no story dependency. ST-031 creates the
release procedure in V2.1; later releases reuse it.

| ID | Priority | Size | Owner(s) | Dependencies | Release |
| --- | --- | --- | --- | --- | --- |
| ST-001 | P0 | S | FE, QA | — | V2.1 |
| ST-003 | P0 | M | QA, FE | ST-001 | V2.1 |
| ST-002 | P0 | M | FE, QA | ST-001, ST-003 | V2.1 |
| ST-004 | P0 | M | FE, QA | ST-001, ST-003 | V2.1 |
| ST-005 | P0 | M | FE, QA | ST-004 | V2.1 |
| ST-006 | P0 | M | FE, QA | ST-005 | V2.1 |
| ST-007 | P0 | M | FE, QA | ST-003 | V2.1 |
| ST-008 | P0 | M | FE, AR | ST-007 | V2.1 |
| ST-009 | P0 | M | FE, AX | ST-008 | V2.1 |
| ST-010 | P0 | M | CE, AR | ST-007 | V2.1 |
| ST-011 | P0 | M | CE, FE | ST-004, ST-008, ST-010 | V2.1 |
| ST-012 | P0 | L | CE, AR, QA | ST-010, ST-011 | V2.1 |
| ST-031 | P0 | S | DO, QA, AR, AX | ST-002, ST-005, ST-012 | V2.1 |
| ST-013 | P0 | M | CE, AR | ST-012 | V2.2 |
| ST-014 | P1 | M | FE, QA | ST-004, ST-009, ST-010 | V2.2 |
| ST-015 | P0 | M | FE, CE, QA | ST-012, ST-013, ST-014 | V2.2 |
| ST-016 | P0 | M | FE, QA | ST-004, ST-015 | V2.2 |
| ST-017 | P1 | M | CE, AR, FE | ST-015, ST-016 | V2.2 |
| ST-018 | P0 | L | FE, QA | ST-016, ST-017 | V2.2 |
| ST-019 | P1 | M | FE, QA | ST-018 | V2.2 |
| ST-020 | P1 | M | FE, QA | ST-019 | V2.2 |
| ST-021 | P1 | M | FE, AR, QA | ST-009, ST-012, ST-015 | V2.2 |
| ST-025 | P1 | M | FE, QA | ST-006, ST-018, ST-019, ST-020 | V2.2 |
| ST-026 | P0 | M | AX, FE, QA | ST-014, ST-021, ST-025 | V2.2 |
| ST-030 | P0 | M | QA, FE | ST-017, ST-018, ST-019, ST-020, ST-021, ST-026 | V2.2 |
| ST-022 | P1 | L | FE, CE, AR | ST-017, ST-021 | V2.3 |
| ST-023 | P1 | L | FE, CE, AR | ST-021, ST-022 | V2.3 |
| ST-027 | P1 | roll-up | CE, AR, FE | ST-013, ST-017, ST-022, ST-023 | V2.3 |
| ST-024 | P1 | L | FE, CE, AR | ST-017, ST-021, ST-023 | V2.4 |
| ST-028 | P1 | roll-up | CE, AR, FE | ST-024, ST-027 | V2.4 |
| ST-029 | P3 | M | FE, QA | ST-007, ST-030 | V2.4 |

### Individually scheduled curriculum work packages

These are child backlog items, not additional parent estimates. Each has
priority P1, size M (3–5 engineering person-days), owner CE with FE and AR,
and inherits all story fields from ST-027 or ST-028. The additional
acceptance/test column defines the level-specific work. Assessment release
also requires the separately estimated content/reviewer work and parent
story's approval/inventory conditions.

| Child item | Dependency | Level scope and additional acceptance / test cases | Release |
| --- | --- | --- | --- |
| ST-027.00 | ST-013, ST-017 | Print awareness: register page/line-start datasets and independent direction checks; test RTL start and text/picture distinction. | V2.3 |
| ST-027.01 | ST-013, ST-017 | Letter recognition: register 28 letters and contextual forms; test positional coverage and 85% threshold. | V2.3 |
| ST-027.02 | ST-013, ST-017, ST-021 | Letter–sound mappings: register reviewed sound contrasts; test per-letter evidence and controlled audio stimulus. | V2.3 |
| ST-027.03 | ST-022 | Short vowels: register fathah/kasrah/dammah and CV units; test balanced vowel contrasts and missing prerequisites. | V2.3 |
| ST-027.04 | ST-022 | Long vowels: register alif/waw/ya length contrasts; test each reviewed pattern separately. | V2.3 |
| ST-027.05 | ST-022 | Sukun: register CVC material; test closure decoding without guided highlighting. | V2.3 |
| ST-027.06 | ST-022 | Shadda: register singleton/geminate contrasts; test position coverage and distinct recognition/decoding evidence. | V2.3 |
| ST-027.07 | ST-022 | Blending: register CV/CVC/CVV/CVVC datasets; test pattern-specific assessment before mixed practice. | V2.3 |
| ST-027.08 | ST-023 | Word decoding: register decodable and novel words; test prerequisites and no picture answer leakage. | V2.3 |
| ST-027.09 | ST-023 | Advanced forms: register hamza, wasl/qat', ta marbuta and tanwin skills; test exact-form isolation and approved contexts. | V2.3 |
| ST-028.10 | ST-024, ST-027 | Connected reading: register reviewed phrase contexts; test pause/connection distinction and item revision pinning. | V2.4 |
| ST-028.11 | ST-024, ST-027 | Sentence reading: register controlled sentences; test reading evidence separately from meaning. | V2.4 |
| ST-028.12 | ST-024, ST-027 | Comprehension: register word/text/story questions; test source spans, answer uniqueness and reading/listening separation. | V2.4 |
| ST-028.13 | ST-024, ST-027 | Fluency: register reviewed passages and rubric; test accuracy, phrasing and self-correction with no speed threshold. | V2.4 |

Parent ST-027 completes only after all ten children; parent ST-028 completes
only after all four children. Required prerequisite skills apply in addition
to the listed engineering dependencies. Each child may be further split by
skill or content batch without changing its acceptance gate.

P2 has no standalone deferred story: accessibility, safety, and the complete
approved curriculum are mandatory P0/P1 work, rather than optional polish.
ST-029 is P3 future readiness; its omission does not authorize claiming the
fixture was delivered. A V2.4 scope change requires PO approval and a revised
release manifest.

## 12. Release gates and ownership

For each release, DO verifies the assigned stories and dependencies; QA
publishes unit/integration/Playwright coverage and V1 regression results;
AR signs off every shipped scored content/rubric/recording; AX signs off
applicable user flows; PO accepts scope and child-safe wording. V2.1 is
internal-only and cannot present unreviewed content as scored assessment.

Required evidence:

1. CI green, V1 existing tests unchanged, no V1 `jh` mutation, ≥95% V2
   statement coverage across the production logic shipped in that release,
   and module branch reports.
2. Published immutable manifest with exact content, pack, rubric and media
   versions and review/rights approvals; no pending assessment item.
3. Offline first-install/update/rollback test, migration and backup restore
   rehearsal, and explicit error behavior for unavailable storage/audio.
4. Keyboard, assistive-technology, zoom, contrast, reduced-motion and Arabic
   rendering review; no unresolved critical accessibility defect.
5. Release note lists included/unavailable levels and skills, supported
   browsers, known limitations, rollback owner and package version.

**Rollback:** stop offering the affected V2 package/route, restore the previous
complete app/content package, preserve V2 databases and backup, and leave V1
untouched. If the prior app cannot read a newer DB schema, use its documented
pre-migration backup rather than silently deleting or downgrading data; notify
the parent if recovery is needed. Retain the release manifest and incident
evidence.
