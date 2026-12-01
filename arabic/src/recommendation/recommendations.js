import { selectAssessment } from '../assessment/assessment.js';
import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isIdArray, isInstant, isObject, isRef, requireValid } from '../core/validation.js';
import { isSupportedMasteryEngineVersion } from '../mastery/mastery.js';
import { REVIEW_RULE_VERSION } from '../review/scheduling.js';
import { validateStoredRecord } from '../storage/validate-record.js';

const reasons = Object.freeze({
  resume: 'لنُكمل نشاطًا بدأناه ولم ننتهِ منه بعد.',
  'review-due': 'حان وقت مراجعة مهارة سبق تعلمها.',
  prerequisite: 'لنتدرب على مهارة تساعد في الخطوة التالية.',
  'targeted-model': 'لنجرب نموذجًا قصيرًا لهذه المهارة.',
  'targeted-practice': 'لنتدرب معًا على هذه المهارة.',
  'independent-after-guided': 'بعد التدريب، يمكن تجربة نشاط مستقل.',
  'more-evidence': 'نحتاج إلى مزيد من التدريب أو الأدلة.',
  'interleave-known': 'يمكن العودة إلى مهارة مألوفة للتنويع.'
});

const compareIds = (left, right) => left < right ? -1 : left > right ? 1 : 0;
const practiceModes = new Set(['model', 'guided']);
const evidenceModes = new Set(['independent', 'assessment', 'review']);
const accuracyConstructs = new Set(['print-awareness', 'recognition', 'sound-mapping', 'decoding', 'connected-reading']);

function uniqueById(records, label) {
  const map = new Map();
  for (const record of records) {
    requireValid(!map.has(record.id), `Duplicate ${label}`);
    map.set(record.id, record);
  }
  return map;
}

function withoutUnsupportedProgress(input) {
  if (!isObject(input) || !['activities', 'states', 'schedules', 'sessions', 'attempts']
    .every(key => Array.isArray(input[key]))
    || (input.reviewEvents !== undefined && !Array.isArray(input.reviewEvents))) return input;
  // Callers with saved review history must supply it to screen its rule versions.
  const reviewEvents = input.reviewEvents || [];
  const unsupported = new Set();
  const markUnsupported = (records, versionField, supported, allowMultiple = false) => {
    const seen = new Set();
    for (const record of records) {
      if (!allowMultiple && isObject(record) && isId(record.skillId)) {
        requireValid(!seen.has(record.skillId), 'Duplicate skill progress');
        seen.add(record.skillId);
      }
      if (!isObject(record) || !isId(record[versionField]) || supported(record[versionField])) continue;
      requireValid(record.profileId === input.profileId && isId(record.skillId), 'Invalid unsupported progress');
      unsupported.add(record.skillId);
    }
  };
  markUnsupported(input.states, 'engineVersion', isSupportedMasteryEngineVersion);
  markUnsupported(input.schedules, 'ruleVersion', version => version === REVIEW_RULE_VERSION);
  markUnsupported(reviewEvents, 'ruleVersion', version => version === REVIEW_RULE_VERSION, true);
  const keepProgress = (record, skillId) => {
    if (!unsupported.has(skillId)) return true;
    requireValid(record.profileId === input.profileId, 'Progress belongs to another profile');
    return false;
  };
  return {
    ...input,
    activities: input.activities.filter(activity => !unsupported.has(activity?.primarySkillId)),
    states: input.states.filter(state => keepProgress(state, state?.skillId)),
    schedules: input.schedules.filter(schedule => keepProgress(schedule, schedule?.skillId)),
    reviewEvents: reviewEvents.filter(event => keepProgress(event, event?.skillId)),
    sessions: input.sessions.filter(session => keepProgress(session, session?.skillId)),
    attempts: input.attempts.filter(attempt => keepProgress(attempt, attempt?.skill?.id))
  };
}

