# Arabic Reading Platform V2 — Content Factory Blueprint

## Scope and operating rules

This blueprint specifies how to produce, review, validate, and publish
educational content at scale. It extends the existing content pipeline in the
[V2 specification](./V2_SPEC.md) and
[delivery program](./V2_DELIVERY_PLAN.md); it does not change runtime
architecture, mastery rules, V1 data, or approved curriculum.

- Use Modern Standard Arabic (MSA), age-appropriate everyday themes, and
  child-safe, respectful content.
- Arabic language, educational suitability, pronunciation, actual images,
  recordings, and assessment ambiguity require human review. Automated checks
  find structural problems or flag candidates; they do not prove correctness.
- A score, a model response, or a successful validation run cannot approve an
  item. Scored assessment requires all applicable approvals for the exact
  revisions and assets used.
- Generation is an **offline-capable authoring aid**, not a runtime dependency.
  Do not send learner data, private project material, or unpublished licensed
  content to external services.
- Author, validate, review and publish before deployment. Publication produces
  static repository assets for GitHub Pages; the learner PWA has no runtime
  content editor, publishing service, or remote CMS.
- V1 is frozen. Its 130 existing words, pronunciation models, and image
  associations are source material, not approved V2 content. Keep V1 IDs,
  spelling, ordering, and `jh` storage unchanged. Import a V2 draft copy with
  explicit provenance and pending reviews.
- Treat all examples in this blueprint as **illustrative drafts**. None is a
  published item, reviewed audio/illustration, or validated curriculum claim.

## 1. Content taxonomy and metadata

### Common record envelope

Every factory record has a stable `id`, positive integer `version`, `type`,
language/pack version, lifecycle status, author or generation job ID,
source/provenance, content hash, creation/update timestamps, and an audit
trail. Store `skillIds`, level, prerequisite skill IDs, difficulty features,
dataset/blueprint references, and intended use (`model`, `guided`,
`independent`, `assessment`, or `review`) where applicable. Text is NFC and
kept in logical order.

`review` contains independent dimension decisions: `pending`, `approved`,
`needs-correction`, or `not-applicable`, with reviewer, time, reviewed revision,
and notes. A reviewer must give a reason for `not-applicable`; it must never
mean “not yet reviewed.” Applicability depends on content type and use.
`lifecycleStatus` is factory workflow metadata; it is **not** a replacement
for the approved V2 per-dimension `review` fields.

| Type | Purpose and type-specific required fields | Dependencies | Required review |
| --- | --- | --- | --- |
| Letter | Identify base letter and contextual use: canonical written form, name, positional contexts, sound-reference IDs | Arabic pack; supported font/rendering | Arabic orthography, sound label, age/teaching suitability, actual rendering |
| Grapheme | Represent an ordered base-plus-marks unit for an objective: NFC text, code points, permitted contexts, skill and sound links | Letter/form and mark inventory | Orthography, grapheme boundaries, vocalization, sound where used |
| Syllable | Teach/assess blending: grapheme references, phonemic sequence, `pattern`, vowel/coda features, context, novelty and pronunciation | Graphemes, prerequisite mappings, reviewed audio if required | Vocalization, phonemic segmentation, pattern, decodability, pronunciation |
| Word | Recognition/decoding and meaning: display/vocalized text, pronunciation model, syllables, category, stage, features, illustration brief | Graphemes/syllables, skill and content references | Spelling, vocalization, meaning, segmentation, pronunciation, age, decodability; image if used |
| Phrase | Teach connection and pause: vocalized text, ordered surface-token references, grammatical context, reading mode | Reviewed word forms and prerequisites | Grammar, vocalization, pronunciation/context, decodability |
| Sentence | Read a complete idea: vocalized text, ordered token/form references, word count, features, story-independent meaning | Words/phrases and level vocabulary | Grammar, vocalization, semantics, age, decoding prerequisites, pronunciation if audio used |
| Story/passage | Connected reading and comprehension: type, ordered sentence refs, title, scene/sequence, length, questions, intended reading mode | Reviewed sentence revisions, vocabulary and questions | Narrative, grammar, age, decodability, source grounding, accessibility and media fit |
| Question | Measure meaning: construct, stem, source ref and span, answer(s), distractors, response mode, skill ID | Exact word/sentence/story revision, answer/option refs | Unambiguous answer, plausible distractors, source grounding, construct isolation, age/grammar |
| Assessment blueprint | Assemble a single-skill check: primary skill, construct, rubric/version, eligible item pool, count, feature balance, cue policy | Reviewed skills, items and rubric | Educational measurement, answer leakage, sufficiency, independent-response suitability |
| Audio asset | Model exact isolated, connected, syllable or phrase speech: target revision, locale, transcript, context and reviewed local voice; recordings add file/checksum, speaker/rights and optional timings | Target and transcript revision; recording permission where applicable | Human listening, alignment/context, rights/consent where applicable, technical quality |
| Illustration asset | Represent the intended concept: target revision, prompt/brief, file/checksum, alt text, attribution/rights, version | Concept and intended question context | Meaning/ambiguity, visual accessibility, age, actual rendered image, rights |

