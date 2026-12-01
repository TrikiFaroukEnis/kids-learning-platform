import { ALL_LETTERS, CONSONANTS } from './arabic.js';
import { isAudioMediaId, REVIEW_DIMENSIONS } from './records.js';

const NA = 'not-applicable';
const CORPUS_THEMES = ['family', 'home', 'school', 'animals', 'nature', 'food', 'transport', 'body', 'daily-life'];

export const MANDATORY_FORMS = Object.freeze([
  ['alif', 'letter:alif-long-or-wasl', item => item.features.includes('long-a') || item.features.includes('hamzat-wasl')],
  ['hamza-alif-above', 'hamza-alif-above', null], ['hamza-alif-below', 'hamza-alif-below', null], ['alif-madda', 'alif-madda', null],
  ['hamza-standalone', 'hamza-standalone', null], ['hamza-waw', 'hamza-waw', null], ['hamza-ya', 'hamza-ya', null],
  ['ta-marbuta', 'ta-marbuta', null], ['hamzat-wasl', 'hamzat-wasl', null], ['hamzat-qat', 'hamzat-qat', null],
  ['shadda', 'shadda', null], ['sukun', 'sukun', null], ['tanwin-fath', 'tanwin-a', null], ['tanwin-kasr', 'tanwin-i', null],
  ['tanwin-damm', 'tanwin-u', null], ['short-fatha', 'vowel-a', null], ['short-kasra', 'vowel-i', null], ['short-damma', 'vowel-u', null],
  ['long-alif', 'long-a', null], ['long-waw', 'long-u', null], ['long-ya', 'long-i', null],
  ['madd', 'madd', item => ['long-a', 'long-i', 'long-u', 'alif-madda'].some(feature => item.features.includes(feature))],
  ['diphthong', 'diphthong', null], ['lam-shamsiyya', 'lam-shamsiyya', null], ['lam-qamariyya', 'lam-qamariyya', null],
  ['alif-maqsura', 'alif-maqsura', null]
]);

function cell(fields) {
  return {
    cellId: fields.cellId, family: fields.family, skillId: fields.skillId || NA, level: fields.level ?? NA,
    contentType: fields.contentType || NA, construct: fields.construct || NA, pattern: fields.pattern || NA,
    feature: fields.feature || NA, context: fields.context || NA, intendedUse: fields.intendedUse || NA,
    requiredCount: fields.requiredCount, requiredDistinctSets: fields.requiredDistinctSets || 0,
    prerequisiteSkillIds: fields.prerequisiteSkillIds || [], mediaRequirement: fields.mediaRequirement || NA,
    reviewRequirement: fields.reviewRequirement || 'all-applicable-dimensions-approved',
    severityIfMissing: fields.severityIfMissing || 'BLOCKER'
  };
}

function skillCells(skill, plan) {
  const base = { skillId: skill.id, level: skill.level, construct: skill.construct, prerequisiteSkillIds: skill.prerequisiteSkillIds };
  const stimulusAudio = ['sound-mapping', 'listening-comprehension'].includes(skill.construct)
    || skill.id.startsWith('ar.recognize.') || skill.id === 'ar.word.recognize-familiar' || skill.id.startsWith('ar.print.');
  const media = ['ar.print.text-vs-picture', 'ar.print.book-orientation'].includes(skill.id) ? 'illustration-per-item' : NA;
  return [
    cell({ ...base, cellId: `${skill.id}.teaching`, family: 'skill-pool', intendedUse: 'model', requiredCount: 1 }),
    cell({ ...base, cellId: `${skill.id}.teaching-target`, family: 'skill-pool', intendedUse: 'model', requiredCount: plan.teaching, severityIfMissing: 'WARNING' }),
    cell({ ...base, cellId: `${skill.id}.practice`, family: 'skill-pool', intendedUse: 'guided', requiredCount: plan.practice, severityIfMissing: 'WARNING' }),
    cell({ ...base, cellId: `${skill.id}.assessment`, family: 'assessment-pool', intendedUse: 'assessment',
      requiredCount: plan.itemCount * 2, requiredDistinctSets: 2, mediaRequirement: media }),
    cell({ ...base, cellId: `${skill.id}.review`, family: 'review-pool', intendedUse: 'review', requiredCount: plan.itemCount, requiredDistinctSets: 1 }),
    ...[2, 3, 4, 5].map(cycle => cell({ ...base, cellId: `${skill.id}.review-cycle-${cycle}`, family: 'review-pool', intendedUse: 'review',
      context: `retention-interval-${cycle}`, requiredCount: plan.itemCount, requiredDistinctSets: 1,
      severityIfMissing: cycle === 2 ? 'BLOCKER' : 'WARNING' })),
    ...(stimulusAudio ? [cell({ ...base, cellId: `${skill.id}.audio`, family: 'media', intendedUse: 'assessment',
      context: 'stimulus', mediaRequirement: 'reviewed-local-tts-or-recording', requiredCount: 1 })] : []),
    ...(media !== NA ? [cell({ ...base, cellId: `${skill.id}.illustrations`, family: 'media', intendedUse: 'assessment',
      mediaRequirement: media, requiredCount: plan.itemCount * 2 })] : [])
  ];
}

