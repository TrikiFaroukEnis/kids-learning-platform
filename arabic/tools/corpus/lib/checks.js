import { validateContentRecord } from '../../../src/content/validate-content.js';
import { createContentCatalog } from '../../../src/content/catalog.js';
import { validateReleaseGraph } from '../../../src/content/release-graph.js';
import { createCurriculumRegistry } from '../../../src/curriculum/registry.js';
import { validateStoredRecord } from '../../../src/storage/validate-record.js';
import { analyzeWord } from './phonology.js';
import { analyzeText } from './text.js';
import { CREATED_AT, isAudioMediaId } from './records.js';

const DECODABLE_CONSTRUCTS = new Set(['decoding', 'connected-reading', 'fluency', 'reading-comprehension']);
const PROHIBITED_GLOSSES = ['sword', 'arrow', 'shield', 'armor', 'gun', 'weapon', 'war', 'kill', 'blood', 'hit', 'thief', 'prison'];
const ALLOWED_THEMES = ['family', 'home', 'school', 'food', 'animals', 'nature', 'daily-life'];

const rule = (ruleId, title, severity, appliesTo, check) => ({ ruleId, title, severity, appliesTo, check });

export const INTEGRITY_RULES = Object.freeze([
  rule('INT-001', 'Every skillId reference exists', 'BLOCKER', ['content', 'skills', 'blueprints', 'reviewPools', 'pools', 'graphemes', 'activities'], 'skill-references'),
  rule('INT-002', 'Every vocabularyId and token reference resolves to a word item', 'BLOCKER', ['sentences', 'phrases', 'stories', 'questions'], 'vocabulary-references'),
  rule('INT-003', 'Every content reference exists with the pinned version', 'BLOCKER', ['blueprints', 'reviewPools', 'pools', 'questions', 'stories', 'audio', 'illustrations', 'print'], 'content-references'),
  rule('INT-004', 'Sentence and phrase tokens reconstruct the text and spans index graphemes', 'BLOCKER', ['sentences', 'phrases', 'stories', 'questions'], 'token-reconstruction'),
  rule('INT-005', 'Stories reconstruct exactly from their ordered sentence references', 'BLOCKER', ['stories'], 'story-reconstruction'),
  rule('INT-006', 'Question source spans are valid grapheme ranges of the pinned source', 'BLOCKER', ['questions'], 'question-spans'),
  rule('INT-007', 'Choice options and question options are existing content items with distinct display text', 'BLOCKER', ['blueprints', 'pools', 'questions'], 'choice-options'),
  rule('INT-008', 'Answer keys are non-empty proper subsets of unique options; feature tags are present on the content', 'BLOCKER', ['blueprints', 'pools'], 'option-keys'),
  rule('INT-009', 'Teaching, practice, assessment, review and alternate sets are pairwise disjoint per skill', 'BLOCKER', ['pools', 'reviewPools'], 'set-disjointness'),
  rule('INT-010', 'Blueprint, dataset, rubric (mastery rule) and teaching-rule references exist and match constructs', 'BLOCKER', ['skills', 'blueprints'], 'registry-references'),
  rule('INT-011', 'Every runtime ContentItem passes the V2 content validator and Arabic language pack', 'BLOCKER', ['content'], 'runtime-content'),
  rule('INT-012', 'Skills, blueprints, rubrics, activities and audio pass the V2 stored-record validators', 'BLOCKER', ['skills', 'blueprints', 'rubrics', 'activities', 'audio'], 'runtime-records'),
  rule('INT-013', 'With approvals simulated in memory, the live release graph accepts the corpus (registry, catalog, two disjoint selections per blueprint, activities)', 'BLOCKER', ['all'], 'release-simulation')
]);

