import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { selectAssessment, scoreChoice } from '../src/assessment/assessment.js';
import { createContentCatalog } from '../src/content/catalog.js';
import { validateReleaseGraph } from '../src/content/release-graph.js';
import { createCurriculumRegistry } from '../src/curriculum/registry.js';
import { arabicPack } from '../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../src/language/registry.js';
import { deriveMastery } from '../src/mastery/mastery.js';
import { evidenceFixture } from './fixtures/evidence.js';

const skill = {
  id: 'skill', version: 1, languagePackId: 'ar', languagePackVersion: 1, level: 1,
  objective: 'Recognition fixture', construct: 'recognition', prerequisiteSkillIds: ['prerequisite'],
  teachingRuleIds: [], datasetIds: [], assessmentBlueprintIds: ['check'], masteryRuleId: 'rubric', nextSkillIds: []
};
const prerequisite = { ...skill, id: 'prerequisite', prerequisiteSkillIds: [], assessmentBlueprintIds: [] };
const rubric = {
  id: 'rubric', version: 1, construct: 'recognition',
  review: { status: 'approved', reviewerId: 'reviewer', reviewedAt: '2026-01-01T00:00:00Z' }
};
const review = status => Object.fromEntries([
  'spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'
].map(key => [key, status === 'approved'
  ? { status, contentVersion: 1, reviewerId: 'reviewer', reviewedAt: '2026-01-01T00:00:00Z' }
  : { status, contentVersion: 1 }]));

function catalogFor(items, unreviewedPreview = false) {
  const languages = createLanguageRegistry();
  languages.register(arabicPack);
  const registry = createCurriculumRegistry({ skills: [skill, prerequisite], rubrics: [rubric] }).value;
  const result = createContentCatalog({ items, languages, skills: registry, unreviewedPreview });
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
}

function fixture(features = [['initial'], ['initial'], ['final'], ['final']]) {
  const contents = features.map((tags, index) => ({
    id: `item-${index}`, version: 1, kind: 'letter', languagePackId: 'ar', languagePackVersion: 1,
    displayText: 'ب', exactGraphemes: ['ب'], skillIds: [skill.id], datasetIds: [], theme: 'school',
    features: tags, prerequisiteSkillIds: [], mediaIds: [], source: { authorId: 'fixture', provenance: 'test' },
    review: review('approved')
  }));
  const blueprint = {
    id: 'check', version: 1, languagePackId: 'ar', primarySkill: { id: skill.id, version: 1 },
    construct: 'recognition', prerequisiteSkillIds: ['prerequisite'], datasetIds: [], rubricId: rubric.id,
    rubricVersion: 1, responseMode: 'choice', itemCount: 2,
    featureRequirements: [{ feature: 'initial', minCount: 1 }, { feature: 'final', minCount: 1 }],
    hintPolicy: 'no-answer-cues-before-response', allowedStimuli: ['text'],
    items: contents.map(item => ({
      content: { id: item.id, version: item.version }, prompt: { id: item.id, version: item.version },
      optionIds: ['correct', 'other'], correctOptionIds: ['correct'], stimulus: 'text', featureTags: item.features
    }))
  };
  return { blueprint, skill, rubric, catalog: catalogFor(contents), demonstratedSkillIds: ['prerequisite'], usedItemIds: [] };
}

function questionFixture() {
  const input = fixture();
  const contents = input.blueprint.items.map(item => input.catalog.get(item.content).value);
  contents[0].kind = 'question';
  contents[0].question = {
    type: 'literal', source: { id: 'item-1', version: 1 }, sourceStart: 0, sourceEnd: 1,
    correctAnswerIds: ['correct', 'also-correct'], acceptableText: [], distractorIds: ['other']
  };
  input.catalog = catalogFor(contents);
  return input;
}

