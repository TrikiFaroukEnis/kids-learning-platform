import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sources from './source/index.js';
import { buildCorpus, REVIEW_INTERVALS } from './lib/corpus.js';
import { RUBRICS, TEACHING_RULES, prerequisiteClosure } from './lib/curriculum.js';
import { AUDIO_FALLBACK, buildAudioLibrary, buildGraphemeInventory, buildIllustrationLibrary } from './lib/assets.js';
import { buildConceptCatalog, buildEnglishMapping } from './lib/mapping.js';
import { buildSchemas, invalidExamplesFor, validateSchema } from './lib/schemas.js';
import { CURRICULUM_RULES, INTEGRITY_RULES, QUALITY_RULES, runRules } from './lib/checks.js';
import { buildCoverageManifest, buildCoverageMatrix, computeCoverage } from './lib/coverage.js';
import { computePublicationStatus, PUBLICATION_GATES } from './lib/publication.js';
import { sha256 } from '../../scripts/content-hash.js';
import { createLexiconIndex } from './lib/text.js';
import { arabicPack } from '../../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../../src/language/registry.js';

export const CORPUS_ID = 'ar-reading-corpus-draft-1';
const GENERATED_AT = '2026-11-30T00:00:00.000Z';
const ROOT = fileURLToPath(new URL('../../content/', import.meta.url));
const RUNTIME_FIELDS = ['id', 'version', 'kind', 'languagePackId', 'languagePackVersion', 'displayText', 'vocalizedText',
  'pronunciationText', 'exactGraphemes', 'skillIds', 'datasetIds', 'theme', 'features', 'prerequisiteSkillIds', 'mediaIds',
  'source', 'review', 'question'];
const SCHEMA_BY_KIND = Object.freeze({ letter: 'Letter', syllable: 'Syllable', word: 'Word', phrase: 'Sentence', sentence: 'Sentence',
  story: 'Story', question: 'Question', 'print-example': 'PrintExample' });

export function projectRuntime(record) {
  return Object.fromEntries(RUNTIME_FIELDS.filter(field => record[field] !== undefined).map(field => [field, record[field]]));
}

const DATASET_DESCRIPTIONS = Object.freeze({
  'ar.dataset.letters': 'Base letters and special written forms', 'ar.dataset.syllables': 'Syllable inventory and word extracts',
  'ar.dataset.lexicon': 'Vocalized lemmas and reviewed-candidate surface forms', 'ar.dataset.sentences': 'Standalone and story sentences',
  'ar.dataset.stories': 'Micro, short and learning stories', 'ar.dataset.questions': 'Comprehension questions',
  'ar.dataset.prompts': 'Spoken task instructions', 'ar.dataset.l0.print-samples': 'Lines, covers, pages and spreads',
  'ar.dataset.l1.letters-in-words': 'Letters in positional contexts within real words', 'ar.dataset.l2.sound-stimuli': 'Initial, final and syllable sound stimuli',
  'ar.dataset.l3.cv-units': 'CV units for every consonant × short vowel', 'ar.dataset.l4.cv-cvv-contrasts': 'Short/long vowel minimal contrasts',
  'ar.dataset.l5.closed-syllables': 'CVC and CVCC syllables', 'ar.dataset.l5.diphthongs': 'Diphthong syllables',
  'ar.dataset.l6.shadda': 'Shadda words in medial and final positions', 'ar.dataset.l7.syllables': 'Pattern-tagged syllable sets',
  'ar.dataset.l8.familiar-words': 'Familiar V1 vocabulary', 'ar.dataset.l8.decodable-words': 'Novel decodable words',
  'ar.dataset.l9.advanced-forms': 'Hamza forms, wasl/qatʿ, ta marbuta, tanwin, article and alif maqsura',
  'ar.dataset.l10.phrases': 'Template phrases with pause/connection contexts', 'ar.dataset.l11.sentences': 'Nominal, verbal and extended sentences',
  'ar.dataset.l12.questions': 'Word, sentence, text and sequence questions', 'ar.dataset.l12.listening': 'Read-aloud stories and questions',
  'ar.dataset.l13.passages': 'Familiar and held-out fluency passages'
});