export const CURRICULUM_RULES = Object.freeze([
  rule('CUR-001', 'Prerequisite graph is a valid DAG of registered skills with construct-compatible mastery rubrics', 'BLOCKER', ['skills'], 'prerequisite-dag'),
  rule('CUR-002', 'A prerequisite never belongs to a higher level than its dependent skill', 'BLOCKER', ['skills'], 'prerequisite-levels'),
  rule('CUR-003', 'Every level 0–13 has at least one registered skill', 'BLOCKER', ['skills'], 'level-coverage'),
  rule('CUR-004', 'Items in decodable-construct pools require only the skill and its prerequisites (e.g. no level-8 content in a level-3 check)', 'BLOCKER', ['pools'], 'decodability'),
  rule('CUR-005', 'Pooled item level never exceeds the skill level for decodable constructs', 'BLOCKER', ['pools'], 'item-level'),
  rule('CUR-006', 'Blueprint construct and rubric construct match the primary skill', 'BLOCKER', ['blueprints'], 'construct-alignment'),
  rule('CUR-007', 'Decoding, reading and fluency items use text stimuli; listening items use audio; no image stimuli for recognition or reading', 'BLOCKER', ['blueprints'], 'stimulus-policy'),
  rule('CUR-008', 'Adult-observed rubrics have no answer options; choice rubrics have two or more options', 'BLOCKER', ['blueprints'], 'response-mode'),
  rule('CUR-009', 'Recommended next skills are never at a lower level', 'ERROR', ['skills'], 'next-levels'),
  rule('CUR-010', 'Themes are in the approved child-safe list and no prohibited vocabulary is present', 'BLOCKER', ['content'], 'content-suitability'),
  rule('CUR-011', 'Levels 3–5 and 7 syllable checks use single-syllable items only', 'BLOCKER', ['pools'], 'single-syllable-units'),
  rule('CUR-012', 'Word decoding uses novel words; familiar-word recognition uses familiar V1 words', 'BLOCKER', ['pools'], 'recognition-vs-decoding'),
  rule('CUR-013', 'Stimulus-role items carry no selection prerequisites; reading-role items carry their decoding requirements minus their own targets', 'BLOCKER', ['content'], 'prerequisite-roles')
]);

export const QUALITY_RULES = Object.freeze([
  rule('QUA-001', 'Duplicate IDs', 'BLOCKER', ['all'], 'duplicate-ids'),
  rule('QUA-002', 'Duplicate normalized text within a content kind and role', 'ERROR', ['letters', 'syllables', 'words', 'phrases', 'sentences', 'stories'], 'duplicate-text'),
  rule('QUA-003', 'Near duplicates: same consonant skeleton with different vocalization (homographs to review)', 'INFO', ['words'], 'near-duplicate-words'),
  rule('QUA-004', 'Near duplicates: sentences differing by a single word', 'WARNING', ['sentences'], 'near-duplicate-sentences'),
  rule('QUA-005', 'Text is NFC without presentation forms or tatweel', 'BLOCKER', ['all'], 'nfc'),
  rule('QUA-006', 'Vocalization is complete and phonologically analyzable', 'BLOCKER', ['all'], 'vocalization'),
  rule('QUA-007', 'Answer text does not appear in its own question stem', 'WARNING', ['questions'], 'answer-in-stem'),
  rule('QUA-008', 'Questions have at least two distractors', 'WARNING', ['questions'], 'distractor-count'),
  rule('QUA-009', 'Required assessment and first review sets are complete', 'BLOCKER', ['pools'], 'required-sets'),
  rule('QUA-010', 'Target practice, teaching and later review-cycle inventory', 'WARNING', ['pools'], 'target-sets'),
  rule('QUA-011', 'Missing metadata: records violate their JSON schema', 'ERROR', ['all'], 'schema'),
  rule('QUA-012', 'Human review is pending', 'INFO', ['content'], 'pending-review'),
  rule('QUA-013', 'Vocabulary-only items without a skill are excluded from publication until assigned', 'INFO', ['content'], 'unassigned-items')
]);

const authoringOf = item => item.authoring || {};

