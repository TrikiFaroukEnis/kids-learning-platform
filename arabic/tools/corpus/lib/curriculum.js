import { BASE_LETTERS, CONSONANTS } from './arabic.js';

const PACK = Object.freeze({ languagePackId: 'ar', languagePackVersion: 1 });

const ACCURACY_OUTCOMES = Object.freeze([
  { value: 'correct', label: 'صحيح' },
  { value: 'incorrect', label: 'غير صحيح' }
]);

export const RUBRICS = Object.freeze([
  accuracyRubric('ar.rubric.print-awareness', 'print-awareness', 'adult-observed', 8, 'Adult records whether the child points to the correct text region, title, first page or next word.',
    'هل أشار الطفل إلى الموضع الصحيح دون مساعدة؟'),
  accuracyRubric('ar.rubric.letter-recognition', 'recognition', 'choice', 9, '85% letter-recognition threshold: at least 9/10 per session.'),
  accuracyRubric('ar.rubric.recognition', 'recognition', 'choice', 8, 'At least 8/10 independent first responses per session.'),
  accuracyRubric('ar.rubric.familiar-word-reading', 'recognition', 'adult-observed', 8, 'Adult marks whether each familiar word is read correctly at sight on the first attempt; pictures only after the response.',
    'هل قرأ الطفل الكلمة المألوفة قراءة صحيحة من المحاولة الأولى؟'),
  accuracyRubric('ar.rubric.sound-mapping', 'sound-mapping', 'choice', 8, 'At least 80% first-response accuracy per assessed mapping.'),
  accuracyRubric('ar.rubric.decoding', 'decoding', 'adult-observed', 8, 'Adult marks each first oral reading accurate or not; no model or highlight before response.',
    'هل قرأ الطفل المقطع أو الكلمة قراءة صحيحة من المحاولة الأولى؟'),
  accuracyRubric('ar.rubric.connected-reading', 'connected-reading', 'adult-observed', 8, 'Phrase read preserving taught word identities, connection and pause.',
    'هل قرأ الطفل العبارة موصولة مع الوقف الصحيح من المحاولة الأولى؟'),
  accuracyRubric('ar.rubric.reading-comprehension', 'reading-comprehension', 'choice', 8, 'Text-grounded answer selected after independent reading; reported separately from reading accuracy.'),
  accuracyRubric('ar.rubric.listening-comprehension', 'listening-comprehension', 'choice', 8, 'Answer selected after a standardized read-aloud; never reported as reading.'),
  {
    id: 'ar.rubric.fluency', version: 1, construct: 'fluency',
    evidence: {
      type: 'dimensions', itemsPerSession: 1, minimumPassing: 1,
      dimensions: [
        fluencyDimension('accuracy', 'دقة القراءة', ['most-words-accurate'], [
          ['most-words-accurate', 'معظم الكلمات صحيحة'], ['some-miscues', 'بعض الأخطاء'], ['many-miscues', 'أخطاء كثيرة']]),
        fluencyDimension('phrasing', 'القراءة في عبارات', ['meaningful-phrases', 'partly-phrased'], [
          ['meaningful-phrases', 'عبارات ذات معنى'], ['partly-phrased', 'عبارات جزئية'], ['word-by-word', 'كلمة كلمة']]),
        fluencyDimension('self-correction', 'التصحيح الذاتي', ['self-corrects', 'sometimes'], [
          ['self-corrects', 'يصحح أخطاءه'], ['sometimes', 'يصحح أحيانًا'], ['rarely', 'نادرًا ما يصحح']])
      ]
    },
    review: { status: 'pending' },
    authoring: {
      responseMode: 'adult-observed', timing: 'not-recorded',
      description: 'Accuracy, phrasing and self-correction rated separately per passage; elapsed time is never scored.'
    }
  }
]);

function fluencyDimension(id, label, passingValues, scale) {
  return { id, label, options: scale.map(([value, optionLabel]) => ({ value, label: optionLabel })), passingValues };
}