function createBundle(corpus, extras) {
  const languages = createLanguageRegistry();
  languages.register(arabicPack);
  const skillById = new Map(corpus.curriculum.skills.map(skill => [skill.id, skill]));
  const memo = new Map();
  return {
    items: corpus.items, skills: corpus.curriculum.skills, rubrics: RUBRICS, blueprints: corpus.blueprints,
    reviewBlueprints: corpus.reviewBlueprints, reviewPools: corpus.reviewPools, pools: corpus.poolRecords,
    activityDefinitions: corpus.activityDefinitions, ...extras,
    byId: new Map(corpus.items.map(item => [item.id, item])), skillIds: new Set(skillById.keys()), skillById,
    rubricById: new Map(RUBRICS.map(rubric => [rubric.id, rubric])), rubricIds: new Set(RUBRICS.map(rubric => rubric.id)),
    teachingRuleIds: new Set(TEACHING_RULES.map(entry => entry.id)),
    datasetIds: new Set(Object.keys(DATASET_DESCRIPTIONS)), closure: id => prerequisiteClosure(id, skillById, memo),
    languages, projectRuntime, lexiconIndex: createLexiconIndex(corpus.context.inventory.lexicon),
    illustrationIds: new Set(extras.illustrations.map(image => image.id)),
    illustrationById: new Map(extras.illustrations.map(image => [image.id, image])),
    audioById: new Map(extras.audio.map(asset => [asset.id, asset])),
    poolBySkill: new Map(corpus.poolRecords.map(pool => [pool.skillId, pool])),
    blueprintBySkill: new Map(corpus.blueprints.map(blueprint => [blueprint.primarySkill.id, blueprint])),
    reviewPoolBySkill: new Map(corpus.reviewPools.map(pool => [pool.skillId, pool]))
  };
}

function schemaTargets(bundle, coverageManifest) {
  return [
    ...bundle.items.map(item => [SCHEMA_BY_KIND[item.kind], item, item.id]),
    ...bundle.graphemes.map(grapheme => ['Grapheme', grapheme, grapheme.id]),
    ...bundle.illustrations.map(image => ['IllustrationAsset', image, image.id]),
    ...bundle.rubrics.map(rubric => ['Rubric', rubric, rubric.id]),
    ...bundle.activityDefinitions.map(activity => ['ActivityDefinition', activity, activity.id]),
    ...bundle.audio.map(asset => ['AudioAsset', asset, asset.id]),
    ...[...bundle.blueprints, ...bundle.reviewBlueprints].map(blueprint => ['AssessmentBlueprint', blueprint, blueprint.id]),
    ...bundle.reviewPools.map(pool => ['ReviewPool', pool, pool.id]),
    ...coverageManifest.cells.map(cell => ['CoverageCell', cell, cell.cellId]),
    ...bundle.skills.map(skill => ['SkillDefinition', skill, skill.id])
  ];
}

function validateAgainstSchemas(schemas, targets) {
  const failures = [];
  const examples = {};
  for (const [name, record, id] of targets) {
    const errors = validateSchema(schemas[name], record);
    if (errors.length) failures.push(`${name} ${id}: ${errors.slice(0, 3).join('; ')}`);
    else examples[name] ||= record;
  }
  for (const [name, schema] of Object.entries(schemas)) {
    schema.examples = examples[name] ? [examples[name]] : [];
    schema['x-invalidExamples'] = examples[name] ? invalidExamplesFor(examples[name]) : [];
  }
  return failures;
}

const WORD_NOTES = Object.freeze({
  notes: ['Pronunciation models are drafts derived from the vocalized form and require listening review.',
    'connectedPronunciation is the word immediately after the conjunction وَ /wa/, which is not part of the word.',
    'formName: citation = vocabulary/stimulus item; read = reading-role twin; pause/gen/acc/def = derived surface forms.',
    'applicableReviewDimensions per kind are listed in schemas/Word.schema.json.']
});

function by(kind, records) {
  return records.filter(record => record.kind === kind);
}

const header = (type, extra = {}) => ({ formatVersion: 1, corpusId: CORPUS_ID, type, generatedAt: GENERATED_AT,
  status: 'draft-pending-human-review', ...extra });

function recordsFile(type, records, extra = {}) {
  const head = JSON.stringify({ ...header(type, extra), count: records.length }, null, 2).slice(0, -2);
  const body = records.map(record => `    ${JSON.stringify(record)}`).join(',\n');
  return `${head},\n  "records": [\n${body}\n  ]\n}\n`;
}

const documentFile = (type, value) => `${JSON.stringify({ ...header(type), ...value }, null, 2)}\n`;