function poolContentIds(pool) {
  return [...pool.teachingSet.map(entry => entry.content.id), ...pool.practiceSet.map(entry => entry.content.id),
    ...pool.assessmentSets.flatMap(set => set.contentIds), ...pool.reviewSets.flatMap(set => set.contentIds),
    ...pool.alternates.check, ...pool.alternates.review];
}

function allBlueprints(bundle) {
  return [...bundle.blueprints, ...bundle.reviewBlueprints];
}

function skillReferences(bundle, out) {
  const check = (id, where) => { if (!bundle.skillIds.has(id)) out(`${where}: unknown skill ${id}`); };
  for (const item of bundle.items) [...item.skillIds, ...item.prerequisiteSkillIds].forEach(id => check(id, item.id));
  for (const skill of bundle.skills) [...skill.prerequisiteSkillIds, ...skill.nextSkillIds].forEach(id => check(id, skill.id));
  for (const blueprint of allBlueprints(bundle)) check(blueprint.primarySkill.id, blueprint.id);
  for (const pool of [...bundle.reviewPools, ...bundle.pools]) check(pool.skillId, pool.id || pool.skillId);
  for (const grapheme of bundle.graphemes) grapheme.skillIds.forEach(id => check(id, grapheme.id));
  for (const activity of bundle.activityDefinitions) check(activity.primarySkillId, activity.id);
}

function vocabularyReferences(bundle, out) {
  for (const item of bundle.items) {
    const meta = authoringOf(item);
    for (const id of meta.vocabularyIds || []) if (bundle.byId.get(id)?.kind !== 'word') out(`${item.id}: vocabulary ${id} is not a word`);
    if (meta.tokens && !item.features.includes('use:instruction')) {
      for (const token of meta.tokens) if (!token.ref || !bundle.byId.has(token.ref.id)) out(`${item.id}: unresolved token ${token.surface}`);
    }
  }
}

function assessmentEntries(bundle) {
  return [
    ...allBlueprints(bundle).flatMap(blueprint => blueprint.items.map(entry => [blueprint.id, entry, blueprint.responseMode])),
    ...bundle.pools.flatMap(pool => [...pool.teachingSet, ...pool.practiceSet].map(entry => [pool.skillId, entry, null]))
  ];
}

function contentReferences(bundle, out) {
  const exists = (ref, where) => {
    const item = bundle.byId.get(ref.id);
    if (!item || item.version !== ref.version) out(`${where}: missing ${ref.id}@${ref.version}`);
  };
  for (const [where, entry] of assessmentEntries(bundle)) {
    exists(entry.content, where);
    exists(entry.prompt, where);
    entry.optionIds.forEach(id => exists({ id, version: 1 }, where));
  }
  for (const item of bundle.items) {
    const meta = authoringOf(item);
    if (item.question) [item.question.source, ...[...item.question.correctAnswerIds, ...item.question.distractorIds]
      .map(id => ({ id, version: 1 }))].forEach(ref => exists(ref, item.id));
    (meta.sentenceRefs || []).forEach(ref => exists(ref, item.id));
    if (meta.basedOn) exists({ id: meta.basedOn, version: 1 }, item.id);
    item.mediaIds.forEach(media => {
      if (isAudioMediaId(media)) {
        const asset = bundle.audioById.get(media);
        if (!asset || asset.contentId !== item.id) out(`${item.id}: audio ${media} does not target this item`);
        return;
      }
      const image = bundle.illustrationById.get(media);
      if (!image || image.content.id !== item.id) out(`${item.id}: media ${media} does not target this item`);
    });
  }
  bundle.audio.forEach(asset => exists({ id: asset.contentId, version: asset.contentVersion }, asset.id));
  bundle.illustrations.forEach(image => exists(image.content, image.id));
}

function tokenReconstruction(bundle, out) {
  for (const item of bundle.items) {
    for (const token of authoringOf(item).tokens || []) {
      if (item.exactGraphemes.slice(token.start, token.end).join('') !== token.surface) out(`${item.id}: token ${token.surface} span mismatch`);
    }
  }
}