function accuracyRubric(id, construct, responseMode, minimumCorrect, description, observationLabel) {
  const evidence = { type: 'accuracy', itemsPerSession: 10, minimumCorrect };
  if (observationLabel) evidence.observation = { label: observationLabel, options: ACCURACY_OUTCOMES };
  return {
    id, version: 1, construct, evidence,
    review: { status: 'pending' },
    authoring: { responseMode, description, firstResponseOnly: true, minimumSessions: 2, minimumHoursBetweenSessions: 24 }
  };
}

export const rubricResponseMode = rubricId => RUBRICS.find(entry => entry.id === rubricId).authoring.responseMode;
export const rubricItemCount = rubricId => RUBRICS.find(entry => entry.id === rubricId).evidence.itemsPerSession;

export const TEACHING_RULES = Object.freeze([
  ['ar.teach.model-guided-independent', 'Model, then guided practice with cues, then a distinct independent check.'],
  ['ar.teach.no-answer-cue-before-response', 'No picture, highlight, replay or answer audio before the first independent response.'],
  ['ar.teach.exact-form-only', 'Hamza carriers, ة and ى are distinct written forms; family matching is never silent normalization.'],
  ['ar.teach.one-contrast-at-a-time', 'Introduce one contrast at a time and vary one feature per step.'],
  ['ar.teach.fade-segmentation', 'Visible segmentation is guided support only and is faded before independent evidence.'],
  ['ar.teach.pictures-after-response', 'Pictures are revealed after a decoding response, never as a cue.'],
  ['ar.teach.real-word-contexts', 'Positional forms are taught in real words; no invented glyph shapes.'],
  ['ar.teach.pausal-context-explicit', 'Pausal and connected forms are modelled in an explicit context.'],
  ['ar.teach.permitted-function-words', 'Demonstratives with dagger alif are introduced as reviewed, permitted function-word surface forms.'],
  ['ar.teach.read-aloud-is-listening', 'Read-aloud support measures listening comprehension only.'],
  ['ar.teach.no-speed-criterion', 'Fluency practice uses rereading and modelling; no timers or words-per-minute goals.']
].map(([id, description]) => ({ id, version: 1, description })));

const LONG_VOWELS = [['alif', 'a', 'ا'], ['waw', 'u', 'و'], ['ya', 'i', 'ي']];
const VOWEL_PAIRS = [['fatha-kasra', ['a', 'i']], ['fatha-damma', ['a', 'u']], ['kasra-damma', ['i', 'u']],
  ['three-way', ['a', 'i', 'u']]];
export const BLEND_PATTERNS = ['cv', 'cvv', 'cvc', 'cvvc', 'cvcc', 'mixed'];
export const DECODE_WORD_SKILLS = ['open', 'long-vowel', 'closed', 'shadda', 'mixed'];

/** Level-9 forms in teaching order; each form's items may contain only earlier forms. */
export const ADVANCED_FORMS = Object.freeze([
  ['tanwin-damm', 'tanwin-u', 'Read dammatan (ـٌ) as /un/ in its written context.'],
  ['tanwin-kasr', 'tanwin-i', 'Read kasratan (ـٍ) as /in/ in its written context.'],
  ['tanwin-fath', 'tanwin-a', 'Read fathatan (ـً / ـًا) as /an/ and its pausal /aː/.'],
  ['ta-marbuta', 'ta-marbuta', 'Read ة as /t/ when connected and /h/ in pause; never confuse ة with ت or ه.'],
  ['hamza-alif-above', 'hamza-alif-above', 'Read hamza on alif above (أ) in initial, medial and final positions.'],
  ['hamzat-wasl', 'hamzat-wasl', 'Contrast hamzat al-wasl (pronounced only at the start) with hamzat al-qatʿ (أ، إ).'],
  ['lam-qamariyya', 'lam-qamariyya', 'Read the article with a moon letter: the lam is pronounced (الْقَمَرُ).'],
  ['lam-shamsiyya', 'lam-shamsiyya', 'Read the article with a sun letter: the lam assimilates into the doubled letter (الشَّمْسُ).'],
  ['hamza-standalone', 'hamza-standalone', 'Read the standalone hamza (ء) as /ʔ/.'],
  ['alif-maqsura', 'alif-maqsura', 'Read alif maqsura (ى) as long /aː/ after fathah.'],
  ['hamza-alif-below', 'hamza-alif-below', 'Read hamza under alif (إ) as /ʔi/.'],
  ['hamza-ya', 'hamza-ya', 'Read hamza on a ya seat (ئ) as /ʔ/.'],
  ['alif-madda', 'alif-madda', 'Read alif madda (آ) as /ʔaː/.'],
  ['hamza-waw', 'hamza-waw', 'Read hamza on waw (ؤ) as /ʔ/; never as the consonant و.']
]);