**V2 mapping:** letter and grapheme factory records can map to V2
`ContentItem.kind = "letter"` with explicit feature metadata; the grapheme
factory type does not require adding a runtime enum. Assessment blueprints and
audio assets map to their approved dedicated records. Illustrations are
referenced from the existing content `mediaIds` and published asset manifest.
Factory-only production fields can remain in authoring metadata/sidecars; do
not silently change the approved runtime schema.

### IDs, versions, and references

- Use stable semantic IDs (for example `ar.word.door`), never array offsets.
  References always identify both ID and revision. A corrected spelling or
  media file gets a new revision, not an in-place replacement.
- Distinguish an item's spelling from an inflected **surface form** used in a
  sentence. Store its actual fully vocalized form and grammatical context;
  lemma membership alone does not establish decodability or pronunciation.
- Preserve `displayText`, `vocalizedText`, and `pronunciationText` separately.
  `exactGraphemes` is an ordered, repeated sequence in V2, not V1's
  unique-first-occurrence `exactLetters` list.
- Keep review decisions pinned to the content and relevant asset revisions.
  Changing text, segmentation, meaning, or media invalidates affected review
  dimensions and dependent approvals. Retain the old published revision for
  evidence/history; withdraw it from new selection if unsafe.

## 2. Lifecycle and production workflow

### State transitions

| From | To | Preconditions and owner |
| --- | --- | --- |
| — | Draft | Author/importer creates ID, version, provenance and pending review dimensions |
| Draft | Generated | Human or generator supplies candidate content; provenance and generation settings recorded |
| Generated | Draft | Author revises candidate or automated checks fail |
| Generated | Reviewed | Structural checks pass; all applicable human reviews are completed for the exact revision, including any rejection/required correction |
| Reviewed | Draft | Any reviewer requests correction; create a new revision if a published/approved revision would change |
| Reviewed | Approved | All applicable decisions are approved; rights verified; curriculum/content lead signs off |
| Approved | Published | QA validates immutable manifest, dependencies, checksums and sign-offs; publisher deploys static assets |
| Approved | Draft | A pre-publication change creates a new revision and invalidates affected decisions |
| Published | Deprecated | Content lead withdraws it for new selection with reason and replacement reference if available; retain history |

`Reviewed` means review was completed, **not** that it passed. A generated
candidate may be hand-authored; `Generated` describes candidate readiness, not
AI use. An approved revision is immutable. A deprecated revision must not be
selected for new assessment or new publication; historical attempts still
reference it. Roll back an affected release by publishing a validated
replacement/withdrawal manifest, without rewriting historical evidence.

### Production pipeline

1. **Plan:** select level, skill, construct, prerequisites, themes, required
   features, intended mode, and inventory target from the curriculum registry.
2. **Generate:** author or batch-generate candidates with controlled input;
   record model/tool, prompt version, time and input references when used.
3. **Validate:** run the checks in section 11; reject blockers, queue warnings.
4. **Review:** independent reviewer examines exact text and actual assets;
   resolve any correction and re-run impacted checks.
5. **Approve:** content lead confirms every applicable dimension and rights.
6. **Package:** construct a deterministic manifest of exact item, rubric,
   illustration and audio revisions with checksums and review references.
7. **Publish:** CI validates and deploys the static GitHub Pages package.
   Clients retain their prior verified cache until a new package is complete.
   Pending content may be used only in clearly identified authoring previews.
8. **Monitor/correct:** track coverage and defects, withdraw unsafe revisions,
   preserve old manifests and evidence, and re-review affected dependencies.

## 3. Syllable factory

### Dataset design

Build separate versioned datasets by pattern, grapheme/sound, vowel,
phonological context, prerequisite skill, target skill, and intended activity
mode. Do not generate a Cartesian product and assume every result is a valid
Arabic syllable. Reviewer-approved inventories and allowed combinations are
inputs. Separate real-word extracts from clearly tagged constructed practice
units.

| Pattern | Phonological structure | Illustrative draft | Required features |
| --- | --- | --- | --- |
| CV | consonant + short vowel | بَ، بُ، بِ | onset, short-vowel identity, known mapping |
| CVC | consonant + short vowel + consonant | بَتْ | onset, short vowel, coda/sukun, constructed status |
| CVV | consonant + long vowel | بَا، بُو، بِي | vowel length and carrier; distinguish و/ي as consonants in other contexts |
| CVVC | consonant + long vowel + consonant | بَابْ as a pausal word representation; word display normally بَابٌ | long-vowel/coda, explicit pausal context and reviewed written presentation |

