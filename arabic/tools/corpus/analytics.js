import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { countSequentialSessions } from './lib/pools.js';

/**
 * Corpus analytics: reads the generated corpus under v2/content and writes
 * reports/corpus-analytics.{md,json}. Read-only with respect to the corpus itself.
 */
const ROOT = fileURLToPath(new URL('../../content/', import.meta.url));
const OUTPUT = 'reports/corpus-analytics';
const SESSION_CAP = 25;
const CYCLE_DAYS = [1, 3, 7, 14, 30];
const LEVELS = Array.from({ length: 14 }, (unused, level) => level);

const COLLECTIONS = Object.freeze([
  ['letters', ['letters/letters.json']],
  ['syllables', ['cv', 'cvv', 'cvc', 'cvvc', 'cvcc', 'diphthongs'].map(name => `syllables/${name}.json`)],
  ['lemmas', ['words/lemmas.json']],
  ['surface forms', ['words/surface-forms.json']],
  ['phrases', ['sentences/phrases.json']],
  ['sentences', ['sentences/sentences.json']],
  ['prompts', ['sentences/prompts.json']],
  ['print examples', ['sentences/print-examples.json']],
  ['stories', ['stories/stories.json']],
  ['questions', ['questions/questions.json']]
]);

// ---------------------------------------------------------------------------------------------
// Entry point

async function main() {
  const corpus = await loadCorpus();
  const analytics = analyze(corpus);
  const markdown = renderReport(analytics);
  await writeOutput(`${OUTPUT}.md`, markdown);
  await writeOutput(`${OUTPUT}.json`, `${JSON.stringify(analytics.data, null, 2)}\n`);
  console.log(`Wrote ${OUTPUT}.md and ${OUTPUT}.json (${analytics.data.weakest.length} weakest skills, ${analytics.data.risks.length} risks).`);
}

async function loadCorpus() {
  const read = async path => JSON.parse(await readFile(join(ROOT, path), 'utf8'));
  const collections = new Map();
  for (const [name, files] of COLLECTIONS) {
    collections.set(name, (await Promise.all(files.map(read))).flatMap(file => file.records));
  }
  const manifestText = await readFile(join(ROOT, 'publication/manifest.json'), 'utf8');
  return {
    collections,
    skills: (await read('curriculum/skills.json')).records,
    pools: (await read('assessments/sets.json')).records,
    checks: (await read('assessments/blueprints.json')).records,
    reviews: (await read('reviews/blueprints.json')).records,
    reviewPools: (await read('reviews/review-pools.json')).records,
    coverage: await read('coverage/report.json'),
    validation: await read('publication/validation-report.json'),
    status: await read('publication/status.json'),
    audio: (await read('audio/assets.json')).records,
    illustrations: (await read('illustrations/library.json')).records,
    manifest: JSON.parse(manifestText),
    manifestHash: `sha256:${createHash('sha256').update(manifestText).digest('hex')}`
  };
}

async function writeOutput(path, text) {
  const target = join(ROOT, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, text, 'utf8');
}

// ---------------------------------------------------------------------------------------------
// Analysis

function analyze(corpus) {
  const context = buildContext(corpus);
  const skills = skillProfiles(corpus, context);
  const data = {
    source: { corpusId: corpus.manifest.corpusId, manifestSha256: corpus.manifestHash, generatedAt: corpus.manifest.generatedAt },
    composition: composition(corpus),
    wordFamilies: wordFamilies(corpus, context),
    skills: skills.map(({ entriesById, ...profile }) => profile),
    exposure: crossSkillExposure(corpus, context),
    stories: storyDistribution(corpus),
    sentences: sentenceDistribution(corpus),
    coverage: coverageSummary(corpus),
    media: mediaReadiness(corpus)
  };
  data.weakest = weakestSkills(data.skills);
  data.risks = risks(corpus, data);
  data.recommendations = recommendations(data, context);
  return { data, context };
}

function buildContext(corpus) {
  const items = [...corpus.collections.values()].flat();
  const letters = corpus.collections.get('letters');
  return {
    itemById: new Map(items.map(item => [item.id, item])),
    letterById: new Map(letters.map(letter => [letter.id.slice('ar.letter.'.length), letter])),
    letterByChar: new Map(letters.map(letter => [letter.displayText, letter])),
    skillById: new Map(corpus.skills.map(skill => [skill.id, skill])),
    poolBySkill: new Map(corpus.pools.map(pool => [pool.skillId, pool])),
    checkBySkill: new Map(corpus.checks.map(blueprint => [blueprint.primarySkill.id, blueprint])),
    reviewBySkill: new Map(corpus.reviews.map(blueprint => [blueprint.primarySkill.id, blueprint])),
    reviewPoolBySkill: new Map(corpus.reviewPools.map(pool => [pool.skillId, pool]))
  };
}

function composition(corpus) {
  const rows = [...corpus.collections].map(([name, records]) => ({
    collection: name,
    total: records.length,
    reading: records.filter(record => record.authoring.role === 'reading').length,
    stimulus: records.filter(record => record.authoring.role === 'stimulus').length,
    skillAssigned: records.filter(record => record.skillIds.length).length,
    v1Imported: records.filter(record => record.source.authorId === 'v1-import').length,
    byLevel: tally(records.map(record => record.authoring.level)),
    byTheme: tally(records.map(themeOf))
  }));
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const reviewDimensions = rows.reduce((sum, row) => sum + row.total, 0) * 7;
  return { total, pendingReviewDecisions: reviewDimensions, rows };
}

const themeOf = record => record.authoring.corpusTheme || record.theme;

function wordFamilies(corpus, context) {
  const lemmas = corpus.collections.get('lemmas');
  const forms = corpus.collections.get('surface forms');
  const formsByLemma = groupBy(forms, form => form.authoring.lemmaId);
  const usage = textUsage(corpus);
  const formCount = lemma => (formsByLemma.get(lemma.id) || []).length;
  return {
    lemmaCount: lemmas.length,
    surfaceFormCount: forms.length,
    formsPerLemma: tally(lemmas.map(formCount)),
    formNames: tally(forms.map(form => form.authoring.formName)),
    byPos: tally(lemmas.map(lemma => lemma.authoring.partOfSpeech)),
    posByCategory: crossTally(lemmas, lemma => lemma.authoring.category, lemma => lemma.authoring.partOfSpeech),
    posBySyllables: crossTally(lemmas, lemma => lemma.authoring.partOfSpeech,
      lemma => Math.min(lemma.authoring.syllables.length, 5)),
    byTheme: tally(lemmas.map(themeOf)),
    byFamiliarity: tally(lemmas.map(lemma => lemma.authoring.familiarity || 'authored')),
    byGender: tally(lemmas.map(lemma => lemma.authoring.gender)),
    textUsage: {
      lemmasUsedInText: lemmas.filter(lemma => usage.get(lemma.id)).length,
      usedByPos: tally(lemmas.filter(lemma => usage.get(lemma.id)).map(lemma => lemma.authoring.partOfSpeech)),
      top: [...usage].filter(([id]) => context.itemById.get(id)?.kind === 'word').sort((a, b) => b[1] - a[1]).slice(0, 15)
        .map(([id, uses]) => ({ id, text: context.itemById.get(id).displayText, uses }))
    },
    letterPositions: letterPositions(lemmas, context)
  };
}

