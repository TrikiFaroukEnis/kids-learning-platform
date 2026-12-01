import { APPLICABLE_DIMENSIONS } from './records.js';

const DRAFT = 'https://json-schema.org/draft/2020-12/schema';
const BASE_URI = 'https://arabic-reading.invalid/v2/content/schemas/';
const REVIEW_DIMENSIONS = ['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'];
const CONSTRUCTS = ['print-awareness', 'recognition', 'sound-mapping', 'decoding', 'connected-reading', 'fluency',
  'reading-comprehension', 'listening-comprehension'];

const COMMON_DEFS = Object.freeze({
  id: { type: 'string', minLength: 1, pattern: '^[a-z0-9][a-z0-9.:_-]*$' },
  ref: { type: 'object', required: ['id', 'version'], additionalProperties: false,
    properties: { id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 } } },
  idArray: { type: 'array', items: { $ref: '#/$defs/id' }, uniqueItems: true },
  nfcText: { type: 'string', minLength: 1 },
  hash: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' },
  reviewDecision: { type: 'object', required: ['status', 'contentVersion'], properties: {
    status: { enum: ['pending', 'approved', 'needs-correction', 'not-applicable'] }, contentVersion: { type: 'integer', minimum: 1 },
    reviewerId: { $ref: '#/$defs/id' }, reviewedAt: { type: 'string' }, contentHash: { $ref: '#/$defs/hash' }, note: { type: 'string' } } },
  definitionReview: { type: 'object', required: ['status'], properties: {
    status: { enum: ['pending', 'approved', 'needs-correction'] }, reviewerId: { $ref: '#/$defs/id' },
    reviewedAt: { type: 'string' }, contentHash: { $ref: '#/$defs/hash' } } },
  review: { type: 'object', required: REVIEW_DIMENSIONS, additionalProperties: false,
    properties: Object.fromEntries(REVIEW_DIMENSIONS.map(dimension => [dimension, { $ref: '#/$defs/reviewDecision' }])) },
  agnostic: { type: 'object', additionalProperties: false,
    required: ['skillType', 'construct', 'difficulty', 'contentType', 'assessmentType', 'prerequisites'],
    properties: {
      skillType: { type: 'string', minLength: 1 }, construct: { type: 'string', minLength: 1 },
      difficulty: { type: 'object', required: ['tier', 'band', 'units'], properties: {
        tier: { type: 'integer', minimum: 0, maximum: 13 }, band: { enum: ['beginner', 'intermediate', 'advanced'] },
        units: { type: 'integer', minimum: 1 } } },
      contentType: { enum: ['symbol', 'syllable', 'word', 'phrase', 'sentence', 'passage', 'question', 'print-sample'] },
      assessmentType: { enum: ['selected-response', 'adult-observed', 'not-assessed'] },
      prerequisites: { type: 'array', items: { type: 'string', pattern: '^concept\\.' }, uniqueItems: true }
    } },
  authoringCore: { type: 'object',
    required: ['lifecycleStatus', 'createdAt', 'contentHash', 'role', 'level', 'decodingRequirements', 'agnostic', 'requiredActions', 'audit'],
    properties: {
      lifecycleStatus: { enum: ['draft', 'generated', 'reviewed', 'approved', 'published', 'deprecated'] },
      createdAt: { type: 'string' }, contentHash: { $ref: '#/$defs/hash' }, role: { enum: ['stimulus', 'reading'] },
      level: { type: 'integer', minimum: 0, maximum: 13 }, decodingRequirements: { $ref: '#/$defs/idArray' },
      applicableReviewDimensions: { type: 'array', items: { enum: REVIEW_DIMENSIONS }, uniqueItems: true, minItems: 1 },
      agnostic: { $ref: '#/$defs/agnostic' }, requiredActions: { type: 'array', items: { type: 'string' }, minItems: 1 },
      audit: { type: 'array', items: { type: 'object', required: ['action', 'actor', 'at'] }, minItems: 1 }
    } },
  contentItem: { type: 'object',
    required: ['id', 'version', 'kind', 'languagePackId', 'languagePackVersion', 'displayText', 'exactGraphemes', 'skillIds',
      'datasetIds', 'theme', 'features', 'prerequisiteSkillIds', 'mediaIds', 'source', 'review', 'authoring'],
    properties: {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 },
      kind: { enum: ['letter', 'syllable', 'word', 'phrase', 'sentence', 'story', 'question', 'print-example'] },
      languagePackId: { const: 'ar' }, languagePackVersion: { const: 1 }, displayText: { $ref: '#/$defs/nfcText' },
      vocalizedText: { $ref: '#/$defs/nfcText' }, pronunciationText: { $ref: '#/$defs/nfcText' },
      exactGraphemes: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
      skillIds: { $ref: '#/$defs/idArray' }, datasetIds: { $ref: '#/$defs/idArray' },
      theme: { enum: ['family', 'home', 'school', 'food', 'animals', 'nature', 'daily-life'] },
      features: { type: 'array', items: { type: 'string', minLength: 1 }, uniqueItems: true },
      prerequisiteSkillIds: { $ref: '#/$defs/idArray' }, mediaIds: { $ref: '#/$defs/idArray' },
      source: { type: 'object', required: ['authorId', 'provenance'], properties: { authorId: { $ref: '#/$defs/id' },
        provenance: { type: 'string', minLength: 1 }, sourceRevision: { type: 'string' } } },
      review: { $ref: '#/$defs/review' }, authoring: { $ref: '#/$defs/authoringCore' }
    } },
  token: { type: 'object', required: ['surface', 'start', 'end', 'ref'], properties: {
    surface: { $ref: '#/$defs/nfcText' }, start: { type: 'integer', minimum: 0 }, end: { type: 'integer', minimum: 1 },
    ref: { anyOf: [{ $ref: '#/$defs/ref' }, { type: 'null' }] } } },
  textAuthoring: { type: 'object', required: ['text', 'vocabularyIds', 'tokens', 'comprehensionHooks'], properties: {
    text: { $ref: '#/$defs/nfcText' }, vocabularyIds: { $ref: '#/$defs/idArray' },
    tokens: { type: 'array', items: { $ref: '#/$defs/token' }, minItems: 1 }, comprehensionHooks: { $ref: '#/$defs/idArray' } } },
  assessmentItem: { type: 'object', additionalProperties: false,
    required: ['content', 'prompt', 'optionIds', 'correctOptionIds', 'stimulus', 'featureTags'],
    properties: { content: { $ref: '#/$defs/ref' }, prompt: { $ref: '#/$defs/ref' }, optionIds: { $ref: '#/$defs/idArray' },
      correctOptionIds: { $ref: '#/$defs/idArray' }, stimulus: { enum: ['text', 'image', 'audio'] },
      featureTags: { type: 'array', items: { type: 'string' }, uniqueItems: true } } }
});

