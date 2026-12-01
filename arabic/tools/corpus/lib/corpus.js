import { buildLexicon } from './lexicon.js';
import { createLexiconIndex } from './text.js';
import { Inventory, addLetters, addSyllableExtracts, addSyllableInventory, addWords } from './inventory.js';
import { addPhrases, addPrintExamples, addPrompts, addSentences, addStories, addWordMeaningQuestions, CorpusError } from './texts.js';
import { buildCurriculum, prerequisiteClosure, assessmentPrefix, RUBRICS, rubricResponseMode } from './curriculum.js';
import { maxLevel, requiredSkillsFor } from './features.js';
import { DEFAULT_PLAN, FLUENCY_PLAN, candidate, partition, rebalanceForTwoSessions, toAssessmentItem } from './pools.js';
import { GENERATORS, requirementsFor } from './skill-pools.js';
import { CREATED_AT, FACTORY_AUTHOR } from './records.js';
import * as records from './records.js';
import { audioAssetId } from './assets.js';
import { contextForContent } from '../../../src/audio/pronunciation.js';

export const REVIEW_INTERVALS = Object.freeze([1, 3, 7, 14, 30]);
const DECODABLE_KINDS = new Set(['phrase', 'sentence', 'story', 'question']);
const KIND_DATASET = Object.freeze({
  letter: 'ar.dataset.letters', syllable: 'ar.dataset.syllables', word: 'ar.dataset.lexicon', phrase: 'ar.dataset.l10.phrases',
  sentence: 'ar.dataset.sentences', story: 'ar.dataset.stories', question: 'ar.dataset.questions', 'print-example': 'ar.dataset.l0.print-samples'
});

function buildInventory(sources) {
  const lexicon = buildLexicon(sources.lexicon);
  if (lexicon.errors.length) throw new CorpusError(`Lexicon errors:\n${lexicon.errors.join('\n')}`);
  const inventory = new Inventory(lexicon.entries, createLexiconIndex(lexicon.entries));
  addLetters(inventory);
  addSyllableInventory(inventory);
  addWords(inventory);
  addSyllableExtracts(inventory, inventory.ofKind('word').filter(item => ['citation', 'pause'].includes(item.formName)));
  addPhrases(inventory);
  addSentences(inventory, sources.sentences);
  addStories(inventory, sources.stories);
  addWordMeaningQuestions(inventory);
  if (inventory.errors.length) throw new CorpusError(`Question errors:\n${inventory.errors.join('\n')}`);
  addPrompts(inventory);
  addPrintExamples(inventory, sources.stories);
  const unresolved = [...inventory.items.values()].filter(item => DECODABLE_KINDS.has(item.kind)
    && !item.features.has('use:instruction') && item.factory.unresolvedTokens?.length);
  if (unresolved.length) {
    throw new CorpusError(`Unresolved tokens:\n${unresolved.map(item => `${item.id}: ${item.factory.unresolvedTokens.join(' ')}`).join('\n')}`);
  }
  return inventory;
}

function assignRequirements(inventory, skillsById) {
  for (const item of inventory.items.values()) {
    if (!item.required) item.required = ['letter', 'print-example'].includes(item.kind) ? new Set() : requiredSkillsFor(item.features);
    if (item.features.has('use:instruction')) item.required = new Set();
    item.level = maxLevel(item.required, skillsById);
  }
}

const FORM_LETTERS = Object.freeze({ 'hamza-standalone': 'hamza', 'hamza-alif-above': 'hamza-alif-above',
  'hamza-alif-below': 'hamza-alif-below', 'alif-madda': 'alif-madda', 'hamza-waw': 'hamza-waw', 'hamza-ya': 'hamza-ya',
  'ta-marbuta': 'ta-marbuta', 'alif-maqsura': 'alif-maqsura' });