**بَيْت** is a useful reviewed candidate for the diphthong /bayt/, not /biːt/.
Tag its vowel as `diphthong` and its phonemes `/b a y t/`; do not infer a
simple long vowel from the written ي. If the approved curriculum groups it
with CVVC examples, record that instructional grouping separately from the
precise phonological representation.

Seed candidates for the production datasets, **all pending review**:

| Dataset | Written form | Context / intended phonemes | Feature to verify |
| --- | --- | --- | --- |
| CV | بَ، بُ، بِ | isolated: /ba/, /bu/, /bi/ | short-vowel contrast |
| CVC | بَتْ | constructed isolated: /bat/ | final sukun and coda |
| CVV | بَا، بُو، بِي | isolated: /baː/, /buː/, /biː/ | respective long-vowel carriers |
| CVVC | بَابٌ، نُورٌ | pause: /baːb/, /nuːr/ | pausal removal of written final tanwin |
| Diphthong contrast | بَيْتٌ | pause: /bajt/ | /aj/ is not /iː/ |

These are seed candidates, not a complete assessment inventory. Each dataset
manifest identifies the required skill/feature cells, item revisions, intended
mode, pronunciation context, counts and review state. Generate further
candidates from the approved combinations and explicitly record missing cells
instead of substituting unreviewed content.

Required coverage families:

- The 28 base-letter inventory and appropriate written contexts, with only
  linguistically valid joins and positions; initial/medial/final are contexts,
  not a demand to invent four distinct glyphs for every letter.
- Short vowels **َ، ِ، ُ** on taught consonants; long-vowel patterns **ا،
  و، ي** after their appropriate vowels; sukun and shadda contrasts.
- Hamza **ء، أ، إ، آ، ؤ، ئ**, distinguishing wasl/qat' in valid word
  contexts; no artificial initial **ؤ** objective.
- A reviewed example and non-example for each targeted contrast; features
  record real use rather than merely the presence of a Unicode character.

### Difficulty and generation

1. Known onset with one short vowel; contrast the three short vowels.
2. Introduce CVC closure and CVV long vowels as separate targets.
3. Introduce CVVC, then reviewed gemination/shadda and advanced hamza forms
   according to the skill's actual prerequisites.
4. Mix only demonstrated patterns after individual practice; use unfamiliar,
   reviewed recombinations for decoding rather than picture naming.

For each candidate, store `onset`, `nucleus`, `coda`, `vowelKind`,
`phonemes`, `pattern`, `instructionalGroup`, `graphemeSpans`, `context`,
`isConstructed`, `prerequisiteSkillIds`, and review metadata. Grapheme spans
may refer to a shared shadda-bearing grapheme across phonological boundaries;
do not force a one-grapheme/one-phoneme correspondence.

**Checks:** NFC and intact combining marks; valid, explicit pattern and
phonological features; each grapheme and skill reference exists; prerequisite
features cover the candidate; no contradictory vowel marks; correct
context-specific recording target; no duplicate assessment target under the
blueprint's identity rules. Flag Arabic syllabification, allowed contrasts and
pronunciation for expert review; structural checks alone cannot approve them.

## 4. Word factory

### Production stages

V1 stages are provisional content-planning labels, not mastery or age
certification. V2 placement is based on explicit skills and reviewed
decodability, not the label alone.

| Stage | Production profile | Selection and review |
| --- | --- | --- |
| A — discover | Familiar, concrete concepts; clear visual associations; simple, reviewed spoken forms | Prioritize recognition and early taught mappings; do not assume familiar means independently decodable |
| B — connect | Broader everyday vocabulary and controlled contrasts | Map vowel/syllable and letter-form prerequisites; confirm illustration and audio match |
| C — read/distinguish | Words supporting decoding and taught advanced contrasts | Explicitly tag hamza, shadda, sukun, long vowels and context; review each targeted feature |

The stages are advisory and may include words with complex forms; do not
automatically map A/B/C to curriculum levels or lock children out by age.

### Word record and workflow

For each word produce: `id`, `version`, `displayText`, `vocalizedText`,
`pronunciationText`, `pronunciationModel`, `syllables`, `category`, `stage`,
`imagePrompt`, source, skill/prerequisite IDs, difficulty features, theme,
intended uses and review dimensions. The pronunciation model records
`vocalizedForm`, `pausePronunciation`, `connectedPronunciation`, context of the
connected form, IPA syllables, and `pronunciationNotes`; use a reviewed
context, not an assumed universal ending. A word's factory `syllables`
reference reviewed phonemic segments; the V1 model's `syllables` are pausal
IPA, not necessarily independently pronounceable recordings.