function contentSchema(name, kinds, authoringRequired, authoringProperties, extraAllOf = []) {
  return {
    $schema: DRAFT, $id: `${BASE_URI}${name}.schema.json`, title: name,
    description: `Corpus ${name} record: an exact V2 runtime ContentItem plus content-factory metadata under "authoring" `
      + '(excluded from content hashes and stripped by scripts/publish-content.js).',
    'x-applicableReviewDimensions': Object.fromEntries(kinds.map(kind => [kind, APPLICABLE_DIMENSIONS[kind]])),
    type: 'object', allOf: [{ $ref: '#/$defs/contentItem' }, ...extraAllOf],
    properties: { kind: { enum: kinds },
      authoring: { type: 'object', required: authoringRequired, properties: authoringProperties } },
    $defs: COMMON_DEFS
  };
}

function plainSchema(name, required, properties, extra = {}) {
  return { $schema: DRAFT, $id: `${BASE_URI}${name}.schema.json`, title: name, type: 'object', required, properties,
    $defs: COMMON_DEFS, ...extra };
}

const textAuthoring = { properties: { authoring: { $ref: '#/$defs/textAuthoring' } } };

function contentSchemas() {
  return {
    Letter: contentSchema('Letter', ['letter'], ['letterName', 'letterRole', 'joining', 'validContexts'], {
      letterName: { $ref: '#/$defs/nfcText' }, joining: { enum: ['dual', 'right', 'none'] },
      validContexts: { type: 'array', items: { enum: ['isolated', 'initial', 'medial', 'final'] }, minItems: 1 } }),
    Syllable: contentSchema('Syllable', ['syllable'], ['pattern', 'writtenForm', 'vocalizedForm', 'phonemes', 'graphemes', 'context',
      'prerequisites', 'difficulty', 'educationalObjective', 'skillId', 'vowelKind'], {
      pattern: { enum: ['CV', 'CVV', 'CVC', 'CVVC', 'CVCC'] }, phonemes: { type: 'array', items: { type: 'string' }, minItems: 2 },
      context: { enum: ['isolated-instructional-unit', 'extracted-from-word'] }, vowelKind: { enum: ['short', 'long', 'diphthong'] } }),
    Word: contentSchema('Word', ['word'], ['lemmaId', 'formName', 'pronunciationModel', 'syllables', 'phonemes', 'category',
      'corpusTheme', 'stage', 'imagePrompt', 'educationalObjectives'], {
      formName: { enum: ['citation', 'read', 'pause', 'gen', 'acc', 'def'] },
      pronunciationModel: { type: 'object', required: ['vocalizedForm', 'pausePronunciation', 'connectedPronunciation', 'syllables'],
        properties: { pausePronunciation: { type: 'string', pattern: '^/.+/$' }, connectedPronunciation: { type: 'string', pattern: '^/.+/$' } } },
      corpusTheme: { enum: ['family', 'home', 'school', 'animals', 'nature', 'food', 'transport', 'body', 'daily-life'] },
      stage: { enum: ['A', 'B', 'C'] }, imagePrompt: { type: ['string', 'null'] },
      educationalObjectives: { type: 'array', items: { type: 'string' }, minItems: 1 } }),
    Sentence: contentSchema('Sentence', ['sentence', 'phrase'], ['text', 'vocabularyIds', 'tokens', 'comprehensionHooks'], {
      sentenceType: { enum: ['nominal', 'verbal', 'extended', 'instruction'] } }, [textAuthoring]),
    Story: contentSchema('Story', ['story'], ['title', 'storyType', 'text', 'vocabularyIds', 'questions', 'sentenceRefs', 'group'], {
      storyType: { enum: ['micro', 'short', 'learning'] }, group: { enum: ['reading', 'listening', 'fluency', 'micro'] },
      sentenceRefs: { type: 'array', items: { $ref: '#/$defs/ref' }, minItems: 1 } }, [textAuthoring]),
    Question: contentSchema('Question', ['question'], ['stem', 'questionType', 'construct', 'sourceRef', 'answers', 'distractors'], {
      questionType: { enum: ['word-meaning', 'sentence-meaning', 'character', 'location', 'object', 'time', 'sequence'] },
      construct: { enum: ['reading-comprehension', 'listening-comprehension'] }, sourceRef: { $ref: '#/$defs/ref' },
      answers: { type: 'array', minItems: 1 }, distractors: { type: 'array', minItems: 1 } },
    [{ required: ['question'], properties: { question: { type: 'object', required: ['type', 'source', 'sourceStart', 'sourceEnd',
      'correctAnswerIds', 'acceptableText', 'distractorIds'], properties: { type: { enum: ['word-meaning', 'sentence-meaning', 'literal', 'sequence'] },
      source: { $ref: '#/$defs/ref' } } } } }]),
    PrintExample: contentSchema('PrintExample', ['print-example'], ['printType', 'basedOn'], {
      printType: { enum: ['line', 'cover', 'page', 'spread'] }, basedOn: { $ref: '#/$defs/id' } })
  };
}