function teachingModels(skillId, meta) {
  const letterId = `ar.letter.${skillId.split('.').at(-1)}`;
  const formLetter = FORM_LETTERS[skillId.split('.').at(-1)];
  if (meta.family === 'advanced-form' && formLetter) {
    return [candidate(`ar.letter.${formLetter}`, 'ar.prompt.which-letter', { featureTags: ['model:written-form'] })];
  }
  if (meta.family === 'long-vowel') return [candidate(letterId, 'ar.prompt.listen-choose', { featureTags: ['model:carrier'] })];
  if (meta.family === 'letter-recognition') return [candidate(letterId, 'ar.prompt.which-letter', { featureTags: ['model:letter'] })];
  if (meta.family === 'sound-mapping') return [candidate(letterId, letterId, { stimulus: 'audio', featureTags: ['model:letter'] })];
  return [];
}

const REQUIRED_REVIEW_SETS = 2;

function allocatePools(context, skills) {
  return skills.map(skill => {
    const meta = context.meta.get(skill.id);
    const plan = meta.family === 'fluency' ? FLUENCY_PLAN : DEFAULT_PLAN;
    const requirements = requirementsFor(skill.id, meta);
    const result = partition(skill.id, GENERATORS[meta.family](context, skill.id), plan, requirements);
    result.teaching = [...teachingModels(skill.id, meta), ...result.teaching];
    result.checkAlternates = result.alternates.filter((entry, index) => index % 2 === 0);
    result.reviewAlternates = result.alternates.filter((entry, index) => index % 2 === 1);
    const checkCore = result.assessmentSets.flat();
    while (checkCore.length
      && !rebalanceForTwoSessions(checkCore, result.checkAlternates, result.reviewAlternates, plan.itemCount, requirements)) {
      if (!dissolveOptionalReviewSet(result)) {
        result.shortfalls.push('check-blueprint-cannot-supply-two-disjoint-sessions');
        break;
      }
    }
    const reviewCore = result.reviewSets.flat();
    if (reviewCore.length
      && !rebalanceForTwoSessions(reviewCore, result.reviewAlternates, result.checkAlternates, plan.itemCount, requirements)) {
      result.shortfalls.push('review-blueprint-cannot-supply-two-disjoint-sessions');
    }
    if (result.teaching.length >= plan.teaching) {
      result.shortfalls = result.shortfalls.filter(shortfall => shortfall !== 'teaching-below-target');
    }
    return { skill, meta, plan, requirements, ...result };
  });
}

/** Releases the last optional (third or later) review set so its items can rebalance the check blueprint. */
function dissolveOptionalReviewSet(result) {
  if (result.reviewSets.length <= REQUIRED_REVIEW_SETS) return false;
  const released = result.reviewSets.pop();
  result.reviewAlternates.push(...released);
  result.alternates.push(...released);
  result.shortfalls.push(`review-set-${result.reviewSets.length + 1}-unavailable`);
  return true;
}

const poolEntries = pool => [...pool.teaching, ...pool.practice, ...pool.assessmentSets.flat(), ...pool.reviewSets.flat(), ...pool.alternates];

/** Listening stimuli play the prompt, so the prompt links its reviewed speech asset for its own speech context. */
function linkSpeechAsset(item) {
  const id = audioAssetId(item.id, contextForContent(item));
  if (!item.mediaIds.includes(id)) item.mediaIds.push(id);
}

/** Assigns skills to every item a pool presents, answers with, prompts with or grounds a question in. */
function markUsage(context, pools) {
  const { inventory } = context;
  const use = (id, skillId) => {
    const item = inventory.get(id);
    if (!item) throw new CorpusError(`Pool references unknown content ${id}`);
    item.used = true;
    if (skillId) item.skillIds.add(skillId);
    return item;
  };
  for (const pool of pools) {
    const scored = new Set([...pool.assessmentSets.flat(), ...pool.reviewSets.flat(), ...pool.alternates]);
    for (const entry of poolEntries(pool)) {
      const content = use(entry.contentId, pool.skill.id);
      entry.featureTags.forEach(tag => content.features.add(tag));
      const prompt = use(entry.promptId, pool.skill.id);
      if (entry.stimulus === 'audio') linkSpeechAsset(prompt);
      entry.optionIds.forEach(option => use(option, pool.skill.id));
      if (content.question) {
        use(content.question.source.id, pool.skill.id);
      }
      if (scored.has(entry)) {
        context.assessedItemIds.add(entry.contentId);
        if (!entry.optionIds.length) context.adultObservedItemIds.add(entry.contentId);
      }
    }
  }
  for (const item of inventory.items.values()) {
    if (item.question) [item.question.source.id, ...item.question.correctAnswerIds, ...item.question.distractorIds].forEach(id => use(id, null));
    if (item.kind === 'story') item.factory.sentenceRefs.forEach(sentence => use(sentence.id, null));
  }
}