function contentFiles(bundle) {
  const syllables = by('syllable', bundle.items);
  const syllableFile = (pattern, predicate) => recordsFile(`syllables-${pattern}`, syllables.filter(predicate));
  const words = by('word', bundle.items);
  const sentences = by('sentence', bundle.items);
  return {
    'letters/letters.json': recordsFile('letters', by('letter', bundle.items)),
    'graphemes/graphemes.json': recordsFile('graphemes', bundle.graphemes),
    'syllables/cv.json': syllableFile('cv', ({ authoring }) => authoring.pattern === 'CV'),
    'syllables/cvv.json': syllableFile('cvv', ({ authoring }) => authoring.pattern === 'CVV'),
    'syllables/cvc.json': syllableFile('cvc', ({ authoring }) => authoring.pattern === 'CVC' && authoring.vowelKind !== 'diphthong'),
    'syllables/cvvc.json': syllableFile('cvvc', ({ authoring }) => authoring.pattern === 'CVVC'),
    'syllables/cvcc.json': syllableFile('cvcc', ({ authoring }) => authoring.pattern === 'CVCC' && authoring.vowelKind !== 'diphthong'),
    'syllables/diphthongs.json': syllableFile('diphthongs', ({ authoring }) => authoring.vowelKind === 'diphthong'),
    'words/lemmas.json': recordsFile('words-lemmas', words.filter(({ authoring }) => authoring.formName === 'citation'), WORD_NOTES),
    'words/surface-forms.json': recordsFile('words-surface-forms', words.filter(({ authoring }) => authoring.formName !== 'citation'), WORD_NOTES),
    'sentences/sentences.json': recordsFile('sentences', sentences.filter(record => !record.features.includes('use:instruction'))),
    'sentences/phrases.json': recordsFile('phrases', by('phrase', bundle.items)),
    'sentences/prompts.json': recordsFile('prompts', sentences.filter(record => record.features.includes('use:instruction'))),
    'sentences/print-examples.json': recordsFile('print-examples', by('print-example', bundle.items)),
    'stories/stories.json': recordsFile('stories', by('story', bundle.items)),
    'questions/questions.json': recordsFile('questions', by('question', bundle.items)),
    'illustrations/library.json': recordsFile('illustration-library', bundle.illustrations),
    'audio/assets.json': recordsFile('audio-assets', bundle.audio, { contexts: ['isolated', 'connected', 'syllable', 'phrase'],
      fallback: AUDIO_FALLBACK, assetStatus: 'draft: each asset needs a listening review on a reviewed local voice before use',
      connectedContext: 'Connected assets are spoken immediately after the conjunction وَ /wa/.' }),
    'assessments/blueprints.json': recordsFile('assessment-blueprints', bundle.blueprints),
    'assessments/sets.json': recordsFile('skill-sets', bundle.pools),
    'assessments/activity-definitions.json': recordsFile('activity-definitions', bundle.activityDefinitions),
    'reviews/blueprints.json': recordsFile('review-blueprints', bundle.reviewBlueprints),
    'reviews/review-pools.json': recordsFile('review-pools', bundle.reviewPools, { intervalsDays: REVIEW_INTERVALS })
  };
}

function curriculumFiles(corpus) {
  const datasets = Object.entries(DATASET_DESCRIPTIONS).map(([id, description]) => ({ id, version: 1, description }));
  return {
    'curriculum/skills.json': recordsFile('skills', corpus.curriculum.skills),
    'curriculum/rubrics.json': recordsFile('rubrics', RUBRICS),
    'curriculum/teaching-rules.json': recordsFile('teaching-rules', TEACHING_RULES),
    'curriculum/datasets.json': recordsFile('datasets', datasets)
  };
}

const ruleDefinitions = rules => rules.map(({ ruleId, title, severity, appliesTo, check }) => ({ ruleId, title, severity, appliesTo, check }));