function passageFixture(construct) {
  const input = fixture(Array.from({ length: 8 }, (_, index) => [index % 2 ? 'final' : 'initial']));
  const questions = input.blueprint.items.map(item => input.catalog.get(item.content).value);
  const story = (id, index) => ({
    ...structuredClone(questions[0]), id, kind: 'story', skillIds: [], features: [],
    displayText: ['ب', 'ت', 'ث'][index], exactGraphemes: [['ب', 'ت', 'ث'][index]]
  });
  const sources = ['passage-a', 'passage-b', 'passage-c'].map(story);
  const revisedSource = {
    ...structuredClone(sources[0]), version: 2,
    review: Object.fromEntries(Object.entries(review('approved')).map(([dimension, decision]) =>
      [dimension, { ...decision, contentVersion: 2 }]))
  };
  for (const [index, question] of questions.entries()) {
    const source = index < 2 ? sources[0] : index < 4 ? revisedSource : sources[index < 6 ? 1 : 2];
    question.kind = 'question';
    question.question = {
      type: 'literal', source: { id: source.id, version: source.version }, sourceStart: 0, sourceEnd: 1,
      correctAnswerIds: ['correct'], acceptableText: [], distractorIds: ['other']
    };
    const item = input.blueprint.items[index];
    item.stimulus = construct === 'listening-comprehension' ? 'audio' : 'text';
    if (item.stimulus === 'audio') item.prompt = { id: source.id, version: source.version };
  }
  const earlierQuestion = { ...structuredClone(questions[4]), id: 'outside-blueprint' };
  input.skill = { ...input.skill, level: 12, construct };
  input.rubric = { ...input.rubric, construct };
  input.blueprint.construct = construct;
  input.blueprint.allowedStimuli = [construct === 'listening-comprehension' ? 'audio' : 'text'];
  input.catalog = catalogFor([...questions, ...sources, revisedSource, earlierQuestion]);
  return input;
}