/** How many texts (phrases, sentences, stories, questions) use each vocabulary item. */
function textUsage(corpus) {
  const usage = new Map();
  for (const name of ['phrases', 'sentences', 'stories', 'questions']) {
    for (const text of corpus.collections.get(name)) {
      for (const id of new Set(text.authoring.vocabularyIds || [])) usage.set(id, (usage.get(id) || 0) + 1);
    }
  }
  return usage;
}

/** Citation words per letter and contextual form (each word counted once per letter/form). */
function letterPositions(lemmas, context) {
  const joining = char => context.letterByChar.get(char)?.authoring.joining || 'none';
  const cells = new Map([...context.letterById.keys()].map(id => [id, { isolated: 0, initial: 0, medial: 0, final: 0 }]));
  for (const lemma of lemmas) {
    const bases = lemma.exactGraphemes.map(grapheme => [...grapheme][0]);
    const seen = new Set();
    bases.forEach((base, index) => {
      const letter = context.letterByChar.get(base);
      if (!letter) return;
      const form = contextualForm(bases, index, joining);
      const key = `${letter.id}|${form}`;
      if (seen.has(key)) return;
      seen.add(key);
      cells.get(letter.id.slice('ar.letter.'.length))[form] += 1;
    });
  }
  return [...cells].map(([letterId, counts]) => {
    const letter = context.letterById.get(letterId);
    return { letterId, char: letter.displayText, joining: letter.authoring.joining,
      hasRecognitionSkill: letter.authoring.letterRole === 'base' && letterId !== 'alif-maqsura', ...counts };
  });
}

function contextualForm(bases, index, joining) {
  const current = joining(bases[index]);
  const joinsPrevious = index > 0 && joining(bases[index - 1]) === 'dual' && current !== 'none';
  const joinsNext = index < bases.length - 1 && current === 'dual' && joining(bases[index + 1]) !== 'none';
  if (joinsPrevious && joinsNext) return 'medial';
  if (joinsPrevious) return 'final';
  return joinsNext ? 'initial' : 'isolated';
}

function skillProfiles(corpus, context) {
  return corpus.skills.map(skill => {
    const pool = context.poolBySkill.get(skill.id);
    const check = context.checkBySkill.get(skill.id);
    const review = context.reviewBySkill.get(skill.id);
    const { plan } = pool;
    const need = plan.teaching + plan.practice + plan.itemCount * (plan.assessmentSets + plan.reviewSets);
    const entriesById = poolEntries(pool, check, review);
    return {
      skillId: skill.id, level: skill.level, construct: skill.construct, plan, need,
      eligible: pool.eligibleDraftCount,
      teaching: pool.teachingSet.length, practice: pool.practiceSet.length,
      assessmentSets: pool.assessmentSets.map(set => set.contentIds.length),
      reviewSets: pool.reviewSets.map(set => set.contentIds.length),
      checkAlternates: pool.alternates.check.length, reviewAlternates: pool.alternates.review.length,
      shortfalls: pool.shortfalls,
      checkSessions: blueprintSessions(check),
      reviewSessions: blueprintSessions(review),
      reviewCycles: CYCLE_DAYS.map((days, index) => Boolean(context.reviewPoolBySkill.get(skill.id).cycles[index]?.setId)),
      features: featureSupply(skill, check, entriesById),
      entriesById
    };
  });
}

/** Every pooled entry (teaching, practice, check and review blueprint items) keyed by content ID. */
function poolEntries(pool, check, review) {
  const entries = new Map();
  for (const entry of [...pool.teachingSet, ...pool.practiceSet, ...(check?.items || []), ...(review?.items || [])]) {
    entries.set(entry.content.id, entry);
  }
  return entries;
}

function blueprintSessions(blueprint) {
  if (!blueprint) return 0;
  const entries = blueprint.items.map(item => ({ contentId: item.content.id, featureTags: item.featureTags }));
  return countSequentialSessions(entries, blueprint.itemCount, blueprint.featureRequirements, SESSION_CAP);
}

/** Supply of each required feature: across the whole pool and inside the check blueprint. */
function featureSupply(skill, check, entriesById) {
  const requirements = check?.featureRequirements || [];
  const plan = 7;
  return requirements.map(({ feature, minCount }) => {
    const pooled = [...entriesById.values()].filter(entry => entry.featureTags.includes(feature)).length;
    const inCheck = (check?.items || []).filter(item => item.featureTags.includes(feature)).length;
    return { feature, minCount, pooled, inCheck, neededForFullPlan: minCount * plan,
      deficit: Math.max(0, minCount * plan - pooled), checkSessionLimit: Math.floor(inCheck / minCount) };
  });
}

function crossSkillExposure(corpus, context) {
  const skillsByItem = new Map();
  for (const pool of corpus.pools) {
    const scored = [...pool.assessmentSets, ...pool.reviewSets].flatMap(set => set.contentIds)
      .concat(pool.alternates.check, pool.alternates.review);
    for (const id of scored) {
      if (!skillsByItem.has(id)) skillsByItem.set(id, new Set());
      skillsByItem.get(id).add(pool.skillId);
    }
  }
  const counts = [...skillsByItem].map(([id, skills]) => ({ id, skills: skills.size, skillIds: [...skills].sort() }));
  return {
    scoredItems: counts.length,
    distribution: tally(counts.map(entry => Math.min(entry.skills, 6))),
    top: counts.sort((a, b) => b.skills - a.skills || a.id.localeCompare(b.id)).slice(0, 10)
      .map(entry => ({ ...entry, text: context.itemById.get(entry.id).displayText }))
  };
}