function storyReconstruction(bundle, out) {
  for (const story of bundle.items.filter(item => item.kind === 'story')) {
    const text = story.authoring.sentenceRefs.map(ref => bundle.byId.get(ref.id)?.displayText).join(' ');
    if (text !== story.displayText) out(`${story.id}: sentences do not reconstruct the story`);
  }
}

function questionSpans(bundle, out) {
  for (const item of bundle.items.filter(entry => entry.question)) {
    const source = bundle.byId.get(item.question.source.id);
    const { sourceStart, sourceEnd } = item.question;
    if (!source || sourceStart >= sourceEnd || sourceEnd > source.exactGraphemes.length) out(`${item.id}: invalid source span`);
  }
}

function distinctTexts(ids, bundle) {
  const texts = ids.map(id => bundle.byId.get(id)?.displayText.normalize('NFC').trim());
  return texts.every(Boolean) && new Set(texts).size === texts.length;
}

function choiceOptions(bundle, out) {
  for (const [where, entry, responseMode] of assessmentEntries(bundle)) {
    if (responseMode === 'choice' && !distinctTexts(entry.optionIds, bundle)) out(`${where}: options of ${entry.content.id} are missing or textually ambiguous`);
  }
  for (const item of bundle.items.filter(entry => entry.question)) {
    if (!distinctTexts([...item.question.correctAnswerIds, ...item.question.distractorIds], bundle)) out(`${item.id}: question options are ambiguous`);
  }
}

function optionKeys(bundle, out) {
  for (const [where, entry] of assessmentEntries(bundle)) {
    if (new Set(entry.optionIds).size !== entry.optionIds.length) out(`${where}: duplicate options`);
    if (entry.optionIds.length && (entry.correctOptionIds.length === 0 || entry.correctOptionIds.length >= entry.optionIds.length
      || entry.correctOptionIds.some(id => !entry.optionIds.includes(id)))) out(`${where}: invalid answer key for ${entry.content.id}`);
    const content = bundle.byId.get(entry.content.id);
    const missing = entry.featureTags.filter(tag => !content?.features.includes(tag));
    if (missing.length) out(`${where}: ${entry.content.id} lacks feature tags ${missing.join(', ')}`);
  }
}

function setDisjointness(bundle, out) {
  for (const pool of bundle.pools) {
    const sets = [['teaching', pool.teachingSet.map(entry => entry.content.id)], ['practice', pool.practiceSet.map(entry => entry.content.id)],
      ...pool.assessmentSets.map(set => [set.setId, set.contentIds]), ...pool.reviewSets.map(set => [set.setId, set.contentIds]),
      ['check-alternates', pool.alternates.check], ['review-alternates', pool.alternates.review]];
    const owner = new Map();
    for (const [name, ids] of sets) {
      for (const id of ids) {
        if (owner.has(id)) out(`${pool.skillId}: ${id} is in both ${owner.get(id)} and ${name}`);
        owner.set(id, name);
      }
    }
  }
}

function registryReferences(bundle, out) {
  const blueprintIds = new Set(allBlueprints(bundle).map(blueprint => blueprint.id));
  const known = (set, id, where) => { if (!set.has(id)) out(`${where}: unknown ${id}`); };
  for (const skill of bundle.skills) {
    skill.assessmentBlueprintIds.forEach(id => known(blueprintIds, id, skill.id));
    skill.datasetIds.forEach(id => known(bundle.datasetIds, id, skill.id));
    skill.teachingRuleIds.forEach(id => known(bundle.teachingRuleIds, id, skill.id));
    if (bundle.rubricById.get(skill.masteryRuleId)?.construct !== skill.construct) out(`${skill.id}: mastery rubric missing or wrong construct`);
  }
  for (const item of bundle.items) item.datasetIds.forEach(id => known(bundle.datasetIds, id, item.id));
  for (const blueprint of allBlueprints(bundle)) {
    if (bundle.skillById.get(blueprint.primarySkill.id).masteryRuleId !== blueprint.rubricId) out(`${blueprint.id}: rubric differs from the skill mastery rule`);
  }
}

