# Corpus Analytics Report

Corpus `ar-reading-corpus-draft-1`, generated 2026-11-30T00:00:00.000Z. Source manifest
`sha256:8b871d5d4b57adf127f471d143363f0d0ea050322ccdfd530d5275035a3b054d`. Regenerate with `npm --prefix v2 run report:corpus`.

Heatmap legend: density cells are shaded relative to the largest value in the table
(`░` <25%, `▒` <50%, `▓` <75%, `█` ≥75%, `·` none); sufficiency cells are shaded against their target
(`█` target met, `▒` at least half, `░` below half, `·` none).

## Summary

- **Composition:** 11,294 records: 36 letters, 908 syllables, 1,771 lemmas, 4,272 surface forms, 375 phrases, 407 sentences, 2,762 prompts, 317 print examples, 73 stories, 373 questions.
- **Skills:** 109 skills across levels 0–13; every skill has teaching, practice, 2 check sets and the 2 required review sets.
- **Assessment:** every check supports at least 2 fresh sessions; 55 support exactly 2, so retakes are thin there.
- **Review:** 61 of 109 skills have all 5 fresh review sets; 48 lack fresh sets for some 7-, 14- or 30-day reviews.
- **Vocabulary:** 1,771 lemmas, 42.9% of them used in connected text.
- **Texts:** 73 stories, 407 sentences (211 of them verbal story sentences), 375 phrases.
- **Top risks:** no human approvals yet; media not produced or reviewed; review cycles 3–5 cannot always be fresh.
- **Data actions:** 39 skills need specific additions (section 11); the CV/CVV skills are at a hard ceiling.

## 1. Corpus composition

11,294 content records across 10 collections.

| Collection | Records | Reading role | Stimulus role | Skill-assigned | V1 imports |
| --- | --- | --- | --- | --- | --- |
| letters | 36 | 0 | 36 | 36 (100.0%) | 0 |
| syllables | 908 | 908 | 0 | 908 (100.0%) | 0 |
| lemmas | 1,771 | 0 | 1,771 | 1,771 (100.0%) | 130 |
| surface forms | 4,272 | 4,272 | 0 | 4,272 (100.0%) | 0 |
| phrases | 375 | 374 | 1 | 375 (100.0%) | 0 |
| sentences | 407 | 407 | 0 | 407 (100.0%) | 0 |
| prompts | 2,762 | 0 | 2,762 | 2,762 (100.0%) | 0 |
| print examples | 317 | 0 | 317 | 317 (100.0%) | 0 |
| stories | 73 | 73 | 0 | 73 (100.0%) | 0 |
| questions | 373 | 313 | 60 | 359 (96.2%) | 0 |

### Heatmap: collection × decoding level (level of the hardest skill needed to read the item)

| Collection | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| letters | ░ 36 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 36 |
| syllables | · 0 | · 0 | · 0 | ░ 81 | ░ 79 | ░ 748 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 908 |
| lemmas | · 0 | · 0 | · 0 | ░ 137 | ░ 71 | ░ 179 | ░ 60 | · 0 | · 0 | ▒ 1321 | ░ 3 | · 0 | · 0 | · 0 | 1,771 |
| surface forms | · 0 | · 0 | · 0 | ░ 137 | ░ 65 | ░ 711 | ░ 169 | · 0 | · 0 | █ 3190 | · 0 | · 0 | · 0 | · 0 | 4,272 |
| phrases | ░ 1 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | ░ 374 | · 0 | · 0 | · 0 | 375 |
| sentences | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | ░ 1 | ░ 406 | · 0 | · 0 | · 0 | 407 |
| prompts | █ 2762 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 2,762 |
| print examples | ░ 317 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 317 |
| stories | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | ░ 73 | · 0 | · 0 | · 0 | 73 |
| questions | · 0 | · 0 | · 0 | · 0 | · 0 | ░ 1 | · 0 | · 0 | · 0 | · 0 | ░ 372 | · 0 | · 0 | · 0 | 373 |

Most citation words sit at level 9 because their written case ending (tanwin) is a level-9 form; their reading twins and
pause forms without tanwin supply the lower-level decoding pools.

### Heatmap: collection × theme

Words carry the corpus theme; texts carry the runtime theme, which folds body and transport into daily-life.

| Collection | animals | body | daily-life | family | food | home | nature | school | transport | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| letters | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | ░ 36 | · 0 | 36 |
| syllables | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | ▒ 908 | · 0 | 908 |
| lemmas | ░ 110 | ░ 58 | ▒ 888 | ░ 130 | ░ 87 | ░ 120 | ░ 123 | ░ 220 | ░ 35 | 1,771 |
| surface forms | ░ 337 | ░ 171 | ▓ 1938 | ░ 320 | ░ 252 | ░ 354 | ░ 358 | ░ 422 | ░ 120 | 4,272 |
| phrases | ░ 48 | · 0 | ░ 63 | ░ 17 | ░ 46 | ░ 107 | ░ 63 | ░ 31 | · 0 | 375 |
| sentences | ░ 53 | · 0 | ░ 160 | ░ 74 | ░ 20 | ░ 13 | ░ 64 | ░ 23 | · 0 | 407 |
| prompts | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | █ 2762 | · 0 | 2,762 |
| print examples | ░ 44 | · 0 | ░ 118 | ░ 55 | ░ 19 | ░ 11 | ░ 53 | ░ 17 | · 0 | 317 |
| stories | ░ 16 | · 0 | ░ 3 | ░ 19 | ░ 7 | ░ 4 | ░ 18 | ░ 6 | · 0 | 73 |
| questions | ░ 55 | · 0 | ░ 144 | ░ 64 | ░ 26 | ░ 13 | ░ 42 | ░ 29 | · 0 | 373 |

## 2. Word family distribution

1,771 lemmas (citation forms) and 4,272 derived surface forms.
Familiarity: novel 1,641, familiar-v1-vocabulary 130. Gender: masculine 890, not-applicable 592, feminine 289.

| Surface forms per lemma | Lemmas |
| --- | --- |
| 0 | 16 |
| 1 | 667 |
| 2 | 545 |
| 4 | 200 |
| 5 | 343 |

Surface forms by type: read 1,743, def 782, pause 662, gen 543, acc 542 (read = reading twin of the citation form).

### Heatmap: semantic category × part of speech (lemmas)