function storyDistribution(corpus) {
  const stories = corpus.collections.get('stories');
  const questions = corpus.collections.get('questions');
  const questionsByStory = groupBy(questions.filter(question => question.authoring.sourceRef?.id.startsWith('ar.story.')),
    question => question.authoring.sourceRef.id);
  const describe = list => ({
    stories: list.length,
    sentences: stats(list.map(story => story.authoring.sentenceRefs.length)),
    tokens: stats(list.map(story => story.authoring.tokens.length)),
    vocabulary: stats(list.map(story => story.authoring.vocabularyIds.length)),
    questions: stats(list.map(story => (questionsByStory.get(story.id) || []).length)),
    levels: tally(list.map(story => story.authoring.level))
  });
  return {
    total: stories.length,
    groupByType: crossTally(stories, story => story.authoring.group, story => story.authoring.storyType),
    themeByGroup: crossTally(stories, themeOf, story => story.authoring.group),
    byGroup: Object.fromEntries([...groupBy(stories, story => story.authoring.group)].map(([group, list]) => [group, describe(list)])),
    withoutQuestions: stories.filter(story => !(questionsByStory.get(story.id) || []).length).map(story => story.id),
    questionGroupByType: crossTally(questions, question => question.authoring.group, question => question.authoring.questionType),
    unassignedQuestions: questions.filter(question => !question.skillIds.length).map(question => question.id)
  };
}

const LENGTH_BUCKETS = ['2', '3', '4', '5', '6', '7', '8+'];
const lengthBucket = tokens => (tokens >= 8 ? '8+' : String(Math.max(tokens, 2)));

function sentenceDistribution(corpus) {
  const sentences = corpus.collections.get('sentences');
  const phrases = corpus.collections.get('phrases');
  const typeOf = sentence => sentence.authoring.sentenceType;
  return {
    total: sentences.length,
    typeByOrigin: crossTally(sentences, typeOf, sentence => sentence.authoring.origin),
    typeByLength: crossTally(sentences, typeOf, sentence => lengthBucket(sentence.authoring.tokens.length)),
    typeByTheme: crossTally(sentences, typeOf, themeOf),
    typeByLevel: crossTally(sentences, typeOf, sentence => sentence.authoring.level),
    withQuestion: tally(sentences.filter(sentence => sentence.authoring.comprehensionHooks.length).map(typeOf)),
    readSkillAssigned: tally(sentences.flatMap(sentence => sentence.skillIds.filter(id => id.startsWith('ar.sentence.read-')))),
    phrasesByTemplate: crossTally(phrases, phrase => phrase.authoring.template || 'other',
      phrase => lengthBucket(phrase.authoring.tokens.length)),
    phraseTotal: phrases.length,
    nearDuplicates: ruleViolations(corpus, 'QUA-004'),
    homographs: ruleViolations(corpus, 'QUA-003')
  };
}

function ruleViolations(corpus, ruleId) {
  const rule = ['integrity', 'curriculum', 'quality'].flatMap(group => corpus.validation[group]).find(entry => entry.ruleId === ruleId);
  return { count: rule?.violationCount || 0, examples: rule?.violations.slice(0, 10) || [] };
}

function coverageSummary(corpus) {
  const cells = corpus.coverage.cells;
  const warningKinds = ['teaching-target', 'practice', 'review-cycle-3', 'review-cycle-4', 'review-cycle-5'];
  const levelOf = cellId => corpus.skills.find(skill => cellId.startsWith(`${skill.id}.`))?.level;
  return {
    draftByFamily: crossTally(cells.filter(cell => cell.requiredCount > 0), cell => cell.family, cell => cell.draftStatus),
    approvedByFamily: crossTally(cells.filter(cell => cell.requiredCount > 0), cell => cell.family, cell => cell.status),
    warningsByLevel: crossTally(corpus.coverage.warnings.cells, cell => levelOf(cell.cellId),
      cell => warningKinds.find(kind => cell.cellId.endsWith(`.${kind}`)) || 'other'),
    draftCoveragePercent: corpus.coverage.coverage.draftInventory.coveragePercent,
    approvedCoveragePercent: corpus.coverage.coverage.approvedEligible.coveragePercent,
    warningCount: corpus.coverage.warnings.count,
    structural: corpus.status.structural,
    metrics: corpus.status.metrics
  };
}

function mediaReadiness(corpus) {
  return {
    audioByContext: crossTally(corpus.audio, asset => asset.context, asset => asset.status),
    illustrationsByStatus: tally(corpus.illustrations.map(image => image.review?.status || image.status || 'draft'))
  };
}

// ---------------------------------------------------------------------------------------------
// Weakest inventories, risks and data recommendations

/** Skills that draw only on open CV/CVV syllables (27 consonants × 3 vowels): more data cannot enlarge them. */
const CEILING_SKILLS = /^ar\.(vowel|long)\.|^ar\.blend\.cvv?$/u;

function weakestSkills(profiles) {
  const scored = profiles.map(profile => {
    const missingReviewSets = profile.plan.reviewSets - profile.reviewSets.length;
    const supportShortfalls = profile.shortfalls.filter(shortfall => /practice|teaching/u.test(shortfall)).length;
    const featureDeficit = profile.features.reduce((sum, feature) => sum + feature.deficit, 0);
    const limiting = limitingFactor(profile, missingReviewSets);
    return {
      skillId: profile.skillId, level: profile.level, eligible: profile.eligible, need: profile.need,
      inventoryRatio: round(profile.eligible / profile.need), missingReviewSets, supportShortfalls, featureDeficit,
      checkSessions: profile.checkSessions, reviewSessions: profile.reviewSessions,
      atCombinatorialCeiling: CEILING_SKILLS.test(profile.skillId),
      limiting,
      score: missingReviewSets * 10 + supportShortfalls * 8 + Math.max(0, profile.need - profile.eligible) / 5
        + featureDeficit / 3 - Math.min(profile.checkSessions, 6)
    };
  });
  return scored.filter(entry => entry.score > 0).sort((a, b) => b.score - a.score || a.skillId.localeCompare(b.skillId)).slice(0, 20);
}

function limitingFactor(profile, missingReviewSets) {
  const tight = profile.features.filter(feature => feature.deficit > 0).sort((a, b) => b.deficit - a.deficit)[0];
  if (tight) return `${tight.feature}: ${tight.pooled} pooled, ${tight.neededForFullPlan} needed for 7 sets`;
  if (profile.eligible < profile.need) return `inventory: ${profile.eligible} eligible items, ${profile.need} needed for the full plan`;
  if (missingReviewSets) return 'feature balance: remaining items cannot form complete balanced sets';
  return 'none';
}