/** Versioned required-cell manifest derived from the skill registry and the brief's mandatory coverage. */
export function buildCoverageManifest(skills, plans) {
  const cells = [
    ...ALL_LETTERS.map(letter => cell({ cellId: `letter.${letter.id}`, family: 'letters', contentType: 'letter', feature: `letter:${letter.id}`, requiredCount: 1 })),
    ...MANDATORY_FORMS.map(([name, feature]) => cell({ cellId: `form.${name}`, family: 'forms', contentType: 'word', feature, requiredCount: 30 })),
    cell({ cellId: 'syllable.cv', family: 'syllables', contentType: 'syllable', pattern: 'CV', context: 'isolated-instructional-unit', requiredCount: CONSONANTS.length * 3 }),
    cell({ cellId: 'syllable.cvv', family: 'syllables', contentType: 'syllable', pattern: 'CVV', context: 'isolated-instructional-unit', requiredCount: CONSONANTS.length * 3 - 2 }),
    ...['CVC', 'CVVC'].map(pattern => cell({ cellId: `syllable.${pattern.toLowerCase()}`, family: 'syllables', contentType: 'syllable', pattern, requiredCount: 40 })),
    cell({ cellId: 'syllable.cvcc', family: 'syllables', contentType: 'syllable', pattern: 'CVCC', requiredCount: 20 }),
    cell({ cellId: 'syllable.diphthong', family: 'syllables', contentType: 'syllable', feature: 'diphthong', requiredCount: 40 }),
    ...Array.from({ length: 14 }, (unused, level) => cell({ cellId: `level.${level}`, family: 'levels', level, requiredCount: 1 })),
    ...skills.flatMap(skill => skillCells(skill, plans.get(skill.id))),
    ...[['micro', 10], ['short', 20], ['learning', 10]].map(([type, count]) => cell({ cellId: `story.${type}`, family: 'stories', contentType: 'story', feature: `story:${type}`, requiredCount: count })),
    ...[['reading', 20], ['listening', 10], ['fluency', 10]].map(([group, count]) => cell({ cellId: `story-group.${group}`, family: 'stories', contentType: 'story', feature: `group:${group}`, requiredCount: count })),
    ...[['word-meaning', 40], ['sentence-meaning', 40], ['character', 10], ['location', 10], ['object', 10], ['sequence', 40]]
      .map(([type, count]) => cell({ cellId: `question.${type}`, family: 'questions', contentType: 'question', feature: `question:${type}`, requiredCount: count })),
    cell({ cellId: 'question.listening', family: 'questions', contentType: 'question', construct: 'listening-comprehension', requiredCount: 40 }),
    ...CORPUS_THEMES.map(theme => cell({ cellId: `theme.${theme}`, family: 'themes', contentType: 'word', feature: `theme:${theme}`, requiredCount: 30 }))
  ];
  return { manifestVersion: 1, curriculumVersion: 1, cells };
}

const isApproved = item => REVIEW_DIMENSIONS.every(dimension => ['approved', 'not-applicable'].includes(item.review[dimension].status));

/**
 * Form coverage counts distinct lexemes: tanwin kasr and the article only occur in inflected or definite
 * surface forms, so the first surface form per lemma (citation first) represents that lexeme.
 */
function firstPerLemma(items) {
  const byLemma = new Map();
  for (const item of items) {
    const lemmaId = item.authoring.lemmaId || item.id;
    const current = byLemma.get(lemmaId);
    if (!current || (item.authoring.formName === 'citation' && current.authoring.formName !== 'citation')) byLemma.set(lemmaId, item);
  }
  return [...byLemma.values()];
}

function inventoryCandidates(definition, bundle) {
  const items = bundle.items;
  switch (definition.family) {
    case 'letters': return items.filter(item => item.id === `ar.letter.${definition.feature.slice(7)}`);
    case 'forms': {
      const custom = MANDATORY_FORMS.find(([name]) => `form.${name}` === definition.cellId)[2];
      const matching = items.filter(item => item.kind === 'word'
        && (custom ? custom(item) : item.features.includes(definition.feature)));
      return firstPerLemma(matching);
    }
    case 'syllables':
      return items.filter(item => item.kind === 'syllable' && (definition.pattern === NA || item.authoring.pattern === definition.pattern)
        && (definition.context === NA || item.authoring.context === definition.context)
        && (definition.feature === NA || item.features.includes(definition.feature)));
    case 'stories': return items.filter(item => item.kind === 'story' && item.features.includes(definition.feature));
    case 'questions':
      return items.filter(item => item.kind === 'question' && (definition.construct === NA
        ? item.authoring.questionType === definition.feature.slice(9) : item.authoring.construct === definition.construct));
    case 'themes': return items.filter(item => item.kind === 'word' && item.authoring.formName === 'citation' && item.authoring.corpusTheme === definition.feature.slice(6));
    default: return [];
  }
}

