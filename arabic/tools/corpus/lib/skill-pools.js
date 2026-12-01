import { createHash } from 'node:crypto';
import { LETTER_BY_CHAR } from './arabic.js';
import { toPausal } from './phonology.js';
import { candidate, decodableFilter, distractorLetters, letterItemId, rotate } from './pools.js';
import { spokenSoundPrompt } from './texts.js';

const shuffleKey = (seed, value) => createHash('sha256').update(`${seed}|${value}`).digest('hex');
const shuffled = (values, seed) => [...values].sort((a, b) => shuffleKey(seed, a).localeCompare(shuffleKey(seed, b)));
const req = (feature, minCount) => ({ feature, minCount });

function contextualForm(graphemes, index) {
  const joining = char => LETTER_BY_CHAR.get(char)?.joining || 'none';
  const previous = graphemes[index - 1];
  const next = graphemes[index + 1];
  const current = joining(graphemes[index].base);
  const joinsPrevious = Boolean(previous) && joining(previous.base) === 'dual' && current !== 'none';
  const joinsNext = Boolean(next) && current === 'dual' && joining(next.base) !== 'none';
  if (joinsPrevious && joinsNext) return 'medial';
  if (joinsPrevious) return 'final';
  return joinsNext ? 'initial' : 'isolated';
}

const citationWords = inventory => inventory.ofKind('word').filter(item => item.formName === 'citation');
const formsOf = (inventory, lemmaId) => inventory.formsByLemma.get(lemmaId) || [];

function printCandidates(context, skillId) {
  const { inventory } = context;
  const prints = type => inventory.ofKind('print-example').filter(item => item.factory.printType === type);
  const observe = (item, promptId, tags) => candidate(item.id, promptId, { featureTags: tags });
  if (skillId === 'ar.print.text-vs-picture') {
    return prints('page').map((item, index) => (index % 2 === 0
      ? observe(item, 'ar.prompt.print.find-text', ['target:text'])
      : observe(item, 'ar.prompt.print.find-picture', ['target:picture'])));
  }
  if (skillId === 'ar.print.book-orientation') {
    return [
      ...prints('cover').map(item => observe(item, 'ar.prompt.print.find-title', ['task:title'])),
      ...prints('spread').map(item => observe(item, 'ar.prompt.print.first-page', ['task:first-page']))
    ];
  }
  return prints('line').map((item, index) => (index % 2 === 0
    ? observe(item, 'ar.prompt.print.line-start', ['task:line-start'])
    : observe(item, 'ar.prompt.print.next-word', ['task:next-word', 'pointer:token:1'])));
}

function recognitionCandidates(context, skillId) {
  const letter = LETTER_BY_CHAR.get(context.meta.get(skillId).letter);
  return citationWords(context.inventory).flatMap(item => {
    const { graphemes } = item.analysis;
    const positions = graphemes.flatMap((grapheme, index) => (grapheme.base === letter.char ? [index] : []));
    if (positions.length === 0 || positions.length > 2 || graphemes.length > 8) return [];
    const target = positions[0];
    const options = [letter.char, ...distractorLetters(letter.char, item.id)].map(letterItemId);
    return [candidate(item.id, 'ar.prompt.which-letter', {
      optionIds: shuffled(options, item.id), correctOptionIds: [letterItemId(letter.char)], stimulus: 'text',
      featureTags: [`letter-form:${letter.id}:${contextualForm(graphemes, target)}`, `target-grapheme:${target}`],
      identity: item.lemmaId })];
  });
}

export function recognitionRequirements(letterChar) {
  const { id, joining } = LETTER_BY_CHAR.get(letterChar);
  const forms = joining === 'dual' ? ['initial', 'medial', 'final'] : ['isolated', 'final'];
  return forms.map(form => req(`letter-form:${id}:${form}`, 2));
}