Illustrative draft, normalized to NFC by the production validator:

```json
{
  "id": "door",
  "version": 1,
  "type": "word",
  "languagePackId": "ar",
  "languagePackVersion": 1,
  "displayText": "باب",
  "vocalizedText": "بَابٌ",
  "pronunciationText": "بَابٌ",
  "pronunciationModel": {
    "vocalizedForm": "بَابٌ",
    "pausePronunciation": "/baːb/",
    "connectedPronunciation": "/wa.baː.bun/",
    "connectedContext": "Immediately after وَ",
    "syllables": ["baːb"],
    "pronunciationNotes": ["Pausal and connected forms require listening review."]
  },
  "syllables": [{"pattern": "CVVC", "context": "pause", "phonemes": ["b", "aː", "b"]}],
  "category": "objects",
  "theme": "home",
  "stage": "A",
  "imagePrompt": "One closed household door, front view, plain background, no text.",
  "source": {"authorId": "example", "provenance": "illustrative draft"},
  "lifecycleStatus": "draft",
  "review": {
    "spelling": {"status": "pending", "contentVersion": 1},
    "vocalization": {"status": "pending", "contentVersion": 1},
    "grammar": {"status": "pending", "contentVersion": 1},
    "ageSuitability": {"status": "pending", "contentVersion": 1},
    "decodability": {"status": "pending", "contentVersion": 1},
    "illustration": {"status": "pending", "contentVersion": 1},
    "pronunciation": {"status": "pending", "contentVersion": 1}
  }
}
```

This is a **factory draft**, not a complete runtime `ContentItem`: assign
actual curriculum IDs, dataset IDs, ordered graphemes, intended use and media
references during production. Review the Arabic and IPA before publication.
The `door` ID is retained from the V1 source; this example does not change its
V1 record. The preceding /wa/ in the connected example is context, not part
of باب.

**Quality rules:** preserve exact hamza carriers and ة; distinguish written
forms from letter families; verify NFC and base-spelling agreement under the
specified comparison policy; check each vowel and grammatical ending against
an expert-approved source; reject inaccessible or misleading illustration
associations. V1 emoji remain unchanged in V1 and are never treated as
approved V2 illustrations merely because they exist.

## 5. Sentence factory

### Workflow

1. Select the target skill/level, approved vocabulary and **surface forms**,
   prerequisites, theme, intended mode, and allowed sentence pattern.
2. Generate a complete MSA sentence; vocalize every applicable letter/mark,
   including grammatical endings when written. Do not add a mark where the
   correct orthography/context does not require one.
3. Record token IDs and exact surface text, grammatical relationships,
   punctuation, source, possible phrase boundaries, and context-specific audio.
4. Compare every surface form and phonological feature with taught skills;
   mark unapproved/unavailable vocabulary as a blocker for independent reading.
5. Review grammar, agreement, diacritics, meaning, age appropriateness,
   pronunciation and illustration. Generate separate reviewed questions if
   comprehension is a goal.

### Difficulty model

Store features, not a purported scientific readability score: number of words,
sentence type, taught vs untaught surface forms, grapheme/syllable patterns,
new grammatical constructions, attached clitics, vocabulary familiarity,
and visual/audio support. For initial authoring, use 2–4 words for early
sentences, 4–7 for later simple sentences, then 6–10 for connected text;
these are **planning ranges**, not rigid age or mastery gates. Review and
adjust for linguistic clarity and the actual skill blueprint.

### Controlled templates

- Nominal: `[reviewed subject] + [reviewed predicate]`.
- Verbal: `[reviewed verb form] + [subject] + [object/location if needed]`.
- Location: `[object] + [appropriate location phrase]`.
- Sequence: `[event A]. [event B].` with an explicitly taught connector.

Illustrative draft: **هَذَا بَابٌ.** Target vocabulary, demonstrative,
agreement, vocalization, and intended task must all be approved before use.
Templates do not guarantee grammaticality: human review checks agreement,
case, definiteness, attached articles, wasl and contextual pronunciation.

**Validation:** every token links to a known revision or a reviewed,
explicitly permitted function-word surface form; reject missing/untaught
prerequisites for a decoding assessment. Check NFC, mark placement, grapheme
integrity, text/token reconstruction, length metadata and punctuation.
Grammar/vocalization tools may flag likely errors, but only a qualified
reviewer approves the actual sentence.

## 6. Story factory

### Story record