function poolSets(definition, bundle) {
  const pool = bundle.poolBySkill.get(definition.skillId);
  const use = definition.cellId.slice(definition.skillId.length + 1);
  const ids = entries => entries.map(entry => entry.content.id);
  if (use === 'teaching' || use === 'teaching-target') return [ids(pool.teachingSet)];
  if (use === 'practice') return [ids(pool.practiceSet)];
  if (use === 'assessment') return pool.assessmentSets.filter(set => set.contentIds.length === pool.plan.itemCount).map(set => set.contentIds);
  if (use === 'review') return pool.reviewSets.slice(0, 1).map(set => set.contentIds);
  if (use.startsWith('review-cycle-')) return pool.reviewSets.slice(Number(use.at(-1)) - 1, Number(use.at(-1))).map(set => set.contentIds);
  return [];
}

function evaluateSkillCell(definition, bundle) {
  if (definition.family === 'levels') {
    const skills = bundle.skills.filter(skill => skill.level === definition.level);
    return { draft: skills.map(skill => ({ id: skill.id })), sets: [], eligible: skills.map(skill => ({ id: skill.id })), mediaMissing: false };
  }
  if (definition.family === 'media') {
    const blueprint = bundle.blueprintBySkill.get(definition.skillId);
    const entries = blueprint ? blueprint.items : [];
    if (definition.mediaRequirement === 'illustration-per-item') {
      const imagesOf = entry => bundle.byId.get(entry.content.id).mediaIds.filter(media => !isAudioMediaId(media));
      const draft = entries.filter(entry => imagesOf(entry).every(media => bundle.illustrationIds.has(media)));
      const eligible = draft.filter(entry => imagesOf(entry).every(media => bundle.illustrationById.get(media).review.status === 'approved'));
      return { draft, sets: [], eligible, mediaMissing: eligible.length < definition.requiredCount };
    }
    const ids = new Set(entries.flatMap(entry => [entry.content.id, entry.prompt.id]));
    const draft = bundle.audio.filter(asset => ids.has(asset.contentId));
    const eligible = draft.filter(asset => asset.status === 'reviewed');
    return { draft, sets: [], eligible, mediaMissing: eligible.length < definition.requiredCount };
  }
  const sets = poolSets(definition, bundle);
  const entries = sets.flat().map(id => bundle.byId.get(id));
  const approvedSets = sets.filter(set => set.every(id => isApproved(bundle.byId.get(id))));
  return { draft: entries, sets, eligible: entries.filter(isApproved), approvedSets, mediaMissing: false };
}

function statusOf(count, required, sets, requiredSets) {
  if (count >= required && sets >= requiredSets) return 'complete';
  return count === 0 ? 'missing' : 'partial';
}

/** Evaluates every cell against draft inventory and against approved (eligible) inventory. */
export function computeCoverage(manifest, bundle) {
  const cells = manifest.cells.map(definition => {
    const evaluated = ['skill-pool', 'assessment-pool', 'review-pool', 'media', 'levels'].includes(definition.family)
      ? evaluateSkillCell(definition, bundle)
      : (() => { const draft = inventoryCandidates(definition, bundle); return { draft, sets: [], eligible: draft.filter(isApproved), approvedSets: [] }; })();
    const draftSets = evaluated.sets.length;
    const draftStatus = statusOf(evaluated.draft.length, definition.requiredCount, draftSets, definition.requiredDistinctSets);
    const status = statusOf(evaluated.eligible.length, definition.requiredCount, (evaluated.approvedSets || []).length, definition.requiredDistinctSets);
    const blockers = [];
    if (status !== 'complete' && evaluated.draft.length > 0 && definition.family !== 'media') blockers.push('pending-human-review');
    if (evaluated.mediaMissing) blockers.push(definition.mediaRequirement === 'illustration-per-item' ? 'illustration-assets-missing' : 'reviewed-audio-missing');
    if (draftStatus !== 'complete' && definition.family !== 'media') blockers.push('insufficient-draft-inventory');
    return { cellId: definition.cellId, family: definition.family, severityIfMissing: definition.severityIfMissing,
      requiredCount: definition.requiredCount, draftCount: evaluated.draft.length, eligibleCount: evaluated.eligible.length,
      requiredDistinctSets: definition.requiredDistinctSets, draftDistinctSets: draftSets,
      availableDistinctSets: (evaluated.approvedSets || []).length, draftStatus, status, blockers };
  });
  return summarize(manifest, cells, bundle);
}

