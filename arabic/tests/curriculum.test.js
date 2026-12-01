import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createCurriculumRegistry } from '../src/curriculum/registry.js';
import { createContentCatalog } from '../src/content/catalog.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';

const skill = {
  id: 'ar.recognize.ba', version: 1, languagePackId: 'ar', languagePackVersion: 1,
  level: 1, objective: 'Recognize ب', construct: 'recognition',
  prerequisiteSkillIds: [], teachingRuleIds: [], datasetIds: [], assessmentBlueprintIds: [],
  masteryRuleId: 'recognition-rubric', nextSkillIds: []
};
const rubric = { id: 'recognition-rubric', version: 1, construct: 'recognition' };
const registryFor = skills => createCurriculumRegistry({ skills, rubrics: [rubric] });
const review = status => Object.fromEntries([
  'spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'
].map(key => [key, status === 'approved'
  ? { status, contentVersion: 1, reviewerId: 'reviewer', reviewedAt: '2026-01-01T00:00:00.000Z' }
  : { status, contentVersion: 1 }]));
const item = {
  id: 'ar.letter.ba', version: 1, kind: 'letter', languagePackId: 'ar', languagePackVersion: 1,
  displayText: 'ب', exactGraphemes: ['ب'], skillIds: [skill.id], datasetIds: [],
  theme: 'school', features: ['isolated'], prerequisiteSkillIds: [], mediaIds: [],
  source: { authorId: 'fixture', provenance: 'test' }, review: review('approved')
};

function value(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
}

describe('curriculum registry', () => {
  it('resolves registered skills and rejects missing prerequisites, duplicates and cycles', () => {
    const registry = value(registryFor([skill]));
    assert.deepEqual(value(registry.get({ id: skill.id, version: 1 })), skill);
    assert.equal(registry.get({ id: skill.id, version: 2 }).error.code, 'NOT_FOUND');
    assert.equal(registryFor([skill, skill]).error.code, 'CONFLICT');
    assert.equal(registryFor([{ ...skill, prerequisiteSkillIds: ['missing'] }]).error.code,
      'INVALID_INPUT');
    const other = { ...skill, id: 'other', prerequisiteSkillIds: [skill.id] };
    assert.equal(registryFor([{ ...skill, prerequisiteSkillIds: ['other'] }, other]).error.code,
      'INVALID_INPUT');
    assert.equal(createCurriculumRegistry({ skills: [skill], rubrics: [] }).error.code, 'INVALID_INPUT');
    assert.equal(createCurriculumRegistry({ skills: [skill], rubrics: [{ ...rubric, construct: 'decoding' }] })
      .error.code, 'INVALID_INPUT');
  });
});

describe('published content catalog', () => {
  it('returns only reviewed content and does not expose mutable catalog records', () => {
    const languages = createLanguageRegistry();
    assert.equal(languages.register(arabicPack).ok, true);
    const skills = value(registryFor([skill]));
    const pending = { ...item, id: 'pending', review: review('pending') };
    const catalog = value(createContentCatalog({ items: [item, pending], languages, skills }));
    const selected = value(catalog.select({ skillId: skill.id, kind: 'letter' }));
    assert.deepEqual(selected, [item]);
    selected[0].displayText = 'ت';
    assert.equal(value(catalog.select({ skillId: skill.id, kind: 'letter' }))[0].displayText, 'ب');
    assert.equal(catalog.select({ skillId: skill.id, kind: 'word' }).error.code, 'INSUFFICIENT_CONTENT');
    assert.equal(catalog.get({ id: 'pending', version: 1 }).error.code, 'REVIEW_REQUIRED');
    assert.equal(value(catalog.get({ id: item.id, version: 1 })).displayText, 'ب');
  });

  it('rejects unknown skills and duplicate immutable content revisions', () => {
    const languages = createLanguageRegistry();
    languages.register(arabicPack);
    const skills = value(registryFor([skill]));
    assert.equal(createContentCatalog({ items: [item, item], languages, skills }).error.code, 'CONFLICT');
    assert.equal(createContentCatalog({ items: [{ ...item, skillIds: ['missing'] }], languages, skills }).error.code,
      'INVALID_INPUT');
    const wrongLanguageSkills = value(registryFor([{ ...skill, languagePackId: 'en' }]));
    assert.equal(createContentCatalog({ items: [item], languages, skills: wrongLanguageSkills }).error.code,
      'INVALID_INPUT');
  });

  it('rejects questions without an approved source and a valid grapheme span', () => {
    const languages = createLanguageRegistry();
    languages.register(arabicPack);
    const skills = value(registryFor([skill]));
    const question = {
      ...item, id: 'question', kind: 'question',
      question: {
        type: 'word-meaning', source: { id: item.id, version: 1 }, sourceStart: 0, sourceEnd: 2,
        correctAnswerIds: ['answer'], acceptableText: [], distractorIds: ['other']
      }
    };
    assert.equal(createContentCatalog({ items: [item, question], languages, skills }).error.code, 'INVALID_INPUT');
    question.question.sourceEnd = 1;
    assert.equal(createContentCatalog({ items: [{ ...item, review: review('pending') }, question], languages, skills })
      .error.code, 'INVALID_INPUT');
    assert.equal(createContentCatalog({ items: [item, question], languages, skills }).ok, true);
  });
});