function soundCandidates(context, skillId) {
  const { inventory } = context;
  const letter = LETTER_BY_CHAR.get(context.meta.get(skillId).letter);
  const options = seed => [letter.char, ...distractorLetters(letter.char, seed)].map(letterItemId);
  const make = (item, promptId, position, identity) => candidate(item.id, promptId, {
    optionIds: shuffled(options(identity), identity), correctOptionIds: [letterItemId(letter.char)], stimulus: 'audio',
    featureTags: [`sound-position:${letter.id}:${position}`], identity });
  const syllables = inventory.ofKind('syllable').filter(item => item.origin === 'inventory'
    && item.analysis.graphemes[0].base === letter.char);
  const words = citationWords(inventory);
  const initial = words.filter(item => item.analysis.graphemes[0].base === letter.char && item.analysis.segments[0].ipa === letter.ipa);
  const final = words.filter(item => {
    const { graphemes } = item.analysis;
    const last = toPausal(item.analysis).segments.at(-1);
    return graphemes[0].base !== letter.char && graphemes.at(-1).base !== 'ة' && last.kind === 'C'
      && graphemes[last.g]?.base === letter.char;
  });
  return [
    ...syllables.map(item => make(item, item.id, 'syllable', item.id)),
    ...initial.map(item => make(item, spokenSoundPrompt(inventory, item, 'begins'), 'initial', item.lemmaId)),
    ...final.map(item => make(item, spokenSoundPrompt(inventory, item, 'ends'), 'final', item.lemmaId))
  ];
}

function cvId(context, consonant, quality, long = false) {
  const vowel = { a: '\u064E', i: '\u0650', u: '\u064F' }[quality];
  const carrier = long ? { a: 'ا', i: 'ي', u: 'و' }[quality] : '';
  return context.syllableByText.get(`${consonant}${vowel}${carrier}`.normalize('NFC'))?.id;
}

function vowelCandidates(context, skillId) {
  const { vowels } = context.meta.get(skillId);
  return context.inventory.ofKind('syllable').filter(item => item.origin === 'inventory' && item.syllable.pattern === 'CV'
    && vowels.includes(item.syllable.vowel)).map(item => {
    const consonant = item.analysis.graphemes[0].base;
    return candidate(item.id, item.id, {
      optionIds: shuffled(vowels.map(quality => cvId(context, consonant, quality)), item.id), correctOptionIds: [item.id],
      stimulus: 'audio', featureTags: [`vowel:${item.syllable.vowel}`] });
  });
}

function longVowelCandidates(context, skillId) {
  const { quality } = context.meta.get(skillId);
  return context.inventory.ofKind('syllable').filter(item => item.origin === 'inventory' && item.syllable.vowel === quality)
    .flatMap(item => {
      const consonant = item.analysis.graphemes[0].base;
      const pair = [cvId(context, consonant, quality), cvId(context, consonant, quality, true)];
      if (pair.some(id => !id)) return [];
      return [candidate(item.id, item.id, { optionIds: shuffled(pair, item.id), correctOptionIds: [item.id],
        stimulus: 'audio', featureTags: [item.syllable.long ? 'length:long' : 'length:short'] })];
    });
}

const readSyllable = (item, tags) => candidate(item.id, 'ar.prompt.read-syllable', { featureTags: tags });
const readWord = (item, tags) => candidate(item.id, 'ar.prompt.read-word', { featureTags: tags, identity: item.lemmaId });

function syllableDecodingCandidates(context, skillId) {
  const meta = context.meta.get(skillId);
  const decodable = decodableFilter(context, skillId);
  const syllables = context.inventory.ofKind('syllable').filter(decodable);
  const patternTag = item => `pattern:${item.syllable.pattern}`;
  if (skillId === 'ar.sukun.closed') {
    return syllables.filter(item => ['CVC', 'CVCC'].includes(item.syllable.pattern) && !item.features.has('diphthong'))
      .map(item => readSyllable(item, [patternTag(item)]));
  }
  if (skillId === 'ar.sukun.diphthong') {
    return syllables.filter(item => item.features.has('diphthong'))
      .map(item => readSyllable(item, [...item.features].filter(feature => feature.startsWith('diphthong:'))));
  }
  const pattern = meta.pattern.toUpperCase();
  return syllables.filter(item => meta.pattern === 'mixed' || item.syllable.pattern === pattern)
    .map(item => readSyllable(item, [patternTag(item)]));
}