export const CONNECTED_SKILLS = Object.freeze([
  ['pause-vs-connected', 'pause-change', 'Read a phrase ending in pause, including ة → /h/ and ـًا → /aː/.'],
  ['endings-in-context', 'connected-ending', 'Pronounce short-vowel and tanwin endings on non-final words in connected reading.'],
  ['wasl-across-words', 'wasl-across', 'Connect words across hamzat al-wasl, eliding it and shortening a preceding long vowel.'],
  ['phrase-grouping', 'phrase-3plus', 'Group three or more words into a meaningful phrase with a single pause at the end.']
]);

export const SENTENCE_SKILLS = Object.freeze([
  ['read-nominal', 'sentence:nominal', 'Read unseen nominal sentences (subject + predicate).'],
  ['read-verbal', 'sentence:verbal', 'Read unseen verbal sentences (verb + subject + complement).'],
  ['read-extended', 'sentence:extended', 'Read unseen longer sentences with conjunctions or two clauses.']
]);

export const COMPREHENSION_SKILLS = Object.freeze([
  ['word-meaning', 'reading-comprehension', 'Select the word that belongs to a stated meaning category.'],
  ['sentence-meaning', 'reading-comprehension', 'Answer a literal question about a single sentence.'],
  ['text-literal', 'reading-comprehension', 'Answer literal who/where/what/when questions about a short text.'],
  ['story-sequence', 'reading-comprehension', 'Identify the first or last event in a short story.'],
  ['listening', 'listening-comprehension', 'Answer literal questions after a standardized read-aloud.']
]);

function skill(id, level, construct, objective, prerequisiteSkillIds, meta) {
  return {
    record: {
      id, version: 1, ...PACK, level, objective, construct, prerequisiteSkillIds,
      teachingRuleIds: meta.teachingRuleIds, datasetIds: meta.datasetIds,
      assessmentBlueprintIds: [`${assessmentPrefix(id)}.check`, `${assessmentPrefix(id)}.review`],
      masteryRuleId: meta.rubricId, nextSkillIds: []
    },
    meta
  };
}

export const assessmentPrefix = skillId => skillId.replace(/^ar\./u, 'ar.assessment.');

const T = id => `ar.teach.${id}`;

function levelZero() {
  const base = { rubricId: 'ar.rubric.print-awareness', teachingRuleIds: [T('model-guided-independent')], datasetIds: ['ar.dataset.l0.print-samples'] };
  return [
    skill('ar.print.text-vs-picture', 0, 'print-awareness', 'Distinguish printed text from pictures on a page.', [],
      { ...base, family: 'print', skillType: 'print-concept', concept: 'concept.print.text-vs-picture', english: 'Concepts of print: text vs picture' }),
    skill('ar.print.book-orientation', 0, 'print-awareness', 'Find the title and the first page of an Arabic book (opened from the right).', [],
      { ...base, family: 'print', skillType: 'print-concept', concept: 'concept.print.book-orientation', english: 'Concepts of print: front cover, title and page order (left-to-right books)' }),
    skill('ar.print.line-direction', 0, 'print-awareness', 'Find where a line begins and track words from right to left.', [],
      { ...base, family: 'print', skillType: 'print-concept', concept: 'concept.print.directionality', english: 'Concepts of print: left-to-right directionality and return sweep' })
  ];
}

