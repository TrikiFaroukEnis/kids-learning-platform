const MAPPINGS = Object.freeze({
  'print-concept': ['direct', 'Concepts of print', 'en.print'],
  'symbol-recognition': ['direct', 'Letter recognition (upper/lower case instead of positional forms)', 'en.recognize'],
  'symbol-sound-mapping': ['direct', 'Consonant letter–sound correspondence', 'en.sound'],
  'vowel-identity': ['analogous', 'Short vowel sounds (a, e, i, o, u) carried by letters rather than marks', 'en.vowel.short'],
  'vowel-length': ['analogous', 'Long vowels via silent-e and vowel teams rather than length letters', 'en.vowel.long'],
  decoding: ['direct', 'Phonics decoding (blending sounds into syllables and words)', 'en.decode'],
  gemination: ['analogous', 'Double consonant spellings (no phonemic length in English)', 'en.spelling.double'],
  'word-recognition': ['direct', 'High-frequency / sight word recognition', 'en.word.sight'],
  'connected-text': ['direct', 'Phrase reading and prosody', 'en.connected'],
  'sentence-reading': ['direct', 'Decodable sentence reading', 'en.sentence'],
  comprehension: ['direct', 'Literal reading comprehension', 'en.comp'],
  'listening-comprehension': ['direct', 'Listening comprehension', 'en.comp.listening'],
  fluency: ['direct', 'Oral reading fluency (accuracy, phrasing, self-correction)', 'en.fluency']
});

const ARABIC_ONLY = Object.freeze({
  'ar.form.tanwin-damm': 'Case/indefiniteness ending marks have no English equivalent.',
  'ar.form.tanwin-kasr': 'Case/indefiniteness ending marks have no English equivalent.',
  'ar.form.tanwin-fath': 'Case/indefiniteness ending marks have no English equivalent.',
  'ar.form.ta-marbuta': 'Context-dependent final letter; English analog only as context-dependent spelling (e.g. -tion).',
  'ar.form.hamza-alif-above': 'Glottal-stop letter seats are Arabic-specific.',
  'ar.form.hamza-alif-below': 'Glottal-stop letter seats are Arabic-specific.',
  'ar.form.hamza-standalone': 'Glottal-stop letter seats are Arabic-specific.',
  'ar.form.hamza-ya': 'Glottal-stop letter seats are Arabic-specific.',
  'ar.form.hamza-waw': 'Glottal-stop letter seats are Arabic-specific.',
  'ar.form.alif-madda': 'Glottal stop plus long vowel in one symbol; no English equivalent.',
  'ar.form.hamzat-wasl': 'Elidable initial syllable; English analog only in connected-speech elision.',
  'ar.form.lam-qamariyya': 'Article pronunciation rule; English analog: article reading (the/a).',
  'ar.form.lam-shamsiyya': 'Article assimilation; English analog only in connected-speech assimilation.',
  'ar.form.alif-maqsura': 'Alternative long-vowel spelling; English analog: y spelling /aɪ/ in my, fly.'
});

export const ENGLISH_ONLY_CONCEPTS = Object.freeze([
  ['concept.grapheme.digraph', 'Consonant digraphs (sh, ch, th, wh, ck)', 'en.decode.digraphs'],
  ['concept.grapheme.consonant-blend', 'Initial and final consonant blends (st, bl, -nd)', 'en.decode.blends'],
  ['concept.vowel.silent-e', 'Silent-e (CVCe) long vowels', 'en.vowel.silent-e'],
  ['concept.vowel.r-controlled', 'R-controlled vowels (ar, or, er, ir, ur)', 'en.vowel.r-controlled'],
  ['concept.vowel.schwa', 'Unstressed schwa in multisyllabic words', 'en.decode.schwa'],
  ['concept.word.irregular-high-frequency', 'Irregular high-frequency words', 'en.word.irregular'],
  ['concept.morphology.inflection', 'Inflectional endings (-s, -ed, -ing)', 'en.decode.inflections'],
  ['concept.print.case-and-punctuation', 'Capital letters and end punctuation', 'en.print.case']
]);

export const PATTERN_MATRIX = Object.freeze([
  { pattern: 'CV', arabic: 'بَ، كِ، مُ', english: 'CV open syllable (go, me, hi)', mappingType: 'direct' },
  { pattern: 'CVV', arabic: 'بَا، بِي، بُو', english: 'Long vowel open syllable (see, day, go)', mappingType: 'analogous' },
  { pattern: 'CVC', arabic: 'مِنْ، كَلْ', english: 'Closed CVC syllable (cat, sit)', mappingType: 'direct' },
  { pattern: 'CVVC', arabic: 'بَابْ، نُورْ، فِيلْ', english: 'Long vowel closed syllable (rain, boat, kite)', mappingType: 'analogous' },
  { pattern: 'CVCC', arabic: 'كَلْبْ، شَمْسْ', english: 'Closed syllable with final cluster (hand, milk)', mappingType: 'direct' },
  { pattern: 'diphthong', arabic: 'بَيْتْ، لَوْنْ', english: 'Diphthongs (oi/oy, ou/ow)', mappingType: 'analogous' }
]);

/** Language-neutral concept catalog referenced by every item's agnostic prerequisites. */
export function buildConceptCatalog(skills, meta) {
  const concepts = new Map();
  for (const skill of skills) {
    const info = meta.get(skill.id);
    if (!concepts.has(info.concept)) {
      concepts.set(info.concept, { conceptId: info.concept, skillType: info.skillType, construct: skill.construct,
        languagePackSkills: [] });
    }
    concepts.get(info.concept).languagePackSkills.push({ languagePackId: 'ar', skillId: skill.id });
  }
  return [...concepts.values()].sort((a, b) => a.conceptId.localeCompare(b.conceptId));
}

export function buildEnglishMapping(skills, meta) {
  const skillRows = skills.map(skill => {
    const info = meta.get(skill.id);
    const [mappingType, englishConcept, englishPrefix] = MAPPINGS[info.skillType];
    const arabicOnly = ARABIC_ONLY[skill.id];
    return {
      arabicSkillId: skill.id, level: skill.level, construct: skill.construct, arabicObjective: skill.objective,
      concept: info.concept, skillType: info.skillType,
      mappingType: arabicOnly ? 'arabic-only' : mappingType,
      englishEquivalent: arabicOnly ? null : info.english || englishConcept,
      suggestedEnglishSkillFamily: arabicOnly ? null : englishPrefix,
      notes: arabicOnly || (mappingType === 'analogous' ? 'Same construct and rubric; different orthographic realization.' : 'Same construct, rubric and evidence model.')
    };
  });
  return {
    sharedEngineContract: 'Shared engines consume skill IDs, constructs, rubrics and evidence only; letters, marks, '
      + 'normalization, segmentation and pronunciation stay inside each language pack.',
    skills: skillRows,
    englishOnlyConcepts: ENGLISH_ONLY_CONCEPTS.map(([conceptId, description, family]) => ({ conceptId, description,
      suggestedEnglishSkillFamily: family, mappingType: 'english-only' })),
    syllablePatterns: PATTERN_MATRIX,
    constructs: ['print-awareness', 'recognition', 'sound-mapping', 'decoding', 'connected-reading', 'fluency',
      'reading-comprehension', 'listening-comprehension'].map(construct => ({ construct, english: construct, mappingType: 'direct' }))
  };
}