function definitionSchemas() {
  return {
    Grapheme: plainSchema('Grapheme', ['id', 'version', 'text', 'codePoints', 'baseLetterId', 'marks', 'observedContexts', 'skillIds'], {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 }, text: { $ref: '#/$defs/nfcText' },
      codePoints: { type: 'array', items: { type: 'string', pattern: '^U\\+[0-9A-F]{4}$' }, minItems: 1 },
      baseLetterId: { $ref: '#/$defs/id' }, marks: { type: 'array', items: { type: 'string' } },
      observedContexts: { type: 'array', items: { enum: ['isolated', 'initial', 'medial', 'final'] } },
      occurrences: { type: 'integer', minimum: 1 }, skillIds: { $ref: '#/$defs/idArray' } }),
    IllustrationAsset: plainSchema('IllustrationAsset', ['id', 'version', 'content', 'altText', 'uri', 'checksum', 'rights', 'review', 'authoring'], {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 }, content: { $ref: '#/$defs/ref' },
      altText: { type: ['string', 'null'] }, uri: { type: ['string', 'null'] }, checksum: { anyOf: [{ $ref: '#/$defs/hash' }, { type: 'null' }] },
      rights: { type: 'object', required: ['license', 'attribution'] }, review: { $ref: '#/$defs/definitionReview' },
      authoring: { type: 'object', required: ['imageId', 'targetConcept', 'prompt', 'ambiguityChecks'], properties: {
        prompt: { type: 'string', minLength: 20 }, ambiguityChecks: { type: 'array', items: { type: 'string' }, minItems: 3 } } } }),
    AudioAsset: plainSchema('AudioAsset', ['id', 'version', 'contentId', 'contentVersion', 'context', 'locale', 'source', 'status',
      'transcriptVersion', 'authoring'], {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 }, contentId: { $ref: '#/$defs/id' },
      contentVersion: { type: 'integer', minimum: 1 }, context: { enum: ['isolated', 'connected', 'phrase', 'syllable'] },
      locale: { const: 'ar' }, source: { enum: ['browser-tts', 'human-recording'] }, status: { enum: ['draft', 'reviewed', 'rejected'] },
      transcriptVersion: { type: 'integer', minimum: 1 },
      authoring: { type: 'object', required: ['transcript', 'cuePolicy', 'usage'], properties: { transcript: { $ref: '#/$defs/nfcText' } } } }),
    AssessmentBlueprint: plainSchema('AssessmentBlueprint', ['id', 'version', 'languagePackId', 'primarySkill', 'construct', 'prerequisiteSkillIds',
      'datasetIds', 'rubricId', 'rubricVersion', 'responseMode', 'itemCount', 'featureRequirements', 'hintPolicy', 'allowedStimuli', 'items', 'review'], {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 }, languagePackId: { const: 'ar' },
      primarySkill: { $ref: '#/$defs/ref' }, construct: { enum: CONSTRUCTS }, rubricId: { $ref: '#/$defs/id' },
      rubricVersion: { type: 'integer', minimum: 1 }, responseMode: { enum: ['choice', 'adult-observed'] },
      itemCount: { type: 'integer', minimum: 1 }, featureRequirements: { type: 'array', items: { type: 'object', required: ['feature', 'minCount'] } },
      hintPolicy: { const: 'no-answer-cues-before-response' }, allowedStimuli: { type: 'array', items: { enum: ['text', 'image', 'audio'] }, minItems: 1 },
      items: { type: 'array', items: { $ref: '#/$defs/assessmentItem' }, minItems: 1 }, review: { $ref: '#/$defs/definitionReview' } }),
    ReviewPool: plainSchema('ReviewPool', ['id', 'version', 'skillId', 'rubricId', 'reviewBlueprintId', 'itemCount', 'sets', 'cycles', 'status'], {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 }, skillId: { $ref: '#/$defs/id' }, rubricId: { $ref: '#/$defs/id' },
      reviewBlueprintId: { $ref: '#/$defs/id' }, itemCount: { type: 'integer', minimum: 1 },
      sets: { type: 'array', items: { type: 'object', required: ['setId', 'contentIds'], properties: {
        setId: { type: 'string', pattern: '^R[1-5]$' }, contentIds: { $ref: '#/$defs/idArray' } } } },
      cycles: { type: 'array', minItems: 5, maxItems: 5, items: { type: 'object', required: ['intervalIndex', 'intervalDays', 'setId'],
        properties: { intervalDays: { enum: [1, 3, 7, 14, 30] }, setId: { type: ['string', 'null'] } } } },
      status: { enum: ['draft-pending-review', 'insufficient-content', 'approved'] } }),
    CoverageCell: plainSchema('CoverageCell', ['cellId', 'family', 'skillId', 'level', 'contentType', 'construct', 'pattern', 'feature',
      'context', 'intendedUse', 'requiredCount', 'requiredDistinctSets', 'severityIfMissing'], {
      cellId: { $ref: '#/$defs/id' }, family: { type: 'string' }, skillId: { type: 'string' },
      level: { anyOf: [{ type: 'integer', minimum: 0, maximum: 13 }, { const: 'not-applicable' }] },
      requiredCount: { type: 'integer', minimum: 0 }, requiredDistinctSets: { type: 'integer', minimum: 0 },
      severityIfMissing: { enum: ['BLOCKER', 'WARNING'] } }),
    SkillDefinition: plainSchema('SkillDefinition', ['id', 'version', 'languagePackId', 'languagePackVersion', 'level', 'objective', 'construct',
      'prerequisiteSkillIds', 'teachingRuleIds', 'datasetIds', 'assessmentBlueprintIds', 'masteryRuleId', 'nextSkillIds'], {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 }, languagePackId: { const: 'ar' }, languagePackVersion: { const: 1 },
      level: { type: 'integer', minimum: 0, maximum: 13 }, objective: { type: 'string', minLength: 10 }, construct: { enum: CONSTRUCTS },
      prerequisiteSkillIds: { $ref: '#/$defs/idArray' }, teachingRuleIds: { $ref: '#/$defs/idArray' }, datasetIds: { $ref: '#/$defs/idArray' },
      assessmentBlueprintIds: { $ref: '#/$defs/idArray' }, masteryRuleId: { $ref: '#/$defs/id' }, nextSkillIds: { $ref: '#/$defs/idArray' }
    }, { additionalProperties: false }),
    Rubric: plainSchema('Rubric', ['id', 'version', 'construct', 'evidence', 'review'], {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 }, construct: { enum: CONSTRUCTS },
      evidence: { type: 'object', required: ['type', 'itemsPerSession'], properties: { type: { enum: ['accuracy', 'dimensions'] },
        itemsPerSession: { type: 'integer', minimum: 1 } } }, review: { $ref: '#/$defs/definitionReview' } }),
    ActivityDefinition: plainSchema('ActivityDefinition', ['id', 'version', 'primarySkillId', 'mode', 'review'], {
      id: { $ref: '#/$defs/id' }, version: { type: 'integer', minimum: 1 }, primarySkillId: { $ref: '#/$defs/id' },
      mode: { enum: ['model', 'guided', 'independent', 'assessment', 'review'] }, contentKind: { type: 'string' },
      assessment: { $ref: '#/$defs/ref' }, review: { $ref: '#/$defs/definitionReview' } })
  };
}