function runtimeContent(bundle, out) {
  for (const item of bundle.items) {
    try {
      validateContentRecord(bundle.projectRuntime(item), bundle.languages);
    } catch (error) {
      out(`${item.id}: ${error.message}`);
    }
  }
}

function runtimeRecords(bundle, out) {
  const tryValidate = (store, record) => {
    try {
      validateStoredRecord(store, record);
    } catch (error) {
      out(`${store}/${record.id}: ${error.message}`);
    }
  };
  bundle.skills.forEach(skill => tryValidate('skills', skill));
  allBlueprints(bundle).forEach(blueprint => tryValidate('assessments', blueprint));
  bundle.rubrics.forEach(rubric => tryValidate('rubrics', rubric));
  bundle.activityDefinitions.forEach(activity => tryValidate('activityDefinitions', activity));
  bundle.audio.forEach(asset => tryValidate('pronunciationAssets', asset));
}

const approvedDecision = () => ({ status: 'approved', reviewerId: 'simulated-reviewer', reviewedAt: CREATED_AT });

/** Draft release payload with approvals simulated in memory only; nothing simulated is ever written. */
export function simulatedRelease(bundle) {
  const strip = ({ authoring, ...record }) => record;
  const items = bundle.items.filter(item => item.skillIds.length).map(item => {
    const runtime = bundle.projectRuntime(item);
    runtime.review = Object.fromEntries(Object.keys(runtime.review).map(key => [key, { ...approvedDecision(), contentVersion: 1 }]));
    return runtime;
  });
  const linkedAudio = new Set(items.flatMap(item => item.mediaIds.filter(isAudioMediaId)));
  return {
    languagePackId: 'ar', skills: bundle.skills, items,
    pronunciationAssets: bundle.audio.filter(asset => linkedAudio.has(asset.id)).map(({ authoring, ...asset }) => ({
      ...asset, status: 'reviewed', reviewerId: 'simulated-reviewer', reviewedAt: CREATED_AT, voiceId: 'simulated-local-voice' })),
    rubrics: bundle.rubrics.map(rubric => ({ ...strip(rubric), review: approvedDecision() })),
    assessments: allBlueprints(bundle).map(blueprint => ({ ...strip(blueprint), review: approvedDecision() })),
    activityDefinitions: bundle.activityDefinitions.map(activity => ({ ...strip(activity), review: approvedDecision() }))
  };
}

function releaseSimulation(bundle, out) {
  const payload = simulatedRelease(bundle);
  const curriculum = createCurriculumRegistry({ skills: payload.skills, rubrics: payload.rubrics });
  if (!curriculum.ok) return out(`registry: ${curriculum.error.message}`);
  const catalog = createContentCatalog({ items: payload.items, languages: bundle.languages, skills: curriculum.value });
  if (!catalog.ok) return out(`catalog: ${catalog.error.message}`);
  try {
    validateReleaseGraph(payload, catalog.value);
    return undefined;
  } catch {
    // Localize the failure below: the release graph stops at its first error.
  }
  for (const assessment of payload.assessments) {
    try {
      validateReleaseGraph({ ...payload, assessments: [assessment],
        activityDefinitions: payload.activityDefinitions.filter(activity => activity.assessment?.id === assessment.id) }, catalog.value);
    } catch (error) {
      out(`${assessment.id}: ${error.message}`);
    }
  }
  try {
    validateReleaseGraph({ ...payload, assessments: [],
      activityDefinitions: payload.activityDefinitions.filter(activity => !activity.assessment) }, catalog.value);
  } catch (error) {
    out(`model/guided activities: ${error.message}`);
  }
  return undefined;
}

function prerequisiteDag(bundle, out) {
  const result = createCurriculumRegistry({ skills: bundle.skills, rubrics: bundle.rubrics });
  if (!result.ok) out(result.error.message);
}