describe('assessment selection', () => {
  it('selects fresh, reviewed items satisfying every feature and hides answer keys', () => {
    const input = fixture();
    const result = selectAssessment(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.value.items.map(item => item.content.id), ['item-0', 'item-2']);
    assert.ok(result.value.items.every(item => !Object.hasOwn(item, 'correctOptionIds')));
    const fresh = selectAssessment({ ...input, usedItemIds: ['item-0', 'item-2'] });
    assert.deepEqual(fresh.value.items.map(item => item.content.id), ['item-1', 'item-3']);
    assert.equal(selectAssessment({ ...input, usedItemIds: ['item-0', 'item-1'] }).error.code,
      'INSUFFICIENT_CONTENT');
  });

  it('rejects unmet prerequisites, unreviewed rubrics, duplicate items and answer-leaking stimuli', () => {
    const input = fixture();
    assert.equal(selectAssessment({ ...input, demonstratedSkillIds: [] }).error.code, 'PREREQUISITE_UNMET');
    assert.equal(selectAssessment({ ...input, rubric: { ...rubric, review: { status: 'pending' } } }).error.code,
      'REVIEW_REQUIRED');
    const duplicate = structuredClone(input.blueprint);
    duplicate.items.push(duplicate.items[0]);
    assert.equal(selectAssessment({ ...input, blueprint: duplicate }).error.code, 'INVALID_INPUT');
    const decoding = {
      ...input, skill: { ...skill, construct: 'decoding' }, rubric: { ...rubric, construct: 'decoding' },
      blueprint: { ...input.blueprint, construct: 'decoding', allowedStimuli: ['image'],
        items: input.blueprint.items.map(item => ({ ...item, stimulus: 'image' })) }
    };
    assert.equal(selectAssessment(decoding).error.code, 'INVALID_INPUT');
  });

  it('only accepts required audio stimuli for listening constructs', () => {
    const input = fixture();
    const audio = {
      ...input.blueprint, allowedStimuli: ['audio'],
      items: input.blueprint.items.map(item => ({ ...item, stimulus: 'audio' }))
    };
    assert.equal(selectAssessment({ ...input, blueprint: audio }).error.code, 'INVALID_INPUT');
    const listening = {
      ...input, skill: { ...skill, construct: 'listening-comprehension' },
      rubric: { ...rubric, construct: 'listening-comprehension' },
      blueprint: { ...audio, construct: 'listening-comprehension' }
    };
    assert.equal(selectAssessment(listening).ok, true);
    assert.equal(selectAssessment({ ...listening, blueprint: {
      ...listening.blueprint, allowedStimuli: ['text'],
      items: listening.blueprint.items.map(item => ({ ...item, stimulus: 'text' }))
    } }).error.code, 'INVALID_INPUT');
  });

  it('solves overlapping feature requirements rather than relying on a greedy order', () => {
    const input = fixture([['initial'], ['final'], ['initial', 'final']]);
    input.blueprint.itemCount = 1;
    const result = selectAssessment(input);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value.items[0].content.id, 'item-2');
  });

  it('never counts pending material or fabricated feature tags', () => {
    const input = fixture();
    const missingFeatures = structuredClone(input.blueprint);
    missingFeatures.items[0].featureTags = ['final'];
    assert.equal(selectAssessment({ ...input, blueprint: missingFeatures }).error.code, 'INVALID_INPUT');
    const pending = { get: reference => reference.id === 'item-2'
      ? { ok: false, error: { code: 'REVIEW_REQUIRED', message: 'pending' } } : input.catalog.get(reference) };
    const result = selectAssessment({ ...input, catalog: pending, usedItemIds: ['item-3'] });
    assert.equal(result.error.code, 'INSUFFICIENT_CONTENT');
  });

  it('keeps pending content, prompts and question sources out of standard selection and scoring', () => {
    for (const pendingPart of ['content', 'prompt', 'source']) {
      const input = pendingPart === 'source' ? questionFixture() : fixture();
      const contents = input.blueprint.items.map(item => input.catalog.get(item.content).value);
      if (pendingPart === 'content') contents.forEach(item => { item.review = review('pending'); });
      if (pendingPart === 'source') contents[1].review = review('pending');
      const prompt = {
        ...structuredClone(contents[2]), id: 'shared-prompt',
        review: review(pendingPart === 'prompt' ? 'pending' : 'approved')
      };
      input.blueprint.items.forEach(item => { item.prompt = { id: prompt.id, version: 1 }; });
      const previewCatalog = catalogFor([...contents, prompt], true);
      const preview = { ...input, catalog: previewCatalog, unreviewedPreview: true };
      const selected = selectAssessment(preview);
      assert.equal(selected.ok, true, JSON.stringify(selected));
      const request = { ...preview, selection: selected.value, item: selected.value.items[0].content, response: 'correct' };
      assert.equal(scoreChoice(request).value, 'correct');

      const standard = { ...input, catalog: previewCatalog };
      assert.equal(selectAssessment(standard).error?.code, 'INVALID_INPUT');
      assert.equal(scoreChoice({ ...request, ...standard, unreviewedPreview: false }).error?.code, 'INVALID_INPUT');

      const wrapped = { ...standard, catalog: { get: previewCatalog.get } };
      assert.equal(selectAssessment(wrapped).error?.code, 'INSUFFICIENT_CONTENT');
      assert.equal(scoreChoice({ ...request, ...wrapped, unreviewedPreview: false }).error?.code, 'REVIEW_REQUIRED');
    }
  });

  it('requires the displayed question source prerequisites before selecting it', () => {
    const input = questionFixture();
    const contents = input.blueprint.items.map(item => input.catalog.get(item.content).value);
    contents[1].prerequisiteSkillIds = ['prerequisite'];
    input.catalog = catalogFor(contents);
    input.skill = { ...input.skill, prerequisiteSkillIds: [] };
    input.blueprint.prerequisiteSkillIds = [];
    input.demonstratedSkillIds = [];
    assert.equal(selectAssessment(input).error?.code, 'INSUFFICIENT_CONTENT');
    assert.equal(selectAssessment({ ...input, demonstratedSkillIds: ['prerequisite'] }).ok, true);
  });

  it('skips skill, blueprint, item and source prerequisites only when explicitly requested', () => {
    const input = questionFixture();
    const contents = input.blueprint.items.map(item => input.catalog.get(item.content).value);
    contents[1].prerequisiteSkillIds = ['prerequisite'];
    contents[2].prerequisiteSkillIds = ['prerequisite'];
    input.catalog = catalogFor(contents);
    const unmet = { ...input, demonstratedSkillIds: [] };
    assert.equal(selectAssessment(unmet).error?.code, 'PREREQUISITE_UNMET');
    assert.equal(selectAssessment({ ...unmet, ignorePrerequisites: false }).error?.code, 'PREREQUISITE_UNMET');
    for (const ignorePrerequisites of ['true', 1, null]) {
      assert.equal(selectAssessment({ ...unmet, ignorePrerequisites }).error?.code, 'INVALID_INPUT');
    }
    const explored = selectAssessment({ ...unmet, ignorePrerequisites: true });
    assert.equal(explored.ok, true, JSON.stringify(explored));
    assert.deepEqual(explored.value.items.map(item => item.content.id), ['item-0', 'item-2']);
    assert.ok(explored.value.items.every(item => !Object.hasOwn(item, 'correctOptionIds')));
    const fresh = selectAssessment({ ...unmet, ignorePrerequisites: true, usedItemIds: ['item-0', 'item-2'] });
    assert.deepEqual(fresh.value.items.map(item => item.content.id), ['item-1', 'item-3']);
    assert.equal(selectAssessment({ ...unmet, ignorePrerequisites: true, usedItemIds: ['item-0', 'item-1'] })
      .error?.code, 'INSUFFICIENT_CONTENT');
  });

  it('does not gate listening questions on decoding prerequisites of the heard passage', () => {
    for (const construct of ['reading-comprehension', 'listening-comprehension']) {
      const input = passageFixture(construct);
      const questions = input.blueprint.items.map(item => input.catalog.get(item.content).value);
      const passages = ['passage-a', 'passage-b', 'passage-c'].map(id => input.catalog.get({ id, version: 1 }).value);
      const revised = input.catalog.get({ id: 'passage-a', version: 2 }).value;
      for (const passage of [...passages, revised]) passage.prerequisiteSkillIds = ['prerequisite'];
      input.catalog = catalogFor([...questions, ...passages, revised]);
      input.skill = { ...input.skill, prerequisiteSkillIds: [] };
      input.blueprint.prerequisiteSkillIds = [];
      input.demonstratedSkillIds = [];
      const result = selectAssessment({ ...input, allowedItemIds: ['item-0', 'item-1'] });
      if (construct === 'listening-comprehension') assert.equal(result.ok, true, JSON.stringify(result));
      else assert.equal(result.error?.code, 'INSUFFICIENT_CONTENT');
    }
  });

  it('does not expose extra answer cues from item or reference properties', () => {
    for (const addCue of [
      item => { item.answerHint = 'correct'; },
      item => { item.content.answerHint = 'correct'; },
      item => { item.prompt.highlightIndex = 0; }
    ]) {
      const input = fixture();
      const blueprint = structuredClone(input.blueprint);
      addCue(blueprint.items[0]);
      assert.equal(selectAssessment({ ...input, blueprint }).error?.code, 'INVALID_INPUT');
    }
  });

  it('rejects explicitly unapproved blueprints except pending ones in preview', () => {
    const input = fixture();
    const selection = selectAssessment(input).value;
    for (const status of ['pending', 'needs-correction', 'approved']) {
      const blueprint = { ...input.blueprint, review: { status } };
      assert.equal(selectAssessment({ ...input, blueprint }).error?.code, 'REVIEW_REQUIRED');
      assert.equal(scoreChoice({
        ...input, blueprint, selection, item: selection.items[0].content, response: 'correct'
      }).error?.code, 'REVIEW_REQUIRED');
    }
    const contents = input.blueprint.items.map(item => input.catalog.get(item.content).value);
    const preview = {
      ...input, catalog: catalogFor(contents, true), unreviewedPreview: true,
      blueprint: { ...input.blueprint, review: { status: 'pending' } }
    };
    assert.equal(selectAssessment(preview).ok, true);
    assert.equal(selectAssessment({
      ...preview, blueprint: { ...preview.blueprint, review: { status: 'needs-correction' } }
    }).error?.code, 'REVIEW_REQUIRED');
  });

  it('requires the question source as the listening stimulus', () => {
    const input = questionFixture();
    input.skill = { ...input.skill, construct: 'listening-comprehension' };
    input.rubric = { ...input.rubric, construct: 'listening-comprehension' };
    input.blueprint = {
      ...input.blueprint, construct: 'listening-comprehension', allowedStimuli: ['audio'],
      items: input.blueprint.items.map(item => ({ ...item, stimulus: 'audio' }))
    };
    input.blueprint.items[0].prompt = { id: 'item-1', version: 1 };
    const selection = selectAssessment(input);
    assert.equal(selection.ok, true, JSON.stringify(selection));

    const blueprint = structuredClone(input.blueprint);
    blueprint.items[0].prompt = { id: 'item-0', version: 1 };
    const changedSelection = structuredClone(selection.value);
    changedSelection.items[0].prompt = blueprint.items[0].prompt;
    assert.equal(selectAssessment({ ...input, blueprint }).error?.code, 'INVALID_INPUT');
    assert.equal(scoreChoice({
      ...input, blueprint, selection: changedSelection, item: blueprint.items[0].content, response: 'correct'
    }).error?.code, 'INVALID_INPUT');
  });

  it('uses alternate passages across sessions while allowing several questions on one passage', () => {
    for (const construct of ['reading-comprehension', 'listening-comprehension']) {
      const input = passageFixture(construct);
      const first = selectAssessment({ ...input, allowedItemIds: ['item-0', 'item-1'] });
      assert.equal(first.ok, true, JSON.stringify(first));
      const usedItemRefs = first.value.items.map(item => item.content);
      const usedItemIds = usedItemRefs.map(item => item.id);
      const second = selectAssessment({
        ...input, usedItemIds, usedItemRefs, allowedItemIds: ['item-2', 'item-3', 'item-4', 'item-5']
      });
      assert.equal(second.ok, true, JSON.stringify(second));
      assert.deepEqual(second.value.items.map(item => item.content.id), ['item-4', 'item-5']);
      const byReference = selectAssessment({
        ...input, catalog: { get: input.catalog.get }, usedItemIds, usedItemRefs,
        allowedItemIds: ['item-2', 'item-3', 'item-4', 'item-5']
      });
      assert.deepEqual(byReference.value?.items.map(item => item.content.id), ['item-4', 'item-5']);
      assert.equal(selectAssessment({
        ...input, usedItemIds, usedItemRefs, allowedItemIds: ['item-2', 'item-3', 'item-4']
      }).error?.code, 'INSUFFICIENT_CONTENT');
    }
  });

  it('recognizes passages exposed outside the current blueprint and fails closed on unknown history', () => {
    const input = passageFixture('listening-comprehension');
    const allowedItemIds = ['item-4', 'item-5', 'item-6', 'item-7'];
    for (const usedItemIds of [['outside-blueprint'], ['passage-b']]) {
      const usedItemRefs = usedItemIds.map(id => ({ id, version: 1 }));
      const result = selectAssessment({ ...input, usedItemIds, usedItemRefs, allowedItemIds });
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.deepEqual(result.value.items.map(item => item.content.id), ['item-6', 'item-7']);
    }
    const alternateOnly = selectAssessment({
      ...input, usedItemIds: ['passage-b'], usedItemRefs: [{ id: 'passage-b', version: 1 }],
      allowedItemIds: ['item-6', 'item-7']
    });
    assert.equal(alternateOnly.ok, true, JSON.stringify(alternateOnly));
    const unknown = selectAssessment({
      ...input, usedItemIds: ['retired-question'], usedItemRefs: [{ id: 'retired-question', version: 1 }],
      allowedItemIds
    });
    assert.equal(unknown.error?.code, 'INSUFFICIENT_CONTENT');

    const word = { ...input.catalog.get({ id: 'item-4', version: 1 }).value, id: 'prior-word', kind: 'word' };
    delete word.question;
    const catalog = {
      ...input.catalog,
      get: reference => reference.id === word.id ? { ok: true, value: word } : input.catalog.get(reference),
      select: query => {
        const result = input.catalog.select(query);
        return result.ok ? { ok: true, value: [...result.value, word] } : result;
      }
    };
    assert.equal(selectAssessment({
      ...input, catalog, usedItemIds: [word.id], usedItemRefs: [{ id: word.id, version: 1 }], allowedItemIds
    }).error?.code,
      'INSUFFICIENT_CONTENT');
  });

  it('does not apply passage freshness to hidden word-meaning sources', () => {
    const input = questionFixture();
    const contents = input.blueprint.items.map(item => input.catalog.get(item.content).value);
    contents[0].question.type = 'word-meaning';
    contents[1].kind = 'word';
    contents[2].kind = 'question';
    contents[2].question = structuredClone(contents[0].question);
    input.catalog = catalogFor(contents);
    input.skill = { ...input.skill, construct: 'reading-comprehension' };
    input.rubric = { ...input.rubric, construct: 'reading-comprehension' };
    input.blueprint = { ...input.blueprint, construct: 'reading-comprehension', itemCount: 1, featureRequirements: [] };
    const result = selectAssessment({ ...input, usedItemIds: ['item-0'], allowedItemIds: ['item-2'] });
    assert.equal(result.ok, true, JSON.stringify(result));
  });

  it('does not treat identical passage text under another ID as fresh', () => {
    const input = passageFixture('listening-comprehension');
    const catalog = {
      ...input.catalog,
      get: reference => {
        const result = input.catalog.get(reference);
        return reference.id === 'passage-c' && result.ok
          ? { ok: true, value: { ...result.value, displayText: 'ت', exactGraphemes: ['ت'] } } : result;
      }
    };
    for (const usedItemIds of [['outside-blueprint'], ['passage-b']]) {
      const result = selectAssessment({
        ...input, catalog, usedItemIds, usedItemRefs: usedItemIds.map(id => ({ id, version: 1 })),
        allowedItemIds: ['item-4', 'item-5', 'item-6', 'item-7']
      });
      assert.equal(result.error?.code, 'INSUFFICIENT_CONTENT');
    }
  });

  it('does not replay the same spoken passage when display texts differ', () => {
    const input = passageFixture('listening-comprehension');
    const catalog = {
      ...input.catalog,
      get: reference => {
        const result = input.catalog.get(reference);
        return ['passage-b', 'passage-c'].includes(reference.id) && result.ok
          ? { ok: true, value: { ...result.value, pronunciationText: 'ب' } } : result;
      }
    };
    const result = selectAssessment({
      ...input, catalog, usedItemIds: ['outside-blueprint'],
      usedItemRefs: [{ id: 'outside-blueprint', version: 1 }],
      allowedItemIds: ['item-4', 'item-5', 'item-6', 'item-7']
    });
    assert.equal(result.error?.code, 'INSUFFICIENT_CONTENT');
  });

  it('uses the exact saved question and source revisions after a content rollback', () => {
    for (const construct of ['reading-comprehension', 'listening-comprehension']) {
      const input = passageFixture(construct);
      const previousQuestion = input.catalog.get({ id: 'outside-blueprint', version: 1 }).value;
      const previousSource = input.catalog.get({ id: 'passage-c', version: 1 }).value;
      const historicalReview = Object.fromEntries(Object.entries(review('approved')).map(([dimension, decision]) =>
        [dimension, { ...decision, contentVersion: 2 }]));
      const historicalSource = {
        ...structuredClone(previousSource), id: 'retired-passage', version: 2, review: historicalReview
      };
      const historicalQuestion = {
        ...structuredClone(previousQuestion), version: 2, review: historicalReview,
        question: { ...previousQuestion.question, source: { id: historicalSource.id, version: 2 } }
      };
      const historyCatalog = {
        get: reference => {
          if (reference.id === historicalQuestion.id && reference.version === historicalQuestion.version) {
            return { ok: true, value: historicalQuestion };
          }
          if (reference.id === historicalSource.id && reference.version === historicalSource.version) {
            return { ok: true, value: historicalSource };
          }
          return input.catalog.get(reference);
        }
      };
      const request = {
        ...input, usedItemIds: [historicalQuestion.id],
        usedItemRefs: [{ id: historicalQuestion.id, version: historicalQuestion.version }],
        historyCatalog, allowedItemIds: ['item-4', 'item-5', 'item-6', 'item-7']
      };
      const selected = selectAssessment(request);
      assert.equal(selected.ok, true, JSON.stringify(selected));
      assert.deepEqual(selected.value.items.map(item => item.content.id), ['item-4', 'item-5']);

      const missingQuestion = selectAssessment({ ...request, historyCatalog: input.catalog });
      assert.equal(missingQuestion.error?.code, 'INSUFFICIENT_CONTENT');
      const missingSource = selectAssessment({
        ...request, historyCatalog: { get: reference => reference.id === historicalSource.id
          ? { ok: false, error: { code: 'NOT_FOUND', message: 'missing source' } }
          : historyCatalog.get(reference) }
      });
      assert.equal(missingSource.error?.code, 'INSUFFICIENT_CONTENT');
      assert.equal(selectAssessment({ ...request, usedItemRefs: undefined }).error?.code, 'INSUFFICIENT_CONTENT');

      const currentCatalog = {
        ...input.catalog,
        get: reference => ['item-4', 'item-5'].includes(reference.id)
          ? { ok: false, error: { code: 'REVIEW_REQUIRED', message: 'withdrawn' } }
          : input.catalog.get(reference)
      };
      assert.equal(selectAssessment({
        ...request, catalog: currentCatalog, allowedItemIds: ['item-4', 'item-5']
      }).error?.code, 'INSUFFICIENT_CONTENT');
    }
  });

  it('recognizes the spoken form of a retired source after rollback', () => {
    const input = passageFixture('listening-comprehension');
    const earlier = input.catalog.get({ id: 'outside-blueprint', version: 1 }).value;
    const source = {
      ...input.catalog.get({ id: 'passage-c', version: 1 }).value, id: 'retired-source', version: 2,
      displayText: 'ض', exactGraphemes: ['ض'], pronunciationText: 'ب',
      review: Object.fromEntries(Object.entries(review('approved')).map(([dimension, decision]) =>
        [dimension, { ...decision, contentVersion: 2 }]))
    };
    const question = {
      ...earlier, version: 2, review: source.review, question: { ...earlier.question, source: { id: source.id, version: 2 } }
    };
    const catalog = {
      ...input.catalog,
      get: reference => {
        const result = input.catalog.get(reference);
        return reference.id === 'passage-c' && result.ok
          ? { ok: true, value: { ...result.value, pronunciationText: 'ب' } } : result;
      }
    };
    const historyCatalog = { get: reference => {
      if (reference.id === question.id && reference.version === question.version) return { ok: true, value: question };
      if (reference.id === source.id && reference.version === source.version) return { ok: true, value: source };
      return catalog.get(reference);
    } };
    const result = selectAssessment({
      ...input, catalog, historyCatalog, usedItemIds: [question.id],
      usedItemRefs: [{ id: question.id, version: question.version }], allowedItemIds: ['item-6', 'item-7']
    });
    assert.equal(result.error?.code, 'INSUFFICIENT_CONTENT');
  });

  it('requires the available question revisions to establish earlier passage exposure', () => {
    const input = passageFixture('listening-comprehension');
    const earlier = input.catalog.get({ id: 'outside-blueprint', version: 1 }).value;
    const revised = {
      ...structuredClone(earlier), version: 2,
      question: { ...earlier.question, source: { id: 'passage-c', version: 1 } },
      review: Object.fromEntries(Object.entries(review('approved')).map(([dimension, decision]) =>
        [dimension, { ...decision, contentVersion: 2 }]))
    };
    for (const [listed, available] of [[false, false], [false, true], [true, true]]) {
      const catalog = {
        ...input.catalog,
        get: reference => {
          if (reference.id !== revised.id) return input.catalog.get(reference);
          if (reference.version === revised.version) return { ok: true, value: revised };
          return available ? input.catalog.get(reference) : { ok: false, error: { code: 'NOT_FOUND' } };
        },
        select: query => {
          const result = input.catalog.select(query);
          if (!result.ok) return result;
          return {
            ok: true, value: [
              ...result.value.filter(content => listed || content.id !== revised.id), revised
            ]
          };
        }
      };
      const result = selectAssessment({
        ...input, catalog, usedItemIds: [revised.id],
        usedItemRefs: [{ id: revised.id, version: 1 }, { id: revised.id, version: 2 }],
        allowedItemIds: ['item-4', 'item-5', 'item-6', 'item-7']
      });
      assert.equal(result.error?.code, 'INSUFFICIENT_CONTENT');
      assert.match(result.error.message, available ? /Not enough fresh/ : /cannot be verified/);
    }
  });
});

