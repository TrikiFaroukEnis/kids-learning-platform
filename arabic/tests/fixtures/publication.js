import { contentDigest, jsonDigest, sha256 } from '../../scripts/content-hash.js';

export const reviewedAt = '2026-01-01T00:00:00Z';

export function sign(release) {
  const { signoffs, checksum, ...payload } = release;
  const reviewedHash = jsonDigest(payload);
  return { ...payload, signoffs: ['content-lead', 'quality-assurance', 'product-owner']
    .map(role => ({ role, reviewerId: `reviewer-${role}`, reviewedAt, reviewedHash })) };
}

export function publicationFixture() {
  const skill = {
    id: 'skill', version: 1, languagePackId: 'ar', languagePackVersion: 1, level: 1,
    objective: 'Recognition fixture', construct: 'recognition', prerequisiteSkillIds: [],
    teachingRuleIds: [], datasetIds: [], assessmentBlueprintIds: [], masteryRuleId: 'rubric', nextSkillIds: []
  };
  const rubric = { id: 'rubric', version: 1, construct: 'recognition',
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt } };
  rubric.review.contentHash = contentDigest(rubric);
  const item = {
    id: 'item', version: 1, kind: 'letter', languagePackId: 'ar', languagePackVersion: 1,
    displayText: 'ب', exactGraphemes: ['ب'], skillIds: ['skill'], datasetIds: [], theme: 'school',
    features: [], prerequisiteSkillIds: [], mediaIds: [], source: { authorId: 'author', provenance: 'fixture' },
    review: Object.fromEntries([
      'spelling', 'vocalization', 'grammar', 'ageSuitability', 'decodability', 'illustration', 'pronunciation'
    ].map(key => [key, { status: 'approved', contentVersion: 1, reviewerId: 'reviewer', reviewedAt }]))
  };
  for (const decision of Object.values(item.review)) decision.contentHash = contentDigest(item);
  return sign({
    formatVersion: 1, id: 'release-1', languagePackId: 'ar', publishedAt: reviewedAt,
    skills: [skill], rubrics: [rubric], items: [item], assessments: [], activityDefinitions: [],
    pronunciationAssets: [], illustrations: []
  });
}

export function addRecording(draft, bytes, uri = 'audio.ogg') {
  const item = draft.items[0];
  item.pronunciationText = 'بَ';
  item.mediaIds = ['audio'];
  for (const decision of Object.values(item.review)) decision.contentHash = contentDigest(item);
  draft.pronunciationAssets.push({
    id: 'audio', version: 1, contentId: item.id, contentVersion: 1, transcriptVersion: 1,
    context: 'isolated', locale: 'ar', source: 'human-recording', status: 'reviewed',
    uri, educationallyCritical: true, checksum: sha256(bytes),
    rights: { license: 'permission', consentReference: 'consent-1' },
    reviewerId: 'reviewer', reviewedAt, reviewedContentHash: contentDigest(item)
  });
  return draft;
}

