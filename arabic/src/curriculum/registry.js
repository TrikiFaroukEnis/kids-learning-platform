import { FoundationError, errorResult, ok } from '../core/result.js';
import { isId, isObject, isVersion, requireValid } from '../core/validation.js';
import { validateStoredRecord } from '../storage/validate-record.js';

function validateGraph(skills) {
  const visited = new Set();
  const visiting = new Set();
  function visit(id) {
    if (visiting.has(id)) throw new FoundationError('INVALID_INPUT', 'Curriculum prerequisites contain a cycle');
    if (visited.has(id)) return;
    const skill = skills.get(id);
    if (!skill) throw new FoundationError('INVALID_INPUT', `Unknown curriculum skill: ${id}`);
    visiting.add(id);
    for (const prerequisite of skill.prerequisiteSkillIds) {
      visit(prerequisite);
      const required = skills.get(prerequisite);
      requireValid(required.languagePackId === skill.languagePackId
        && required.languagePackVersion === skill.languagePackVersion, 'Prerequisites must use the same language pack');
    }
    visiting.delete(id);
    visited.add(id);
    for (const next of skill.nextSkillIds) {
      requireValid(skills.has(next), `Unknown next skill: ${next}`);
      const nextSkill = skills.get(next);
      requireValid(nextSkill.languagePackId === skill.languagePackId
        && nextSkill.languagePackVersion === skill.languagePackVersion, 'Next skills must use the same language pack');
    }
  }
  for (const id of skills.keys()) visit(id);
}

export function createCurriculumRegistry(input) {
  try {
    requireValid(isObject(input) && Array.isArray(input.skills) && Array.isArray(input.rubrics),
      'Skill and rubric arrays are required');
    const rubrics = new Map();
    const rubricRevisions = new Set();
    for (const rubric of structuredClone(input.rubrics)) {
      validateStoredRecord('rubrics', rubric);
      const key = JSON.stringify([rubric.id, rubric.version]);
      if (rubricRevisions.has(key)) throw new FoundationError('CONFLICT', 'Duplicate rubric revision');
      rubricRevisions.add(key);
      const constructs = rubrics.get(rubric.id) || new Set();
      constructs.add(rubric.construct);
      rubrics.set(rubric.id, constructs);
    }
    const skills = new Map();
    for (const skill of structuredClone(input.skills)) {
      validateStoredRecord('skills', skill);
      if (skills.has(skill.id)) throw new FoundationError('CONFLICT', 'Duplicate skill ID in curriculum');
      requireValid(rubrics.get(skill.masteryRuleId)?.has(skill.construct),
        `Missing or incompatible mastery rubric for ${skill.id}`);
      skills.set(skill.id, skill);
    }
    validateGraph(skills);
    return ok(Object.freeze({
      get(reference) {
        if (!isObject(reference) || !isId(reference.id) || !isVersion(reference.version)) {
          return errorResult(new FoundationError('INVALID_INPUT', 'A versioned skill reference is required'));
        }
        const skill = skills.get(reference.id);
        return skill && skill.version === reference.version
          ? ok(structuredClone(skill)) : errorResult(new FoundationError('NOT_FOUND', 'Skill version is not registered'));
      },
      list() {
        return ok(structuredClone([...skills.values()]));
      }
    }));
  } catch (error) {
    return errorResult(error);
  }
}