| Category | adj | fn | n | name | num | v | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| action | · 0 | · 0 | · 0 | · 0 | · 0 | █ 476 | 476 |
| animal | · 0 | · 0 | ░ 110 | · 0 | · 0 | · 0 | 110 |
| body | · 0 | · 0 | ░ 58 | · 0 | · 0 | · 0 | 58 |
| clothing | · 0 | · 0 | ░ 27 | · 0 | · 0 | · 0 | 27 |
| color | ░ 20 | · 0 | ░ 2 | · 0 | · 0 | · 0 | 22 |
| daily | · 0 | · 0 | ░ 66 | · 0 | · 0 | · 0 | 66 |
| family | · 0 | · 0 | ░ 115 | ░ 15 | · 0 | · 0 | 130 |
| food | · 0 | · 0 | ░ 87 | · 0 | · 0 | · 0 | 87 |
| function | · 0 | ░ 80 | · 0 | · 0 | · 0 | · 0 | 80 |
| home | · 0 | · 0 | ░ 113 | · 0 | · 0 | · 0 | 113 |
| misc | · 0 | · 0 | ░ 58 | · 0 | · 0 | · 0 | 58 |
| nature | ░ 3 | · 0 | ▒ 120 | · 0 | · 0 | · 0 | 123 |
| number | ░ 2 | · 0 | ░ 2 | · 0 | ░ 15 | · 0 | 19 |
| place | · 0 | · 0 | ░ 38 | · 0 | · 0 | · 0 | 38 |
| quality | ▒ 184 | · 0 | · 0 | · 0 | · 0 | · 0 | 184 |
| school | · 0 | · 0 | ░ 99 | · 0 | · 0 | · 0 | 99 |
| time | ░ 1 | ░ 6 | ░ 32 | · 0 | · 0 | · 0 | 39 |
| toy | · 0 | · 0 | ░ 7 | · 0 | · 0 | · 0 | 7 |
| transport | · 0 | · 0 | ░ 35 | · 0 | · 0 | · 0 | 35 |

### Heatmap: part of speech × pause syllable count (lemmas)

| POS | 1 | 2 | 3 | 4 | 5 | Total |
| --- | --- | --- | --- | --- | --- | --- |
| adj | ░ 7 | ▒ 149 | ░ 49 | ░ 5 | · 0 | 210 |
| fn | ░ 38 | ░ 32 | ░ 14 | ░ 2 | · 0 | 86 |
| n | ▒ 212 | █ 535 | ▒ 198 | ░ 22 | ░ 2 | 969 |
| name | ░ 1 | ░ 12 | ░ 2 | · 0 | · 0 | 15 |
| num | · 0 | ░ 8 | ░ 6 | ░ 1 | · 0 | 15 |
| v | ░ 30 | ▓ 328 | ░ 106 | ░ 12 | · 0 | 476 |

### Lemmas per corpus theme (coverage target: 30)

| Theme | Lemmas |
| --- | --- |
| daily-life | █ 888 |
| school | █ 220 |
| family | █ 130 |
| nature | █ 123 |
| home | █ 120 |
| animals | █ 110 |
| food | █ 87 |
| body | █ 58 |
| transport | █ 35 |

### Vocabulary in connected text

760 of 1,771 lemmas (42.9%) appear in at least one phrase, sentence, story or question.
Used lemmas by part of speech: n 386, v 229, adj 79, fn 52, name 13, num 1.

| Most used word | Texts |
| --- | --- |
| مَاذَا (ar.word.what) | 182 |
| فِي (ar.word.in) | 180 |
| إِلَى (ar.word.to) | 90 |
| حَدَثَ (ar.word.happened) | 86 |
| أَيْنَ (ar.word.where) | 74 |
| عَلَى (ar.word.on) | 69 |
| هٰذِهِ (ar.word.this-f) | 60 |
| هٰذَا (ar.word.this) | 57 |
| مِنْ (ar.word.from) | 53 |
| أَيُّ (ar.word.which) | 53 |
| كَلِمَةٌ (ar.word.word) | 53 |
| اِسْمٌ (name) | 53 |
| أَوَّلًا (ar.word.firstly) | 45 |
| أَخِيرًا (ar.word.finally) | 43 |
| أَطْفَالٌ (ar.word.children) | 31 |

### Heatmap: letter × contextual form in citation words

Shaded cells are the forms each level-1 letter-recognition skill requires; the target (14) is 2 items per form for each
of the 7 planned sets (2 checks, 5 reviews). Unshaded counts are forms no recognition skill requires (hamza carriers and
other special forms are taught as level-9 forms instead).

| Letter | Isolated | Initial | Medial | Final |
| --- | --- | --- | --- | --- |
| ا alif | █ 152 | – | – | █ 435 |
| ب ba | 41 | █ 136 | █ 126 | █ 64 |
| ت ta | 40 | █ 89 | █ 95 | █ 73 |
| ث tha | 10 | █ 40 | ▒ 9 | ▒ 13 |
| ج jim | 9 | █ 94 | █ 29 | ▒ 10 |
| ح hha | 17 | █ 100 | █ 56 | █ 18 |
| خ kha | 11 | █ 64 | ▒ 10 | ▒ 11 |
| د dal | █ 85 | – | – | █ 123 |
| ذ dhal | █ 46 | – | – | █ 27 |
| ر ra | █ 185 | – | – | █ 298 |
| ز zay | █ 58 | – | – | █ 39 |
| س sin | 25 | █ 129 | █ 78 | █ 19 |
| ش shin | 5 | █ 66 | █ 25 | ▒ 9 |
| ص sad | 3 | █ 71 | █ 24 | ▒ 12 |
| ض dad | 5 | █ 43 | █ 20 | ▒ 12 |
| ط tta | 2 | █ 58 | █ 61 | █ 17 |
| ظ zza | 2 | █ 29 | █ 21 | █ 18 |
| ع ayn | 22 | █ 98 | █ 87 | █ 40 |
| غ ghayn | 3 | █ 47 | ▒ 13 | ▒ 10 |
| ف fa | 17 | █ 79 | █ 74 | █ 37 |
| ق qaf | 25 | █ 94 | █ 75 | █ 22 |
| ك kaf | 7 | █ 88 | █ 41 | █ 14 |
| ل lam | 33 | █ 104 | █ 136 | █ 81 |
| م mim | 30 | █ 198 | █ 111 | █ 53 |
| ن nun | 55 | █ 119 | █ 93 | █ 42 |
| ه ha | 10 | █ 67 | █ 52 | █ 31 |
| و waw | █ 82 | – | – | █ 127 |
| ي ya | 13 | █ 164 | █ 195 | █ 50 |
| ء hamza | 59 | – | – | – |
| أ hamza-alif-above | 127 | – | – | 17 |
| إ hamza-alif-below | 52 | – | – | – |
| آ alif-madda | 37 | – | – | 8 |
| ؤ hamza-waw | 7 | – | – | 37 |
| ئ hamza-ya | 1 | 37 | 13 | 2 |
| ة ta-marbuta | 75 | – | – | 206 |
| ى alif-maqsura | 23 | – | – | 34 |

## 3. Skill distribution

109 skills over 14 levels. "Eligible" counts distinct decodable candidates per skill
(one per lemma or unit identity).