/** Stimulus-role items need no reading skills; reading-role items require what they decode beyond their own targets. */
function assignPrerequisites(inventory) {
  for (const item of inventory.items.values()) {
    item.prerequisites = item.role === 'stimulus' ? new Set() : new Set([...item.required].filter(id => !item.skillIds.has(id)));
  }
}

const pendingDefinitionReview = () => ({ status: 'pending' });

function blueprint(pool, suffix, entries) {
  const rubric = RUBRICS.find(entry => entry.id === pool.meta.rubricId);
  const allowedStimuli = [...new Set(entries.map(entry => entry.stimulus))].sort();
  return {
    id: `${assessmentPrefix(pool.skill.id)}.${suffix}`, version: 1, languagePackId: 'ar',
    primarySkill: { id: pool.skill.id, version: 1 }, construct: pool.skill.construct,
    prerequisiteSkillIds: pool.skill.prerequisiteSkillIds, datasetIds: pool.skill.datasetIds,
    rubricId: rubric.id, rubricVersion: rubric.version, responseMode: rubricResponseMode(rubric.id), itemCount: pool.plan.itemCount,
    featureRequirements: pool.requirements, hintPolicy: 'no-answer-cues-before-response',
    allowedStimuli: allowedStimuli.length ? allowedStimuli : ['text'], items: entries.map(toAssessmentItem),
    review: pendingDefinitionReview(),
    authoring: { lifecycleStatus: 'generated', createdAt: CREATED_AT, author: FACTORY_AUTHOR,
      composition: suffix === 'check'
        ? { sets: setIds(pool.assessmentSets, 'A'), alternateContentIds: pool.checkAlternates.map(entry => entry.contentId) }
        : { sets: setIds(pool.reviewSets, 'R'), alternateContentIds: pool.reviewAlternates.map(entry => entry.contentId) } }
  };
}

const setIds = (sets, prefix) => sets.map((set, index) => ({ setId: `${prefix}${index + 1}`, contentIds: set.map(entry => entry.contentId) }));

function reviewPool(pool) {
  const sets = setIds(pool.reviewSets, 'R');
  return {
    id: pool.skill.id.replace(/^ar\./u, 'ar.review-pool.'), version: 1, skillId: pool.skill.id, skillVersion: 1,
    rubricId: pool.meta.rubricId, reviewBlueprintId: `${assessmentPrefix(pool.skill.id)}.review`,
    itemCount: pool.plan.itemCount, sets, alternateContentIds: pool.reviewAlternates.map(entry => entry.contentId),
    cycles: REVIEW_INTERVALS.map((intervalDays, index) => ({ intervalIndex: index, intervalDays, setId: sets[index]?.setId || null })),
    rotationRule: 'Each retention cycle uses its own fresh set (the review engine rejects previously attempted items); '
      + 'a cycle without a set is reported as a coverage warning and must be authored before that interval is reached.',
    status: sets.length ? 'draft-pending-review' : 'insufficient-content'
  };
}

function poolRecord(pool) {
  const refs = entries => entries.map(toAssessmentItem);
  return {
    skillId: pool.skill.id, skillVersion: 1, level: pool.skill.level, construct: pool.skill.construct,
    rubricId: pool.meta.rubricId, identityRule: 'one item per lemma/unit identity per skill; all sets are pairwise disjoint',
    eligibleDraftCount: pool.eligibleCount, plan: pool.plan, featureRequirements: pool.requirements,
    teachingSet: refs(pool.teaching), practiceSet: refs(pool.practice),
    assessmentSets: setIds(pool.assessmentSets, 'A'), reviewSets: setIds(pool.reviewSets, 'R'),
    alternates: { check: pool.checkAlternates.map(entry => entry.contentId), review: pool.reviewAlternates.map(entry => entry.contentId) },
    shortfalls: pool.shortfalls
  };
}