function prerequisiteLevels(bundle, out) {
  for (const skill of bundle.skills) {
    for (const id of skill.prerequisiteSkillIds) {
      if (bundle.skillById.get(id).level > skill.level) out(`${skill.id} (level ${skill.level}) requires higher-level ${id}`);
    }
  }
}

function levelCoverage(bundle, out) {
  for (let level = 0; level <= 13; level += 1) if (!bundle.skills.some(skill => skill.level === level)) out(`level ${level} has no skill`);
}

const pooledDecodable = bundle => bundle.pools.filter(pool => DECODABLE_CONSTRUCTS.has(bundle.skillById.get(pool.skillId).construct));

function decodability(bundle, out) {
  for (const pool of pooledDecodable(bundle)) {
    const allowed = new Set([pool.skillId, ...bundle.closure(pool.skillId)]);
    for (const id of poolContentIds(pool)) {
      const content = bundle.byId.get(id);
      const missing = content.authoring.decodingRequirements.filter(id => !allowed.has(id));
      if (missing.length) out(`${pool.skillId}: ${content.id} requires ${missing.join(', ')}`);
    }
  }
}

function itemLevel(bundle, out) {
  for (const pool of pooledDecodable(bundle)) {
    const { level } = bundle.skillById.get(pool.skillId);
    for (const id of poolContentIds(pool)) {
      const content = bundle.byId.get(id);
      if (content.authoring.level > level) out(`${pool.skillId} (level ${level}): ${content.id} is level ${content.authoring.level}`);
    }
  }
}

function constructAlignment(bundle, out) {
  for (const blueprint of allBlueprints(bundle)) {
    const skill = bundle.skillById.get(blueprint.primarySkill.id);
    if (blueprint.construct !== skill.construct || bundle.rubricById.get(blueprint.rubricId).construct !== skill.construct) {
      out(`${blueprint.id}: construct mismatch`);
    }
  }
}

function stimulusPolicy(bundle, out) {
  for (const blueprint of allBlueprints(bundle)) {
    const textOnly = DECODABLE_CONSTRUCTS.has(blueprint.construct);
    for (const entry of blueprint.items) {
      if (textOnly && entry.stimulus !== 'text') out(`${blueprint.id}: ${entry.content.id} uses ${entry.stimulus}`);
      if (blueprint.construct === 'listening-comprehension' && entry.stimulus !== 'audio') out(`${blueprint.id}: listening item without audio`);
      if (entry.stimulus === 'image' && ['recognition', 'sound-mapping'].includes(blueprint.construct)) out(`${blueprint.id}: image stimulus`);
      if (textOnly && bundle.byId.get(entry.content.id)?.mediaIds.some(media => !isAudioMediaId(media))) out(`${blueprint.id}: ${entry.content.id} carries media`);
    }
  }
}

function responseMode(bundle, out) {
  for (const blueprint of allBlueprints(bundle)) {
    for (const entry of blueprint.items) {
      if (blueprint.responseMode === 'adult-observed' && entry.optionIds.length) out(`${blueprint.id}: adult-observed item with options`);
      if (blueprint.responseMode === 'choice' && entry.optionIds.length < 2) out(`${blueprint.id}: choice item with fewer than 2 options`);
    }
  }
}

function nextLevels(bundle, out) {
  for (const skill of bundle.skills) {
    for (const id of skill.nextSkillIds) if (bundle.skillById.get(id).level < skill.level) out(`${skill.id} → ${id}`);
  }
}

function contentSuitability(bundle, out) {
  for (const item of bundle.items) {
    if (!ALLOWED_THEMES.includes(item.theme)) out(`${item.id}: theme ${item.theme}`);
    if (PROHIBITED_GLOSSES.includes(authoringOf(item).gloss)) out(`${item.id}: prohibited vocabulary ${item.authoring.gloss}`);
  }
}