| Level | Skills | Constructs | Eligible items | Min | Median | Max |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 3 | print-awareness | 317 | 73 | 109 | 135 |
| 1 | 28 | recognition | 5,960 | 67 | 190 | 568 |
| 2 | 27 | sound-mapping | 2,908 | 53 | 85 | 234 |
| 3 | 4 | sound-mapping | 243 | 54 | 54 | 81 |
| 4 | 3 | sound-mapping | 158 | 52 | 52 | 54 |
| 5 | 2 | decoding | 523 | 60 | 60 | 463 |
| 6 | 2 | recognition, decoding | 358 | 131 | 131 | 227 |
| 7 | 6 | decoding | 1,816 | 79 | 158 | 908 |
| 8 | 6 | recognition, decoding | 1,378 | 103 | 202 | 376 |
| 9 | 14 | decoding | 3,294 | 44 | 132 | 603 |
| 10 | 4 | connected-reading | 377 | 60 | 98 | 113 |
| 11 | 3 | connected-reading | 407 | 62 | 69 | 276 |
| 12 | 5 | reading-comprehension, listening-comprehension | 359 | 53 | 60 | 118 |
| 13 | 2 | fluency | 42 | 14 | 14 | 28 |

### Heatmap: skill × pool use

Targets per skill: eligible ≥ the full plan (teaching + practice + 7 sets), teaching 3, practice 10, 10 items per set
(fluency: 2 / 6 / 1). A1–A2 are the check sets, R1–R5 the review sets for days 1, 3, 7, 14 and 30. Alt columns
are spare check/review items in the blueprints.

| Skill | Lvl | Eligible | Teach | Practice | A1 | A2 | R1 | R2 | R3 | R4 | R5 | Alt check | Alt review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ar.print.text-vs-picture | 0 | ▒ 73 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 0 | 0 |
| ar.print.book-orientation | 0 | █ 135 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 26 | 26 |
| ar.print.line-direction | 0 | █ 109 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 13 | 13 |
| ar.recognize.alif | 1 | █ 568 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 243 | 242 |
| ar.recognize.ba | 1 | █ 360 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 139 | 138 |
| ar.recognize.ta | 1 | █ 276 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 97 | 96 |
| ar.recognize.tha | 1 | ▒ 67 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 7 | 7 |
| ar.recognize.jim | 1 | █ 141 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 39 | 39 |
| ar.recognize.hha | 1 | █ 190 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 54 | 53 |
| ar.recognize.kha | 1 | █ 95 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 16 | 16 |
| ar.recognize.dal | 1 | █ 206 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 62 | 61 |
| ar.recognize.dhal | 1 | ▒ 73 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 0 | 0 |
| ar.recognize.ra | 1 | █ 482 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 200 | 199 |
| ar.recognize.zay | 1 | █ 96 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 7 | 6 |
| ar.recognize.sin | 1 | █ 247 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 82 | 82 |
| ar.recognize.shin | 1 | █ 104 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 26 | 25 |
| ar.recognize.sad | 1 | █ 107 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 22 | 22 |
| ar.recognize.dad | 1 | ▒ 80 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 11 | 6 |
| ar.recognize.tta | 1 | █ 138 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 28 | 27 |
| ar.recognize.zza | 1 | ▒ 69 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 3 | 3 |
| ar.recognize.ayn | 1 | █ 246 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 82 | 81 |
| ar.recognize.ghayn | 1 | ▒ 73 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 5 | 5 |
| ar.recognize.fa | 1 | █ 204 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 61 | 60 |
| ar.recognize.qaf | 1 | █ 210 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 64 | 63 |
| ar.recognize.kaf | 1 | █ 147 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 37 | 37 |
| ar.recognize.lam | 1 | █ 344 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 131 | 130 |
| ar.recognize.mim | 1 | █ 373 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 145 | 145 |
| ar.recognize.nun | 1 | █ 298 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 108 | 107 |
| ar.recognize.ha | 1 | █ 157 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 37 | 37 |
| ar.recognize.waw | 1 | █ 207 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 62 | 62 |
| ar.recognize.ya | 1 | █ 402 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 160 | 159 |
| ar.sound.ba | 2 | █ 192 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 55 | 54 |
| ar.sound.ta | 2 | █ 179 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 48 | 48 |
| ar.sound.tha | 2 | ▒ 59 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 3 | 3 |
| ar.sound.jim | 2 | █ 85 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 1 | 1 |
| ar.sound.hha | 2 | █ 105 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 11 | 11 |
| ar.sound.kha | 2 | ▒ 67 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 2 | 2 |
| ar.sound.dal | 2 | █ 104 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 11 | 10 |
| ar.sound.dhal | 2 | ▒ 53 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 0 | 0 |
| ar.sound.ra | 2 | █ 216 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 67 | 66 |
| ar.sound.zay | 2 | ▒ 67 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 2 | 2 |
| ar.sound.sin | 2 | █ 118 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 18 | 17 |
| ar.sound.shin | 2 | ▒ 71 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 4 | 4 |
| ar.sound.sad | 2 | ▒ 78 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 3 | 2 |
| ar.sound.dad | 2 | ▒ 55 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 1 | 1 |
| ar.sound.tta | 2 | ▒ 68 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 3 | 2 |
| ar.sound.zza | 2 | ▒ 55 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 1 | 1 |
| ar.sound.ayn | 2 | █ 135 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 26 | 26 |
| ar.sound.ghayn | 2 | ▒ 59 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 3 | 3 |
| ar.sound.fa | 2 | █ 111 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 14 | 14 |
| ar.sound.qaf | 2 | █ 118 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 18 | 17 |
| ar.sound.kaf | 2 | ▒ 75 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 1 | 1 |
| ar.sound.lam | 2 | █ 177 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 47 | 47 |
| ar.sound.mim | 2 | █ 234 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 76 | 75 |
| ar.sound.nun | 2 | █ 170 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 44 | 43 |
| ar.sound.ha | 2 | █ 84 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 1 | 0 |
| ar.sound.waw | 2 | ▒ 61 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 4 | 4 |
| ar.sound.ya | 2 | █ 112 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 15 | 14 |
| ar.vowel.fatha-kasra | 3 | ▒ 54 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 1 | 0 |
| ar.vowel.fatha-damma | 3 | ▒ 54 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 1 | 0 |
| ar.vowel.kasra-damma | 3 | ▒ 54 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 1 | 0 |
| ar.vowel.three-way | 3 | ▒ 81 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 4 | 4 |
| ar.long.alif | 4 | ▒ 54 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 1 | 0 |
| ar.long.waw | 4 | ▒ 52 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 0 | 0 |
| ar.long.ya | 4 | ▒ 52 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 0 | 0 |
| ar.sukun.closed | 5 | █ 463 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 190 | 190 |
| ar.sukun.diphthong | 5 | ▒ 60 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 4 | 3 |
| ar.shadda.recognition | 6 | █ 227 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 72 | 72 |
| ar.shadda.decode | 6 | █ 131 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 24 | 24 |
| ar.blend.cv | 7 | ▒ 81 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 4 | 4 |
| ar.blend.cvv | 7 | ▒ 79 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 3 | 3 |
| ar.blend.cvc | 7 | █ 365 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 141 | 141 |
| ar.blend.cvvc | 7 | █ 225 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 71 | 71 |
| ar.blend.cvcc | 7 | █ 158 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 38 | 37 |
| ar.blend.mixed | 7 | █ 908 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 413 | 412 |
| ar.word.recognize-familiar | 8 | █ 130 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 24 | 23 |
| ar.decode.word.open | 8 | █ 202 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 60 | 59 |
| ar.decode.word.long-vowel | 8 | █ 376 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 147 | 146 |
| ar.decode.word.closed | 8 | █ 328 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 123 | 122 |
| ar.decode.word.shadda | 8 | █ 103 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 10 | 10 |
| ar.decode.word.mixed | 8 | █ 239 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 78 | 78 |
| ar.form.tanwin-damm | 9 | █ 603 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 260 | 260 |
| ar.form.tanwin-kasr | 9 | █ 543 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 230 | 230 |
| ar.form.tanwin-fath | 9 | █ 552 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 235 | 234 |
| ar.form.ta-marbuta | 9 | █ 221 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 69 | 69 |
| ar.form.hamza-alif-above | 9 | █ 132 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 25 | 24 |
| ar.form.hamzat-wasl | 9 | █ 155 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 36 | 36 |
| ar.form.lam-qamariyya | 9 | █ 427 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 172 | 172 |
| ar.form.lam-shamsiyya | 9 | █ 358 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 138 | 137 |
| ar.form.hamza-standalone | 9 | ▒ 54 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 1 | 0 |
| ar.form.alif-maqsura | 9 | ▒ 55 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 1 | 1 |
| ar.form.hamza-alif-below | 9 | ▒ 52 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 0 | 0 |
| ar.form.hamza-ya | 9 | ▒ 53 | █ 4 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 0 | 0 |
| ar.form.alif-madda | 9 | ▒ 45 | ▒ 2 | ░ 4 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 0 | 0 |
| ar.form.hamza-waw | 9 | ▒ 44 | ▒ 2 | ░ 3 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 0 | 0 |
| ar.connected.pause-vs-connected | 10 | █ 113 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | 20 | 20 |
| ar.connected.endings-in-context | 10 | █ 106 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 12 | 11 |
| ar.connected.wasl-across-words | 10 | █ 98 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 8 | 7 |
| ar.connected.phrase-grouping | 10 | ▒ 60 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 4 | 3 |
| ar.sentence.read-nominal | 11 | ▒ 69 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 3 | 3 |
| ar.sentence.read-verbal | 11 | █ 276 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 97 | 96 |
| ar.sentence.read-extended | 11 | ▒ 62 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 5 | 4 |
| ar.comp.word-meaning | 12 | ▒ 53 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 0 | 0 |
| ar.comp.sentence-meaning | 12 | █ 118 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | 18 | 17 |
| ar.comp.text-literal | 12 | ▒ 72 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | 5 | 4 |
| ar.comp.story-sequence | 12 | ▒ 56 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 2 | 1 |
| ar.comp.listening | 12 | ▒ 60 | █ 3 | █ 10 | █ 10 | █ 10 | █ 10 | █ 10 | · 0 | · 0 | · 0 | 4 | 3 |
| ar.fluency.familiar-passage | 13 | █ 28 | █ 2 | █ 6 | █ 1 | █ 1 | █ 1 | █ 1 | █ 1 | █ 1 | █ 1 | 7 | 6 |
| ar.fluency.new-passage | 13 | ▒ 14 | █ 2 | █ 6 | █ 1 | █ 1 | █ 1 | █ 1 | █ 1 | █ 1 | · 0 | 0 | 0 |