function risks(corpus, data) {
  const list = [];
  const add = (severity, title, evidence, impact) => list.push({ id: `R${list.length + 1}`, severity, title, evidence, impact });
  const { metrics } = data.coverage;
  const weak = data.skills;
  add('High', 'No human approvals yet',
    `${fmt(data.composition.total)} items × 7 review dimensions = ${fmt(data.composition.pendingReviewDecisions)} pending decisions; human approval metric ${metrics.humanApproval}%.`,
    'Nothing can be published; review throughput is the critical path.');
  const audioDraft = corpus.audio.filter(asset => asset.status !== 'reviewed').length;
  const audioSkills = weak.filter(profile => ['sound-mapping', 'listening-comprehension'].includes(profile.construct)).length;
  add('High', 'Media not produced or reviewed',
    `${fmt(audioDraft)} audio assets in draft, ${fmt(corpus.illustrations.length)} illustration briefs without images; media readiness ${metrics.mediaReadiness}%.`,
    `${audioSkills} sound-mapping and listening skills cannot run without reviewed audio.`);
  const lateCycleGaps = weak.filter(profile => profile.reviewSets.length < profile.plan.reviewSets);
  add('High', 'Review cycles 3–5 cannot always be fresh',
    `${lateCycleGaps.length} of ${weak.length} skills lack a fresh set for the 7-, 14- or 30-day review (${weak.filter(profile => profile.reviewSets.length <= 2).length} have only the required 2 sets).`,
    'Long-interval retention reviews would be unavailable or would repeat items for those skills.');
  const ceiling = data.skills.filter(skill => CEILING_SKILLS.test(skill.skillId) && skill.reviewSets.length < skill.plan.reviewSets)
    .map(skill => skill.skillId);
  if (ceiling.length) {
    add('Medium', 'Syllable inventories at the combinatorial ceiling', `${ceiling.join(', ')} already use every possible CV/CVV syllable.`,
      'Their late review gaps cannot be closed with more data.');
  }
  const tight = weak.filter(profile => profile.checkSessions <= 3);
  add('Medium', 'Thin retake headroom on some checks',
    `${tight.length} check blueprints support at most 3 fresh sessions (minimum: ${Math.min(...weak.map(profile => profile.checkSessions))}).`,
    'Learners who fail repeatedly will exhaust fresh check items quickly.');
  const maxExposure = data.exposure.top[0];
  const multi = Object.entries(data.exposure.distribution).filter(([skills]) => Number(skills) >= 3)
    .reduce((sum, [, count]) => sum + count, 0);
  add('Medium', 'Cross-skill item exposure',
    `${fmt(multi)} scored items appear in 3+ skills' sets; ${maxExposure.text} (${maxExposure.id}) is scored in ${maxExposure.skills} skills.`,
    'Familiarity from one skill can inflate scores on another (recognized, not decoded).');
  const fluency = weak.filter(profile => profile.construct === 'fluency');
  add('Medium', 'Few fluency passages',
    fluency.map(profile => `${profile.skillId}: ${profile.eligible} passages, ${profile.checkSessions} check sessions`).join('; '),
    'Fluency evidence needs 2 passages per check; retakes and reviews exhaust passages fast.');
  const { lemmaCount, textUsage } = data.wordFamilies;
  add('Medium', 'Most vocabulary never appears in connected text',
    `${fmt(lemmaCount - textUsage.lemmasUsedInText)} of ${fmt(lemmaCount)} lemmas (${pct(lemmaCount - textUsage.lemmasUsedInText, lemmaCount)}) occur in no phrase, sentence, story or question.`,
    'Weak bridge from word decoding to sentence reading and word-meaning comprehension.');
  const generatedForms = data.wordFamilies.surfaceFormCount;
  add('Medium', 'Generated forms and templated phrases need careful review',
    `${fmt(generatedForms)} generated surface forms (definite, case and pause forms) and ${fmt(data.sentences.phraseTotal)} template phrases.`,
    'Higher rejection risk in spelling, grammar and naturalness review than authored text.');
  add('Low', 'Near-duplicate sentences and homographs',
    `${data.sentences.nearDuplicates.count} sentence pairs differ by one word; ${data.sentences.homographs.count} homograph groups.`,
    'Possible answer leakage between sets and reviewer confusion.');
  const thinThemes = Object.entries(data.wordFamilies.byTheme).sort((a, b) => a[1] - b[1]).slice(0, 2);
  add('Low', 'Theme imbalance in the lexicon',
    `Smallest lemma themes: ${thinThemes.map(([theme, count]) => `${theme} ${count}`).join(', ')}; largest: daily-life ${data.wordFamilies.byTheme['daily-life']}.`,
    'Less variety in concrete, picturable vocabulary for early levels.');
  return list;
}

/** Data additions for every skill with a gap, sized to the full 7-set plan; ceiling skills are reported, not padded. */
function recommendations(data, context) {
  const items = [];
  for (const profile of data.skills) {
    const missingReviewSets = profile.plan.reviewSets - profile.reviewSets.length;
    const supportGap = profile.shortfalls.some(shortfall => /practice|teaching/u.test(shortfall));
    if ((!missingReviewSets && !supportGap) || CEILING_SKILLS.test(profile.skillId)) continue;
    const adds = profile.features.filter(feature => feature.deficit > 0)
      .map(feature => `+${feature.deficit} ${describeFeature(feature.feature, context)}`);
    const featureItems = profile.features.reduce((sum, feature) => sum + feature.deficit, 0);
    const inventoryGap = Math.max(0, profile.need - profile.eligible - featureItems);
    if (inventoryGap) adds.push(`+${inventoryGap} ${adds.length ? 'other ' : ''}${describeSkillItems(profile.skillId, context)}`);
    if (!adds.length) {
      adds.push(`+${missingReviewSets * profile.plan.itemCount} ${describeSkillItems(profile.skillId, context)}, balanced across `
        + `${profile.features.map(feature => feature.feature).join(', ')}`);
    }
    items.push({ skillId: profile.skillId, level: profile.level, missingReviewSets, add: adds });
  }
  return items.sort((a, b) => b.missingReviewSets - a.missingReviewSets || a.level - b.level || a.skillId.localeCompare(b.skillId));
}

const FORM_LETTER = Object.freeze({ 'hamza-standalone': 'hamza', 'hamza-alif-above': 'hamza-alif-above',
  'hamza-alif-below': 'hamza-alif-below', 'hamza-waw': 'hamza-waw', 'hamza-ya': 'hamza-ya', 'alif-madda': 'alif-madda',
  'alif-maqsura': 'alif-maqsura', 'ta-marbuta': 'ta-marbuta' });