/** Builds every corpus artifact in memory and returns { files, status }. */
export function buildArtifacts() {
  const corpus = buildCorpus(sources);
  const graphemes = buildGraphemeInventory(corpus.items);
  const extras = { graphemes, audio: buildAudioLibrary(corpus.items),
    illustrations: buildIllustrationLibrary(corpus.context.inventory.lexicon, sources.stories) };
  const bundle = createBundle(corpus, extras);
  const plans = new Map(corpus.pools.map(pool => [pool.skill.id, pool.plan]));
  const coverageManifest = buildCoverageManifest(bundle.skills, plans);
  const schemas = buildSchemas();
  const targets = schemaTargets(bundle, coverageManifest);
  bundle.schemaFailures = validateAgainstSchemas(schemas, targets);
  bundle.schemaChecked = targets.length;
  const integrity = runRules(INTEGRITY_RULES, bundle);
  const curriculum = runRules(CURRICULUM_RULES, bundle);
  const quality = runRules(QUALITY_RULES, bundle);
  const coverage = computeCoverage(coverageManifest, bundle);
  const status = computePublicationStatus(bundle, { integrity, curriculum, quality, coverage });
  const files = {
    ...contentFiles(bundle), ...curriculumFiles(corpus),
    'coverage/manifest.json': documentFile('coverage-manifest', coverageManifest),
    'coverage/report.json': documentFile('coverage-report', coverage),
    'coverage/matrix.json': documentFile('coverage-matrix', buildCoverageMatrix(bundle)),
    'validators/integrity-rules.json': documentFile('integrity-rules', { rules: ruleDefinitions(INTEGRITY_RULES) }),
    'validators/curriculum-rules.json': documentFile('curriculum-rules', { rules: ruleDefinitions(CURRICULUM_RULES) }),
    'validators/quality-rules.json': documentFile('quality-rules', { severities: ['INFO', 'WARNING', 'ERROR', 'BLOCKER'], rules: ruleDefinitions(QUALITY_RULES) }),
    'publication/gates.json': documentFile('publication-gates', { gates: PUBLICATION_GATES }),
    'publication/validation-report.json': documentFile('validation-report', { integrity, curriculum, quality,
      schema: { checked: bundle.schemaChecked, failures: bundle.schemaFailures.slice(0, 50), failureCount: bundle.schemaFailures.length } }),
    'publication/status.json': documentFile('publication-status', status),
    'mappings/english-mapping.json': documentFile('english-mapping', buildEnglishMapping(bundle.skills, corpus.curriculum.meta)),
    'mappings/concepts.json': documentFile('language-agnostic-concepts', { concepts: buildConceptCatalog(bundle.skills, corpus.curriculum.meta) })
  };
  for (const [name, schema] of Object.entries(schemas)) files[`schemas/${name}.schema.json`] = `${JSON.stringify(schema, null, 2)}\n`;
  files['publication/manifest.json'] = documentFile('release-candidate-manifest', {
    releaseId: CORPUS_ID, languagePackId: 'ar', languagePackVersion: 1, curriculumVersion: 1, publicationReady: status.publicationReady,
    counts: Object.fromEntries(['letter', 'syllable', 'word', 'phrase', 'sentence', 'story', 'question', 'print-example']
      .map(kind => [kind, by(kind, bundle.items).length])),
    files: Object.entries(files).sort(([a], [b]) => a.localeCompare(b))
      .map(([path, text]) => ({ path, sha256: sha256(text), bytes: Buffer.byteLength(text) }))
  });
  return { files, status, coverage, bundle };
}

/**
 * Draft package in the scripts/publish-content.js input format. Only skill-assigned items are included;
 * every review stays pending, assets are omitted until reviewed, and nothing here is publishable as-is.
 */
export function assembleDraftRelease(bundle) {
  return {
    formatVersion: 1, id: CORPUS_ID, languagePackId: 'ar', publishedAt: null,
    skills: bundle.skills, rubrics: bundle.rubrics,
    items: bundle.items.filter(item => item.skillIds.length),
    assessments: [...bundle.blueprints, ...bundle.reviewBlueprints],
    activityDefinitions: bundle.activityDefinitions,
    pronunciationAssets: [], illustrations: [], signoffs: []
  };
}

async function writeArtifacts(files) {
  for (const [path, text] of Object.entries(files)) {
    const target = join(ROOT, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, text, 'utf8');
  }
}

async function staleFiles(files) {
  const stale = [];
  for (const [path, text] of Object.entries(files)) {
    const current = await readFile(join(ROOT, path), 'utf8').catch(() => null);
    if (current !== text) stale.push(path);
  }
  return stale;
}

async function main() {
  const { files, status, bundle } = buildArtifacts();
  const draftIndex = process.argv.indexOf('--draft-release');
  if (draftIndex > 0) {
    const output = process.argv[draftIndex + 1];
    if (!output) throw new Error('Usage: node tools/corpus/build.js --draft-release <new-draft.json>');
    await writeFile(output, `${JSON.stringify(assembleDraftRelease(bundle), null, 2)}\n`, { flag: 'wx' });
    console.log(`Wrote draft release package ${output} (all reviews pending; not publishable until approved and signed).`);
    return;
  }
  if (process.argv.includes('--check')) {
    const stale = await staleFiles(files);
    if (stale.length) {
      console.error(`Corpus outputs are stale; run "npm run build:corpus":\n${stale.join('\n')}`);
      process.exitCode = 1;
      return;
    }
    console.log('Corpus outputs are up to date.');
    return;
  }
  await writeArtifacts(files);
  console.log(`Wrote ${Object.keys(files).length} files to ${relative(process.cwd(), ROOT) || '.'}`);
  console.log(`reviewReady=${status.reviewReady} publicationReady=${status.publicationReady}`);
  for (const error of status.errors) console.log(`  gate: ${error}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`Corpus build failed: ${error.message}`);
    process.exitCode = 1;
  });
}