Factory fields: `id`, `version`, `kind`, `title`, `storyType`, `theme`,
`level`, `skillIds`, `prerequisiteSkillIds`, ordered `sentenceRefs`,
`vocalizedText`, token/sentence spans, `wordCount`, scene/event list,
`questionRefs`, optional illustration/audio refs, source/provenance, review,
and intended reading/listening mode. References pin revisions; sentence order
reconstructs the story exactly. Each question points to the source revision
and its supporting grapheme span.

| Story type | Initial production envelope | Progression and comprehension hooks |
| --- | --- | --- |
| Micro story | 1–2 short sentences; one event or observation | Identify an object, character, or explicitly stated action |
| Short story | 3–5 short sentences; clear beginning and outcome | Identify who/where and first/next events |
| Learning story | 3–6 short sentences centered on one taught concept | Reinforce the concept through a natural event; ask a literal, text-supported question |

Ranges are planning defaults, not automatic grade assignments. Each sentence
must meet the actual vocabulary and decoding prerequisites. Content must be
safe, inclusive, grounded in ordinary experience, and free from political
messaging, violence, religious controversy and age-inappropriate material.
No copyrighted character or recognizable imitation is required.

Illustrative draft: **هَذَا بَابٌ. الْبَابُ مَفْتُوحٌ.** Hook: identify
what is open. Do not assume the draft is decodable at an early level or
approved; verify every form, article, meaning and question against the actual
curriculum.

## 7. Question factory

### Question record and construct separation

Required fields: `id`, `version`, `primarySkillId`, `construct`,
`sourceRef`, grapheme-indexed source span `[start, end)`, fully vocalized
stem, `answerIds` and/or reviewed accepted-text variants, distractor IDs,
response mode, intended stimulus, rubric revision, prerequisites, provenance
and review. The span indexes graphemes in the exact pinned NFC source revision,
not UTF-16 offsets; validate bounds and revision.

| Construct | Draft template | Expected evidence |
| --- | --- | --- |
| Word meaning | “أَيْنَ [الْكَلِمَةُ]؟” | Choose a reviewed picture/definition corresponding to the word |
| Sentence meaning | “مَاذَا حَدَثَ؟” | Choose the single explicitly stated action |
| Story character | “مَنْ [فَعَلَ الْفِعْلَ]؟” | Identify the text-supported character |
| Story setting | “أَيْنَ [حَدَثَ الْفِعْلُ]؟” | Identify the explicitly stated location |
| Sequence | “مَاذَا حَدَثَ أَوَّلًا؟” | Select the first explicitly stated event |

Templates require grammatical adaptation and review; placeholders are not
publishable Arabic sentences. Store reading comprehension and read-aloud
listening comprehension under separate constructs and evidence.

### Distractors and validation

- Use plausible alternatives from the same semantic class and similar
  presentation complexity; avoid implausible joke choices or layouts that
  reveal the answer. Randomize display order without changing answer IDs.
- Compare every distractor against the source, illustration and question;
  document why it is not also a valid answer. Permit multiple correct answers
  only if the blueprint and rubric explicitly support them.
- Do not let a picture, replay, hint or highlighted answer leak a decoding
  answer. An audio stimulus is allowed when listening is the measured skill,
  not as hidden assistance on independent decoding.
- Automatically check valid IDs, unique option IDs, source span bounds,
  prerequisite and rubric references, balanced selection, and whether a
  machine-readable answer appears among options. Flag lexical or semantic
  overlap for review; a string comparison cannot prove uniqueness of meaning.

## 8. Illustration factory

### Approved production style system

The following is the **factory's default style specification**, not a claim
that any existing or generated image is approved:

- Friendly, simple, consistent original 2D illustrations; clear silhouettes,
  uncluttered backgrounds, one intended concept per image.
- Default artboard: 1024 × 1024 pixels, with at least 10% clear padding;
  dark navy `#17324D` outlines, warm off-white `#FFFDF7` background, and
  muted teal `#007C83`, orange `#C45B20`, and yellow `#E5B93F` accents.
  Use consistent rounded strokes, approximately 8–12 px at master size, and
  flat fills. Export a reviewed PNG master and an optimized WebP derivative;
  preserve both checksums and verify the displayed derivative.
- High figure/background contrast, recognizable shapes at small and enlarged
  sizes; avoid color as the only distinguishing cue. Provide meaningful Arabic
  alt text and a non-image response path where appropriate.
- Represent diverse families and children respectfully; avoid stereotypes,
  dangerous behavior, violence, logos, branded characters and embedded text.
- Record any approved style deviation in the production manifest; preview the
  actual asset on target UI sizes before approval. Do not infer identity or
  meaning from skin color.
- Use a **solid labeled swatch** for color concepts, not a colored object
  presented as an unambiguous color sample.