function letterSkills() {
  return BASE_LETTERS.map(letter => skill(`ar.recognize.${letter.id}`, 1, 'recognition',
    `Recognize ${letter.char} (${letter.id}) in its valid positional forms within real words.`, ['ar.print.line-direction'], {
      family: 'letter-recognition', letter: letter.char, rubricId: 'ar.rubric.letter-recognition',
      teachingRuleIds: [T('real-word-contexts'), T('exact-form-only'), T('model-guided-independent')],
      datasetIds: ['ar.dataset.l1.letters-in-words'], skillType: 'symbol-recognition', concept: 'concept.symbol.recognition',
      english: 'Letter recognition (upper and lower case)'
    }));
}

function soundSkills() {
  return CONSONANTS.map(letter => skill(`ar.sound.${letter.id}`, 2, 'sound-mapping',
    `Map ${letter.char} to its consonant sound /${letter.ipa}/.`, [`ar.recognize.${letter.id}`], {
      family: 'sound-mapping', letter: letter.char, rubricId: 'ar.rubric.sound-mapping',
      teachingRuleIds: [T('model-guided-independent'), T('one-contrast-at-a-time')],
      datasetIds: ['ar.dataset.l2.sound-stimuli'], skillType: 'symbol-sound-mapping', concept: 'concept.symbol-sound.consonant',
      english: 'Letter-sound correspondence (consonants)'
    }));
}

function chain(definitions) {
  return definitions.map((definition, index) => {
    if (index > 0 && definition.record.prerequisiteSkillIds.length === 0) {
      definition.record.prerequisiteSkillIds.push(definitions[index - 1].record.id);
    }
    return definition;
  });
}

function vowelSkills() {
  return chain(VOWEL_PAIRS.map(([name, vowels]) => skill(`ar.vowel.${name}`, 3, 'sound-mapping',
    `Discriminate short vowels ${vowels.join('/')} on consonant–vowel units.`,
    name === 'fatha-kasra' ? CONSONANTS.map(letter => `ar.sound.${letter.id}`) : [], {
      family: 'short-vowel', vowels, rubricId: 'ar.rubric.sound-mapping',
      teachingRuleIds: [T('one-contrast-at-a-time'), T('no-answer-cue-before-response')],
      datasetIds: ['ar.dataset.l3.cv-units'], skillType: 'vowel-identity', concept: 'concept.short-vowel',
      english: 'Short vowel sounds in CV units'
    })));
}

function longVowelSkills() {
  return chain(LONG_VOWELS.map(([name, quality, carrier], index) => skill(`ar.long.${name}`, 4, 'sound-mapping',
    `Discriminate short /${quality}/ from long /${quality}ː/ written with ${carrier}.`,
    index === 0 ? ['ar.vowel.three-way', 'ar.recognize.alif'] : [], {
      family: 'long-vowel', quality, rubricId: 'ar.rubric.sound-mapping',
      teachingRuleIds: [T('one-contrast-at-a-time'), T('no-answer-cue-before-response')],
      datasetIds: ['ar.dataset.l4.cv-cvv-contrasts'], skillType: 'vowel-length', concept: 'concept.long-vowel',
      english: 'Long vowel spellings (vowel teams, silent-e)'
    })));
}

function decodingMeta(family, extra = {}) {
  return {
    family, rubricId: 'ar.rubric.decoding', teachingRuleIds: [T('fade-segmentation'), T('no-answer-cue-before-response')],
    skillType: 'decoding', ...extra
  };
}