function primaryKind(context, entries) {
  const counts = new Map();
  for (const entry of entries) {
    const kind = context.inventory.get(entry.contentId).kind;
    counts.set(kind, (counts.get(kind) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function activityDefinitions(context, pools) {
  return pools.flatMap(pool => {
    const base = id => ({ id: `${pool.skill.id.replace(/^ar\./u, 'ar.activity.')}.${id}`, version: 1, primarySkillId: pool.skill.id });
    const authoring = { lifecycleStatus: 'generated', createdAt: CREATED_AT, author: FACTORY_AUTHOR };
    const definitions = [
      { ...base('model'), mode: 'model', contentKind: primaryKind(context, pool.teaching), review: pendingDefinitionReview(), authoring },
      { ...base('guided'), mode: 'guided', contentKind: primaryKind(context, pool.practice), review: pendingDefinitionReview(), authoring }
    ];
    if (pool.assessmentSets.length) {
      definitions.push({ ...base('assessment'), mode: 'assessment', assessment: { id: `${assessmentPrefix(pool.skill.id)}.check`, version: 1 },
        review: pendingDefinitionReview(), authoring });
    }
    if (pool.reviewSets.length) {
      definitions.push({ ...base('review'), mode: 'review', assessment: { id: `${assessmentPrefix(pool.skill.id)}.review`, version: 1 },
        review: pendingDefinitionReview(), authoring });
    }
    return definitions.filter(definition => !['model', 'guided'].includes(definition.mode) || definition.contentKind);
  });
}

const RECORD_BUILDERS = Object.freeze({
  letter: records.letterRecord, syllable: records.syllableRecord, word: records.wordRecord, phrase: records.textRecord,
  sentence: records.textRecord, story: records.storyRecord, question: records.questionRecord, 'print-example': records.printRecord
});

function emitRecords(context) {
  const output = [];
  for (const item of context.inventory.items.values()) {
    if (item.emitOnlyIfUsed && !item.used) continue;
    const datasets = new Set([KIND_DATASET[item.kind], ...[...item.skillIds].flatMap(id => context.skillsById.get(id).datasetIds)]);
    if (item.features.has('use:instruction')) datasets.add('ar.dataset.prompts');
    output.push(RECORD_BUILDERS[item.kind](item, context, datasets));
  }
  return output;
}

function indexQuestions(inventory) {
  const bySource = new Map();
  const add = (sourceId, questionId) => {
    if (!bySource.has(sourceId)) bySource.set(sourceId, new Set());
    bySource.get(sourceId).add(questionId);
  };
  for (const item of inventory.ofKind('question')) {
    add(item.question.source.id, item.id);
    if (item.factory.sourceSentenceId) add(item.factory.sourceSentenceId, item.id);
  }
  return new Map([...bySource].map(([key, value]) => [key, [...value]]));
}

/** Builds the whole corpus in memory; throws CorpusError on authoring errors. */
export function buildCorpus(sources) {
  const inventory = buildInventory(sources);
  const curriculum = buildCurriculum();
  const skillsById = new Map(curriculum.skills.map(skill => [skill.id, skill]));
  assignRequirements(inventory, skillsById);
  const closureMemo = new Map();
  const context = {
    inventory, skillsById, meta: curriculum.meta, assessedItemIds: new Set(), adultObservedItemIds: new Set(),
    closure: skillId => prerequisiteClosure(skillId, skillsById, closureMemo),
    syllableByText: new Map(inventory.ofKind('syllable').map(item => [item.text, item])),
    questionsBySource: indexQuestions(inventory)
  };
  const pools = allocatePools(context, curriculum.skills);
  markUsage(context, pools);
  assignPrerequisites(inventory);
  return {
    context, curriculum, pools,
    items: emitRecords(context),
    blueprints: pools.filter(pool => pool.assessmentSets.length)
      .map(pool => blueprint(pool, 'check', [...pool.assessmentSets.flat(), ...pool.checkAlternates])),
    reviewBlueprints: pools.filter(pool => pool.reviewSets.length)
      .map(pool => blueprint(pool, 'review', [...pool.reviewSets.flat(), ...pool.reviewAlternates])),
    reviewPools: pools.map(reviewPool),
    poolRecords: pools.map(poolRecord),
    activityDefinitions: activityDefinitions(context, pools)
  };
}