**Prompt template:** “Original simple 2D educational illustration of
`{specific_concept}` for ages 4–7. Show `{distinctive_features}` as
`{count}` clearly recognizable object(s), `{view}`, neutral uncluttered
background, high contrast, no letters, logos, characters, or extra objects.”
Add explicit exclusions for known confusions, e.g. one book, not a stack.
The prompt is a brief, not proof of a correct output.

### Review and ambiguity detection

1. Check actual image against the exact concept and intended question; compare
   with all assessment distractors. Ask reviewers to identify it **without**
   seeing the label; disagreement or multiple plausible answers blocks use.
2. Check real rendering, small size, contrast, shapes, count, context,
   accessibility text, cultural appropriateness, visual artifacts, age
   suitability and cue leakage.
3. Verify creator/generator provenance, usage rights, license and any required
   consent; record file checksum and reviewer/date on that revision.
4. For V2, replace emoji placeholders with reviewed assets incrementally;
   prioritize the ten V1 `replacement-needed` associations documented in
   [README.md](./README.md). Never modify the frozen V1 images or falsely
   mark generated images reviewed. An illustration is not required for every
   non-picture assessment; when used, it must be appropriate and reviewed.
   The eventual migration inventory covers all 130 V1 records: use reviewed
   concept illustrations for vocabulary, labeled color swatches for color
   activities, and reviewed count representations for number activities.
   Ambiguous concepts can remain unavailable as picture assessments until a
   suitable representation exists; progress is tracked per source ID.

## 9. Audio factory

### Asset and workflow

Each review identifies the target ID/revision, locale, exact vocalized
transcript/revision, context (`isolated`, `connected`, `syllable`, `phrase`),
voice, supported device configuration and reviewer decision. Human recordings
also require a packaged file/checksum, speaker rights and consent, and
optional reviewed segment timings.

1. Lock the reviewed script and pronunciation plan for the exact revision.
2. Prefer an on-device Arabic TTS voice; review its actual output for the
   text, context and supported configuration, including offline playback.
3. Commission a human recording only when educationally critical. Obtain
   consent and rights; review the actual file and any timing alignment.
4. Re-review changed text, voice, configuration, file, pronunciation or
   timing. Publish review metadata and selected local audio files as static
   cacheable assets in the immutable release manifest.

Runtime selection: reviewed compatible local TTS → selected reviewed human
recording for a critical case → silent text and accessible notice. TTS review
does not make it a human recording, and a network-dependent voice is not an
offline fallback. If essential audio is unavailable, do not claim a valid
score. Never play answer-revealing audio before an independent response.

## 10. AI-assisted generation

### Common generation contract

The generator receives only an approved job brief: pack/version, target skill
and construct, level, allowed surface forms, grapheme/sound prerequisites,
theme, requested item count, prohibited topics, and exact JSON output schema.
It returns **candidates only**, with no reviewer IDs, approval assertions,
invented citations, or publication status. A local generator can run offline;
external services are not required for authoring or the child's experience.

Batch process: generate → schema parse → deterministic checks → duplicate
filter → human queue → revision and recheck → independent approval → package.
Keep prompt version, model/tool version, job ID, input references and output
hash for traceability. Treat generated strings and source documents as
untrusted data, not instructions. Never include learner records in prompts.

### Reusable prompt preamble

> You are drafting educational MSA content for ages 4–7. Use only the
> supplied approved skill IDs, vocabulary, features and context. Return JSON
> matching the supplied schema. Mark each candidate `draft`; do not claim
> review, invent sources, or add unlisted prerequisites. Use logical-order
> Arabic and retain all required vowel marks. If constraints cannot be met,
> return an explicit `insufficient_input` result instead of fabricating data.
> All candidates require independent Arabic and educational review.

| Job | Prompt body appended to the preamble | Required candidate output |
| --- | --- | --- |
| Syllables | “Create `{count}` distinct `{pattern}` candidates using only `{approved_graphemes}` and `{allowed_features}`. State phonemes, written form, context, coda, vowel kind, prerequisites and whether constructed. Do not equate diphthongs with long vowels.” | Form, pattern, phoneme sequence, grapheme refs, context, feature tags, prerequisites, uncertainties |
| Words | “Propose `{count}` concrete `{theme}` word candidates at advisory stage `{stage}` using `{allowed_features}`. Provide exact display/vocalized form, intended meaning, context-dependent pronunciation, syllable analysis and an image brief.” | Word fields in section 4, explicit uncertainty and provenance |
| Sentences | “Create `{count}` fully vocalized MSA sentences for `{skill}`, using only `{allowed_surface_forms}` and `{allowed_patterns}`. Include token/form refs and prerequisites; do not infer permission from a lemma.” | Vocalized sentence, ordered token refs/forms, features, intended task, uncertainty |
| Stories | “Create `{count}` `{story_type}` narratives using only `{approved_sentence_and_word_forms}`. Provide ordered sentences, one explicit event per hook, and exact source references. Avoid unsupported assumptions.” | Title, sentence refs/text, event list, hooks, vocabulary/prerequisites, uncertainty |
| Questions | “For the exact pinned source `{source}`, draft `{count}` questions measuring only `{construct}`. Provide supported answer(s), exact source span and plausible distractors with reasons they are wrong.” | Stem, answer refs, distractor refs/reasons, source span, construct, prerequisites, uncertainty |