const shaddaTags = item => [...item.features].filter(feature => feature === 'shadda:medial' || feature === 'shadda:final');

function preferredForms(context, lemmaId, order) {
  const forms = formsOf(context.inventory, lemmaId);
  return order.map(name => forms.find(form => form.formName === name)).filter(Boolean);
}

function firstMatchingForm(context, order, predicate) {
  return context.inventory.lexicon.flatMap(entry => {
    const form = preferredForms(context, entry.id, order).find(predicate);
    return form ? [form] : [];
  });
}

function shaddaCandidates(context, skillId) {
  const decodable = decodableFilter(context, skillId);
  if (skillId === 'ar.shadda.decode') {
    return firstMatchingForm(context, ['pause', 'read'], item => item.features.has('shadda') && decodable(item))
      .map(item => readWord(item, shaddaTags(item)));
  }
  const plain = firstMatchingForm(context, ['citation'], item => !item.features.has('shadda')
    && !item.features.has('sun-letter-assimilation'));
  return firstMatchingForm(context, ['citation'], item => item.features.has('shadda')).map(item => {
    const sameLength = plain.filter(other => other.syllables.length === item.syllables.length).map(other => other.id);
    return candidate(item.id, 'ar.prompt.find-shadda', {
      optionIds: shuffled([item.id, ...rotate(sameLength, item.id, 2)], item.id), correctOptionIds: [item.id],
      stimulus: 'text', featureTags: shaddaTags(item), identity: item.lemmaId });
  });
}

const WORD_PREDICATES = Object.freeze({
  open: item => item.syllables.every(syllable => ['CV', 'CVV'].includes(syllable.pattern)),
  'long-vowel': item => item.syllables.some(syllable => syllable.long),
  closed: item => item.syllables.some(syllable => syllable.pattern.length > 3 || syllable.pattern === 'CVC')
    && !item.syllables.some(syllable => syllable.long) && !item.features.has('shadda'),
  shadda: item => item.features.has('shadda'),
  mixed: item => item.syllables.length >= 3 && new Set(item.syllables.map(syllable => syllable.pattern)).size >= 2
});

function wordDecodingCandidates(context, skillId) {
  const { wordType } = context.meta.get(skillId);
  const decodable = decodableFilter(context, skillId);
  return firstMatchingForm(context, ['pause', 'read'], item => item.entry.origin !== 'v1' && item.syllables.length >= 2
    && decodable(item) && WORD_PREDICATES[wordType](item))
    .map(item => readWord(item, [`syllables:${Math.min(item.syllables.length, 4)}`]));
}

/** Familiar words are read aloud at sight and adult-observed: recognition may not use an audio or picture stimulus. */
function familiarCandidates(context) {
  return citationWords(context.inventory).filter(item => item.entry.origin === 'v1')
    .map(item => candidate(item.id, 'ar.prompt.read-word', { featureTags: [`stage:${item.entry.v1Stage}`], identity: item.lemmaId }));
}

const FORM_ORDER = Object.freeze({
  'tanwin-kasr': ['gen', 'read', 'pause', 'acc', 'def'], 'tanwin-fath': ['acc', 'read', 'pause', 'gen', 'def'],
  'lam-qamariyya': ['def', 'read', 'pause', 'gen', 'acc'], 'lam-shamsiyya': ['def', 'read', 'pause', 'gen', 'acc']
});
const DEFAULT_FORM_ORDER = ['read', 'pause', 'def', 'acc', 'gen'];