### Cross-skill exposure of scored items

8,047 distinct items are scored (check, review or alternate) in at least one skill.

| Skills scoring the same item | Items |
| --- | --- |
| 1 | 5,098 |
| 2 | 585 |
| 3 | 728 |
| 4 | 499 |
| 5 | 653 |
| 6+ | 484 |

| Most exposed item | Skills |
| --- | --- |
| هِلِيكُوبْتَرٌ (helicopter) | 11 |
| بُرْتُقَالِيٌّ (orange-color) | 11 |
| بُرْتُقَالٌ (orange-fruit) | 9 |
| مُسْتَيْقِظٌ (ar.word.awake-now) | 8 |
| عَصَافِيرُ (ar.word.birds-pl) | 8 |
| رَمَادِيٌّ (ar.word.grey) | 8 |
| عَنْكَبُوتٌ (ar.word.spider) | 8 |
| يَفْرَحُونَ (ar.word.they-rejoice) | 8 |
| صَدِيقَانِ (ar.word.two-friends) | 8 |
| عُصْفُورٌ (bird) | 8 |

## 4. Assessment sufficiency

Fresh sessions = how many successive, item-disjoint, feature-balanced sessions the live selector order can draw from
each check blueprint before it is exhausted (capped at 25). The release requires at least 2.

Every check blueprint supports at least 2 fresh sessions.

| Fresh check sessions | Skills |
| --- | --- |
| 2 | 55 |
| 3 | 11 |
| 4–5 | 8 |
| 6–10 | 18 |
| 11–24 | 13 |
| 25+ | 4 |

### Tightest check blueprints

| Skill | Items | Sessions | Tightest requirement (in check / per session) |
| --- | --- | --- | --- |
| ar.blend.cv | 24 | ▒ 2 | item count only |
| ar.blend.cvv | 23 | ▒ 2 | item count only |
| ar.comp.listening | 24 | ▒ 2 | item count only |
| ar.comp.story-sequence | 22 | ▒ 2 | sequence:first (11 / 3) |
| ar.comp.text-literal | 25 | ▒ 2 | question:character (5 / 2) |
| ar.comp.word-meaning | 20 | ▒ 2 | item count only |
| ar.connected.endings-in-context | 32 | ▒ 2 | connected-ending:tanwin (11 / 3) |
| ar.connected.pause-vs-connected | 40 | ▒ 2 | pause:tanwin-fath-long-a (5 / 2) |
| ar.connected.phrase-grouping | 24 | ▒ 2 | item count only |
| ar.connected.wasl-across-words | 28 | ▒ 2 | wasl-after:long (13 / 2) |
| ar.fluency.new-passage | 2 | ▒ 2 | item count only |
| ar.form.alif-madda | 20 | ▒ 2 | item count only |
| ar.form.alif-maqsura | 21 | ▒ 2 | item count only |
| ar.form.hamza-alif-below | 20 | ▒ 2 | item count only |
| ar.form.hamza-standalone | 21 | ▒ 2 | hamza-standalone:final (21 / 3) |
| ar.form.hamza-waw | 20 | ▒ 2 | hamza-waw:medial (20 / 3) |
| ar.form.hamza-ya | 20 | ▒ 2 | hamza-ya:medial (20 / 3) |
| ar.long.alif | 21 | ▒ 2 | length:short (10 / 4) |
| ar.long.waw | 20 | ▒ 2 | length:short (10 / 4) |
| ar.long.ya | 20 | ▒ 2 | length:short (10 / 4) |
| ar.print.text-vs-picture | 20 | ▒ 2 | target:text (10 / 3) |
| ar.recognize.dad | 31 | ▒ 2 | letter-form:dad:final (5 / 2) |
| ar.recognize.dhal | 20 | ▒ 2 | letter-form:dhal:final (4 / 2) |
| ar.recognize.ghayn | 25 | ▒ 2 | letter-form:ghayn:final (4 / 2) |
| ar.recognize.hha | 74 | ▒ 2 | letter-form:hha:final (5 / 2) |

