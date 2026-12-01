import { createHash } from 'node:crypto';
import { CONSONANTS, LETTER_BY_CHAR, areConfusable } from './arabic.js';
import { isDecodableFor } from './features.js';

export const DEFAULT_PLAN = Object.freeze({ itemCount: 10, assessmentSets: 2, reviewSets: 5, practice: 10, teaching: 3 });
export const FLUENCY_PLAN = Object.freeze({ itemCount: 1, assessmentSets: 2, reviewSets: 5, practice: 6, teaching: 2 });
export const MINIMUMS = Object.freeze({ assessmentSets: 2, reviewSets: 1, teaching: 1 });

const ref = id => ({ id, version: 1 });
const stableHash = text => createHash('sha256').update(text).digest('hex');

export function candidate(contentId, promptId, { optionIds = [], correctOptionIds = [], stimulus = 'text',
  featureTags = [], identity = contentId } = {}) {
  return { contentId, promptId, optionIds, correctOptionIds, stimulus, featureTags: [...new Set(featureTags)].sort(), identity };
}

function dedupeByIdentity(candidates) {
  const seen = new Set();
  return candidates.filter(item => {
    if (seen.has(item.identity)) return false;
    seen.add(item.identity);
    return true;
  });
}

const countWith = (items, feature) => items.filter(item => item.featureTags.includes(feature)).length;

/** Picks `count` items meeting minimum feature counts first, then balances the remaining tags. */
export function selectSet(pool, count, requirements) {
  const chosen = [];
  const takeAt = index => chosen.push(...pool.splice(index, 1));
  for (const { feature, minCount } of requirements) {
    while (countWith(chosen, feature) < minCount && chosen.length < count) {
      const index = pool.findIndex(item => item.featureTags.includes(feature));
      if (index < 0) break;
      takeAt(index);
    }
  }
  while (chosen.length < count && pool.length > 0) {
    const frequency = new Map();
    for (const item of pool) for (const tag of item.featureTags) frequency.set(tag, (frequency.get(tag) || 0) + 1);
    const abundance = item => Math.min(Infinity, ...item.featureTags.map(tag => frequency.get(tag)));
    let best = 0;
    for (let index = 1; index < pool.length; index += 1) {
      if (abundance(pool[index]) > abundance(pool[best])) best = index;
    }
    takeAt(best);
  }
  const complete = chosen.length === count
    && requirements.every(({ feature, minCount }) => countWith(chosen, feature) >= minCount);
  return { items: chosen, complete };
}