function sukunShaddaSkills() {
  return chain([
    skill('ar.sukun.closed', 5, 'decoding', 'Decode closed syllables marked with sukun (CVC, CVCC).', ['ar.long.ya'],
      decodingMeta('sukun', { datasetIds: ['ar.dataset.l5.closed-syllables'], concept: 'concept.closed-syllable', english: 'Closed syllables (CVC)' })),
    skill('ar.sukun.diphthong', 5, 'decoding', 'Decode the diphthongs /aj/ and /aw/ (fathah + sukun on ي/و); never read them as long vowels.', [],
      decodingMeta('diphthong', { datasetIds: ['ar.dataset.l5.diphthongs'], concept: 'concept.diphthong', english: 'Diphthongs (oi, oy, ou, ow)' })),
    skill('ar.shadda.recognition', 6, 'recognition', 'Recognize the shadda mark and singleton–geminate contrasts.', [], {
      family: 'shadda', rubricId: 'ar.rubric.recognition', teachingRuleIds: [T('one-contrast-at-a-time')],
      datasetIds: ['ar.dataset.l6.shadda'], skillType: 'gemination', concept: 'concept.gemination.recognition',
      english: 'Double consonant letters (recognition)'
    }),
    skill('ar.shadda.decode', 6, 'decoding', 'Decode words with shadda in medial and final positions.', [],
      decodingMeta('shadda', { datasetIds: ['ar.dataset.l6.shadda'], concept: 'concept.gemination.decoding', english: 'Words with double consonants' }))
  ]);
}

function blendSkills() {
  return chain(BLEND_PATTERNS.map((pattern, index) => skill(`ar.blend.${pattern}`, 7, 'decoding',
    pattern === 'mixed' ? 'Blend novel syllables of mixed, previously demonstrated patterns.'
      : `Blend novel ${pattern.toUpperCase()} syllables, identifying onset, vowel and coda.`,
    index === 0 ? ['ar.shadda.decode'] : [],
    decodingMeta('blend', { pattern, datasetIds: ['ar.dataset.l7.syllables'], concept: `concept.syllable.${pattern}`,
      english: pattern === 'mixed' ? 'Mixed syllable types' : `${pattern.toUpperCase()} syllable blending` }))));
}

function wordSkills() {
  const familiar = skill('ar.word.recognize-familiar', 8, 'recognition',
    'Recognize familiar (previously pictured) words, reported separately from decoding.', ['ar.blend.mixed'], {
      family: 'familiar-words', rubricId: 'ar.rubric.familiar-word-reading', teachingRuleIds: [T('pictures-after-response')],
      datasetIds: ['ar.dataset.l8.familiar-words'], skillType: 'word-recognition', concept: 'concept.word.sight-recognition',
      english: 'High-frequency / sight word recognition'
    });
  const decoding = chain(DECODE_WORD_SKILLS.map((name, index) => skill(`ar.decode.word.${name}`, 8, 'decoding',
    `Decode novel ${name.replace('-', ' ')} words using only taught correspondences.`,
    index === 0 ? ['ar.blend.mixed'] : [],
    decodingMeta('word-decoding', { wordType: name, datasetIds: ['ar.dataset.l8.decodable-words'],
      concept: `concept.word-decoding.${name}`, english: 'Phonics decoding of unfamiliar words' }))));
  return [familiar, ...decoding];
}

function advancedFormSkills() {
  return chain(ADVANCED_FORMS.map(([name, feature, objective], index) => skill(`ar.form.${name}`, 9, 'decoding', objective,
    index === 0 ? ['ar.decode.word.mixed'] : [],
    decodingMeta('advanced-form', { feature, teachingRuleIds: [T('exact-form-only'), T('pausal-context-explicit'), T('no-answer-cue-before-response')],
      datasetIds: ['ar.dataset.l9.advanced-forms'], concept: `concept.orthography.${name}`, english: 'Advanced spelling patterns' }))));
}

function connectedSkills() {
  return chain(CONNECTED_SKILLS.map(([name, feature, objective], index) => skill(`ar.connected.${name}`, 10, 'connected-reading',
    objective, index === 0 ? ['ar.form.hamza-waw'] : [], {
      family: 'connected', feature, rubricId: 'ar.rubric.connected-reading',
      teachingRuleIds: [T('pausal-context-explicit'), T('permitted-function-words'), T('model-guided-independent')],
      datasetIds: ['ar.dataset.l10.phrases'], skillType: 'connected-text', concept: `concept.connected.${name}`,
      english: 'Phrase reading and prosody'
    })));
}