function advancedTags(item, name) {
  if (name === 'tanwin-fath') return [item.features.has('tanwin-fath-support-alif') ? 'tanwin-fath:alif' : 'tanwin-fath:no-alif'];
  if (name === 'hamzat-wasl') return [item.features.has('hamzat-wasl') ? 'wasl' : 'qat'];
  return [...item.features].filter(feature => /^(hamza-|alif-madda:)/u.test(feature) && feature.includes(':'));
}

function advancedCandidates(context, skillId) {
  const { feature } = context.meta.get(skillId);
  const name = skillId.slice('ar.form.'.length);
  const decodable = decodableFilter(context, skillId);
  const hasTarget = item => (name === 'hamzat-wasl'
    ? (item.features.has('hamzat-wasl') && !item.features.has('article')) || item.features.has('hamzat-qat')
    : item.features.has(feature));
  return firstMatchingForm(context, FORM_ORDER[name] || DEFAULT_FORM_ORDER, item => hasTarget(item) && decodable(item))
    .map(item => readWord(item, advancedTags(item, name)));
}

export const ADVANCED_REQUIREMENTS = Object.freeze({
  'tanwin-fath': [req('tanwin-fath:alif', 3)], 'hamzat-wasl': [req('wasl', 3), req('qat', 3)],
  'hamza-alif-above': [req('hamza-alif-above:initial', 3), req('hamza-alif-above:medial', 2)],
  'hamza-standalone': [req('hamza-standalone:final', 3)], 'hamza-ya': [req('hamza-ya:medial', 3)],
  'hamza-waw': [req('hamza-waw:medial', 3)]
});

const CONNECTED_TAGS = Object.freeze({
  'pause-vs-connected': item => [...item.features].filter(feature => feature.startsWith('pause:')),
  'endings-in-context': item => [...item.features].filter(feature => feature.startsWith('connected-ending:')),
  'wasl-across-words': item => [item.features.has('long-vowel-shortened-before-wasl') ? 'wasl-after:long' : 'wasl-after:short'],
  'phrase-grouping': item => [`tokens:${Math.min(item.textAnalysis.tokens.length, 4)}`]
});

function connectedCandidates(context, skillId) {
  const { feature } = context.meta.get(skillId);
  const name = skillId.slice('ar.connected.'.length);
  const decodable = decodableFilter(context, skillId);
  return context.inventory.ofKind('phrase').filter(item => !item.features.has('use:title') && item.features.has(feature)
    && decodable(item)).map(item => candidate(item.id, 'ar.prompt.read-phrase', { featureTags: CONNECTED_TAGS[name](item) }));
}

function sentenceCandidates(context, skillId) {
  const { feature } = context.meta.get(skillId);
  const decodable = decodableFilter(context, skillId);
  return context.inventory.ofKind('sentence').filter(item => item.features.has(feature) && !item.features.has('use:instruction')
    && decodable(item)).map(item => candidate(item.id, 'ar.prompt.read-sentence', {
    featureTags: [item.factory.origin === 'story' ? 'origin:story' : 'origin:standalone'] }));
}

const COMPREHENSION_FILTERS = Object.freeze({
  'word-meaning': item => item.factory.questionType === 'word-meaning',
  'sentence-meaning': item => item.factory.questionType === 'sentence-meaning',
  'text-literal': item => ['reading', 'micro'].includes(item.factory.group) && item.question.type === 'literal',
  'story-sequence': item => item.factory.group === 'reading' && item.question.type === 'sequence',
  listening: item => item.factory.group === 'listening'
});

function questionRequired(context, item) {
  const ids = [item.question.source.id, ...item.question.correctAnswerIds, ...item.question.distractorIds];
  const required = new Set(item.required);
  for (const id of ids) for (const skill of context.inventory.get(id).required) required.add(skill);
  return required;
}

