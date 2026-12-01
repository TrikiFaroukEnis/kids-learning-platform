const DEMONSTRATED_STATES = new Set(['demonstrated', 'retain']);
const PRACTICING_STATES = new Set(['introduced', 'practicing', 'learning']);
const MIN_SCORED_ANSWERS = 3;
const STRONG_ACCURACY = 0.85;
const WEAK_ACCURACY = 0.6;
const MAX_LISTED = 5;

function accuracyBySkill(attempts) {
  const tally = new Map();
  for (const attempt of attempts) {
    const outcome = attempt.firstResponse?.outcome;
    if (!['correct', 'incorrect'].includes(outcome)) continue;
    const entry = tally.get(attempt.skill.id) || { correct: 0, scored: 0 };
    entry.scored += 1;
    if (outcome === 'correct') entry.correct += 1;
    tally.set(attempt.skill.id, entry);
  }
  return new Map([...tally].filter(([, entry]) => entry.scored >= MIN_SCORED_ANSWERS)
    .map(([skillId, entry]) => [skillId, entry.correct / entry.scored]));
}

function supportReason(state, accuracy, isDue) {
  if (state?.reasonCodes?.includes('conflicting-evidence')) return 'conflicting-evidence';
  if (isDue || state?.state === 'review-needed') return 'review-due';
  if (accuracy !== undefined && accuracy < WEAK_ACCURACY) return 'low-accuracy';
  return undefined;
}

function strengthReason(state, accuracy) {
  if (DEMONSTRATED_STATES.has(state?.state)) return state.state;
  if (accuracy !== undefined && accuracy >= STRONG_ACCURACY) return 'accurate';
  return undefined;
}

function countProgress(skillIds, states, startedSkillIds) {
  const counts = { total: skillIds.length, started: 0, demonstrated: 0, practicing: 0 };
  for (const skillId of skillIds) {
    const state = states.get(skillId)?.state;
    if (DEMONSTRATED_STATES.has(state) || state === 'review-needed') counts.demonstrated += 1;
    else if (PRACTICING_STATES.has(state)) counts.practicing += 1;
    if (startedSkillIds.has(skillId) || (state && state !== 'not-introduced')) counts.started += 1;
  }
  return counts;
}

/**
 * Summarizes a learner's progress for the family page: overall counts, strengths and skills needing support.
 * @param {{ skillIds: string[], skillStates: object[], attempts: object[], sessions: object[], dueSkillIds: string[] }} input
 */
export function summarizeFamilyProgress(input) {
  const skillIds = [...new Set(input.skillIds)];
  const known = new Set(skillIds);
  const states = new Map(input.skillStates.filter(state => known.has(state.skillId))
    .map(state => [state.skillId, state]));
  const attempts = input.attempts.filter(attempt => known.has(attempt.skill?.id));
  const startedSkillIds = new Set([...input.sessions.map(session => session.skillId),
    ...attempts.map(attempt => attempt.skill.id)]);
  const accuracy = accuracyBySkill(attempts);
  const due = new Set(input.dueSkillIds);
  const strengths = [];
  const needsSupport = [];
  for (const skillId of skillIds) {
    const state = states.get(skillId);
    const support = supportReason(state, accuracy.get(skillId), due.has(skillId));
    if (support) {
      needsSupport.push({ skillId, reason: support, accuracy: accuracy.get(skillId) });
      continue;
    }
    const strength = strengthReason(state, accuracy.get(skillId));
    if (strength) strengths.push({ skillId, reason: strength, accuracy: accuracy.get(skillId) });
  }
  return {
    counts: countProgress(skillIds, states, startedSkillIds),
    strengths: strengths.slice(0, MAX_LISTED),
    needsSupport: needsSupport.slice(0, MAX_LISTED)
  };
}