export function addAdultAssessment(draft) {
  const skill = {
    ...draft.skills[0], id: 'adult-skill', level: 13, construct: 'fluency',
    masteryRuleId: 'adult-rubric', assessmentBlueprintIds: ['adult-assessment']
  };
  const rubric = {
    id: 'adult-rubric', version: 1, construct: 'fluency',
    evidence: {
      type: 'dimensions', itemsPerSession: 2, minimumPassing: 2,
      dimensions: ['accuracy', 'phrasing', 'self-correction'].map(id => ({
        id, label: `Critère ${id}`, passingValues: ['met'],
        options: [{ value: 'met', label: 'Critère atteint' }, { value: 'not-yet', label: 'À poursuivre' }]
      }))
    },
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  rubric.review.contentHash = contentDigest(rubric);
  const items = ['ب', 'ت'].map((text, index) => {
    const item = {
      ...structuredClone(draft.items[0]), id: `adult-item-${index}`, kind: 'sentence',
      displayText: text, exactGraphemes: [text], skillIds: [skill.id], features: [], mediaIds: []
    };
    for (const decision of Object.values(item.review)) decision.contentHash = contentDigest(item);
    return item;
  });
  const assessment = {
    id: 'adult-assessment', version: 1, languagePackId: 'ar', primarySkill: { id: skill.id, version: 1 },
    construct: 'fluency', prerequisiteSkillIds: [], datasetIds: [], rubricId: rubric.id, rubricVersion: 1,
    responseMode: 'adult-observed', itemCount: 2, featureRequirements: [],
    hintPolicy: 'no-answer-cues-before-response', allowedStimuli: ['text'],
    items: items.map(item => ({
      content: { id: item.id, version: 1 }, prompt: { id: item.id, version: 1 },
      optionIds: [], correctOptionIds: [], stimulus: 'text', featureTags: []
    })),
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  assessment.review.contentHash = contentDigest(assessment);
  const activity = {
    id: 'adult-activity', version: 1, primarySkillId: skill.id, mode: 'assessment',
    assessment: { id: assessment.id, version: 1 }, contentKind: 'sentence',
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  activity.review.contentHash = contentDigest(activity);
  draft.skills.push(skill);
  draft.rubrics.push(rubric);
  draft.items.push(...items);
  draft.assessments.push(assessment);
  draft.activityDefinitions.push(activity);
  return draft;
}

export function addAdultAccuracyAssessment(draft) {
  const skill = {
    ...draft.skills[0], id: 'adult-accuracy-skill', level: 8, construct: 'decoding',
    masteryRuleId: 'adult-accuracy-rubric', assessmentBlueprintIds: ['adult-accuracy-assessment']
  };
  const rubric = {
    id: 'adult-accuracy-rubric', version: 1, construct: 'decoding',
    evidence: {
      type: 'accuracy', itemsPerSession: 1, minimumCorrect: 1,
      observation: {
        label: 'Lecture selon le critère de test',
        options: [{ value: 'correct', label: 'Critère atteint' }, { value: 'incorrect', label: 'À poursuivre' }]
      }
    },
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  rubric.review.contentHash = contentDigest(rubric);
  const item = {
    ...structuredClone(draft.items[0]), id: 'adult-accuracy-item', kind: 'word',
    skillIds: [skill.id], features: [], mediaIds: []
  };
  for (const decision of Object.values(item.review)) decision.contentHash = contentDigest(item);
  const assessment = {
    id: 'adult-accuracy-assessment', version: 1, languagePackId: 'ar', primarySkill: { id: skill.id, version: 1 },
    construct: 'decoding', prerequisiteSkillIds: [], datasetIds: [], rubricId: rubric.id, rubricVersion: 1,
    responseMode: 'adult-observed', itemCount: 1, featureRequirements: [],
    hintPolicy: 'no-answer-cues-before-response', allowedStimuli: ['text'],
    items: [{
      content: { id: item.id, version: 1 }, prompt: { id: item.id, version: 1 },
      optionIds: [], correctOptionIds: [], stimulus: 'text', featureTags: []
    }],
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  assessment.review.contentHash = contentDigest(assessment);
  const activity = {
    id: 'adult-accuracy-activity', version: 1, primarySkillId: skill.id, mode: 'assessment',
    assessment: { id: assessment.id, version: 1 }, contentKind: 'word',
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  activity.review.contentHash = contentDigest(activity);
  draft.skills.push(skill);
  draft.rubrics.push(rubric);
  draft.items.push(item);
  draft.assessments.push(assessment);
  draft.activityDefinitions.push(activity);
  return draft;
}

export function addListeningAssessment(draft, construct = 'sound-mapping') {
  const sound = construct === 'sound-mapping';
  const prefix = sound ? 'sound' : 'listening';
  const skill = {
    ...draft.skills[0], id: `${prefix}-skill`, level: sound ? 2 : 12, construct,
    masteryRuleId: `${prefix}-rubric`, assessmentBlueprintIds: [`${prefix}-assessment`]
  };
  const rubric = {
    id: `${prefix}-rubric`, version: 1, construct,
    evidence: { type: 'accuracy', itemsPerSession: 1, minimumCorrect: 1 },
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  rubric.review.contentHash = contentDigest(rubric);
  const item = (id, text, kind, extra = {}) => {
    const record = {
      ...structuredClone(draft.items[0]), id, kind, displayText: text, exactGraphemes: [text],
      skillIds: [skill.id], features: [], mediaIds: [], ...extra
    };
    for (const decision of Object.values(record.review)) decision.contentHash = contentDigest(record);
    return record;
  };
  const prompt = item(`${prefix}-prompt`, 'ب', sound ? 'letter' : 'sentence',
    { pronunciationText: 'بَ', mediaIds: [`${prefix}-audio`] });
  const answer = item(`${prefix}-yes`, 'ب', 'letter');
  const distractor = item(`${prefix}-no`, 'ت', 'letter');
  const question = sound ? undefined : item(`${prefix}-question`, '؟', 'question', {
    question: {
      type: 'literal', source: { id: prompt.id, version: 1 }, sourceStart: 0, sourceEnd: 1,
      correctAnswerIds: [answer.id], acceptableText: [], distractorIds: [distractor.id]
    }
  });
  const content = question || prompt;
  const assessment = {
    id: `${prefix}-assessment`, version: 1, languagePackId: 'ar', primarySkill: { id: skill.id, version: 1 },
    construct, prerequisiteSkillIds: [], datasetIds: [], rubricId: rubric.id, rubricVersion: 1,
    responseMode: 'choice', itemCount: 1, featureRequirements: [],
    hintPolicy: 'no-answer-cues-before-response', allowedStimuli: ['audio'],
    items: [{
      content: { id: content.id, version: 1 }, prompt: { id: prompt.id, version: 1 },
      optionIds: [answer.id, distractor.id], correctOptionIds: [answer.id], stimulus: 'audio', featureTags: []
    }],
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  assessment.review.contentHash = contentDigest(assessment);
  const activity = {
    id: `${prefix}-activity`, version: 1, primarySkillId: skill.id, mode: 'assessment',
    assessment: { id: assessment.id, version: 1 }, contentKind: content.kind,
    review: { status: 'approved', reviewerId: 'reviewer', reviewedAt }
  };
  activity.review.contentHash = contentDigest(activity);
  const asset = {
    id: `${prefix}-audio`, version: 1, contentId: prompt.id, contentVersion: 1, transcriptVersion: 1,
    context: sound ? 'isolated' : 'phrase', locale: 'ar-SA', source: 'browser-tts', status: 'reviewed',
    voiceId: 'fixture-local', reviewerId: 'reviewer', reviewedAt, reviewedContentHash: contentDigest(prompt)
  };
  draft.skills.push(skill);
  draft.rubrics.push(rubric);
  draft.items.push(prompt, answer, distractor, ...(question ? [question] : []));
  draft.assessments.push(assessment);
  draft.activityDefinitions.push(activity);
  draft.pronunciationAssets.push(asset);
  return draft;
}