## 5. Review set sufficiency

Each skill plans 5 fresh, disjoint review sets for the 1-, 3-, 7-, 14- and 30-day reviews. Sets 1–2 are required.

| Fresh review sets | Skills |
| --- | --- |
| 5 | 61 |
| 4 | 10 |
| 3 | 12 |
| 2 | 26 |

### Heatmap: level × review interval (skills with a fresh set / skills at level)

| Level | Day 1 | Day 3 | Day 7 | Day 14 | Day 30 |
| --- | --- | --- | --- | --- | --- |
| 0 | █ 3/3 | █ 3/3 | █ 3/3 | █ 3/3 | ▒ 2/3 |
| 1 | █ 28/28 | █ 28/28 | ▒ 26/28 | ▒ 20/28 | ▒ 18/28 |
| 2 | █ 27/27 | █ 27/27 | ▒ 21/27 | ▒ 17/27 | ▒ 15/27 |
| 3 | █ 4/4 | █ 4/4 | ░ 1/4 | ░ 1/4 | · 0/4 |
| 4 | █ 3/3 | █ 3/3 | · 0/3 | · 0/3 | · 0/3 |
| 5 | █ 2/2 | █ 2/2 | ▒ 1/2 | ▒ 1/2 | ▒ 1/2 |
| 6 | █ 2/2 | █ 2/2 | █ 2/2 | █ 2/2 | █ 2/2 |
| 7 | █ 6/6 | █ 6/6 | █ 6/6 | █ 6/6 | ▒ 4/6 |
| 8 | █ 6/6 | █ 6/6 | █ 6/6 | █ 6/6 | █ 6/6 |
| 9 | █ 14/14 | █ 14/14 | ▒ 8/14 | ▒ 8/14 | ▒ 8/14 |
| 10 | █ 4/4 | █ 4/4 | ▒ 3/4 | ▒ 3/4 | ▒ 2/4 |
| 11 | █ 3/3 | █ 3/3 | ▒ 2/3 | ░ 1/3 | ░ 1/3 |
| 12 | █ 5/5 | █ 5/5 | ░ 2/5 | ░ 1/5 | ░ 1/5 |
| 13 | █ 2/2 | █ 2/2 | █ 2/2 | █ 2/2 | ▒ 1/2 |

### Skills with missing review cycles (48)

| Skill | Sets | Missing days | Review blueprint sessions | Spare review items |
| --- | --- | --- | --- | --- |
| ar.comp.listening | 2/5 | 7, 14, 30 | 2 | 3 |
| ar.comp.story-sequence | 2/5 | 7, 14, 30 | 2 | 1 |
| ar.comp.word-meaning | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.connected.phrase-grouping | 2/5 | 7, 14, 30 | 2 | 3 |
| ar.form.alif-madda | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.form.alif-maqsura | 2/5 | 7, 14, 30 | 2 | 1 |
| ar.form.hamza-alif-below | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.form.hamza-standalone | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.form.hamza-waw | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.form.hamza-ya | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.long.alif | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.long.waw | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.long.ya | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.recognize.shin | 2/5 | 7, 14, 30 | 2 | 25 |
| ar.recognize.tha | 2/5 | 7, 14, 30 | 2 | 7 |
| ar.sentence.read-extended | 2/5 | 7, 14, 30 | 2 | 4 |
| ar.sound.dad | 2/5 | 7, 14, 30 | 2 | 1 |
| ar.sound.dhal | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.sound.ghayn | 2/5 | 7, 14, 30 | 2 | 3 |
| ar.sound.tha | 2/5 | 7, 14, 30 | 2 | 3 |
| ar.sound.waw | 2/5 | 7, 14, 30 | 2 | 4 |
| ar.sound.zza | 2/5 | 7, 14, 30 | 2 | 1 |
| ar.sukun.diphthong | 2/5 | 7, 14, 30 | 2 | 3 |
| ar.vowel.fatha-damma | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.vowel.fatha-kasra | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.vowel.kasra-damma | 2/5 | 7, 14, 30 | 2 | 0 |
| ar.comp.text-literal | 3/5 | 14, 30 | 3 | 4 |
| ar.recognize.dad | 3/5 | 14, 30 | 2 | 6 |
| ar.recognize.ghayn | 3/5 | 14, 30 | 2 | 5 |
| ar.recognize.jim | 3/5 | 14, 30 | 3 | 39 |
| ar.recognize.kha | 3/5 | 14, 30 | 2 | 16 |
| ar.recognize.sad | 3/5 | 14, 30 | 3 | 22 |
| ar.recognize.zza | 3/5 | 14, 30 | 3 | 3 |
| ar.sentence.read-nominal | 3/5 | 14, 30 | 3 | 3 |
| ar.sound.kha | 3/5 | 14, 30 | 3 | 2 |
| ar.sound.shin | 3/5 | 14, 30 | 3 | 4 |
| ar.sound.tta | 3/5 | 14, 30 | 3 | 2 |
| ar.sound.zay | 3/5 | 14, 30 | 3 | 2 |
| ar.blend.cv | 4/5 | 30 | 4 | 4 |
| ar.blend.cvv | 4/5 | 30 | 4 | 3 |
| ar.connected.pause-vs-connected | 4/5 | 30 | 4 | 20 |
| ar.fluency.new-passage | 4/5 | 30 | 4 | 0 |
| ar.print.text-vs-picture | 4/5 | 30 | 4 | 0 |
| ar.recognize.dhal | 4/5 | 30 | 4 | 0 |
| ar.recognize.kaf | 4/5 | 30 | 4 | 37 |
| ar.sound.kaf | 4/5 | 30 | 4 | 1 |
| ar.sound.sad | 4/5 | 30 | 4 | 2 |
| ar.vowel.three-way | 4/5 | 30 | 4 | 4 |

## 6. Story distribution

73 stories. Story types: micro (1–3 sentences), short, learning (longer, richer vocabulary).

### Heatmap: story group × story type

| Group | micro | short | learning | Total |
| --- | --- | --- | --- | --- |
| fluency | · 0 | ▒ 6 | ▒ 8 | 14 |
| listening | ░ 2 | ▒ 10 | ░ 3 | 15 |
| micro | ▓ 16 | · 0 | · 0 | 16 |
| reading | · 0 | █ 22 | ▒ 6 | 28 |

### Heatmap: theme × story group

| Theme | fluency | listening | micro | reading | Total |
| --- | --- | --- | --- | --- | --- |
| animals | ░ 2 | ▒ 3 | ▓ 5 | ▓ 6 | 16 |
| daily-life | ░ 2 | ░ 1 | · 0 | · 0 | 3 |
| family | ░ 2 | ▓ 5 | ░ 2 | █ 10 | 19 |
| food | ░ 1 | ░ 2 | ▒ 3 | ░ 1 | 7 |
| home | · 0 | ░ 1 | ░ 1 | ░ 2 | 4 |
| nature | ▓ 6 | ▒ 3 | ▒ 4 | ▓ 5 | 18 |
| school | ░ 1 | · 0 | ░ 1 | ▒ 4 | 6 |

