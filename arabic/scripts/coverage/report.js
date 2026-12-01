export function meetsThreshold(covered, total, threshold = 95) {
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error('No statements to measure');
  if (!Number.isSafeInteger(covered) || covered < 0 || covered > total) {
    throw new Error('Invalid covered statement count');
  }
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) throw new Error('Invalid threshold');
  return BigInt(covered) * 100n >= BigInt(threshold) * BigInt(total);
}

export function summarizeCoverage(files, observations) {
  const statements = files.flatMap(file => file.statements.map(statement => statement.id));
  const known = new Set(statements);
  if (known.size !== statements.length || statements.some(id => typeof id !== 'string')) {
    throw new Error('Invalid or duplicate statement identifiers');
  }
  const hits = new Set();
  for (const observation of observations) {
    for (const id of observation.hits) {
      if (!known.has(id)) throw new Error(`Unknown statement hit: ${id}`);
      hits.add(id);
    }
  }
  const summaries = files.map(file => {
    const uncovered = file.statements.filter(statement => !hits.has(statement.id));
    return {
      file: file.file,
      total: file.statements.length,
      covered: file.statements.length - uncovered.length,
      uncovered
    };
  });
  const total = summaries.reduce((sum, file) => sum + file.total, 0);
  const covered = summaries.reduce((sum, file) => sum + file.covered, 0);
  return {
    total,
    covered,
    percent: total ? covered * 100 / total : 0,
    passed: meetsThreshold(covered, total),
    files: summaries
  };
}
