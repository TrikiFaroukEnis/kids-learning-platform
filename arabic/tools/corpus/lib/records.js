import { contentDigest } from '../../../scripts/content-hash.js';
import { graphemesOf } from './text.js';

export const REVIEW_DIMENSIONS = Object.freeze(['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability',
  'illustration', 'pronunciation']);

export const APPLICABLE_DIMENSIONS = Object.freeze({
  letter: ['spelling', 'ageSuitability', 'pronunciation'],
  syllable: ['vocalization', 'decodability', 'pronunciation'],
  word: ['spelling', 'vocalization', 'ageSuitability', 'decodability', 'pronunciation'],
  phrase: ['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'pronunciation'],
  sentence: ['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'pronunciation'],
  story: ['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'pronunciation'],
  question: ['spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability'],
  'print-example': ['spelling', 'vocalization', 'ageSuitability', 'illustration']
});

const CONTENT_TYPE = Object.freeze({ letter: 'symbol', syllable: 'syllable', word: 'word', phrase: 'phrase',
  sentence: 'sentence', story: 'passage', question: 'question', 'print-example': 'print-sample' });

const IMAGEABLE = new Set(['animal', 'food', 'home', 'school', 'toy', 'clothing', 'transport', 'nature', 'body', 'family']);

export const FACTORY_AUTHOR = 'ar-content-factory';
export const CREATED_AT = '2026-11-30T00:00:00.000Z';
export const AUDIO_MEDIA_PREFIX = 'ar.audio.';
export const isAudioMediaId = id => id.startsWith(AUDIO_MEDIA_PREFIX);
const sorted = values => [...values].sort();

function pendingReview() {
  return Object.fromEntries(REVIEW_DIMENSIONS.map(dimension => [dimension, { status: 'pending', contentVersion: 1 }]));
}

function provenance(item) {
  const entry = item.entry;
  if (entry?.origin === 'v1' && item.formName === 'citation') {
    return { authorId: 'v1-import', provenance: 'V1 word-data.js', sourceRevision: entry.v1SourceRevision };
  }
  if (item.formName && item.formName !== 'citation') {
    return { authorId: FACTORY_AUTHOR, provenance: `Surface form (${item.formName}) of ${item.lemmaId} derived by the corpus form rules.` };
  }
  const file = entry?.sourceFile || 'tools/corpus/source';
  return { authorId: FACTORY_AUTHOR, provenance: `Authored candidate in ${file}; Arabic reading corpus draft 1.` };
}

/** Exact runtime ContentItem accepted by v2/src/content/validate-content.js. */
export function toContentItem(item, datasetIds) {
  const record = {
    id: item.id, version: 1, kind: item.kind, languagePackId: 'ar', languagePackVersion: 1,
    displayText: item.text, exactGraphemes: graphemesOf(item.text)
  };
  if (item.vocalizedText) record.vocalizedText = item.vocalizedText;
  if (item.pronunciationText) record.pronunciationText = item.pronunciationText;
  Object.assign(record, {
    skillIds: sorted(item.skillIds), datasetIds: sorted(datasetIds), theme: item.theme, features: sorted(item.features),
    prerequisiteSkillIds: sorted(item.prerequisites), mediaIds: [...item.mediaIds], source: provenance(item), review: pendingReview()
  });
  if (item.question) record.question = item.question;
  return record;
}

function band(level) {
  if (level <= 5) return 'beginner';
  return level <= 9 ? 'intermediate' : 'advanced';
}

export function agnosticMetadata(item, context) {
  const skills = sorted(item.skillIds).map(id => context.skillsById.get(id)).sort((a, b) => a.level - b.level);
  const primary = skills[0];
  const meta = primary ? context.meta.get(primary.id) : null;
  const assessed = context.assessedItemIds.has(item.id);
  const units = item.textAnalysis ? item.textAnalysis.tokens.length : item.syllables?.length || 1;
  return {
    skillType: meta?.skillType || 'vocabulary-inventory',
    construct: primary?.construct || 'not-assigned',
    difficulty: { tier: item.level, band: band(item.level), units },
    contentType: CONTENT_TYPE[item.kind],
    assessmentType: assessed ? (context.adultObservedItemIds.has(item.id) ? 'adult-observed' : 'selected-response') : 'not-assessed',
    prerequisites: sorted(new Set([...item.required].map(id => context.meta.get(id).concept)))
  };
}

function requiredActions(item) {
  const actions = ['complete-human-review'];
  if (item.skillIds.size === 0) actions.push('assign-curriculum-skill-before-publication');
  if (item.mediaIds.some(media => !isAudioMediaId(media))) actions.push('create-and-review-illustration');
  if (item.mediaIds.some(isAudioMediaId)) actions.push('review-linked-stimulus-audio');
  return actions;
}

function audit(item) {
  if (item.entry?.origin === 'v1' && item.formName === 'citation') {
    return [{ action: 'imported-v1', actor: 'v1-import', at: CREATED_AT, sourceRevision: item.entry.v1SourceRevision },
      { action: 'assigned-theme-skills-and-analysis', actor: FACTORY_AUTHOR, at: CREATED_AT }];
  }
  return [{ action: 'generated', actor: FACTORY_AUTHOR, at: CREATED_AT, generator: 'tools/corpus/build.js' }];
}

function build(item, context, datasetIds, specific) {
  const contentItem = toContentItem(item, datasetIds);
  return {
    ...contentItem,
    authoring: {
      lifecycleStatus: 'generated', createdAt: CREATED_AT, updatedAt: CREATED_AT, contentHash: contentDigest(contentItem),
      role: item.role, level: item.level, decodingRequirements: sorted(item.required),
      agnostic: agnosticMetadata(item, context),
      requiredActions: requiredActions(item), audit: audit(item), ...specific(contentItem)
    }
  };
}

const objectivesFor = (item, context) => sorted(item.skillIds).map(id => context.skillsById.get(id).objective);

export function letterRecord(item, context, datasetIds) {
  const { letter } = item.factory;
  return build(item, context, datasetIds, () => ({
    letterName: letter.nameCitation, letterRole: letter.role, joining: letter.joining, soundIpa: letter.ipa,
    validContexts: letter.joining === 'dual' ? ['isolated', 'initial', 'medial', 'final']
      : letter.joining === 'right' ? ['isolated', 'final'] : ['isolated'],
    educationalObjectives: objectivesFor(item, context)
  }));
}

function syllableShape(item) {
  const [onset, nucleus, ...coda] = item.syllable.segments;
  const vowelKind = item.syllable.diphthong ? 'diphthong' : nucleus.long ? 'long' : 'short';
  return { onset: onset.ipa, nucleus: `${nucleus.quality}${nucleus.long ? 'ː' : ''}`, coda: coda.map(part => part.ipa), vowelKind };
}

export function syllableRecord(item, context, datasetIds) {
  return build(item, context, datasetIds, contentItem => {
    const shape = syllableShape(item);
    const primary = sorted(item.skillIds).map(id => context.skillsById.get(id)).sort((a, b) => a.level - b.level)[0];
    return {
      pattern: item.syllable.pattern,
      instructionalGroup: shape.vowelKind === 'diphthong' && item.syllable.pattern === 'CVCC' ? 'CVVC' : item.syllable.pattern,
      writtenForm: item.text, vocalizedForm: item.text, phonemes: item.factory.phonemes, graphemes: contentItem.exactGraphemes,
      ...shape, context: item.factory.context, isConstructed: item.factory.isConstructed,
      sourceWordIds: sorted(item.factory.sourceWordIds), prerequisites: contentItem.prerequisiteSkillIds,
      difficulty: { tier: item.level, pattern: item.syllable.pattern, vowelKind: shape.vowelKind },
      educationalObjective: primary?.objective || 'Inventory unit', skillId: primary?.id || null, ipa: `/${item.syllable.ipa}/`
    };
  });
}

function stage(item) {
  if (item.entry.origin === 'v1') return item.entry.v1Stage;
  if (item.level <= 8 && item.syllables.length <= 2) return 'A';
  return item.level <= 9 && item.syllables.length <= 3 ? 'B' : 'C';
}

function wordObjectives(item) {
  const objectives = new Set([`vocabulary:${item.entry.category}`]);
  const map = { 'long-a': 'long-vowel', 'long-i': 'long-vowel', 'long-u': 'long-vowel', sukun: 'closed-syllable',
    diphthong: 'diphthong', shadda: 'gemination', 'ta-marbuta': 'ta-marbuta', article: 'definite-article',
    'hamzat-wasl': 'hamzat-wasl', 'hamzat-qat': 'hamzat-qat', 'alif-madda': 'madd', 'alif-maqsura': 'alif-maqsura' };
  for (const feature of item.features) {
    if (map[feature]) objectives.add(map[feature]);
    if (/^tanwin-[aiu]$/u.test(feature)) objectives.add('tanwin');
    if (/^hamza-(alif-above|alif-below|standalone|waw|ya)$/u.test(feature)) objectives.add(`hamza-form:${feature.slice(6)}`);
  }
  return sorted(objectives);
}

export function imagePromptFor(entry) {
  if (entry.category === 'color') {
    return `Solid labeled color swatch for the color concept "${entry.gloss}"; flat square, no objects, no text.`;
  }
  if (entry.category === 'number') {
    return `Simple count representation for the number concept "${entry.gloss}": identical plain dots in one row, no digits or text.`;
  }
  if (!IMAGEABLE.has(entry.category) || entry.pos !== 'n' || /^(my|his|her|our|two|name)-/u.test(entry.slug)) return null;
  const count = entry.number === 'singular' ? 'one clearly recognizable' : 'a small group of clearly recognizable';
  return `Original simple 2D educational illustration of ${entry.gloss} for ages 4–7. Show ${count} ${entry.gloss}, `
    + 'front or three-quarter view, neutral uncluttered background, high contrast, no letters, logos, characters or extra objects.';
}

export function wordRecord(item, context, datasetIds) {
  const { entry } = item;
  const model = item.factory.pronunciationModel;
  return build(item, context, datasetIds, () => ({
    lemmaId: item.lemmaId, formName: item.formName, gloss: entry.gloss,
    partOfSpeech: entry.pos, gender: entry.gender, number: entry.number,
    familiarity: entry.origin === 'v1' ? 'familiar-v1-vocabulary' : 'novel',
    pronunciationModel: { vocalizedForm: model.vocalizedForm, pausePronunciation: model.pausePronunciation,
      connectedPronunciation: model.connectedPronunciation, syllables: model.syllables, pauseChanges: model.pauseChanges },
    syllables: model.syllables.map(ipa => ({ ipa, context: 'pause' })),
    writtenSyllables: item.syllables.map(syllable => ({ pattern: syllable.pattern, ipa: syllable.ipa })),
    phonemes: model.pausePronunciation.replace(/\//gu, '').split('.').join(' '),
    category: entry.category, corpusTheme: entry.corpusTheme, stage: stage(item),
    imagePrompt: item.formName === 'citation' ? imagePromptFor(entry) : null,
    educationalObjectives: wordObjectives(item),
    ...(entry.legacy && item.formName === 'citation' ? entry.legacy : {})
  }));
}

function vocabularyIds(item) {
  return sorted(new Set(item.textAnalysis.tokens.map(token => token.entry?.id).filter(Boolean)));
}

function tokenList(item) {
  return item.textAnalysis.tokens.map(token => ({ surface: token.surface, start: token.start, end: token.end,
    ref: token.entry ? { id: token.entry.id, version: 1 } : null }));
}

function textFields(item, context) {
  const fields = {
    text: item.text, vocabularyIds: vocabularyIds(item), tokens: tokenList(item),
    connectedPronunciation: item.factory.connectedPronunciation,
    comprehensionHooks: sorted(new Set(context.questionsBySource.get(item.id) || []))
  };
  if (item.kind === 'sentence') {
    Object.assign(fields, { sentenceType: item.factory.sentenceType || 'instruction', origin: item.factory.origin || item.factory.use });
  }
  if (item.kind === 'phrase') {
    Object.assign(fields, { template: item.factory.template || 'instruction', generation: item.factory.generation || 'authored' });
  }
  return fields;
}

export function textRecord(item, context, datasetIds) {
  return build(item, context, datasetIds, () => textFields(item, context));
}

export function storyRecord(item, context, datasetIds) {
  return build(item, context, datasetIds, () => {
    const fields = textFields(item, context);
    return {
      ...fields, title: item.factory.title, storyType: item.factory.storyType, group: item.factory.group,
      sentenceRefs: item.factory.sentenceRefs, sentenceSpans: item.factory.sentenceSpans, questions: fields.comprehensionHooks,
      intendedMode: item.factory.group === 'listening' ? 'read-aloud' : 'independent-reading',
      titleVocabularyIds: sorted(item.factory.titleLemmaIds)
    };
  });
}

export function questionRecord(item, context, datasetIds) {
  return build(item, context, datasetIds, () => ({
    ...textFields(item, context),
    stem: item.text, questionType: item.factory.questionType, construct: item.factory.construct, group: item.factory.group,
    skillId: sorted(item.skillIds)[0] || null, sourceRef: item.question.source,
    sourceSpan: [item.question.sourceStart, item.question.sourceEnd],
    answers: item.question.correctAnswerIds, distractors: item.question.distractorIds,
    distractorRationale: item.factory.questionType === 'sequence'
      ? 'Other events from the same story; only the answer is the first/last stated event.'
      : 'Same semantic class as the answer and not stated anywhere in the source (checked automatically).'
  }));
}

export function printRecord(item, context, datasetIds) {
  return build(item, context, datasetIds, () => ({ printType: item.factory.printType, basedOn: item.factory.basedOn,
    tokenCount: item.factory.tokenCount || null, rightPage: item.factory.rightPage || null, leftPage: item.factory.leftPage || null }));
}