### Story size by group (min / median / max)

| Group | Stories | Sentences | Tokens | Distinct words | Questions | Levels |
| --- | --- | --- | --- | --- | --- | --- |
| reading | 28 | 4 / 4 / 5 | 14 / 17 / 23 | 11 / 14 / 22 | 4 / 4 / 4 | 10 28 |
| listening | 15 | 4 / 4 / 5 | 13 / 17 / 22 | 12 / 15 / 17 | 4 / 4 / 4 | 10 15 |
| fluency | 14 | 4 / 4 / 5 | 15 / 17 / 24 | 12 / 14 / 19 | 1 / 1 / 1 | 10 14 |
| micro | 16 | 1 / 1 / 2 | 4 / 4 / 7 | 4 / 4 / 7 | 1 / 1 / 1 | 10 16 |

Stories without questions: none.

### Heatmap: comprehension question group × question type

| Group | character | location | object | sentence-meaning | sequence | time | word-meaning | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fluency | · 0 | ░ 6 | ░ 5 | · 0 | · 0 | ░ 3 | · 0 | 14 |
| listening | ░ 3 | ░ 11 | ░ 13 | · 0 | ▒ 30 | ░ 3 | · 0 | 60 |
| micro | ░ 1 | ░ 4 | ░ 11 | · 0 | · 0 | · 0 | · 0 | 16 |
| reading | ░ 16 | ░ 15 | ░ 21 | · 0 | ▒ 56 | ░ 4 | · 0 | 112 |
| sentence | · 0 | · 0 | · 0 | █ 118 | · 0 | · 0 | · 0 | 118 |
| word | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | ▒ 53 | 53 |

Questions not assigned to any skill: 14 (ar.question.story.new-morning.01, ar.question.story.spring-garden.01, ar.question.story.the-baker.01, ar.question.story.rain-plants.01, …).

## 7. Sentence distribution

407 sentences (standalone and story sentences) and 375 phrases.

### Heatmap: sentence type × origin

| Type | standalone | story | Total |
| --- | --- | --- | --- |
| extended | ░ 31 | ░ 31 | 62 |
| nominal | ░ 51 | ░ 18 | 69 |
| verbal | ▒ 65 | █ 211 | 276 |

### Heatmap: sentence type × length in words

| Type | 2 | 3 | 4 | 5 | 6 | 7 | 8+ | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| extended | · 0 | ░ 3 | ░ 9 | ░ 9 | ▒ 31 | ░ 6 | ░ 4 | 62 |
| nominal | ▒ 33 | ░ 23 | ░ 11 | ░ 2 | · 0 | · 0 | · 0 | 69 |
| verbal | ░ 5 | ▓ 82 | █ 117 | ▓ 72 | · 0 | · 0 | · 0 | 276 |

### Heatmap: sentence type × theme

| Type | animals | daily-life | family | food | home | nature | school | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| extended | ░ 6 | ▒ 34 | ░ 6 | ░ 1 | · 0 | ░ 10 | ░ 5 | 62 |
| nominal | ░ 5 | ▓ 52 | ░ 5 | · 0 | ░ 1 | ░ 2 | ░ 4 | 69 |
| verbal | ▓ 42 | █ 74 | █ 63 | ▒ 19 | ░ 12 | ▓ 52 | ░ 14 | 276 |

### Heatmap: sentence type × decoding level

| Type | 9 | 10 | Total |
| --- | --- | --- | --- |
| extended | · 0 | ░ 62 | 62 |
| nominal | ░ 1 | ░ 68 | 69 |
| verbal | · 0 | █ 276 | 276 |

| Type | With a meaning question | Assigned to a sentence-reading skill |
| --- | --- | --- |
| extended | 51 | 62 |
| nominal | 45 | 69 |
| verbal | 185 | 276 |

### Heatmap: phrase template × length in words

| Template | 2 | 3 | 4 | 5 | 6 | 7 | 8+ | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| from-the | ░ 10 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 10 |
| from-the-adj | · 0 | ░ 6 | · 0 | · 0 | · 0 | · 0 | · 0 | 6 |
| i-am | ░ 9 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 9 |
| idafa | ▒ 20 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 20 |
| in | ▓ 30 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 30 |
| in-the | ▒ 22 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 22 |
| in-the-adj | · 0 | ▒ 13 | · 0 | · 0 | · 0 | · 0 | · 0 | 13 |
| instruction | ░ 1 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 1 |
| noun-adj | █ 46 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 46 |
| on-the | ░ 10 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 10 |
| on-the-adj | · 0 | ░ 9 | · 0 | · 0 | · 0 | · 0 | · 0 | 9 |
| the-noun-adj | ▒ 20 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 20 |
| this | █ 45 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 45 |
| this-f | █ 45 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 45 |
| this-noun-adj | · 0 | ▓ 25 | · 0 | · 0 | · 0 | · 0 | · 0 | 25 |
| to-the | ▒ 15 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 15 |
| to-the-adj | · 0 | ░ 7 | · 0 | · 0 | · 0 | · 0 | · 0 | 7 |
| verb-object | █ 42 | · 0 | · 0 | · 0 | · 0 | · 0 | · 0 | 42 |

Near-duplicate sentences (QUA-004): 9, for example ar.sentence.nominal.018 ~ ar.sentence.nominal.005; ar.sentence.nominal.033 ~ ar.sentence.nominal.018; ar.sentence.story.layla-cat.03 ~ ar.sentence.verbal.002.
Homograph groups among citation words (QUA-003): 55.

## 8. Coverage heatmaps

Draft coverage of blocking cells: 100%. Coverage on approved content:
1.3% (nothing is approved yet). 116 warning cells.

### Heatmap: coverage family × draft status (all required cells)

| Family | complete | partial | missing | Total |
| --- | --- | --- | --- | --- |
| assessment-pool | ▒ 109 | · 0 | · 0 | 109 |
| forms | ░ 26 | · 0 | · 0 | 26 |
| letters | ░ 36 | · 0 | · 0 | 36 |
| levels | ░ 14 | · 0 | · 0 | 14 |
| media | ░ 69 | · 0 | · 0 | 69 |
| questions | ░ 7 | · 0 | · 0 | 7 |
| review-pool | █ 433 | · 0 | ▒ 112 | 545 |
| skill-pool | ▓ 323 | ░ 4 | · 0 | 327 |
| stories | ░ 6 | · 0 | · 0 | 6 |
| syllables | ░ 6 | · 0 | · 0 | 6 |
| themes | ░ 9 | · 0 | · 0 | 9 |

### Heatmap: coverage family × approved status

| Family | complete | partial | missing | Total |
| --- | --- | --- | --- | --- |
| assessment-pool | · 0 | · 0 | ░ 109 | 109 |
| forms | · 0 | · 0 | ░ 26 | 26 |
| letters | · 0 | · 0 | ░ 36 | 36 |
| levels | ░ 14 | · 0 | · 0 | 14 |
| media | ░ 1 | · 0 | ░ 68 | 69 |
| questions | · 0 | · 0 | ░ 7 | 7 |
| review-pool | · 0 | · 0 | █ 545 | 545 |
| skill-pool | · 0 | · 0 | ▓ 327 | 327 |
| stories | · 0 | · 0 | ░ 6 | 6 |
| syllables | · 0 | · 0 | ░ 6 | 6 |
| themes | · 0 | · 0 | ░ 9 | 9 |