function comprehensionCandidates(context, skillId) {
  const { questionFamily } = context.meta.get(skillId);
  const listening = questionFamily === 'listening';
  const closure = context.closure(skillId);
  return context.inventory.ofKind('question').filter(COMPREHENSION_FILTERS[questionFamily])
    .filter(item => listening || [...questionRequired(context, item)].every(skill => skill === skillId || closure.has(skill)))
    .map(item => {
      const { question } = item;
      const tag = question.type === 'sequence' ? `sequence:${item.id.split('.').at(-1)}` : `question:${item.factory.questionType}`;
      return candidate(item.id, listening ? question.source.id : 'ar.prompt.answer-reading', {
        optionIds: shuffled([...question.correctAnswerIds, ...question.distractorIds], item.id),
        correctOptionIds: question.correctAnswerIds, stimulus: listening ? 'audio' : 'text', featureTags: [tag], identity: item.id });
    });
}

export const COMPREHENSION_REQUIREMENTS = Object.freeze({
  'text-literal': [req('question:character', 2), req('question:location', 2), req('question:object', 2)],
  'story-sequence': [req('sequence:first', 3), req('sequence:last', 3)]
});

function fluencyCandidates(context, skillId) {
  const { passageGroup } = context.meta.get(skillId);
  return context.inventory.ofKind('story').filter(item => item.factory.group === passageGroup
    && item.factory.sentenceRefs.length >= 4).map(item => candidate(item.id, 'ar.prompt.read-passage', {
    featureTags: [`story:${item.factory.storyType}`] }));
}

export const GENERATORS = Object.freeze({
  print: printCandidates, 'letter-recognition': recognitionCandidates, 'sound-mapping': soundCandidates,
  'short-vowel': vowelCandidates, 'long-vowel': longVowelCandidates, sukun: syllableDecodingCandidates,
  diphthong: syllableDecodingCandidates, blend: syllableDecodingCandidates, shadda: shaddaCandidates,
  'familiar-words': familiarCandidates, 'word-decoding': wordDecodingCandidates, 'advanced-form': advancedCandidates,
  connected: connectedCandidates, sentence: sentenceCandidates, comprehension: comprehensionCandidates, fluency: fluencyCandidates
});

/** Minimum feature counts each 10-item set must satisfy for a skill. */
export function requirementsFor(skillId, meta) {
  switch (meta.family) {
    case 'print':
      return {
        'ar.print.text-vs-picture': [req('target:text', 3), req('target:picture', 3)],
        'ar.print.book-orientation': [req('task:title', 3), req('task:first-page', 3)],
        'ar.print.line-direction': [req('task:line-start', 3), req('task:next-word', 3)]
      }[skillId];
    case 'letter-recognition': return recognitionRequirements(meta.letter);
    case 'sound-mapping': return [req(`sound-position:${LETTER_BY_CHAR.get(meta.letter).id}:initial`, 3)];
    case 'short-vowel': return meta.vowels.map(vowel => req(`vowel:${vowel}`, meta.vowels.length === 3 ? 3 : 4));
    case 'long-vowel': return [req('length:short', 4), req('length:long', 4)];
    case 'sukun': return [req('pattern:CVC', 5)];
    case 'diphthong': return [req('diphthong:ay', 3), req('diphthong:aw', 3)];
    case 'shadda': return [req('shadda:medial', 3), req('shadda:final', 2)];
    case 'blend':
      return meta.pattern === 'mixed'
        ? ['CV', 'CVV', 'CVC', 'CVVC'].map(pattern => req(`pattern:${pattern}`, 2)).concat(req('pattern:CVCC', 1)) : [];
    case 'advanced-form': return ADVANCED_REQUIREMENTS[skillId.slice('ar.form.'.length)] || [];
    case 'connected':
      return {
        'ar.connected.pause-vs-connected': [req('pause:ta-marbuta-h', 2), req('pause:tanwin-fath-long-a', 2)],
        'ar.connected.endings-in-context': [req('connected-ending:tanwin', 3), req('connected-ending:vowel', 2)],
        'ar.connected.wasl-across-words': [req('wasl-after:long', 2), req('wasl-after:short', 2)]
      }[skillId] || [];
    case 'comprehension': return COMPREHENSION_REQUIREMENTS[meta.questionFamily] || [];
    default: return [];
  }
}