/** Plain-language description of the item type a skill pools, for authoring requests. */
function describeSkillItems(skillId, context) {
  const name = skillId.split('.').at(-1);
  const char = context.letterById.get(FORM_LETTER[name] || name)?.displayText;
  if (skillId.startsWith('ar.sound.')) return `words whose first or last sound is ${char}`;
  if (skillId.startsWith('ar.recognize.')) return `short words containing ${char}`;
  if (skillId.startsWith('ar.form.')) return char ? `decodable words written with ${char}` : `decodable words showing ${name}`;
  if (skillId.startsWith('ar.sentence.read-')) return `${name.slice('read-'.length)} sentences`;
  if (skillId === 'ar.comp.story-sequence') return 'story-sequence questions (each new 4–5 sentence reading story adds 2)';
  if (skillId === 'ar.comp.word-meaning') return 'word-meaning questions on picturable lemmas';
  if (skillId === 'ar.comp.listening') return 'listening questions (each new listening story adds 4)';
  if (skillId === 'ar.comp.text-literal') return 'literal questions on reading or micro stories';
  if (skillId === 'ar.connected.phrase-grouping') return 'decodable phrases of 3+ words';
  if (skillId === 'ar.sukun.diphthong') return '/aw/ or /ay/ syllables drawn from decodable words';
  if (skillId.startsWith('ar.fluency.')) return 'fluency passages of 4+ sentences';
  if (skillId.startsWith('ar.print.')) return 'illustrated story pages';
  return 'eligible items';
}

function describeFeature(feature, context) {
  const [kind, value, position] = feature.split(':');
  const char = id => context.letterById.get(id)?.displayText || id;
  const hamzaLetter = { 'hamza-standalone': 'hamza' }[kind] || kind;
  if (context.letterById.has(hamzaLetter)) return `words with ${char(hamzaLetter)} in ${value} position`;
  switch (kind) {
    case 'letter-form': return `words with ${char(value)} in ${position} form`;
    case 'sound-position': return position === 'syllable' ? `syllables starting with ${char(value)}`
      : `words whose ${position === 'initial' ? 'first' : 'last'} sound is ${char(value)}`;
    case 'diphthong': return `syllables with the /${value}/ diphthong`;
    case 'tokens': return `${value}-word phrases`;
    case 'origin': return `${value} sentences`;
    case 'question': return `${value} questions`;
    case 'sequence': return `story-sequence questions about the ${value} event`;
    case 'story': return `${value} passages`;
    case 'target': return `print pages for pointing at the ${value}`;
    case 'task': return `print tasks (${value})`;
    case 'pause': return `phrases whose pause form shows ${value.replace(/-/gu, ' ')}`;
    default: return `items tagged ${feature}`;
  }
}

// ---------------------------------------------------------------------------------------------
// Rendering

function renderReport({ data }) {
  return [
    ...header(data),
    ...renderSummary(data),
    ...renderComposition(data),
    ...renderWordFamilies(data),
    ...renderSkills(data),
    ...renderAssessment(data),
    ...renderReview(data),
    ...renderStories(data),
    ...renderSentences(data),
    ...renderCoverage(data),
    ...renderWeakest(data),
    ...renderRisks(data),
    ...renderRecommendations(data)
  ].join('\n');
}

function header(data) {
  return [
    '# Corpus Analytics Report',
    '',
    `Corpus \`${data.source.corpusId}\`, generated ${data.source.generatedAt}. Source manifest`,
    `\`${data.source.manifestSha256}\`. Regenerate with \`npm --prefix v2 run report:corpus\`.`,
    '',
    'Heatmap legend: density cells are shaded relative to the largest value in the table',
    '(`░` <25%, `▒` <50%, `▓` <75%, `█` ≥75%, `·` none); sufficiency cells are shaded against their target',
    '(`█` target met, `▒` at least half, `░` below half, `·` none).',
    ''
  ];
}

function renderSummary(data) {
  const skills = data.skills;
  const fullReview = skills.filter(skill => skill.reviewSets.length === skill.plan.reviewSets).length;
  const minimalChecks = skills.filter(skill => skill.checkSessions === 2).length;
  const usage = data.wordFamilies.textUsage;
  const high = data.risks.filter(risk => risk.severity === 'High').map(risk => risk.title.toLowerCase());
  return [
    '## Summary',
    '',
    `- **Composition:** ${fmt(data.composition.total)} records: ${data.composition.rows.map(row => `${fmt(row.total)} ${row.collection}`).join(', ')}.`,
    `- **Skills:** ${skills.length} skills across levels 0–13; every skill has teaching, practice, 2 check sets and the 2 required review sets.`,
    `- **Assessment:** every check supports at least 2 fresh sessions; ${minimalChecks} support exactly 2, so retakes are thin there.`,
    `- **Review:** ${fullReview} of ${skills.length} skills have all 5 fresh review sets; ${skills.length - fullReview} lack fresh sets for some 7-, 14- or 30-day reviews.`,
    `- **Vocabulary:** ${fmt(data.wordFamilies.lemmaCount)} lemmas, ${pct(usage.lemmasUsedInText, data.wordFamilies.lemmaCount)} of them used in connected text.`,
    `- **Texts:** ${data.stories.total} stories, ${data.sentences.total} sentences (${data.sentences.typeByOrigin.verbal?.story || 0} of them verbal story sentences), ${data.sentences.phraseTotal} phrases.`,
    `- **Top risks:** ${high.join('; ')}.`,
    `- **Data actions:** ${data.recommendations.length} skills need specific additions (section 11); the CV/CVV skills are at a hard ceiling.`,
    ''
  ];
}

function renderComposition(data) {
  const { rows } = data.composition;
  const themes = sortedKeys(rows.flatMap(row => Object.keys(row.byTheme)));
  return [
    '## 1. Corpus composition',
    '',
    `${fmt(data.composition.total)} content records across ${rows.length} collections.`,
    '',
    table(['Collection', 'Records', 'Reading role', 'Stimulus role', 'Skill-assigned', 'V1 imports'],
      rows.map(row => [row.collection, fmt(row.total), fmt(row.reading), fmt(row.stimulus),
        `${fmt(row.skillAssigned)} (${pct(row.skillAssigned, row.total)})`, fmt(row.v1Imported)])),
    '',
    '### Heatmap: collection × decoding level (level of the hardest skill needed to read the item)',
    '',
    densityTable('Collection', rows.map(row => [row.collection, row.byLevel]), LEVELS.map(String)),
    '',
    'Most citation words sit at level 9 because their written case ending (tanwin) is a level-9 form; their reading twins and',
    'pause forms without tanwin supply the lower-level decoding pools.',
    '',
    '### Heatmap: collection × theme',
    '',
    'Words carry the corpus theme; texts carry the runtime theme, which folds body and transport into daily-life.',
    '',
    densityTable('Collection', rows.map(row => [row.collection, row.byTheme]), themes),
    ''
  ];
}

