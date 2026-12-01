export const PUBLICATION_GATES = Object.freeze([
  { gateId: 'PUB-001', title: '100% schema validity', metric: 'schemaValidity', required: 100 },
  { gateId: 'PUB-002', title: '100% integrity validity (all INT rules pass)', metric: 'integrityValidity', required: 100 },
  { gateId: 'PUB-003', title: '100% curriculum validity (all CUR rules pass)', metric: 'curriculumValidity', required: 100 },
  { gateId: 'PUB-004', title: '100% assessment validity: two complete, disjoint, approved assessment sets per skill', metric: 'assessmentValidity', required: 100 },
  { gateId: 'PUB-005', title: '100% review validity: at least two complete, disjoint, approved review sets per skill', metric: 'reviewValidity', required: 100 },
  { gateId: 'PUB-006', title: '100% coverage validity on approved (eligible) content', metric: 'coverageValidity', required: 100 },
  { gateId: 'PUB-007', title: '0 BLOCKER issues across integrity, curriculum and quality rules', metric: 'blockerCount', required: 0 },
  { gateId: 'PUB-008', title: 'Every applicable human review dimension approved for the exact revision', metric: 'humanApproval', required: 100 },
  { gateId: 'PUB-009', title: 'Reviewed audio and illustration assets for every activity that uses them', metric: 'mediaReadiness', required: 100 }
]);

const pct = (part, whole) => (whole === 0 ? 100 : Math.round((part / whole) * 10000) / 100);
const approved = item => Object.values(item.review).every(decision => ['approved', 'not-applicable'].includes(decision.status));

function skillSetMetrics(bundle) {
  let assessmentStructural = 0;
  let assessmentApproved = 0;
  let reviewStructural = 0;
  let reviewApproved = 0;
  for (const pool of bundle.pools) {
    const full = pool.assessmentSets.filter(set => set.contentIds.length === pool.plan.itemCount);
    const structural = full.length >= 2 && !pool.shortfalls.some(shortfall => shortfall.startsWith('assessment-set'));
    const setApproved = set => set.contentIds.every(id => approved(bundle.byId.get(id)));
    if (structural) assessmentStructural += 1;
    if (structural && full.every(setApproved)) assessmentApproved += 1;
    const reviewOk = pool.reviewSets.length >= 2;
    if (reviewOk) reviewStructural += 1;
    if (reviewOk && pool.reviewSets.slice(0, 2).every(setApproved)) reviewApproved += 1;
  }
  const total = bundle.pools.length;
  return { assessmentStructural: pct(assessmentStructural, total), assessmentApproved: pct(assessmentApproved, total),
    reviewStructural: pct(reviewStructural, total), reviewApproved: pct(reviewApproved, total) };
}

/** Computes publication readiness; structural readiness means the corpus is ready for human review. */
export function computePublicationStatus(bundle, results) {
  const rulePct = rules => pct(rules.filter(entry => entry.status === 'pass').length, rules.length);
  const allRules = [...results.integrity, ...results.curriculum, ...results.quality];
  const blockers = allRules.filter(entry => entry.severity === 'BLOCKER' && entry.status === 'fail');
  const sets = skillSetMetrics(bundle);
  const approvedItems = bundle.items.filter(approved).length;
  const mediaCells = results.coverage.cells.filter(entry => entry.family === 'media');
  const metrics = {
    schemaValidity: pct(bundle.schemaChecked - bundle.schemaFailures.length, bundle.schemaChecked),
    integrityValidity: rulePct(results.integrity),
    curriculumValidity: rulePct(results.curriculum),
    assessmentValidity: sets.assessmentApproved,
    reviewValidity: sets.reviewApproved,
    coverageValidity: results.coverage.coverage.approvedEligible.coveragePercent === 'not-applicable' ? 100
      : results.coverage.coverage.approvedEligible.coveragePercent,
    blockerCount: blockers.length,
    humanApproval: pct(approvedItems, bundle.items.length),
    mediaReadiness: pct(mediaCells.filter(entry => entry.status === 'complete').length, mediaCells.length)
  };
  const structural = {
    schemaValidity: metrics.schemaValidity, integrityValidity: metrics.integrityValidity,
    curriculumValidity: metrics.curriculumValidity, assessmentValidity: sets.assessmentStructural,
    reviewValidity: sets.reviewStructural, coverageValidity: results.coverage.coverage.draftInventory.coveragePercent,
    blockerCount: blockers.length
  };
  const gates = PUBLICATION_GATES.map(gate => ({
    ...gate, actual: metrics[gate.metric], draftStructuralActual: structural[gate.metric] ?? null,
    passed: gate.metric === 'blockerCount' ? metrics.blockerCount === 0 : metrics[gate.metric] >= gate.required
  }));
  const errors = gates.filter(gate => !gate.passed).map(gate => `${gate.gateId} ${gate.title}: actual ${gate.actual}`);
  errors.push(...blockers.map(entry => `${entry.ruleId} ${entry.title}: ${entry.violationCount} violation(s)`));
  const warnings = allRules.filter(entry => entry.severity === 'WARNING' && entry.status === 'fail')
    .map(entry => `${entry.ruleId} ${entry.title}: ${entry.violationCount}`);
  warnings.push(...results.coverage.warnings.cells.map(entry => `coverage warning ${entry.cellId}: ${entry.draftCount}/${entry.requiredCount}`));
  const reviewReady = Object.entries(structural).every(([metric, value]) => (metric === 'blockerCount' ? value === 0 : value === 100));
  return {
    publicationReady: gates.every(gate => gate.passed),
    reviewReady,
    explanation: 'reviewReady means every automated structural gate passes on the draft corpus. publicationReady additionally '
      + 'requires recorded human approvals, rights and reviewed media; the generator never sets approvals.',
    metrics, structural, gates, errors, warnings
  };
}