function singleSyllableUnits(bundle, out) {
  for (const pool of bundle.pools.filter(entry => /^ar\.(vowel|long|sukun|blend)\./u.test(entry.skillId))) {
    for (const id of poolContentIds(pool)) {
      const content = bundle.byId.get(id);
      if (!['syllable', 'letter'].includes(content.kind)) out(`${pool.skillId}: ${content.id} is a ${content.kind}`);
    }
  }
}

function recognitionVsDecoding(bundle, out) {
  for (const pool of bundle.pools) {
    const decoding = pool.skillId.startsWith('ar.decode.word.');
    const familiar = pool.skillId === 'ar.word.recognize-familiar';
    if (!decoding && !familiar) continue;
    for (const id of poolContentIds(pool)) {
      const isFamiliar = bundle.byId.get(id).authoring.familiarity === 'familiar-v1-vocabulary';
      if ((decoding && isFamiliar) || (familiar && !isFamiliar)) out(`${pool.skillId}: ${id}`);
    }
  }
}

function prerequisiteRoles(bundle, out) {
  for (const item of bundle.items) {
    const { role, decodingRequirements } = item.authoring;
    const expected = role === 'stimulus' ? [] : decodingRequirements.filter(id => !item.skillIds.includes(id));
    if (JSON.stringify(expected) !== JSON.stringify(item.prerequisiteSkillIds)) out(`${item.id}: prerequisites do not match its ${role} role`);
  }
}

function duplicateIds(bundle, out) {
  const seen = new Set();
  const all = [...bundle.items, ...bundle.skills, ...allBlueprints(bundle), ...bundle.audio, ...bundle.illustrations,
    ...bundle.graphemes, ...bundle.reviewPools, ...bundle.activityDefinitions, ...bundle.rubrics].map(record => record.id);
  for (const value of all) {
    if (seen.has(value)) out(`duplicate id ${value}`);
    seen.add(value);
  }
}

function duplicateText(bundle, out) {
  const seen = new Map();
  for (const item of bundle.items.filter(entry => !['question', 'print-example'].includes(entry.kind) && !entry.features.includes('use:instruction'))) {
    const key = `${item.kind}|${item.authoring.role}|${item.displayText}`;
    if (seen.has(key)) out(`${item.id} duplicates ${seen.get(key)}`);
    else seen.set(key, item.id);
  }
}

const skeleton = text => text.replace(/[\u064B-\u0652\u0670]/gu, '');

function nearDuplicateWords(bundle, out) {
  const groups = new Map();
  for (const item of bundle.items.filter(entry => entry.kind === 'word' && entry.authoring.formName === 'citation')) {
    const key = skeleton(item.displayText);
    groups.set(key, [...(groups.get(key) || []), item.id]);
  }
  for (const ids of groups.values()) if (ids.length > 1) out(`homographs: ${ids.join(', ')}`);
}

function nearDuplicateSentences(bundle, out) {
  const signatures = new Map();
  for (const sentence of bundle.items.filter(item => item.kind === 'sentence' && !item.features.includes('use:instruction'))) {
    const words = sentence.authoring.tokens.map(token => token.surface);
    words.forEach((unused, index) => {
      const key = `${words.length}|${index}|${words.filter((word, position) => position !== index).join(' ')}`;
      if (signatures.has(key) && signatures.get(key) !== sentence.id) out(`${sentence.id} ~ ${signatures.get(key)}`);
      signatures.set(key, sentence.id);
    });
  }
}

function nfc(bundle, out) {
  for (const item of bundle.items) {
    for (const field of ['displayText', 'vocalizedText', 'pronunciationText']) {
      const value = item[field];
      if (value && (value.normalize('NFC') !== value || /[\uFB50-\uFDFF\uFE70-\uFEFF\u0640]/u.test(value))) out(`${item.id}.${field}`);
    }
  }
}

