/**
 * @template T
 * @typedef {{ok: true, value: T} | {ok: false, error: {code: string, message: string, details?: object}}} Result
 */

/** @typedef {{id: string, version: number}} VersionedRef */
/** @typedef {'model' | 'guided' | 'independent' | 'assessment' | 'review'} ActivityMode */
/** @typedef {'pending' | 'approved' | 'needs-correction' | 'not-applicable'} ReviewStatus */
/** @typedef {'not-introduced' | 'introduced' | 'practicing' | 'learning' | 'demonstrated' | 'retain' | 'review-needed'} MasteryState */
/** @typedef {'low' | 'moderate' | 'high'} Confidence */

/**
 * @typedef {object} ReviewDecision
 * @property {ReviewStatus} status
 * @property {number} contentVersion
 * @property {string} [reviewerId]
 * @property {string} [reviewedAt]
 * @property {string} [note]
 */

/**
 * @typedef {object} LearnerProfile
 * @property {string} id
 * @property {number} schemaVersion
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {string} [displayName] Trimmed, nonempty, control-free name of at most 80 UTF-16 code units; absent on legacy profiles.
 * @property {string} languagePackId
 * @property {number} languagePackVersion
 * @property {{textScale: number, reducedMotion: boolean, highContrast: boolean, audioEnabled: boolean, voiceId?: string}} preferences
 */

/**
 * @typedef {object} Skill
 * @property {string} id
 * @property {number} version
 * @property {string} languagePackId
 * @property {number} languagePackVersion
 * @property {number} level
 * @property {string} objective
 * @property {string} construct
 * @property {string[]} prerequisiteSkillIds
 * @property {string[]} teachingRuleIds
 * @property {string[]} datasetIds
 * @property {string[]} assessmentBlueprintIds
 * @property {string} masteryRuleId
 * @property {string[]} nextSkillIds
 */

/**
 * @typedef {object} Assessment
 * @property {string} id
 * @property {number} version
 * @property {string} languagePackId
 * @property {VersionedRef} primarySkill
 * @property {string} construct
 * @property {string[]} prerequisiteSkillIds
 * @property {string[]} datasetIds
 * @property {string} rubricId
 * @property {number} rubricVersion
 * @property {'choice' | 'adult-observed'} responseMode
 * @property {number} itemCount
 * @property {Array<{feature: string, minCount: number}>} featureRequirements
 * @property {'no-answer-cues-before-response'} hintPolicy
 * @property {Array<'text' | 'image' | 'audio'>} allowedStimuli
 * @property {Array<{content: VersionedRef, prompt: VersionedRef, optionIds: string[], correctOptionIds: string[], stimulus: string, featureTags: string[]}>} items
 */

/**
 * @typedef {object} ContentItem
 * @property {string} id
 * @property {number} version
 * @property {string} kind
 * @property {string} languagePackId
 * @property {number} languagePackVersion
 * @property {string} displayText
 * @property {string} [vocalizedText]
 * @property {string} [pronunciationText]
 * @property {string[]} exactGraphemes
 * @property {string[]} skillIds
 * @property {string[]} datasetIds
 * @property {string} theme
 * @property {string[]} features
 * @property {string[]} prerequisiteSkillIds
 * @property {string[]} mediaIds
 * @property {{authorId: string, provenance: string, sourceRevision?: string}} source
 * @property {Object<string, ReviewDecision>} review
 * @property {{type: string, source: VersionedRef, sourceStart: number, sourceEnd: number, correctAnswerIds: string[], acceptableText: string[], distractorIds: string[]}} [question]
 */

/**
 * @typedef {object} Attempt
 * @property {string} id
 * @property {string} profileId
 * @property {string} sessionId
 * @property {string} activityId
 * @property {ActivityMode} mode
 * @property {VersionedRef} skill
 * @property {string} construct
 * @property {VersionedRef} item
 * @property {VersionedRef} [assessment]
 * @property {string} rubricId
 * @property {number} rubricVersion
 * @property {string} presentedAt
 * @property {string} respondedAt
 * @property {{value: string, outcome: string}} firstResponse
 * @property {{value: string, outcome: string}} [correction]
 * @property {{hints: number, answerAudioReplays: number, guidedHighlight: boolean}} helpBeforeFirst
 * @property {{hints: number, answerAudioReplays: number}} helpAfterFirst
 * @property {'independent' | 'supported' | 'not-applicable'} independence
 * @property {'automatic' | 'adult-observed'} scoringSource
 * @property {Array<{id: string, value: string}>} [rubricDimensions]
 * @property {{type: 'audio', presentations: number}} [requiredStimulus]
 * @property {string} languagePackId
 * @property {number} languagePackVersion
 */

/**
 * @typedef {object} SkillState
 * @property {string} profileId
 * @property {string} skillId
 * @property {number} skillVersion
 * @property {MasteryState} state
 * @property {Confidence} confidence
 * @property {string[]} independentAttemptIds
 * @property {string[]} sessionIds
 * @property {string} [introducedAt]
 * @property {string} [demonstratedAt]
 * @property {string} [lastEvidenceAt]
 * @property {string} [reviewDueAt]
 * @property {string[]} reasonCodes
 * @property {string} engineVersion
 * @property {string} computedAt
 */

/**
 * @typedef {object} ReviewSchedule
 * @property {string} profileId
 * @property {string} skillId
 * @property {number} skillVersion
 * @property {number} intervalIndex
 * @property {string} dueAt
 * @property {string} lastSuccessfulAt
 * @property {'scheduled' | 'due'} status
 * @property {string} ruleVersion
 */

/**
 * @typedef {object} LanguagePack
 * @property {string} id
 * @property {number} version
 * @property {string} locale
 * @property {'rtl' | 'ltr'} direction
 * @property {readonly string[]} supportedMatchModes
 * @property {(text: string) => Result<string>} normalizeForStorage
 * @property {(text: string) => Result<string[]>} segmentGraphemes
 * @property {(input: {text: string, target: string, mode: string, position: 'start' | 'contains'}) => Result<boolean>} match
 * @property {(item: ContentItem) => Result<void>} validateContent
 * @property {(featureId: string) => boolean} supportsFeature
 */

/** @typedef {{now: () => string}} Clock */

export {};