function validateInput(input) {
  requireValid(isObject(input) && isId(input.profileId) && isInstant(input.now)
    && ['skills', 'activities', 'states', 'schedules', 'sessions', 'attempts'].every(key => Array.isArray(input[key]))
    && (input.reviewEvents === undefined || Array.isArray(input.reviewEvents))
    && isIdArray(input.dismissedActivityIds) && input.catalog && typeof input.catalog.select === 'function'
    && (input.explorationMode === undefined || typeof input.explorationMode === 'boolean')
    && (input.historyCatalog === undefined || (isObject(input.historyCatalog)
      && typeof input.historyCatalog.get === 'function'))
    && (!input.corpusPools || (input.catalog.unreviewedPreview === true
      && typeof input.catalog.get === 'function' && typeof input.corpusPools.practice === 'function'
      && typeof input.corpusPools.assessment === 'function' && typeof input.corpusPools.review === 'function')),
  'Recommendation inputs are incomplete');
  requireValid((input.assessments === undefined && input.rubrics === undefined)
    || (Array.isArray(input.assessments) && Array.isArray(input.rubrics)
      && typeof input.catalog.get === 'function'), 'Assessment definitions and rubrics must be supplied together');
  for (const [key, store] of [
    ['skills', 'skills'], ['activities', 'activityDefinitions'], ['states', 'skillStates'],
    ['schedules', 'reviewSchedules'], ['reviewEvents', 'reviewEvents'],
    ['sessions', 'sessions'], ['attempts', 'attempts']
  ]) {
    for (const record of input[key] || []) validateStoredRecord(store, record);
  }
  const skills = uniqueById(input.skills, 'skill');
  const activities = uniqueById(input.activities, 'activity');
  const sessions = uniqueById(input.sessions, 'session');
  uniqueById(input.attempts, 'attempt');
  uniqueById(input.reviewEvents || [], 'review event');
  for (const skill of skills.values()) {
    requireValid(skill.prerequisiteSkillIds.every(id => skills.has(id)), 'Unknown prerequisite skill');
  }
  for (const activity of activities.values()) {
    requireValid(skills.has(activity.primarySkillId)
      && (activity.contentKind === undefined || isId(activity.contentKind)), 'Invalid activity skill or content kind');
  }
  for (const [key, versionKey] of [['states', 'skillVersion'], ['schedules', 'skillVersion']]) {
    const seen = new Set();
    for (const record of input[key]) {
      const skill = skills.get(record.skillId);
      requireValid(record.profileId === input.profileId && skill && skill.version === record[versionKey]
        && !seen.has(record.skillId), 'Progress belongs to an unknown profile or skill revision');
      seen.add(record.skillId);
    }
  }
  for (const event of input.reviewEvents || []) {
    requireValid(event.profileId === input.profileId && skills.has(event.skillId),
      'Review event belongs to an unknown profile or skill');
  }
  if (input.schedules.some(schedule => Date.parse(schedule.lastSuccessfulAt) > Date.parse(input.now))) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before the last successful review');
  }
  if (input.states.some(state => ['computedAt', 'introducedAt', 'demonstratedAt', 'lastEvidenceAt']
    .some(field => state[field] && Date.parse(state[field]) > Date.parse(input.now)))) {
    throw new FoundationError('CLOCK_ANOMALY', 'Clock moved before saved progress');
  }
  for (const session of sessions.values()) {
    requireValid(session.profileId === input.profileId && skills.has(session.skillId)
      && Date.parse(session.startedAt) <= Date.parse(input.now)
      && (!session.completedAt || Date.parse(session.completedAt) <= Date.parse(input.now)),
    'Invalid recommendation session');
  }
  for (const attempt of input.attempts) {
    const session = sessions.get(attempt.sessionId);
    const skill = skills.get(attempt.skill.id);
    requireValid(attempt.profileId === input.profileId && skill && skill.version === attempt.skill.version
      && session && session.skillId === skill.id && session.mode === attempt.mode
      && Date.parse(attempt.respondedAt) <= Date.parse(input.now), 'Invalid recommendation evidence');
  }
  return skills;
}

const sameReference = (left, right) => isRef(left) && isRef(right)
  && left.id === right.id && left.version === right.version;

function savedPracticeEntries(entries, session, skill) {
  const selection = session.selection;
  if (!sameReference(selection?.skill, skill) || !Array.isArray(selection.items) || !selection.items.length) return [];
  const seen = new Set();
  const matches = [];
  for (const item of selection.items) {
    if (!isRef(item?.content) || !isRef(item?.prompt) || seen.has(item.content.id)) return [];
    const entry = entries.find(candidate => sameReference(candidate.content, item.content)
      && sameReference(candidate.prompt, item.prompt));
    if (!entry) return [];
    seen.add(item.content.id);
    matches.push(entry);
  }
  return matches;
}

function previewPracticeAvailable(context, activity, session) {
  const { input, ready, skills } = context;
  const pool = input.corpusPools.practice(activity.primarySkillId, activity.mode);
  const entries = session ? savedPracticeEntries(pool, session, skills.get(activity.primarySkillId)) : pool;
  let available = false;
  for (const entry of entries) {
    const records = [];
    for (const reference of [entry.content, entry.prompt]) {
      const result = input.catalog.get(reference);
      if (!result.ok) {
        if (result.error.code === 'REVIEW_REQUIRED') return false;
        throw new FoundationError(result.error.code, result.error.message);
      }
      records.push(result.value);
    }
    if (session || records.every(record => record.prerequisiteSkillIds.every(ready))) available = true;
  }
  return available;
}

