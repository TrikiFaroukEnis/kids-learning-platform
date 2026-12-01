const definitions = [
  ['profiles', 'id', []],
  ['skills', ['id', 'version'], [
    ['languagePackId', 'languagePackId'], ['level', 'level']
  ]],
  ['assessments', ['id', 'version'], [
    ['primarySkill.id', 'primarySkill.id'], ['construct', 'construct']
  ]],
  ['content', ['id', 'version'], [
    ['kind', 'kind'], ['languagePackId', 'languagePackId'],
    ['skillIds', 'skillIds', { multiEntry: true }], ['datasetIds', 'datasetIds', { multiEntry: true }]
  ]],
  ['attempts', 'id', [
    ['profileId_skillId_respondedAt', ['profileId', 'skill.id', 'respondedAt']],
    ['profileId_sessionId', ['profileId', 'sessionId']], ['item.id', 'item.id']
  ]],
  ['skillStates', ['profileId', 'skillId'], [
    ['profileId', 'profileId'], ['profileId_state', ['profileId', 'state']]
  ]],
  ['reviewSchedules', ['profileId', 'skillId'], [
    ['profileId_dueAt', ['profileId', 'dueAt']]
  ]],
  ['reviewEvents', 'id', [
    ['profileId_skillId_completedAt', ['profileId', 'skillId', 'completedAt']]
  ]],
  ['activityDefinitions', ['id', 'version'], [
    ['primarySkillId', 'primarySkillId'], ['mode', 'mode']
  ]],
  ['sessions', 'id', [
    ['profileId_startedAt', ['profileId', 'startedAt']], ['profileId_skillId', ['profileId', 'skillId']]
  ]],
  ['rubrics', ['id', 'version'], [['construct', 'construct']]],
  ['pronunciationAssets', ['id', 'version'], [
    ['contentId_contentVersion_context_locale', ['contentId', 'contentVersion', 'context', 'locale']]
  ]],
  ['contentReleases', 'id', [['languagePackId', 'languagePackId']]]
];

export function upgradeV1(database) {
  for (const [name, keyPath, indexes] of definitions) {
    const store = database.createObjectStore(name, { keyPath });
    for (const [indexName, indexPath, options] of indexes) {
      store.createIndex(indexName, indexPath, options);
    }
  }
}

export function validateV1Schema(database, upgradeTransaction) {
  const names = definitions.map(([name]) => name);
  if (names.some(name => !database.objectStoreNames.contains(name))) return false;
  const transaction = upgradeTransaction || database.transaction(names, 'readonly');
  for (const [name, keyPath, indexes] of definitions) {
    const store = transaction.objectStore(name);
    if (JSON.stringify(store.keyPath) !== JSON.stringify(keyPath) || store.autoIncrement) return false;
    for (const [indexName, indexPath, options] of indexes) {
      if (!store.indexNames.contains(indexName)) return false;
      const index = store.index(indexName);
      if (JSON.stringify(index.keyPath) !== JSON.stringify(indexPath)
        || index.unique || index.multiEntry !== Boolean(options?.multiEntry)) return false;
    }
  }
  return true;
}