export function buildSchemas() {
  return { ...contentSchemas(), ...definitionSchemas() };
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function typeMatches(value, expected) {
  const actual = typeOf(value);
  return [expected].flat().some(type => type === actual || (type === 'number' && actual === 'integer'));
}

function validateObject(schema, value, root, path, errors) {
  for (const key of schema.required || []) if (!(key in value)) errors.push(`${path}: missing required ${key}`);
  for (const [key, child] of Object.entries(schema.properties || {})) {
    if (key in value) errors.push(...validateSchema(child, value[key], root, `${path}.${key}`));
  }
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(value)) if (!(key in (schema.properties || {}))) errors.push(`${path}: unexpected property ${key}`);
  }
}

function validateArray(schema, value, root, path, errors) {
  if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: fewer than ${schema.minItems} items`);
  if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: more than ${schema.maxItems} items`);
  if (schema.uniqueItems && new Set(value.map(item => JSON.stringify(item))).size !== value.length) errors.push(`${path}: items are not unique`);
  if (schema.items) value.forEach((item, index) => errors.push(...validateSchema(schema.items, item, root, `${path}[${index}]`)));
}

/**
 * Validates the keyword subset used by the corpus schemas: type, enum, const, required, properties,
 * additionalProperties, items, min/maxItems, uniqueItems, minLength, pattern, minimum, maximum, $ref, allOf, anyOf.
 */