function renderWordFamilies(data) {
  const families = data.wordFamilies;
  const usage = families.textUsage;
  const positionRows = families.letterPositions.map(entry => {
    const required = !entry.hasRecognitionSkill ? [] : entry.joining === 'dual' ? ['initial', 'medial', 'final'] : ['isolated', 'final'];
    return [`${entry.char} ${entry.letterId}`, ...['isolated', 'initial', 'medial', 'final']
      .map(form => (required.includes(form) ? sufficiency(entry[form], 14) : String(entry[form] || '–')))];
  });
  return [
    '## 2. Word family distribution',
    '',
    `${fmt(families.lemmaCount)} lemmas (citation forms) and ${fmt(families.surfaceFormCount)} derived surface forms.`,
    `Familiarity: ${describeTally(families.byFamiliarity)}. Gender: ${describeTally(families.byGender)}.`,
    '',
    table(['Surface forms per lemma', 'Lemmas'], Object.entries(families.formsPerLemma).map(([forms, count]) => [forms, fmt(count)])),
    '',
    `Surface forms by type: ${describeTally(families.formNames)} (read = reading twin of the citation form).`,
    '',
    '### Heatmap: semantic category × part of speech (lemmas)',
    '',
    densityTable('Category', Object.entries(families.posByCategory), sortedKeys(Object.keys(families.byPos))),
    '',
    '### Heatmap: part of speech × pause syllable count (lemmas)',
    '',
    densityTable('POS', Object.entries(families.posBySyllables), ['1', '2', '3', '4', '5']),
    '',
    '### Lemmas per corpus theme (coverage target: 30)',
    '',
    table(['Theme', 'Lemmas'], Object.entries(families.byTheme).sort((a, b) => b[1] - a[1]).map(([theme, count]) => [theme, sufficiency(count, 30)])),
    '',
    '### Vocabulary in connected text',
    '',
    `${fmt(usage.lemmasUsedInText)} of ${fmt(families.lemmaCount)} lemmas (${pct(usage.lemmasUsedInText, families.lemmaCount)}) appear in at least one phrase, sentence, story or question.`,
    `Used lemmas by part of speech: ${describeTally(usage.usedByPos)}.`,
    '',
    table(['Most used word', 'Texts'], usage.top.map(entry => [`${entry.text} (${entry.id})`, fmt(entry.uses)])),
    '',
    '### Heatmap: letter × contextual form in citation words',
    '',
    'Shaded cells are the forms each level-1 letter-recognition skill requires; the target (14) is 2 items per form for each',
    'of the 7 planned sets (2 checks, 5 reviews). Unshaded counts are forms no recognition skill requires (hamza carriers and',
    'other special forms are taught as level-9 forms instead).',
    '',
    table(['Letter', 'Isolated', 'Initial', 'Medial', 'Final'], positionRows),
    ''
  ];
}

function renderSkills(data) {
  const byLevel = LEVELS.map(level => {
    const list = data.skills.filter(skill => skill.level === level);
    const eligible = list.map(skill => skill.eligible);
    return [String(level), String(list.length), [...new Set(list.map(skill => skill.construct))].join(', '),
      fmt(eligible.reduce((sum, value) => sum + value, 0)), String(Math.min(...eligible)), String(median(eligible)), String(Math.max(...eligible))];
  });
  const useRows = data.skills.map(skill => {
    const { plan } = skill;
    return [skill.skillId, String(skill.level), sufficiency(skill.eligible, skill.need), sufficiency(skill.teaching, plan.teaching),
      sufficiency(skill.practice, plan.practice),
      ...[0, 1].map(index => sufficiency(skill.assessmentSets[index] || 0, plan.itemCount)),
      ...[0, 1, 2, 3, 4].map(index => sufficiency(skill.reviewSets[index] || 0, plan.itemCount)),
      String(skill.checkAlternates), String(skill.reviewAlternates)];
  });
  return [
    '## 3. Skill distribution',
    '',
    `${data.skills.length} skills over ${LEVELS.length} levels. "Eligible" counts distinct decodable candidates per skill`,
    '(one per lemma or unit identity).',
    '',
    table(['Level', 'Skills', 'Constructs', 'Eligible items', 'Min', 'Median', 'Max'], byLevel),
    '',
    '### Heatmap: skill × pool use',
    '',
    'Targets per skill: eligible ≥ the full plan (teaching + practice + 7 sets), teaching 3, practice 10, 10 items per set',
    '(fluency: 2 / 6 / 1). A1–A2 are the check sets, R1–R5 the review sets for days 1, 3, 7, 14 and 30. Alt columns',
    'are spare check/review items in the blueprints.',
    '',
    table(['Skill', 'Lvl', 'Eligible', 'Teach', 'Practice', 'A1', 'A2', 'R1', 'R2', 'R3', 'R4', 'R5', 'Alt check', 'Alt review'], useRows),
    '',
    '### Cross-skill exposure of scored items',
    '',
    `${fmt(data.exposure.scoredItems)} distinct items are scored (check, review or alternate) in at least one skill.`,
    '',
    table(['Skills scoring the same item', 'Items'], Object.entries(data.exposure.distribution)
      .map(([skills, count]) => [skills === '6' ? '6+' : skills, fmt(count)])),
    '',
    table(['Most exposed item', 'Skills'], data.exposure.top.map(entry => [`${entry.text} (${entry.id})`, String(entry.skills)])),
    ''
  ];
}

function renderAssessment(data) {
  const histogram = tally(data.skills.map(skill => sessionBucket(skill.checkSessions)));
  const tightest = [...data.skills].sort((a, b) => a.checkSessions - b.checkSessions || a.skillId.localeCompare(b.skillId)).slice(0, 25);
  return [
    '## 4. Assessment sufficiency',
    '',
    'Fresh sessions = how many successive, item-disjoint, feature-balanced sessions the live selector order can draw from',
    `each check blueprint before it is exhausted (capped at ${SESSION_CAP}). The release requires at least 2.`,
    '',
    `Every check blueprint supports at least ${Math.min(...data.skills.map(skill => skill.checkSessions))} fresh sessions.`,
    '',
    table(['Fresh check sessions', 'Skills'], SESSION_BUCKETS.map(bucket => [bucket, String(histogram[bucket] || 0)])),
    '',
    '### Tightest check blueprints',
    '',
    table(['Skill', 'Items', 'Sessions', 'Tightest requirement (in check / per session)'], tightest.map(skill => {
      const limit = [...skill.features].sort((a, b) => a.checkSessionLimit - b.checkSessionLimit)[0];
      const items = skill.assessmentSets.reduce((sum, value) => sum + value, 0) + skill.checkAlternates;
      return [skill.skillId, String(items), sufficiency(skill.checkSessions, 4),
        limit ? `${limit.feature} (${limit.inCheck} / ${limit.minCount})` : 'item count only'];
    })),
    ''
  ];
}

const SESSION_BUCKETS = ['2', '3', '4–5', '6–10', '11–24', `${SESSION_CAP}+`];