function previewAssessmentSets(input, activity) {
  let sets;
  if (activity.mode === 'review') {
    const schedule = input.schedules.find(record => record.skillId === activity.primarySkillId);
    if (!schedule) return [];
    try {
      sets = [input.corpusPools.review(activity.primarySkillId, schedule.intervalIndex)];
    } catch (error) {
      if (error instanceof FoundationError && error.code === 'INSUFFICIENT_CONTENT') return [];
      throw error;
    }
  } else {
    sets = input.corpusPools.assessment(activity.primarySkillId);
  }
  return sets.map(set => new Set([...set.contentIds, ...set.alternateContentIds]));
}

const assessmentKey = (skillId, skillVersion, assessment) =>
  JSON.stringify([skillId, skillVersion, assessment.id, assessment.version]);

function savedAssessmentCounts(input) {
  const counts = new Map();
  for (const session of input.sessions) {
    const selection = session.selection;
    const items = selection?.items;
    if (!evidenceModes.has(session.mode) || !isRef(selection?.assessment)
      || !isRef(selection?.skill) || selection.skill.id !== session.skillId
      || !Array.isArray(items) || !items.length || items.some(item => !isRef(item?.content))
      || new Set(items.map(item => item.content.id)).size !== items.length) continue;
    const key = assessmentKey(session.skillId, selection.skill.version, selection.assessment);
    counts.set(key, Math.min(counts.get(key) || items.length, items.length));
  }
  return counts;
}

function usedItemsBySkill(input) {
  const used = new Map();
  const add = (skillId, reference) => {
    if (!isId(reference?.id)) return;
    if (!used.has(skillId)) used.set(skillId, { ids: new Set(), references: new Map() });
    const history = used.get(skillId);
    history.ids.add(reference.id);
    if (isRef(reference)) history.references.set(JSON.stringify([reference.id, reference.version]), reference);
  };
  for (const attempt of input.attempts) add(attempt.skill.id, attempt.item);
  for (const session of input.sessions) {
    for (const event of Array.isArray(session.modelEvents) ? session.modelEvents : []) add(session.skillId, event?.item);
    add(session.skillId, session.current?.item);
    if (!session.completedAt && !session.abandonedAt
      && (evidenceModes.has(session.mode) || session.bypassPrerequisites === true)) {
      const selected = session.selection?.items;
      for (const item of Array.isArray(selected) ? selected : []) add(session.skillId, item?.content);
    }
  }
  return used;
}

function resumableSessions(input) {
  return input.sessions.filter(session => !session.completedAt && !session.abandonedAt
    && session.bypassPrerequisites !== true && isRef(session.activity))
    .sort((left, right) => Number(evidenceModes.has(right.mode)) - Number(evidenceModes.has(left.mode))
      || Date.parse(right.startedAt) - Date.parse(left.startedAt) || compareIds(left.id, right.id));
}

function resumableSession(input, activity) {
  return input.sessions.find(session => session.skillId === activity.primarySkillId && session.mode === activity.mode
    && session.activity?.id === activity.id && session.activity?.version === activity.version
    && !session.completedAt && !session.abandonedAt && session.bypassPrerequisites !== true);
}

function assessmentSourceReady(catalog, item, ready) {
  const source = item.question?.source;
  if (!source || typeof catalog.get !== 'function') return true;
  const result = catalog.get(source);
  if (!result.ok) {
    if (result.error.code === 'REVIEW_REQUIRED') return false;
    throw new FoundationError(result.error.code, result.error.message);
  }
  return result.value.prerequisiteSkillIds.every(ready);
}

function selectableAssessment(context, activity, sets, used) {
  const { input, ready, skills } = context;
  const definitions = input.assessments.filter(blueprint => sameReference(blueprint, activity.assessment));
  requireValid(definitions.length === 1, 'Assessment definition is missing or ambiguous');
  const [blueprint] = definitions;
  const rubrics = input.rubrics.filter(rubric =>
    rubric?.id === blueprint.rubricId && rubric?.version === blueprint.rubricVersion);
  requireValid(rubrics.length === 1, 'Assessment rubric is missing or ambiguous');
  const demonstratedSkillIds = [...skills.keys()].filter(ready);
  return (sets || [undefined]).some(set => {
    const result = selectAssessment({
      blueprint, skill: skills.get(activity.primarySkillId), rubric: rubrics[0], catalog: input.catalog,
      demonstratedSkillIds, usedItemIds: [...(used?.ids || [])], usedItemRefs: [...(used?.references.values() || [])],
      historyCatalog: input.historyCatalog,
      allowedItemIds: set ? [...set] : undefined, unreviewedPreview: Boolean(input.corpusPools),
      ignorePrerequisites: context.explorationMode
    });
    if (result.ok) return true;
    if (['INSUFFICIENT_CONTENT', 'PREREQUISITE_UNMET', 'REVIEW_REQUIRED'].includes(result.error.code)) return false;
    throw new FoundationError(result.error.code, result.error.message);
  });
}