function vocalization(bundle, out) {
  for (const item of bundle.items.filter(entry => entry.kind !== 'letter')) {
    try {
      if (['syllable', 'word'].includes(item.kind)) analyzeWord(item.displayText);
      else analyzeText(item.displayText.replace(/\n/gu, ' '), bundle.lexiconIndex);
    } catch (error) {
      out(`${item.id}: ${error.message}`);
    }
  }
}

function answerInStem(bundle, out) {
  for (const item of bundle.items.filter(entry => entry.question)) {
    const stemLemmas = new Set(item.authoring.tokens.map(token => token.ref?.id));
    for (const answer of item.question.correctAnswerIds) if (stemLemmas.has(answer)) out(`${item.id}: answer ${answer} appears in stem`);
  }
}

function distractorCount(bundle, out) {
  for (const item of bundle.items.filter(entry => entry.question)) {
    if (item.question.distractorIds.length < 2) out(`${item.id}: ${item.question.distractorIds.length} distractor(s)`);
  }
}

const REQUIRED_SHORTFALL = /^(assessment-set|review-set-[12]-|check-blueprint|review-blueprint)/u;

function requiredSets(bundle, out) {
  for (const pool of bundle.pools) for (const shortfall of pool.shortfalls) if (REQUIRED_SHORTFALL.test(shortfall)) out(`${pool.skillId}: ${shortfall}`);
}

function targetSets(bundle, out) {
  for (const pool of bundle.pools) for (const shortfall of pool.shortfalls) if (!REQUIRED_SHORTFALL.test(shortfall)) out(`${pool.skillId}: ${shortfall}`);
}

function schema(bundle, out) {
  bundle.schemaFailures.forEach(failure => out(failure));
}

function pendingReview(bundle, out) {
  const pending = bundle.items.filter(item => Object.values(item.review).some(decision => decision.status === 'pending')).length;
  if (pending) out(`${pending} content items have pending review dimensions`);
}

function unassignedItems(bundle, out) {
  const unassigned = bundle.items.filter(item => item.skillIds.length === 0);
  if (unassigned.length) out(`${unassigned.length} vocabulary/inventory items have no skill yet (kinds: ${[...new Set(unassigned.map(item => item.kind))].join(', ')})`);
}

const EXECUTORS = Object.freeze({
  'skill-references': skillReferences, 'vocabulary-references': vocabularyReferences, 'content-references': contentReferences,
  'token-reconstruction': tokenReconstruction, 'story-reconstruction': storyReconstruction, 'question-spans': questionSpans,
  'choice-options': choiceOptions, 'option-keys': optionKeys, 'set-disjointness': setDisjointness,
  'registry-references': registryReferences, 'runtime-content': runtimeContent, 'runtime-records': runtimeRecords,
  'release-simulation': releaseSimulation, 'prerequisite-dag': prerequisiteDag, 'prerequisite-levels': prerequisiteLevels,
  'level-coverage': levelCoverage, decodability, 'item-level': itemLevel, 'construct-alignment': constructAlignment,
  'stimulus-policy': stimulusPolicy, 'response-mode': responseMode, 'next-levels': nextLevels,
  'content-suitability': contentSuitability, 'single-syllable-units': singleSyllableUnits,
  'recognition-vs-decoding': recognitionVsDecoding, 'prerequisite-roles': prerequisiteRoles, 'duplicate-ids': duplicateIds,
  'duplicate-text': duplicateText, 'near-duplicate-words': nearDuplicateWords, 'near-duplicate-sentences': nearDuplicateSentences,
  nfc, vocalization, 'answer-in-stem': answerInStem, 'distractor-count': distractorCount, 'required-sets': requiredSets,
  'target-sets': targetSets, schema, 'pending-review': pendingReview, 'unassigned-items': unassignedItems
});

export function runRules(rules, bundle) {
  return rules.map(definition => {
    const violations = [];
    EXECUTORS[definition.check](bundle, message => violations.push(message));
    return { ...definition, status: violations.length ? 'fail' : 'pass', violationCount: violations.length,
      violations: violations.slice(0, 25) };
  });
}