/** Partitions eligible candidates into disjoint teaching, practice, assessment, review and alternate sets. */
export function partition(skillId, candidates, plan, requirements) {
  const pool = dedupeByIdentity(candidates)
    .map(item => ({ item, key: stableHash(`${skillId}|${item.identity}`) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(entry => entry.item);
  const eligibleCount = pool.length;
  const shortfalls = [];
  const assessmentSets = [];
  for (let index = 0; index < plan.assessmentSets; index += 1) {
    const set = selectSet(pool, plan.itemCount, requirements);
    if (!set.complete) shortfalls.push(`assessment-set-${index + 1}-incomplete`);
    if (set.items.length) assessmentSets.push(set.items);
  }
  const reviewSets = [];
  const firstReview = selectSet(pool, plan.itemCount, requirements);
  if (!firstReview.complete) shortfalls.push('review-set-1-incomplete');
  if (firstReview.items.length) reviewSets.push(firstReview.items);
  const addReviewSets = (from, to) => {
    for (let index = from; index < to; index += 1) {
      const set = selectSet(pool, plan.itemCount, requirements);
      if (set.complete) reviewSets.push(set.items);
      else {
        pool.push(...set.items);
        shortfalls.push(`review-set-${index + 1}-unavailable`);
        return false;
      }
    }
    return true;
  };
  const secondReview = addReviewSets(1, Math.min(2, plan.reviewSets));
  const teaching = selectSet(pool, 1, []).items;
  const practice = selectSet(pool, plan.practice, []).items;
  if (practice.length < plan.practice) shortfalls.push('practice-below-target');
  teaching.push(...selectSet(pool, plan.teaching - 1, []).items);
  if (teaching.length < plan.teaching) shortfalls.push('teaching-below-target');
  if (secondReview) addReviewSets(2, plan.reviewSets);
  return { eligibleCount, teaching, practice, assessmentSets, reviewSets, alternates: pool, shortfalls };
}

export function toAssessmentItem(entry) {
  return {
    content: ref(entry.contentId), prompt: ref(entry.promptId), optionIds: entry.optionIds,
    correctOptionIds: entry.correctOptionIds, stimulus: entry.stimulus, featureTags: entry.featureTags
  };
}

/**
 * Mirrors the selection order of src/assessment/assessment.js (content-ID order, first balanced path) so the
 * allocator can guarantee two disjoint sessions; the release simulation re-checks with the real selector.
 */
function firstBalancedSelection(entries, count, requirements) {
  const target = requirements.map(requirement => requirement.minCount);
  let states = new Map([[`0|${target.map(() => 0).join(',')}`, { counts: target.map(() => 0), items: [] }]]);
  for (const entry of [...entries].sort((a, b) => (a.contentId < b.contentId ? -1 : a.contentId > b.contentId ? 1 : 0))) {
    const next = new Map(states);
    for (const state of states.values()) {
      if (state.items.length === count) continue;
      const counts = state.counts.map((value, index) => Math.min(target[index],
        value + Number(entry.featureTags.includes(requirements[index].feature))));
      const key = `${state.items.length + 1}|${counts.join(',')}`;
      if (!next.has(key)) next.set(key, { counts, items: [...state.items, entry] });
    }
    states = next;
  }
  return states.get(`${count}|${target.join(',')}`)?.items;
}

export function supportsTwoSessions(entries, count, requirements) {
  return countSequentialSessions(entries, count, requirements, 2) === 2;
}

/** Number of successive fresh sessions the selector order can draw before the blueprint is exhausted (capped). */
export function countSequentialSessions(entries, count, requirements, cap) {
  let remaining = entries;
  let sessions = 0;
  while (sessions < cap) {
    const selected = firstBalancedSelection(remaining, count, requirements);
    if (!selected) break;
    sessions += 1;
    const used = new Set(selected.map(entry => entry.contentId));
    remaining = remaining.filter(entry => !used.has(entry.contentId));
  }
  return sessions;
}

/** Moves alternates from the donor list until the blueprint supports two disjoint balanced sessions. */
export function rebalanceForTwoSessions(core, own, donor, count, requirements) {
  const scarce = requirements.map(requirement => requirement.feature);
  while (!supportsTwoSessions([...core, ...own], count, requirements)) {
    const index = donor.findIndex(entry => entry.featureTags.some(tag => scarce.includes(tag)));
    if (index < 0) return false;
    own.push(...donor.splice(index, 1));
  }
  return true;
}

/** Deterministic distractor letters: neither confusable with the target nor with each other. */
export function distractorLetters(targetChar, seed, count = 3) {
  const start = parseInt(stableHash(`${targetChar}|${seed}`).slice(0, 8), 16) % CONSONANTS.length;
  const chosen = [];
  for (let offset = 0; offset < CONSONANTS.length && chosen.length < count; offset += 1) {
    const letter = CONSONANTS[(start + offset) % CONSONANTS.length].char;
    if (!areConfusable(letter, targetChar) && chosen.every(other => !areConfusable(other, letter))) chosen.push(letter);
  }
  return chosen;
}

export const letterItemId = char => `ar.letter.${LETTER_BY_CHAR.get(char).id}`;

export function rotate(list, seed, count) {
  if (list.length === 0) return [];
  const start = parseInt(stableHash(seed).slice(0, 8), 16) % list.length;
  const result = [];
  for (let offset = 0; offset < list.length && result.length < count; offset += 1) result.push(list[(start + offset) % list.length]);
  return result;
}

export function decodableFilter(context, skillId) {
  const closure = context.closure(skillId);
  return item => isDecodableFor(item.required, skillId, closure);
}