export function validateSchema(schema, value, root = schema, path = '$') {
  if (schema.$ref) return validateSchema(root.$defs[schema.$ref.replace('#/$defs/', '')], value, root, path);
  if (schema.type && !typeMatches(value, schema.type)) return [`${path}: expected ${schema.type}, got ${typeOf(value)}`];
  const errors = [];
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: not one of ${schema.enum.join(', ')}`);
  if ('const' in schema && value !== schema.const) errors.push(`${path}: must equal ${schema.const}`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: string too short`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${path}: does not match ${schema.pattern}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: above ${schema.maximum}`);
  }
  if (Array.isArray(value)) validateArray(schema, value, root, path, errors);
  if (typeOf(value) === 'object') validateObject(schema, value, root, path, errors);
  for (const part of schema.allOf || []) errors.push(...validateSchema(part, value, root, path));
  if (schema.anyOf && !schema.anyOf.some(part => validateSchema(part, value, root, path).length === 0)) {
    errors.push(`${path}: matches no allowed alternative`);
  }
  return errors;
}

export function invalidExamplesFor(valid) {
  const key = Object.keys(valid)[0];
  const withoutKey = { ...valid };
  delete withoutKey[key];
  return [
    { description: `Missing the required "${key}" field`, instance: withoutKey },
    { description: 'Wrong root type', instance: [] }
  ];
}