describe('assessment release validation', () => {
  it('checks a second fresh passage set using the first selection revisions', () => {
    const input = passageFixture('reading-comprehension');
    const sources = ['passage-a', 'passage-b'].map(id => input.catalog.get({ id, version: 1 }).value);
    const template = input.catalog.get({ id: 'item-0', version: 1 }).value;
    const questions = Array.from({ length: 20 }, (_, index) => ({
      ...structuredClone(template), id: `question-${String(index).padStart(2, '0')}`, features: [],
      question: { ...template.question, source: { id: sources[index < 10 ? 0 : 1].id, version: 1 } }
    }));
    const answer = { ...structuredClone(template), id: 'correct', kind: 'letter', displayText: 'ب', exactGraphemes: ['ب'] };
    const distractor = { ...structuredClone(answer), id: 'other', displayText: 'ت', exactGraphemes: ['ت'] };
    delete answer.question;
    delete distractor.question;
    const blueprint = {
      ...input.blueprint, itemCount: 10, featureRequirements: [],
      items: questions.map(question => ({
        content: { id: question.id, version: 1 }, prompt: { id: question.id, version: 1 },
        optionIds: ['correct', 'other'], correctOptionIds: ['correct'], stimulus: 'text', featureTags: []
      }))
    };
    const rubric = { ...input.rubric, evidence: { type: 'accuracy', itemsPerSession: 10, minimumCorrect: 8 } };
    const items = [...questions, ...sources, answer, distractor];
    const release = {
      skills: [input.skill, prerequisite], rubrics: [rubric], items, assessments: [blueprint],
      activityDefinitions: [], pronunciationAssets: []
    };
    assert.doesNotThrow(() => validateReleaseGraph(release, catalogFor(items)));
  });
});