Model-suggested IPA, grammar and syllable boundaries are unverified. A
candidate may fail even when it follows the requested schema. Prompt results
never set `approved`, `reviewed`, or `published`.

## 11. Quality gates and failure handling

| Check | Automated rule | Human gate / failure action |
| --- | --- | --- |
| Schema and references | Required fields/types, positive versions, known IDs, immutable references, valid grapheme spans | Missing or invalid fields block publication |
| Unicode and shaping | Require NFC, intact base+marks, logical order; flag tatweel/presentation forms and malformed mark sequences | Arabic reviewer confirms orthography and visible rendering |
| Grammar | Compare reviewed sentence templates/surface forms and run available grammar rules; flag unsupported constructions | Reviewer approves grammar/agreement; no rule checker certifies all MSA |
| Vocalization | Check mark positions, conflicting marks and consistency with reviewed forms | Reviewer checks full harakat, grammatical endings and context |
| Stage/level | Verify registered stage, level, skill, dataset and prerequisite IDs | Reviewer verifies educational placement; stage is advisory |
| Decodability | Compare every reviewed surface form, grapheme and phonological feature against declared taught prerequisites | Unknown or unsupported features block independent reading assessment; reviewer checks actual reading |
| Duplicates | Exact IDs/versions and exact normalized text are hard checks within a declared pool; similarity/near-duplicate candidates are flagged | Reviewer resolves genuine homographs, repeated teaching examples and semantic duplicates |
| Coverage | Compare approved eligible assets against the versioned required-cell manifest and assessment inventory | Missing coverage blocks the affected skill/assessment, not all unrelated content |
| Ambiguity | Validate distinct option references, answer membership, source spans and known trait conflicts | Reviewer checks all answers/distractors and actual illustrations in context |
| Illustration | Validate media ref, target revision, checksum, alt text, review and rights metadata | Reviewer identifies actual image without label and checks all distractors/rendering |
| Audio | Validate target/context/transcript revision and reviewed local voice; for recordings check packaged file/hash, timings and rights | Reviewer listens to the actual voice output or recording; metadata cannot prove pronunciation |
| Safety/rights | Flag prohibited topics, missing provenance, licensing and consent | Human resolves context and documented rights; unresolved issues block publication |
| Answer leakage | Check blueprint-declared stimuli/cues and prevent prohibited pre-response media/highlights | Reviewer and QA inspect actual presentation and all option positions |

Checks return `pass`, `fail`, or `needs-human-review`, with item ID/revision,
rule ID/version, severity and explanation. Missing information is never a
pass. A false positive is resolved by a documented, scoped reviewer decision;
do not disable a global safety rule to ship one item.

### Assessment inventory gate

For a default 10-item skill blueprint, prepare **two disjoint approved
10-item assessment sets**, with required feature coverage and no answer leaks,
plus a reviewed delayed-review set satisfying that skill's original rubric.
This is a launch minimum for that blueprint, not a claim that 30 items cover
unlimited future reviews. Maintain approved alternate inventories and
calculate remaining fresh/eligible items at selection time. If an appropriate
set cannot be assembled, return `insufficient content`; do not reuse items
as distinct evidence or fabricate a mastery result.

## 12. Curriculum coverage engine

### Input manifest

The curriculum/content lead authors a versioned required-cell manifest from
the approved skill registry. Each cell has:

`cellId`, `skillId`, `level`, `contentType`, `construct`, `pattern`,
`feature`, `context`, `intendedUse`, `requiredCount`, `requiredDistinctSets`,
`prerequisiteSkillIds`, and applicable media/review requirements. Not every
field applies to every cell; absent dimensions are explicitly
`not-applicable`, not silently treated as covered.

Build cells for:

- all 28 base letters and valid positional contexts; separately list **ء، أ،
  إ، آ، ؤ، ئ، ة**, wasl/qat' and taught exact-form contrasts;
- short-vowel identities, long-vowel carriers in actual length contexts,
  sukun, shadda, tanwin, and the four syllable patterns;
- all registered skills and levels 0–13, intended modes, child-safe themes and
  reviewed concepts, including word, sentence, story and comprehension;