function eligibleContent(context, activity) {
  const { input, ready, usedItems, savedCounts, skills, explorationMode } = context;
  const resumable = resumableSession(input, activity);
  if (input.corpusPools && practiceModes.has(activity.mode)) {
    return previewPracticeAvailable(context, activity, resumable);
  }
  const sets = input.corpusPools ? previewAssessmentSets(input, activity) : undefined;
  const assessed = evidenceModes.has(activity.mode);
  const used = assessed && !resumable ? usedItems.get(activity.primarySkillId) : undefined;
  if (assessed && !resumable && input.assessments) return selectableAssessment(context, activity, sets, used);
  const query = { skillId: activity.primarySkillId };
  if (activity.contentKind !== undefined) query.kind = activity.contentKind;
  const result = input.catalog.select(query);
  if (!result.ok) {
    if (result.error.code === 'INSUFFICIENT_CONTENT') return false;
    throw new FoundationError(result.error.code, result.error.message);
  }
  const poolIds = sets ? new Set(sets.flatMap(set => [...set])) : undefined;
  const prerequisitesMet = item => (assessed && explorationMode) || (item.prerequisiteSkillIds.every(ready)
    && (!assessed || assessmentSourceReady(input.catalog, item, ready)));
  const eligible = result.value.filter(item => (!poolIds || poolIds.has(item.id)) && !used?.ids.has(item.id)
    && (resumable || prerequisitesMet(item)));
  const savedCount = assessed && activity.assessment
    ? savedCounts.get(assessmentKey(activity.primarySkillId, skills.get(activity.primarySkillId).version,
      activity.assessment)) : undefined;
  const required = resumable ? 1 : activity.itemCount || savedCount || 1;
  return sets ? sets.some(set => eligible.filter(item => set.has(item.id)).length >= required)
    : eligible.length >= required;
}

function latestSession(sessions, skillId, modes) {
  return sessions.filter(session => session.skillId === skillId && modes.includes(session.mode) && session.completedAt)
    .sort((left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt)
      || compareIds(left.id, right.id))[0];
}

function hasWeakEvidence(skill, state, sessions, attempts) {
  if (state?.state !== 'learning' || state.reasonCodes.includes('conflicting-evidence')
    || !accuracyConstructs.has(skill.construct)) return false;
  const session = latestSession(sessions, skill.id, ['independent', 'assessment']);
  const selected = session?.selection?.items;
  if (!session || !state.sessionIds.includes(session.id) || !Array.isArray(selected) || !selected.length) return false;
  const evidence = new Set(state.independentAttemptIds);
  const responses = attempts.filter(attempt => attempt.sessionId === session.id);
  if (responses.length !== selected.length || responses.some(attempt => attempt.independence !== 'independent'
    || !evidence.has(attempt.id) || !['correct', 'incorrect'].includes(attempt.firstResponse.outcome))) return false;
  // Only a result below the universal accuracy floor proves failure without the skill-specific rubric.
  const floor = skill.level === 1 && skill.construct === 'recognition' ? 0.85 : 0.8;
  return responses.filter(attempt => attempt.firstResponse.outcome === 'correct').length
    < Math.ceil(responses.length * floor);
}

