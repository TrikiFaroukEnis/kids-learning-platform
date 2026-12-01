import { createContentCatalog } from '../../src/content/catalog.js';
import { createCurriculumRegistry } from '../../src/curriculum/registry.js';
import { arabicPack } from '../../src/language/arabic/arabic-pack.js';
import { createLanguageRegistry } from '../../src/language/registry.js';

const review = Object.fromEntries([
  'spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'
].map(key => [key, { status: 'approved', contentVersion: 1, reviewerId: 'reviewer', reviewedAt: '2026-01-01T00:00:00Z' }]));

export function evidenceFixture({ level = 2, threshold = 8, secondDay = '2026-01-02T00:00:00Z', secondCorrect = 8,
  reuse = false, supported = false } = {}) {
  const skill = {
    id: 'skill', version: 1, languagePackId: 'ar', languagePackVersion: 1, level,
    objective: 'Recognition fixture', construct: 'recognition', prerequisiteSkillIds: [],
    teachingRuleIds: [], datasetIds: [], assessmentBlueprintIds: ['assessment'], masteryRuleId: 'rubric',
    nextSkillIds: []
  };
  const rubric = {
    id: 'rubric', version: 1, construct: 'recognition',
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt: '2026-01-01T00:00:00Z' },
    evidence: { type: 'accuracy', itemsPerSession: 10, minimumCorrect: threshold }
  };
  const contents = Array.from({ length: 80 }, (_, index) => ({
    id: `item-${index}`, version: 1, kind: 'letter', languagePackId: 'ar', languagePackVersion: 1,
    displayText: 'ب', exactGraphemes: ['ب'], skillIds: [skill.id], datasetIds: [], theme: 'school',
    features: [index % 2 ? 'final' : 'initial'], prerequisiteSkillIds: [], mediaIds: [],
    source: { authorId: 'fixture', provenance: 'test' }, review
  }));
  const blueprint = {
    id: 'assessment', version: 1, languagePackId: 'ar', primarySkill: { id: skill.id, version: 1 },
    construct: 'recognition', prerequisiteSkillIds: [], datasetIds: [], rubricId: rubric.id, rubricVersion: 1,
    responseMode: 'choice', itemCount: 10, featureRequirements: [
      { feature: 'initial', minCount: 1 }, { feature: 'final', minCount: 1 }
    ],
    hintPolicy: 'no-answer-cues-before-response', allowedStimuli: ['text'],
    items: contents.map(item => ({
      content: { id: item.id, version: 1 }, prompt: { id: item.id, version: 1 },
      optionIds: ['yes', 'no'], correctOptionIds: ['yes'], stimulus: 'text', featureTags: item.features
    }))
  };
  const sessions = ['2026-01-01T00:00:00Z', secondDay].map((startedAt, sessionIndex) => {
    const start = sessionIndex && !reuse ? 10 : 0;
    return {
      id: `session-${sessionIndex}`, profileId: 'profile', skillId: skill.id, mode: 'assessment',
      startedAt, completedAt: startedAt,
      selection: {
        assessment: { id: blueprint.id, version: 1 }, skill: { id: skill.id, version: 1 },
        items: blueprint.items.slice(start, start + 10).map(({ correctOptionIds, ...item }) => item)
      }
    };
  });
  const attempts = sessions.flatMap((session, sessionIndex) => session.selection.items.map((selected, index) => {
    const correct = index < (sessionIndex ? secondCorrect : threshold);
    const help = supported && sessionIndex === 1 && index === 0;
    return {
      id: `${session.id}-attempt-${index}`, profileId: 'profile', sessionId: session.id, activityId: 'activity',
      mode: 'assessment', skill: { id: skill.id, version: 1 }, construct: skill.construct, item: selected.content,
      assessment: { id: blueprint.id, version: 1 }, rubricId: rubric.id, rubricVersion: 1,
      presentedAt: session.startedAt, respondedAt: session.startedAt,
      firstResponse: { value: correct ? 'yes' : 'no', outcome: correct ? 'correct' : 'incorrect' },
      helpBeforeFirst: { hints: help ? 1 : 0, answerAudioReplays: 0, guidedHighlight: false },
      helpAfterFirst: { hints: 0, answerAudioReplays: 0 }, independence: help ? 'supported' : 'independent',
      scoringSource: 'automatic', languagePackId: 'ar', languagePackVersion: 1
    };
  }));
  const languages = createLanguageRegistry();
  languages.register(arabicPack);
  const registry = createCurriculumRegistry({ skills: [skill], rubrics: [rubric] }).value;
  const catalog = createContentCatalog({ items: contents, languages, skills: registry }).value;
  return { profileId: 'profile', skill, rubric, blueprint, catalog, sessions, attempts, now: '2026-02-01T00:00:00Z' };
}

export function addReviewSession(input, { id = 'review-session', at = '2026-01-03T00:00:00Z',
  correct = 8, start = 20, supported = false } = {}) {
  const session = {
    ...input.sessions[0], id, mode: 'review', startedAt: at, completedAt: at,
    selection: {
      ...input.sessions[0].selection,
      items: input.blueprint.items.slice(start, start + 10).map(({ correctOptionIds, ...item }) => item)
    }
  };
  const attempts = session.selection.items.map((item, index) => ({
    ...input.attempts[index], id: `${id}-attempt-${index}`, sessionId: session.id, mode: 'review',
    item: item.content, presentedAt: at, respondedAt: at,
    firstResponse: { value: index < correct ? 'yes' : 'no', outcome: index < correct ? 'correct' : 'incorrect' },
    helpBeforeFirst: { hints: supported && index === 0 ? 1 : 0, answerAudioReplays: 0, guidedHighlight: false },
    independence: supported && index === 0 ? 'supported' : 'independent'
  }));
  return { ...input, sessions: [...input.sessions, session], attempts: [...input.attempts, ...attempts] };
}