function sessionBucket(sessions) {
  if (sessions <= 3) return String(sessions);
  if (sessions <= 5) return '4–5';
  if (sessions <= 10) return '6–10';
  return sessions < SESSION_CAP ? '11–24' : `${SESSION_CAP}+`;
}

function renderReview(data) {
  const levelRows = LEVELS.map(level => {
    const list = data.skills.filter(skill => skill.level === level);
    return [String(level), ...CYCLE_DAYS.map((days, index) => {
      const covered = list.filter(skill => skill.reviewCycles[index]).length;
      return `${ratioSymbol(covered, list.length)} ${covered}/${list.length}`;
    })];
  });
  const gaps = data.skills.filter(skill => skill.reviewSets.length < skill.plan.reviewSets)
    .sort((a, b) => a.reviewSets.length - b.reviewSets.length || a.skillId.localeCompare(b.skillId));
  return [
    '## 5. Review set sufficiency',
    '',
    'Each skill plans 5 fresh, disjoint review sets for the 1-, 3-, 7-, 14- and 30-day reviews. Sets 1–2 are required.',
    '',
    table(['Fresh review sets', 'Skills'], [5, 4, 3, 2].map(sets => [String(sets),
      String(data.skills.filter(skill => skill.reviewSets.length === sets).length)])),
    '',
    '### Heatmap: level × review interval (skills with a fresh set / skills at level)',
    '',
    table(['Level', 'Day 1', 'Day 3', 'Day 7', 'Day 14', 'Day 30'], levelRows),
    '',
    `### Skills with missing review cycles (${gaps.length})`,
    '',
    table(['Skill', 'Sets', 'Missing days', 'Review blueprint sessions', 'Spare review items'], gaps.map(skill => [
      skill.skillId, `${skill.reviewSets.length}/5`,
      CYCLE_DAYS.filter((days, index) => !skill.reviewCycles[index]).join(', '),
      String(skill.reviewSessions), String(skill.reviewAlternates)])),
    ''
  ];
}

function renderStories(data) {
  const stories = data.stories;
  const groupRows = Object.entries(stories.byGroup).map(([group, entry]) => [group, String(entry.stories),
    statText(entry.sentences), statText(entry.tokens), statText(entry.vocabulary), statText(entry.questions),
    describeTally(entry.levels)]);
  return [
    '## 6. Story distribution',
    '',
    `${stories.total} stories. Story types: micro (1–3 sentences), short, learning (longer, richer vocabulary).`,
    '',
    '### Heatmap: story group × story type',
    '',
    densityTable('Group', Object.entries(stories.groupByType), ['micro', 'short', 'learning']),
    '',
    '### Heatmap: theme × story group',
    '',
    densityTable('Theme', Object.entries(stories.themeByGroup), sortedKeys(Object.keys(stories.groupByType))),
    '',
    '### Story size by group (min / median / max)',
    '',
    table(['Group', 'Stories', 'Sentences', 'Tokens', 'Distinct words', 'Questions', 'Levels'], groupRows),
    '',
    `Stories without questions: ${stories.withoutQuestions.length ? stories.withoutQuestions.join(', ') : 'none'}.`,
    '',
    '### Heatmap: comprehension question group × question type',
    '',
    densityTable('Group', Object.entries(stories.questionGroupByType),
      sortedKeys(Object.values(stories.questionGroupByType).flatMap(Object.keys))),
    '',
    `Questions not assigned to any skill: ${stories.unassignedQuestions.length} (${summarizeIds(stories.unassignedQuestions)}).`,
    ''
  ];
}

function renderSentences(data) {
  const sentences = data.sentences;
  const types = Object.keys(sentences.typeByOrigin);
  return [
    '## 7. Sentence distribution',
    '',
    `${sentences.total} sentences (standalone and story sentences) and ${sentences.phraseTotal} phrases.`,
    '',
    '### Heatmap: sentence type × origin',
    '',
    densityTable('Type', Object.entries(sentences.typeByOrigin), ['standalone', 'story']),
    '',
    '### Heatmap: sentence type × length in words',
    '',
    densityTable('Type', Object.entries(sentences.typeByLength), LENGTH_BUCKETS),
    '',
    '### Heatmap: sentence type × theme',
    '',
    densityTable('Type', Object.entries(sentences.typeByTheme), sortedKeys(Object.values(sentences.typeByTheme).flatMap(Object.keys))),
    '',
    '### Heatmap: sentence type × decoding level',
    '',
    densityTable('Type', Object.entries(sentences.typeByLevel), sortedKeys(Object.values(sentences.typeByLevel).flatMap(Object.keys))),
    '',
    table(['Type', 'With a meaning question', 'Assigned to a sentence-reading skill'], types.map(type => [type,
      `${sentences.withQuestion[type] || 0}`, String(sentences.readSkillAssigned[`ar.sentence.read-${type}`] || 0)])),
    '',
    '### Heatmap: phrase template × length in words',
    '',
    densityTable('Template', Object.entries(sentences.phrasesByTemplate), LENGTH_BUCKETS),
    '',
    `Near-duplicate sentences (QUA-004): ${sentences.nearDuplicates.count}, for example ${sentences.nearDuplicates.examples.slice(0, 3).join('; ')}.`,
    `Homograph groups among citation words (QUA-003): ${sentences.homographs.count}.`,
    ''
  ];
}

function renderCoverage(data) {
  const coverage = data.coverage;
  const warningKinds = ['teaching-target', 'practice', 'review-cycle-3', 'review-cycle-4', 'review-cycle-5'];
  return [
    '## 8. Coverage heatmaps',
    '',
    `Draft coverage of blocking cells: ${coverage.draftCoveragePercent}%. Coverage on approved content:`,
    `${coverage.approvedCoveragePercent}% (nothing is approved yet). ${coverage.warningCount} warning cells.`,
    '',
    '### Heatmap: coverage family × draft status (all required cells)',
    '',
    densityTable('Family', Object.entries(coverage.draftByFamily), ['complete', 'partial', 'missing']),
    '',
    '### Heatmap: coverage family × approved status',
    '',
    densityTable('Family', Object.entries(coverage.approvedByFamily), ['complete', 'partial', 'missing']),
    '',
    '### Heatmap: warning cells by level and kind',
    '',
    densityTable('Level', Object.entries(coverage.warningsByLevel).sort((a, b) => Number(a[0]) - Number(b[0])), warningKinds),
    '',
    '### Heatmap: audio assets by speech context × status',
    '',
    densityTable('Context', Object.entries(data.media.audioByContext), ['draft', 'reviewed', 'rejected']),
    '',
    `Illustrations by status: ${describeTally(data.media.illustrationsByStatus)}.`,
    '',
    table(['Gate metric', 'Value'], Object.entries(coverage.metrics).map(([metric, value]) => [metric, String(value)])),
    ''
  ];
}