### Heatmap: warning cells by level and kind

| Level | teaching-target | practice | review-cycle-3 | review-cycle-4 | review-cycle-5 | Total |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | · 0 | · 0 | · 0 | · 0 | ░ 1 | 1 |
| 1 | · 0 | · 0 | ░ 2 | ▓ 8 | █ 10 | 20 |
| 2 | · 0 | · 0 | ▓ 6 | █ 10 | █ 12 | 28 |
| 3 | · 0 | · 0 | ▒ 3 | ▒ 3 | ▒ 4 | 10 |
| 4 | · 0 | · 0 | ▒ 3 | ▒ 3 | ▒ 3 | 9 |
| 5 | · 0 | · 0 | ░ 1 | ░ 1 | ░ 1 | 3 |
| 7 | · 0 | · 0 | · 0 | · 0 | ░ 2 | 2 |
| 9 | ░ 2 | ░ 2 | ▓ 6 | ▓ 6 | ▓ 6 | 22 |
| 10 | · 0 | · 0 | ░ 1 | ░ 1 | ░ 2 | 4 |
| 11 | · 0 | · 0 | ░ 1 | ░ 2 | ░ 2 | 5 |
| 12 | · 0 | · 0 | ▒ 3 | ▒ 4 | ▒ 4 | 11 |
| 13 | · 0 | · 0 | · 0 | · 0 | ░ 1 | 1 |

### Heatmap: audio assets by speech context × status

| Context | draft | reviewed | rejected | Total |
| --- | --- | --- | --- | --- |
| connected | ▒ 1771 | · 0 | · 0 | 1,771 |
| isolated | █ 6079 | · 0 | · 0 | 6,079 |
| phrase | ▓ 3990 | · 0 | · 0 | 3,990 |
| syllable | ░ 908 | · 0 | · 0 | 908 |

Illustrations by status: pending 904.

| Gate metric | Value |
| --- | --- |
| schemaValidity | 100 |
| integrityValidity | 100 |
| curriculumValidity | 100 |
| assessmentValidity | 0 |
| reviewValidity | 0 |
| coverageValidity | 1.3 |
| blockerCount | 0 |
| humanApproval | 0 |
| mediaReadiness | 1.45 |

## 9. Skills with the weakest inventories

Ranked by missing review sets, missing teaching/practice items, items below the full plan and feature deficits,
offset by retake headroom. "Ceiling" marks skills that already use every possible syllable of their pattern.

| # | Skill | Lvl | Eligible / plan | Review sets missing | Check sessions | Limiting factor |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | ar.form.hamza-waw | 9 | 44 / 83 | 3 | 2 | inventory: 44 eligible items, 83 needed for the full plan |
| 2 | ar.form.alif-madda | 9 | 45 / 83 | 3 | 2 | inventory: 45 eligible items, 83 needed for the full plan |
| 3 | ar.long.waw (ceiling) | 4 | 52 / 83 | 3 | 2 | length:short: 26 pooled, 28 needed for 7 sets |
| 4 | ar.long.ya (ceiling) | 4 | 52 / 83 | 3 | 2 | length:short: 26 pooled, 28 needed for 7 sets |
| 5 | ar.long.alif (ceiling) | 4 | 54 / 83 | 3 | 2 | length:short: 27 pooled, 28 needed for 7 sets |
| 6 | ar.vowel.fatha-damma (ceiling) | 3 | 54 / 83 | 3 | 2 | vowel:a: 27 pooled, 28 needed for 7 sets |
| 7 | ar.vowel.fatha-kasra (ceiling) | 3 | 54 / 83 | 3 | 2 | vowel:a: 27 pooled, 28 needed for 7 sets |
| 8 | ar.vowel.kasra-damma (ceiling) | 3 | 54 / 83 | 3 | 2 | vowel:i: 27 pooled, 28 needed for 7 sets |
| 9 | ar.form.hamza-alif-below | 9 | 52 / 83 | 3 | 2 | inventory: 52 eligible items, 83 needed for the full plan |
| 10 | ar.recognize.tha | 1 | 67 / 83 | 3 | 2 | letter-form:tha:medial: 9 pooled, 14 needed for 7 sets |
| 11 | ar.comp.word-meaning | 12 | 53 / 83 | 3 | 2 | inventory: 53 eligible items, 83 needed for the full plan |
| 12 | ar.form.hamza-ya | 9 | 53 / 83 | 3 | 2 | inventory: 53 eligible items, 83 needed for the full plan |
| 13 | ar.sound.dhal | 2 | 53 / 83 | 3 | 2 | inventory: 53 eligible items, 83 needed for the full plan |
| 14 | ar.form.hamza-standalone | 9 | 54 / 83 | 3 | 2 | inventory: 54 eligible items, 83 needed for the full plan |
| 15 | ar.form.alif-maqsura | 9 | 55 / 83 | 3 | 2 | inventory: 55 eligible items, 83 needed for the full plan |
| 16 | ar.sound.dad | 2 | 55 / 83 | 3 | 2 | inventory: 55 eligible items, 83 needed for the full plan |
| 17 | ar.sound.zza | 2 | 55 / 83 | 3 | 2 | inventory: 55 eligible items, 83 needed for the full plan |
| 18 | ar.comp.story-sequence | 12 | 56 / 83 | 3 | 2 | inventory: 56 eligible items, 83 needed for the full plan |
| 19 | ar.sound.ghayn | 2 | 59 / 83 | 3 | 2 | inventory: 59 eligible items, 83 needed for the full plan |
| 20 | ar.sound.tha | 2 | 59 / 83 | 3 | 2 | inventory: 59 eligible items, 83 needed for the full plan |

## 10. Top risks