export function recommendActivities(input) {
  try {
    input = withoutUnsupportedProgress(input);
    const skills = validateInput(input);
    const states = new Map(input.states.map(state => [state.skillId, state]));
    const ready = id => isInstant(states.get(id)?.demonstratedAt)
      && ['demonstrated', 'retain', 'review-needed'].includes(states.get(id)?.state);
    const activities = [...input.activities].sort((a, b) => compareIds(a.id, b.id));
    const explorationMode = input.explorationMode === true;
    const skillUnlocked = (skill, mode) => (explorationMode && evidenceModes.has(mode))
      || skill.prerequisiteSkillIds.every(ready);
    const eligibility = {
      input, ready, skills, explorationMode,
      usedItems: usedItemsBySkill(input), savedCounts: savedAssessmentCounts(input)
    };
    const dismissed = new Set(input.dismissedActivityIds);
    const recommendations = [];
    const added = new Set();
    const push = (activity, reasonCode) => {
      recommendations.push({
        activityId: activity.id, skillId: activity.primarySkillId, reasonCode, parentWording: reasons[reasonCode]
      });
      added.add(activity.id);
    };
    const add = (skillId, mode, reasonCode) => {
      const skill = skills.get(skillId);
      if (!skillUnlocked(skill, mode)) return false;
      const activity = activities.find(item => item.primarySkillId === skillId && item.mode === mode
        && !dismissed.has(item.id) && !added.has(item.id) && eligibleContent(eligibility, item));
      if (!activity) return false;
      push(activity, reasonCode);
      return true;
    };
    // The runner resumes an active session before any prerequisite check, so finishing it needs no unlock.
    for (const session of resumableSessions(input)) {
      const activity = activities.find(item => item.id === session.activity.id
        && item.version === session.activity.version && item.primarySkillId === session.skillId
        && item.mode === session.mode);
      if (activity && !dismissed.has(activity.id) && !added.has(activity.id)
        && eligibleContent(eligibility, activity)) push(activity, 'resume');
    }
    const due = [...input.schedules].filter(schedule => ready(schedule.skillId)
      && Date.parse(schedule.dueAt) <= Date.parse(input.now))
      .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt) || compareIds(a.skillId, b.skillId));
    for (const schedule of due) {
      if (add(schedule.skillId, 'review', 'review-due')) break;
    }
    const orderedSkills = [...skills.values()].sort((a, b) => a.level - b.level || compareIds(a.id, b.id));
    for (const skill of orderedSkills) {
      if (!activities.some(activity => activity.primarySkillId === skill.id)) continue;
      for (const prerequisite of [...skill.prerequisiteSkillIds].sort()) {
        if (!ready(prerequisite) && !add(prerequisite, 'model', 'prerequisite')) {
          add(prerequisite, 'guided', 'prerequisite');
        }
      }
    }
    for (const skill of orderedSkills) {
      if (!hasWeakEvidence(skill, states.get(skill.id), input.sessions, input.attempts)) continue;
      add(skill.id, 'model', 'targeted-model');
      add(skill.id, 'guided', 'targeted-practice');
    }
    for (const skill of orderedSkills) {
      const guided = latestSession(input.sessions, skill.id, ['guided']);
      const independent = latestSession(input.sessions, skill.id, ['independent', 'assessment', 'review']);
      if (guided && (!independent || Date.parse(guided.completedAt) > Date.parse(independent.completedAt))) {
        if (!add(skill.id, 'independent', 'independent-after-guided')) {
          add(skill.id, 'assessment', 'independent-after-guided');
        }
      }
    }
    const interleaveKnown = () => {
      for (const skill of orderedSkills) {
        const needsSupport = states.get(skill.id)?.reasonCodes
          .some(code => ['review-partial', 'review-failure'].includes(code));
        if (ready(skill.id) && !needsSupport && add(skill.id, 'independent', 'interleave-known')) return true;
      }
      return false;
    };
    const hasNewOrWeak = () => recommendations.some(item => item.reasonCode !== 'review-due' && !ready(item.skillId));
    const interleaved = hasNewOrWeak() && interleaveKnown();
    for (const skill of orderedSkills) {
      if (states.get(skill.id)?.reasonCodes.some(code => ['review-partial', 'review-failure'].includes(code))) {
        if (!add(skill.id, 'guided', 'more-evidence') && !ready(skill.id)) add(skill.id, 'model', 'more-evidence');
      } else if (!ready(skill.id)) {
        if (!add(skill.id, 'guided', 'more-evidence')) add(skill.id, 'model', 'more-evidence');
      }
    }
    if (!interleaved && hasNewOrWeak()) {
      interleaveKnown();
    }
    if (!recommendations.length) {
      for (const skill of orderedSkills) {
        if (!ready(skill.id) && (add(skill.id, 'independent', 'more-evidence')
          || add(skill.id, 'assessment', 'more-evidence'))) break;
      }
    }
    if (!recommendations.length) {
      const hasEligibleContent = activities.some(activity =>
        skillUnlocked(skills.get(activity.primarySkillId), activity.mode)
        && eligibleContent(eligibility, activity));
      if (!hasEligibleContent) throw new FoundationError('INSUFFICIENT_CONTENT', 'No eligible reviewed activity is available');
    }
    return ok(recommendations);
  } catch (error) {
    return errorResult(error);
  }
}