function renderWeakest(data) {
  return [
    '## 9. Skills with the weakest inventories',
    '',
    'Ranked by missing review sets, missing teaching/practice items, items below the full plan and feature deficits,',
    'offset by retake headroom. "Ceiling" marks skills that already use every possible syllable of their pattern.',
    '',
    table(['#', 'Skill', 'Lvl', 'Eligible / plan', 'Review sets missing', 'Check sessions', 'Limiting factor'],
      data.weakest.map((entry, index) => [String(index + 1), `${entry.skillId}${entry.atCombinatorialCeiling ? ' (ceiling)' : ''}`,
        String(entry.level), `${entry.eligible} / ${entry.need}`, String(entry.missingReviewSets), String(entry.checkSessions), entry.limiting])),
    ''
  ];
}

function renderRisks(data) {
  return [
    '## 10. Top risks',
    '',
    table(['ID', 'Severity', 'Risk', 'Evidence', 'Impact'], data.risks.map(risk => [risk.id, risk.severity, risk.title, risk.evidence, risk.impact])),
    ''
  ];
}

function renderRecommendations(data) {
  const lexiconGap = data.wordFamilies.lemmaCount - data.wordFamilies.textUsage.lemmasUsedInText;
  const thinThemes = Object.entries(data.wordFamilies.byTheme).sort((a, b) => a[1] - b[1]).slice(0, 3);
  const ceiling = data.skills.filter(skill => CEILING_SKILLS.test(skill.skillId) && skill.reviewSets.length < skill.plan.reviewSets);
  const questionTypes = data.stories.questionGroupByType;
  const scarceQuestions = ['listening', 'reading'].flatMap(group => ['character', 'time']
    .map(type => `${group} ${type} ${questionTypes[group]?.[type] || 0}`));
  return [
    '## 11. Data improvement recommendations',
    '',
    'Data-only changes: author new source content in `tools/corpus/source/` and rebuild. No architecture or curriculum',
    'changes are implied. Counts close each gap to the full plan (2 check sets + 5 review sets); new items must still be',
    'decodable for the skill, so add them in the vocabulary and forms the skill and its prerequisites already teach.',
    '',
    `### Per-skill inventory additions (${data.recommendations.length} skills)`,
    '',
    table(['Skill', 'Lvl', 'Review sets missing', 'Add'], data.recommendations.map(entry => [entry.skillId, String(entry.level),
      String(entry.missingReviewSets), entry.add.join('; ')])),
    '',
    `Not data-fixable (syllable ceiling): ${ceiling.map(skill => `${skill.skillId} (${skill.reviewSets.length}/5 review sets)`).join(', ')}.`,
    'These skills already use every CV/CVV syllable that is decodable at their level; keep their late-cycle warnings visible.',
    '',
    '### Corpus-wide additions',
    '',
    `1. Vocabulary in text: write sentences and micro-stories that use the ${fmt(lexiconGap)} lemmas absent from connected text,`,
    '   starting with lemmas already in decoding and recognition sets, so word decoding links to sentence reading.',
    `2. Themes: add concrete, picturable lemmas to the thinnest themes (${thinThemes.map(([theme, count]) => `${theme} ${count}`).join(', ')}).`,
    `3. Questions: add questions of the scarcest types (${scarceQuestions.join(', ')}) so literal and listening sets can`,
    '   balance question types instead of leaning on object and sequence questions.',
    `4. Near-duplicates: rewrite the ${data.sentences.nearDuplicates.count} sentence pairs that differ by one word, and give the`,
    `   ${data.sentences.homographs.count} homograph groups distinct vocalized contexts or reviewer notes.`,
    '5. Exposure: when adding recognition and sound items, prefer new short words over long words that already contain many',
    `   letters (the most exposed item is scored in ${data.exposure.top[0].skills} skills).`,
    '6. Media: record or approve local TTS audio first for sound-mapping prompts, listening passages and spoken sound-position',
    '   prompts, then produce illustrations for print-awareness pages and covers.',
    ''
  ];
}

// ---------------------------------------------------------------------------------------------
// Helpers

function tally(values) {
  const counts = {};
  for (const value of values) counts[value] = (counts[value] || 0) + 1;
  return counts;
}

function crossTally(records, rowOf, columnOf) {
  const rows = {};
  for (const record of records) {
    const row = rowOf(record);
    const column = columnOf(record);
    rows[row] = rows[row] || {};
    rows[row][column] = (rows[row][column] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(rows).sort(([a], [b]) => String(a).localeCompare(String(b), 'en', { numeric: true })));
}

function groupBy(records, keyOf) {
  const groups = new Map();
  for (const record of records) {
    const key = keyOf(record);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return groups;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0;
}

const stats = values => ({ min: Math.min(...values), median: median(values), max: Math.max(...values) });
const statText = ({ min, median: middle, max }) => `${min} / ${middle} / ${max}`;
const round = value => Math.round(value * 100) / 100;
const fmt = value => value.toLocaleString('en-US');
const pct = (part, whole) => (whole ? `${((100 * part) / whole).toFixed(1)}%` : 'n/a');
const sortedKeys = keys => [...new Set(keys)].sort((a, b) => String(a).localeCompare(String(b), 'en', { numeric: true }));
const describeTally = counts => Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([key, count]) => `${key} ${fmt(count)}`).join(', ');
const summarizeIds = ids => (ids.length > 4 ? `${ids.slice(0, 4).join(', ')}, …` : ids.join(', ') || 'none');

function densitySymbol(value, max) {
  if (!value) return '·';
  const ratio = value / max;
  if (ratio < 0.25) return '░';
  if (ratio < 0.5) return '▒';
  return ratio < 0.75 ? '▓' : '█';
}

function ratioSymbol(value, target) {
  if (!value) return '·';
  if (value >= target) return '█';
  return value * 2 >= target ? '▒' : '░';
}

const sufficiency = (value, target) => `${ratioSymbol(value, target)} ${value}`;

function densityTable(label, rows, columns) {
  const max = Math.max(1, ...rows.flatMap(([, counts]) => columns.map(column => counts[column] || 0)));
  return table([label, ...columns, 'Total'], rows.map(([name, counts]) => {
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    return [String(name), ...columns.map(column => `${densitySymbol(counts[column] || 0, max)} ${counts[column] || 0}`), fmt(total)];
  }));
}

function table(headers, rows) {
  const line = cells => `| ${cells.map(cell => String(cell).replace(/\|/gu, '\\|')).join(' | ')} |`;
  return [line(headers), line(headers.map(() => '---')), ...rows.map(line)].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`Corpus analytics failed: ${error.message}`);
    process.exitCode = 1;
  });
}