| ID | Severity | Risk | Evidence | Impact |
| --- | --- | --- | --- | --- |
| R1 | High | No human approvals yet | 11,294 items × 7 review dimensions = 79,058 pending decisions; human approval metric 0%. | Nothing can be published; review throughput is the critical path. |
| R2 | High | Media not produced or reviewed | 12,748 audio assets in draft, 904 illustration briefs without images; media readiness 1.45%. | 35 sound-mapping and listening skills cannot run without reviewed audio. |
| R3 | High | Review cycles 3–5 cannot always be fresh | 48 of 109 skills lack a fresh set for the 7-, 14- or 30-day review (26 have only the required 2 sets). | Long-interval retention reviews would be unavailable or would repeat items for those skills. |
| R4 | Medium | Syllable inventories at the combinatorial ceiling | ar.vowel.fatha-kasra, ar.vowel.fatha-damma, ar.vowel.kasra-damma, ar.vowel.three-way, ar.long.alif, ar.long.waw, ar.long.ya, ar.blend.cv, ar.blend.cvv already use every possible CV/CVV syllable. | Their late review gaps cannot be closed with more data. |
| R5 | Medium | Thin retake headroom on some checks | 66 check blueprints support at most 3 fresh sessions (minimum: 2). | Learners who fail repeatedly will exhaust fresh check items quickly. |
| R6 | Medium | Cross-skill item exposure | 2,364 scored items appear in 3+ skills' sets; هِلِيكُوبْتَرٌ (helicopter) is scored in 11 skills. | Familiarity from one skill can inflate scores on another (recognized, not decoded). |
| R7 | Medium | Few fluency passages | ar.fluency.familiar-passage: 28 passages, 9 check sessions; ar.fluency.new-passage: 14 passages, 2 check sessions | Fluency evidence needs 2 passages per check; retakes and reviews exhaust passages fast. |
| R8 | Medium | Most vocabulary never appears in connected text | 1,011 of 1,771 lemmas (57.1%) occur in no phrase, sentence, story or question. | Weak bridge from word decoding to sentence reading and word-meaning comprehension. |
| R9 | Medium | Generated forms and templated phrases need careful review | 4,272 generated surface forms (definite, case and pause forms) and 375 template phrases. | Higher rejection risk in spelling, grammar and naturalness review than authored text. |
| R10 | Low | Near-duplicate sentences and homographs | 9 sentence pairs differ by one word; 55 homograph groups. | Possible answer leakage between sets and reviewer confusion. |
| R11 | Low | Theme imbalance in the lexicon | Smallest lemma themes: transport 35, body 58; largest: daily-life 888. | Less variety in concrete, picturable vocabulary for early levels. |

## 11. Data improvement recommendations

Data-only changes: author new source content in `tools/corpus/source/` and rebuild. No architecture or curriculum
changes are implied. Counts close each gap to the full plan (2 check sets + 5 review sets); new items must still be
decodable for the skill, so add them in the vocabulary and forms the skill and its prerequisites already teach.

### Per-skill inventory additions (39 skills)

| Skill | Lvl | Review sets missing | Add |
| --- | --- | --- | --- |
| ar.recognize.shin | 1 | 3 | +6 words with ش in final form |
| ar.recognize.tha | 1 | 3 | +5 words with ث in medial form; +4 words with ث in final form; +7 other short words containing ث |
| ar.sound.dad | 2 | 3 | +28 words whose first or last sound is ض |
| ar.sound.dhal | 2 | 3 | +30 words whose first or last sound is ذ |
| ar.sound.ghayn | 2 | 3 | +24 words whose first or last sound is غ |
| ar.sound.tha | 2 | 3 | +24 words whose first or last sound is ث |
| ar.sound.waw | 2 | 3 | +22 words whose first or last sound is و |
| ar.sound.zza | 2 | 3 | +28 words whose first or last sound is ظ |
| ar.sukun.diphthong | 5 | 3 | +23 /aw/ or /ay/ syllables drawn from decodable words |
| ar.form.alif-madda | 9 | 3 | +38 decodable words written with آ |
| ar.form.alif-maqsura | 9 | 3 | +28 decodable words written with ى |
| ar.form.hamza-alif-below | 9 | 3 | +31 decodable words written with إ |
| ar.form.hamza-standalone | 9 | 3 | +29 decodable words written with ء |
| ar.form.hamza-waw | 9 | 3 | +39 decodable words written with ؤ |
| ar.form.hamza-ya | 9 | 3 | +30 decodable words written with ئ |
| ar.connected.phrase-grouping | 10 | 3 | +23 decodable phrases of 3+ words |
| ar.sentence.read-extended | 11 | 3 | +21 extended sentences |
| ar.comp.listening | 12 | 3 | +23 listening questions (each new listening story adds 4) |
| ar.comp.story-sequence | 12 | 3 | +27 story-sequence questions (each new 4–5 sentence reading story adds 2) |
| ar.comp.word-meaning | 12 | 3 | +30 word-meaning questions on picturable lemmas |
| ar.recognize.dad | 1 | 2 | +2 words with ض in final form; +1 other short words containing ض |
| ar.recognize.ghayn | 1 | 2 | +1 words with غ in medial form; +4 words with غ in final form; +5 other short words containing غ |
| ar.recognize.jim | 1 | 2 | +4 words with ج in final form |
| ar.recognize.kha | 1 | 2 | +4 words with خ in medial form; +3 words with خ in final form |
| ar.recognize.sad | 1 | 2 | +3 words with ص in final form |
| ar.recognize.zza | 1 | 2 | +14 short words containing ظ |
| ar.sound.kha | 2 | 2 | +16 words whose first or last sound is خ |
| ar.sound.shin | 2 | 2 | +12 words whose first or last sound is ش |
| ar.sound.tta | 2 | 2 | +15 words whose first or last sound is ط |
| ar.sound.zay | 2 | 2 | +16 words whose first or last sound is ز |
| ar.sentence.read-nominal | 11 | 2 | +14 nominal sentences |
| ar.comp.text-literal | 12 | 2 | +11 literal questions on reading or micro stories |
| ar.print.text-vs-picture | 0 | 1 | +10 illustrated story pages |
| ar.recognize.dhal | 1 | 1 | +10 short words containing ذ |
| ar.recognize.kaf | 1 | 1 | +1 words with ك in final form |
| ar.sound.kaf | 2 | 1 | +8 words whose first or last sound is ك |
| ar.sound.sad | 2 | 1 | +5 words whose first or last sound is ص |
| ar.connected.pause-vs-connected | 10 | 1 | +1 phrases whose pause form shows tanwin fath long a |
| ar.fluency.new-passage | 13 | 1 | +1 fluency passages of 4+ sentences |

Not data-fixable (syllable ceiling): ar.vowel.fatha-kasra (2/5 review sets), ar.vowel.fatha-damma (2/5 review sets), ar.vowel.kasra-damma (2/5 review sets), ar.vowel.three-way (4/5 review sets), ar.long.alif (2/5 review sets), ar.long.waw (2/5 review sets), ar.long.ya (2/5 review sets), ar.blend.cv (4/5 review sets), ar.blend.cvv (4/5 review sets).
These skills already use every CV/CVV syllable that is decodable at their level; keep their late-cycle warnings visible.

### Corpus-wide additions

1. Vocabulary in text: write sentences and micro-stories that use the 1,011 lemmas absent from connected text,
   starting with lemmas already in decoding and recognition sets, so word decoding links to sentence reading.
2. Themes: add concrete, picturable lemmas to the thinnest themes (transport 35, body 58, food 87).
3. Questions: add questions of the scarcest types (listening character 3, listening time 3, reading character 16, reading time 4) so literal and listening sets can
   balance question types instead of leaning on object and sequence questions.
4. Near-duplicates: rewrite the 9 sentence pairs that differ by one word, and give the
   55 homograph groups distinct vocalized contexts or reviewer notes.
5. Exposure: when adding recognition and sound items, prefer new short words over long words that already contain many
   letters (the most exposed item is scored in 11 skills).
6. Media: record or approve local TTS audio first for sound-mapping prompts, listening passages and spoken sound-position
   prompts, then produce illustrations for print-awareness pages and covers.