const percent = (part, whole) => (whole === 0 ? NA : Math.round((part / whole) * 10000) / 100);

function summarize(manifest, cells, bundle) {
  const applicable = cells.filter(entry => entry.requiredCount > 0);
  const byFamily = {};
  for (const entry of applicable) {
    const family = byFamily[entry.family] || (byFamily[entry.family] = { applicableCells: 0, draftCompleteCells: 0, completeCells: 0, missingDraft: [] });
    family.applicableCells += 1;
    if (entry.draftStatus === 'complete') family.draftCompleteCells += 1;
    else family.missingDraft.push(entry.cellId);
    if (entry.status === 'complete') family.completeCells += 1;
  }
  for (const family of Object.values(byFamily)) {
    family.draftCoveragePercent = percent(family.draftCompleteCells, family.applicableCells);
    family.coveragePercent = percent(family.completeCells, family.applicableCells);
  }
  const blocking = applicable.filter(entry => entry.severityIfMissing === 'BLOCKER');
  const draftBlockers = blocking.filter(entry => entry.draftStatus !== 'complete');
  const warnings = applicable.filter(entry => entry.severityIfMissing === 'WARNING' && entry.draftStatus !== 'complete');
  const mediaBlockers = applicable.filter(entry => entry.blockers.some(reason => reason.endsWith('-missing')));
  return {
    curriculumVersion: manifest.curriculumVersion, manifestVersion: manifest.manifestVersion,
    coverage: {
      draftInventory: { applicableCells: blocking.length, completeCells: blocking.length - draftBlockers.length,
        coveragePercent: percent(blocking.length - draftBlockers.length, blocking.length) },
      approvedEligible: { applicableCells: applicable.length, completeCells: applicable.filter(entry => entry.status === 'complete').length,
        coveragePercent: percent(applicable.filter(entry => entry.status === 'complete').length, applicable.length) },
      byFamily
    },
    warnings: { count: warnings.length, cells: warnings.map(entry => ({ cellId: entry.cellId, draftCount: entry.draftCount,
      requiredCount: entry.requiredCount, draftDistinctSets: entry.draftDistinctSets, requiredDistinctSets: entry.requiredDistinctSets })) },
    blockers: {
      draftInventory: draftBlockers.map(entry => entry.cellId),
      pendingHumanReviewCells: applicable.filter(entry => entry.blockers.includes('pending-human-review')).length,
      mediaCells: mediaBlockers.map(entry => ({ cellId: entry.cellId, reasons: entry.blockers.filter(reason => reason.endsWith('-missing')) }))
    },
    lifecycle: lifecycleCounts(bundle.items),
    cells
  };
}

function lifecycleCounts(items) {
  const counts = { draft: 0, generated: 0, reviewed: 0, approved: 0, published: 0, deprecated: 0 };
  for (const item of items) counts[item.authoring.lifecycleStatus] += 1;
  return counts;
}

/** Levels × content-type distribution and per-skill set sizes. */
export function buildCoverageMatrix(bundle) {
  const kinds = ['letter', 'syllable', 'word', 'phrase', 'sentence', 'story', 'question', 'print-example'];
  const levels = Array.from({ length: 14 }, (unused, level) => {
    const skills = bundle.skills.filter(skill => skill.level === level);
    const used = new Map(kinds.map(kind => [kind, 0]));
    const seen = new Set();
    for (const skill of skills) {
      const pool = bundle.poolBySkill.get(skill.id);
      const ids = [...pool.teachingSet, ...pool.practiceSet].map(entry => entry.content.id)
        .concat(pool.assessmentSets.flatMap(set => set.contentIds), pool.reviewSets.flatMap(set => set.contentIds),
          pool.alternates.check, pool.alternates.review);
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const kind = bundle.byId.get(id).kind;
        used.set(kind, used.get(kind) + 1);
      }
    }
    return { level, skillCount: skills.length, constructs: [...new Set(skills.map(skill => skill.construct))], distinctItemsByKind: Object.fromEntries(used) };
  });
  const skills = bundle.skills.map(skill => {
    const pool = bundle.poolBySkill.get(skill.id);
    return { skillId: skill.id, level: skill.level, construct: skill.construct, eligibleDraftCount: pool.eligibleDraftCount,
      teaching: pool.teachingSet.length, practice: pool.practiceSet.length,
      assessmentSets: pool.assessmentSets.map(set => set.contentIds.length), reviewSets: pool.reviewSets.map(set => set.contentIds.length),
      alternates: pool.alternates.check.length + pool.alternates.review.length, shortfalls: pool.shortfalls };
  });
  return { levels, skills };
}