describe('first-response scoring', () => {
  it('scores an allowed choice without changing the authored answer key', () => {
    const input = fixture();
    const { blueprint } = input;
    const selection = selectAssessment(input).value;
    const before = structuredClone(blueprint);
    const request = { ...input, selection, item: blueprint.items[0].content };
    assert.equal(scoreChoice({ ...request, response: 'correct' }).value, 'correct');
    assert.equal(scoreChoice({ ...request, response: 'other' }).value, 'incorrect');
    assert.equal(scoreChoice({ ...request, response: 'missing' }).error.code,
      'INVALID_INPUT');
    assert.equal(scoreChoice({ ...request, item: blueprint.items[1].content, response: 'correct' }).error.code,
      'INVALID_INPUT');
    const pending = { get: () => ({ ok: false, error: { code: 'REVIEW_REQUIRED', message: 'pending' } }) };
    assert.equal(scoreChoice({ ...request, catalog: pending, response: 'correct' }).error.code, 'REVIEW_REQUIRED');
    assert.deepEqual(blueprint, before);
  });

  it('rejects answer keys that disagree with the source question', () => {
    const input = questionFixture();
    const selection = selectAssessment(input);
    assert.equal(selection.ok, true, JSON.stringify(selection));
    for (const [optionIds, correctOptionIds, response] of [
      [['correct', 'other'], ['other'], 'other'],
      [['correct', 'foreign'], ['correct'], 'foreign'],
      [['correct', 'also-correct', 'other'], ['correct'], 'also-correct']
    ]) {
      const blueprint = structuredClone(input.blueprint);
      Object.assign(blueprint.items[0], { optionIds, correctOptionIds });
      const changedSelection = structuredClone(selection.value);
      changedSelection.items[0].optionIds = optionIds;
      assert.equal(selectAssessment({ ...input, blueprint }).error?.code, 'INVALID_INPUT');
      assert.equal(scoreChoice({
        ...input, blueprint, selection: changedSelection, item: blueprint.items[0].content, response
      }).error?.code, 'INVALID_INPUT');
    }
  });

  it('does not score a response against a changed selection', () => {
    const input = fixture();
    const selection = selectAssessment(input).value;
    selection.items[0].optionIds = ['other'];
    assert.equal(scoreChoice({
      ...input, selection, item: selection.items[0].content, response: 'correct'
    }).error?.code, 'INVALID_INPUT');
  });

  it('can rescore a previously selected question after its source is retired from the current catalog', () => {
    const input = questionFixture();
    const selection = selectAssessment(input).value;
    const catalog = {
      get: reference => reference.id === 'item-1'
        ? { ok: false, error: { code: 'NOT_FOUND', message: 'retired' } } : input.catalog.get(reference)
    };
    const request = { ...input, catalog, selection, item: selection.items[0].content, response: 'correct' };
    assert.equal(scoreChoice(request).error?.code, 'INVALID_INPUT');
    const session = {
      id: 'completed-session', profileId: 'profile', skillId: skill.id, mode: 'assessment',
      startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-02T00:00:00Z', selection
    };
    const attempts = [{
      profileId: session.profileId, sessionId: session.id, mode: session.mode, scoringSource: 'automatic',
      skill: selection.skill, assessment: selection.assessment, item: request.item,
      presentedAt: session.startedAt, respondedAt: session.completedAt,
      firstResponse: { value: request.response, outcome: 'correct' }
    }];
    const history = { profileId: session.profileId, now: session.completedAt, sessions: [session], attempts };
    const result = scoreChoice({ ...request, ...history });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value, 'correct');
    assert.equal(scoreChoice({
      ...request, ...history, now: undefined
    }).error?.code, 'INVALID_INPUT');
    assert.equal(scoreChoice({
      ...request, ...history, sessions: [{ ...session, completedAt: undefined }]
    }).error?.code, 'INVALID_INPUT');
    assert.equal(scoreChoice({
      ...request, ...history, sessions: [{ ...session, selection: { ...selection, items: [] } }]
    }).error?.code, 'INVALID_INPUT');
    assert.equal(scoreChoice({
      ...request, ...history, attempts: [{ ...attempts[0], profileId: 'another-profile' }]
    }).error?.code, 'INVALID_INPUT');
    assert.equal(scoreChoice({ ...request, ...history, response: 'other' }).error?.code, 'INVALID_INPUT');

    const pendingCatalog = {
      get: reference => reference.id === 'item-1'
        ? { ok: false, error: { code: 'REVIEW_REQUIRED', message: 'pending' } } : input.catalog.get(reference)
    };
    const pending = scoreChoice({ ...request, ...history, catalog: pendingCatalog });
    assert.equal(pending.error?.code, 'REVIEW_REQUIRED');
  });

  it('preserves mastery derived from recorded responses when a question source is retired', () => {
    const input = evidenceFixture();
    const question = {
      ...input.catalog.get({ id: 'item-0', version: 1 }).value, kind: 'question',
      question: {
        type: 'literal', source: { id: 'item-30', version: 1 }, sourceStart: 0, sourceEnd: 1,
        correctAnswerIds: ['yes'], acceptableText: [], distractorIds: ['no']
      }
    };
    const catalog = {
      get: reference => reference.id === question.id
        ? { ok: true, value: question } : input.catalog.get(reference)
    };
    const before = deriveMastery({ ...input, catalog });
    assert.equal(before.ok, true, JSON.stringify(before));
    assert.equal(before.value.state, 'demonstrated');
    const retiredCatalog = {
      get: reference => reference.id === question.question.source.id
        ? { ok: false, error: { code: 'NOT_FOUND', message: 'retired' } } : catalog.get(reference)
    };
    assert.deepEqual(deriveMastery({ ...input, catalog: retiredCatalog }), before);
  });
});