function sentenceSkills() {
  return chain(SENTENCE_SKILLS.map(([name, feature, objective], index) => skill(`ar.sentence.${name}`, 11, 'connected-reading',
    objective, index === 0 ? ['ar.connected.phrase-grouping'] : [], {
      family: 'sentence', feature, rubricId: 'ar.rubric.connected-reading',
      teachingRuleIds: [T('model-guided-independent'), T('no-answer-cue-before-response')],
      datasetIds: ['ar.dataset.l11.sentences'], skillType: 'sentence-reading', concept: `concept.sentence.${name}`,
      english: 'Decodable sentence reading'
    })));
}

function comprehensionSkills() {
  const reading = chain(COMPREHENSION_SKILLS.filter(([name]) => name !== 'listening')
    .map(([name, construct, objective], index) => skill(`ar.comp.${name}`, 12, construct, objective,
      index === 0 ? ['ar.sentence.read-extended'] : [], {
        family: 'comprehension', questionFamily: name, rubricId: 'ar.rubric.reading-comprehension',
        teachingRuleIds: [T('model-guided-independent')], datasetIds: ['ar.dataset.l12.questions'],
        skillType: 'comprehension', concept: `concept.comprehension.${name}`, english: 'Literal reading comprehension'
      })));
  const listening = skill('ar.comp.listening', 12, 'listening-comprehension',
    COMPREHENSION_SKILLS.at(-1)[2], ['ar.print.book-orientation'], {
      family: 'comprehension', questionFamily: 'listening', rubricId: 'ar.rubric.listening-comprehension',
      teachingRuleIds: [T('read-aloud-is-listening')], datasetIds: ['ar.dataset.l12.listening'],
      skillType: 'listening-comprehension', concept: 'concept.comprehension.listening', english: 'Listening comprehension'
    });
  return [...reading, listening];
}

function fluencySkills() {
  const meta = {
    family: 'fluency', rubricId: 'ar.rubric.fluency',
    teachingRuleIds: [T('no-speed-criterion'), T('model-guided-independent')], datasetIds: ['ar.dataset.l13.passages'],
    skillType: 'fluency', english: 'Oral reading fluency (accuracy, phrasing, self-correction)'
  };
  return chain([
    skill('ar.fluency.familiar-passage', 13, 'fluency', 'Reread a familiar passage accurately with meaningful phrasing and self-correction.',
      ['ar.sentence.read-extended', 'ar.comp.text-literal'], { ...meta, passageGroup: 'reading', concept: 'concept.fluency.familiar' }),
    skill('ar.fluency.new-passage', 13, 'fluency', 'Read a controlled new passage accurately with meaningful phrasing and self-correction.',
      [], { ...meta, passageGroup: 'fluency', concept: 'concept.fluency.new' })
  ]);
}

/** Builds the versioned skill registry with factory metadata kept outside the runtime record. */
export function buildCurriculum() {
  const definitions = [
    ...levelZero(), ...letterSkills(), ...soundSkills(), ...vowelSkills(), ...longVowelSkills(),
    ...sukunShaddaSkills(), ...blendSkills(), ...wordSkills(), ...advancedFormSkills(), ...connectedSkills(),
    ...sentenceSkills(), ...comprehensionSkills(), ...fluencySkills()
  ];
  const byId = new Map(definitions.map(definition => [definition.record.id, definition]));
  for (const definition of definitions) {
    for (const prerequisite of definition.record.prerequisiteSkillIds) {
      byId.get(prerequisite).record.nextSkillIds.push(definition.record.id);
    }
  }
  return { skills: definitions.map(definition => definition.record), meta: new Map(definitions.map(d => [d.record.id, d.meta])) };
}

/** Transitive prerequisite closure of a skill. */
export function prerequisiteClosure(skillId, skillsById, memo = new Map()) {
  if (memo.has(skillId)) return memo.get(skillId);
  const result = new Set();
  for (const prerequisite of skillsById.get(skillId).prerequisiteSkillIds) {
    result.add(prerequisite);
    for (const nested of prerequisiteClosure(prerequisite, skillsById, memo)) result.add(nested);
  }
  memo.set(skillId, result);
  return result;
}