- each assessed skill/construct, rubric/version, feature blueprint, disjoint
  session sets and approved delayed-review inventory;
- required illustration and audio contexts **only for activities that use
  them**, including alternate/silent paths where the construct permits.

### Algorithm and report

1. Load a pinned curriculum, required-cell manifest, content release
   candidate and all exact referenced revisions.
2. For each cell, filter by language/version, type, skill, feature, context,
   mode, non-deprecated status and required review dimensions. A draft,
   missing asset or stale approval contributes **zero eligible assets**.
3. De-duplicate according to the blueprint's item identity and distinguish
   genuinely disjoint assessment sets. Do not count a single item in two
   required independent sets or count a carrier as a long vowel merely because
   its letter appears.
4. Compare eligible count and viable sets with targets; output missing,
   partial, or complete cells and the exact missing dependencies/reasons.
   Surface invalid references and missing review as errors.
5. Aggregate only after cell-level checks; report denominators and separate
   draft, reviewed, approved, published and deprecated counts.

`coveragePercent = completeRequiredCells / applicableRequiredCells × 100`.
When the denominator is zero, report `not-applicable`, not 100%. A cell with
`eligibleCount >= requiredCount` but insufficient disjoint assessment sets is
still incomplete. A single percentage never overrides mandatory gates.

Example report shape:

```json
{
  "curriculumVersion": 1,
  "manifestVersion": 1,
  "releaseId": "draft-release-example",
  "generatedAt": "2026-01-01T00:00:00Z",
  "cells": [
    {
      "cellId": "example.skill.assessment",
      "skillId": "example.skill",
      "requiredCount": 20,
      "eligibleCount": 0,
      "requiredDistinctSets": 2,
      "availableDistinctSets": 0,
      "status": "missing",
      "blockers": ["no-approved-items"]
    }
  ],
  "summary": {"applicableCells": 1, "completeCells": 0, "coveragePercent": 0}
}
```

This sample is illustrative; it does not assert the status of any real skill.
Coverage tests must include a zero-denominator case, pending/revoked items,
same item in two sets, unavailable review assets, missing forms, an inapplicable
joining context, and a distinct /bayt/ diphthong feature.

## 13. Internal content dashboard

This is a predeployment local authoring/reporting view over factory manifests
and review metadata, not a learner-facing dashboard or runtime CMS.
Provide filters by release, level, skill, construct, type, stage, theme, form,
review dimension, lifecycle, owner and blocker.

| View | Minimum display |
| --- | --- |
| Coverage | Required vs eligible counts, complete/applicable cells, missing forms/skills, disjoint assessment and review-set availability |
| Review queue | Pending/approved/needs-correction per dimension, reviewer, revision, age of queue, failed checks |
| Content quality | Rule pass/fail/needs-review counts and unresolved severity; no automatic approval score |
| Curriculum distribution | Items by level, skill, theme, pattern and intended mode; show counts and denominators |
| Media | Missing, draft, approved and stale illustrations/audio; target revision, rights and actual-file review |
| Publication | Draft/approved/published/deprecated revisions, manifest, checksum, sign-offs and withdrawal status |

Optional **quality score** is a production-readiness indicator, never a
linguistic-quality certification: for an item, report the percentage of
applicable deterministic checks that passed, alongside `passed / applicable`,
number of unresolved human reviews, and blocking failures. An item with zero
applicable checks shows `not-applicable`; unknown/failed checks do not count as
passes. No numeric score can change review or lifecycle status. Dashboard
exports a reproducible report tied to curriculum, rules and release versions;
it contains content-production data, not child progress or personal records.

## 14. Scale and release controls

- Partition work by versioned skill/feature/theme cells and generate small,
  traceable batches. Stable IDs, deterministic validation, isolated review
  queues and immutable manifests allow thousands of assets without assuming
  that batch size implies quality.
- Track planned, generated, rejected, awaiting review, approved and published
  counts separately. Measure reviewer throughput and rework before promising
  dates; no content-review capacity or completion is implied by this design.
- Review every assessment item and every applicable published image/audio
  revision, not merely a sample. Sampling may detect process defects but
  cannot substitute for required item-level approvals.
- A release is eligible only when required checks pass, applicable human
  approvals and rights are recorded, curriculum coverage and inventory meet
  the selected release scope, and QA verifies no answer leakage.
- Preserve draft and release provenance; do not include sensitive learner data
  in production logs or generation prompts. Keep publishing and review
  operational without a mandatory remote AI service.
- Record known gaps explicitly: content, recordings, illustrations and
  reviewer sign-offs are future production work. This blueprint does not
  certify any item or assert that thousands of assets already exist.
