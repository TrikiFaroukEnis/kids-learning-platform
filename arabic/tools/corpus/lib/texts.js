import { MARK } from './arabic.js';
import { accusativeForm, definiteForm, genitiveForm } from './forms.js';
import { graphemesOf } from './text.js';
import { textItem } from './inventory.js';
import * as phraseSource from '../source/phrases.js';

const pad = (number, width) => String(number).padStart(width, '0');
const CONCRETE = new Set(['animal', 'food', 'home', 'school', 'toy', 'clothing', 'transport', 'nature']);
const EXTENDED_MARKERS = new Set(['ar.word.then', 'ar.word.because', 'ar.word.because-he', 'ar.word.because-she',
  'ar.word.when-conj']);

export class CorpusError extends Error {}

function lemma(inventory, slug) {
  const entry = inventory.lexiconBySlug.get(slug);
  if (!entry) throw new CorpusError(`Unknown lexicon slug: ${slug}`);
  return entry;
}

const constructState = text => text.replace(MARK.DAMMATAN, MARK.DAMMA).normalize('NFC');

function ensure(value, message) {
  if (!value) throw new CorpusError(message);
  return value;
}

function agreeingAdjective(inventory, noun, adjectiveSlug) {
  const slug = noun.gender === 'feminine' ? phraseSource.ADJECTIVE_FEMININE[adjectiveSlug] : adjectiveSlug;
  return lemma(inventory, ensure(slug, `No feminine form for ${adjectiveSlug}`));
}

function phrase(inventory, template, slugs, text, theme) {
  return textItem(inventory, {
    id: `ar.phrase.${template}.${slugs.join('.')}`, kind: 'phrase', text, theme: theme || 'daily-life',
    extraFeatures: [`template:${template}`], emitOnlyIfUsed: true,
    factory: { template, slotLemmaIds: slugs.map(slug => lemma(inventory, slug).id), generation: 'controlled-template' }
  });
}

const runtimeTheme = entry => ({ body: 'daily-life', transport: 'daily-life' }[entry.corpusTheme] || entry.corpusTheme);

function demonstrativeNouns(inventory, gender) {
  return inventory.lexicon.filter(entry => entry.pos === 'n' && entry.number === 'singular' && entry.gender === gender
    && CONCRETE.has(entry.category) && /[\u064C]$/u.test(entry.text)).slice(0, 45);
}

export function addPhrases(inventory) {
  const s = phraseSource;
  for (const slug of s.PLACE_NOUNS) {
    const noun = lemma(inventory, slug);
    phrase(inventory, 'in', [slug], `فِي ${ensure(genitiveForm(noun.text), slug)}`, runtimeTheme(noun));
  }
  for (const [gender, demonstrative, template] of [['masculine', 'هٰذَا', 'this'], ['feminine', 'هٰذِهِ', 'this-f']]) {
    for (const noun of demonstrativeNouns(inventory, gender)) phrase(inventory, template, [noun.slug], `${demonstrative} ${noun.text}`, runtimeTheme(noun));
  }
  for (const slug of s.I_AM_ADJECTIVES) phrase(inventory, 'i-am', [slug], `أَنَا ${lemma(inventory, slug).text}`, 'family');
  for (const [verb, object] of [...s.WE_VERB_OBJECT, ...s.VERB_OBJECT]) {
    const noun = lemma(inventory, object);
    phrase(inventory, 'verb-object', [verb, object], `${lemma(inventory, verb).text} ${ensure(accusativeForm(noun.text), object)}`, runtimeTheme(noun));
  }
  for (const [nounSlug, adjective] of s.NOUN_ADJECTIVE) {
    const noun = lemma(inventory, nounSlug);
    phrase(inventory, 'noun-adj', [nounSlug, adjective], `${noun.text} ${agreeingAdjective(inventory, noun, adjective).text}`, runtimeTheme(noun));
  }
  for (const [preposition, places] of Object.entries(s.PREPOSITION_PLACES)) {
    for (const slug of places) {
      const noun = lemma(inventory, slug);
      phrase(inventory, `${preposition}-the`, [slug], `${s.PREPOSITION_TEXT[preposition]} ${ensure(definiteForm(noun.text, 'i'), slug)}`, runtimeTheme(noun));
    }
  }
  for (const [first, second] of s.IDAFA) {
    const head = lemma(inventory, first);
    const dependent = lemma(inventory, second);
    phrase(inventory, 'idafa', [first, second], `${constructState(head.text)} ${ensure(definiteForm(dependent.text, 'i'), second)}`, runtimeTheme(head));
  }
  for (const [nounSlug, adjective] of s.DEFINITE_NOUN_ADJECTIVE) {
    const noun = lemma(inventory, nounSlug);
    const adj = agreeingAdjective(inventory, noun, adjective);
    phrase(inventory, 'the-noun-adj', [nounSlug, adjective], `${definiteForm(noun.text, 'u')} ${definiteForm(adj.text, 'u')}`, runtimeTheme(noun));
  }
  for (const [preposition, nounSlug, adjective] of s.PREPOSITION_NOUN_ADJECTIVE) {
    const noun = lemma(inventory, nounSlug);
    const adj = agreeingAdjective(inventory, noun, adjective);
    phrase(inventory, `${preposition}-the-adj`, [nounSlug, adjective],
      `${s.PREPOSITION_TEXT[preposition]} ${definiteForm(noun.text, 'i')} ${definiteForm(adj.text, 'i')}`, runtimeTheme(noun));
  }
  for (const [nounSlug, adjective] of s.DEMONSTRATIVE_NOUN_ADJECTIVE) {
    const noun = lemma(inventory, nounSlug);
    const demonstrative = noun.gender === 'feminine' ? 'هٰذِهِ' : 'هٰذَا';
    phrase(inventory, 'this-noun-adj', [nounSlug, adjective],
      `${demonstrative} ${noun.text} ${agreeingAdjective(inventory, noun, adjective).text}`, runtimeTheme(noun));
  }
}

function sentenceType(item, inventory) {
  const { tokens } = item.textAnalysis;
  const lemmas = tokens.map(token => token.entry?.id);
  const chunks = (item.text.match(/[،:]/gu) || []).length;
  if (tokens.length >= 6 || chunks > 0 || lemmas.some(id => EXTENDED_MARKERS.has(id))) return 'extended';
  return inventory.lexiconById.get(lemmas[0])?.pos === 'v' ? 'verbal' : 'nominal';
}

function sentenceItem(inventory, id, text, theme, factory) {
  const item = textItem(inventory, { id, kind: 'sentence', text, theme, factory });
  const type = sentenceType(item, inventory);
  item.features.add(`sentence:${type}`);
  item.factory.sentenceType = type;
  return item;
}

function tokenLemmas(item) {
  return new Set(item.textAnalysis.tokens.map(token => token.entry?.id).filter(Boolean));
}

function questionItem(inventory, spec) {
  const item = textItem(inventory, {
    id: spec.id, kind: 'question', text: spec.stem, theme: spec.theme,
    role: spec.construct === 'listening-comprehension' ? 'stimulus' : 'reading',
    extraFeatures: [`question:${spec.questionType}`, `construct:${spec.construct}`],
    factory: { questionType: spec.questionType, construct: spec.construct, group: spec.group, sourceSentenceId: spec.sourceSentenceId }
  });
  item.question = {
    type: spec.runtimeType, source: { id: spec.source.id, version: 1 }, sourceStart: spec.span[0], sourceEnd: spec.span[1],
    correctAnswerIds: spec.answers, acceptableText: [], distractorIds: spec.distractors
  };
  return item;
}

function groundedQuestion(inventory, { id, stem, answer, distractors, source, span, scopeLemmas, allLemmas, ...rest }) {
  try {
    const answerId = lemma(inventory, answer).id;
    const distractorIds = distractors.map(slug => lemma(inventory, slug).id);
    if (!scopeLemmas.has(answerId)) throw new CorpusError(`${id}: answer ${answer} is not stated in its source span`);
    const leaked = distractorIds.filter(distractor => allLemmas.has(distractor));
    if (leaked.length) throw new CorpusError(`${id}: distractor also appears in the source: ${leaked.join(', ')}`);
    return questionItem(inventory, { id, stem, answers: [answerId], distractors: distractorIds, source, span, ...rest });
  } catch (error) {
    if (!(error instanceof CorpusError)) throw error;
    inventory.errors.push(error.message);
    return null;
  }
}

export function addSentences(inventory, sentenceSource) {
  const questions = [];
  for (const [set, entries] of Object.entries(sentenceSource)) {
    entries.forEach(([text, question], index) => {
      const id = `ar.sentence.${set}.${pad(index + 1, 3)}`;
      const sentence = sentenceItem(inventory, id, text, 'daily-life', { origin: 'standalone', set });
      if (!question) return;
      const [stem, answer, distractors] = question;
      const lemmas = tokenLemmas(sentence);
      const answerEntry = inventory.lexiconBySlug.get(answer);
      const token = sentence.textAnalysis.tokens.find(entry => answerEntry && entry.entry?.id === answerEntry.id);
      questions.push(groundedQuestion(inventory, {
        id: `ar.question.sentence.${set}.${pad(index + 1, 3)}`, stem, answer, distractors, source: sentence,
        span: token ? [token.start, token.end] : [0, 0], scopeLemmas: lemmas, allLemmas: lemmas, theme: 'daily-life',
        questionType: 'sentence-meaning', runtimeType: 'sentence-meaning', construct: 'reading-comprehension', group: 'sentence',
        sourceSentenceId: id
      }));
    });
  }
  return questions;
}

function sentenceSpans(sentences) {
  let offset = 0;
  return sentences.map(text => {
    const length = graphemesOf(text).length;
    const span = [offset, offset + length];
    offset += length + 1;
    return span;
  });
}

const SEQUENCE_STEMS = Object.freeze({ first: 'مَاذَا حَدَثَ أَوَّلًا؟', last: 'مَاذَا حَدَثَ أَخِيرًا؟' });

function sequenceQuestions(inventory, story, sentenceItems, spans, construct) {
  if (sentenceItems.length < 3) return [];
  return ['first', 'last'].map(position => {
    const answerIndex = position === 'first' ? 0 : sentenceItems.length - 1;
    const others = sentenceItems.map((item, index) => index).filter(index => index !== answerIndex);
    const distractors = (position === 'first' ? others.slice(-2) : others.slice(0, 2)).map(index => sentenceItems[index].id);
    return questionItem(inventory, {
      id: `ar.question.story.${story.slug}.${position}`, stem: SEQUENCE_STEMS[position], theme: story.theme,
      answers: [sentenceItems[answerIndex].id], distractors, source: inventory.get(`ar.story.${story.slug}`),
      span: spans[answerIndex], questionType: 'sequence', runtimeType: 'sequence', construct, group: story.group,
      sourceSentenceId: sentenceItems[answerIndex].id
    });
  });
}

export function addStories(inventory, storySource) {
  const questions = [];
  for (const story of storySource) {
    const sentenceItems = story.sentences.map((text, index) => sentenceItem(inventory,
      `ar.sentence.story.${story.slug}.${pad(index + 1, 2)}`, text, story.theme, { origin: 'story', storyId: `ar.story.${story.slug}` }));
    const text = story.sentences.join(' ');
    const spans = sentenceSpans(story.sentences);
    const title = textItem(inventory, { id: `ar.story-title.${story.slug}`, kind: 'phrase', text: story.title, theme: story.theme,
      extraFeatures: ['use:title'], emitOnlyIfUsed: true });
    const item = textItem(inventory, {
      id: `ar.story.${story.slug}`, kind: 'story', text, theme: story.theme,
      extraFeatures: [`story:${story.type}`, `group:${story.group}`, `sentences:${Math.min(story.sentences.length, 6)}`],
      factory: { title: story.title, titleLemmaIds: [...tokenLemmas(title)], storyType: story.type, group: story.group,
        sentenceRefs: sentenceItems.map(sentence => ({ id: sentence.id, version: 1 })), sentenceSpans: spans }
    });
    const allLemmas = tokenLemmas(item);
    const construct = story.group === 'listening' ? 'listening-comprehension' : 'reading-comprehension';
    story.questions.forEach(([questionType, stem, answer, distractors, sentenceIndex], index) => {
      questions.push(groundedQuestion(inventory, {
        id: `ar.question.story.${story.slug}.${pad(index + 1, 2)}`, stem, answer, distractors, source: item,
        span: spans[sentenceIndex], scopeLemmas: tokenLemmas(sentenceItems[sentenceIndex]), allLemmas, theme: story.theme,
        questionType, runtimeType: 'literal', construct, group: story.group, sourceSentenceId: sentenceItems[sentenceIndex].id
      }));
    });
    if (['reading', 'listening'].includes(story.group)) {
      questions.push(...sequenceQuestions(inventory, story, sentenceItems, spans, construct));
    }
  }
  return questions;
}

const WORD_MEANING_STEMS = Object.freeze({
  animal: ['أَيُّ كَلِمَةٍ اسْمُ حَيَوَانٍ؟', 12], food: ['أَيُّ كَلِمَةٍ اسْمُ طَعَامٍ؟', 10],
  body: ['أَيُّ كَلِمَةٍ اسْمُ جُزْءٍ مِنَ الْجِسْمِ؟', 8], clothing: ['أَيُّ كَلِمَةٍ اسْمُ شَيْءٍ نَلْبَسُهُ؟', 6],
  transport: ['أَيُّ كَلِمَةٍ اسْمُ وَسِيلَةِ نَقْلٍ؟', 6], color: ['أَيُّ كَلِمَةٍ اسْمُ لَوْنٍ؟', 6],
  number: ['أَيُّ كَلِمَةٍ اسْمُ عَدَدٍ؟', 5]
});

function meaningPool(inventory, category) {
  return inventory.lexicon.filter(entry => entry.category === category && !entry.flags.includes('amb')
    && entry.number === 'singular' && ['n', 'adj', 'num'].includes(entry.pos) && !entry.slug.includes('-f')
    && !entry.slug.startsWith('my-') && !/(his|her|our)-/u.test(entry.slug));
}

export function addWordMeaningQuestions(inventory) {
  const categories = Object.keys(WORD_MEANING_STEMS);
  const questions = [];
  for (const [categoryIndex, category] of categories.entries()) {
    const [stem, count] = WORD_MEANING_STEMS[category];
    const answers = meaningPool(inventory, category).slice(0, count);
    const others = categories.filter(other => other !== category);
    answers.forEach((answer, index) => {
      const distractors = others.slice(0, 3).map((other, offset) => {
        const pool = meaningPool(inventory, others[(index + offset + categoryIndex) % others.length]);
        return pool[(index * 7 + offset * 3) % pool.length].id;
      });
      const source = inventory.get(answer.id);
      questions.push(questionItem(inventory, {
        id: `ar.question.word-meaning.${category}.${answer.slug}`, stem, theme: source.theme, answers: [answer.id],
        distractors: [...new Set(distractors)], source, span: [0, graphemesOf(answer.text).length],
        questionType: 'word-meaning', runtimeType: 'word-meaning', construct: 'reading-comprehension', group: 'word'
      }));
    });
  }
  return questions;
}

export const PROMPTS = Object.freeze([
  ['ar.prompt.which-letter', 'أَيُّ حَرْفٍ هٰذَا؟', 'sentence'],
  ['ar.prompt.listen-choose', 'اِسْتَمِعْ، ثُمَّ اخْتَرْ مَا تَسْمَعُ.', 'sentence'],
  ['ar.prompt.find-shadda', 'أَيُّ كَلِمَةٍ فِيهَا شَدَّةٌ؟', 'sentence'],
  ['ar.prompt.read-syllable', 'اِقْرَأِ الْمَقْطَعَ.', 'sentence'],
  ['ar.prompt.read-word', 'اِقْرَأِ الْكَلِمَةَ.', 'sentence'],
  ['ar.prompt.read-phrase', 'اِقْرَأِ الْعِبَارَةَ.', 'sentence'],
  ['ar.prompt.read-sentence', 'اِقْرَأِ الْجُمْلَةَ.', 'phrase'],
  ['ar.prompt.read-passage', 'اِقْرَأِ الْقِصَّةَ بِصَوْتٍ وَاضِحٍ.', 'sentence'],
  ['ar.prompt.answer-reading', 'اِقْرَأْ، ثُمَّ أَجِبْ.', 'sentence'],
  ['ar.prompt.print.find-text', 'أَيْنَ الْكَلِمَاتُ؟', 'sentence'],
  ['ar.prompt.print.find-picture', 'أَيْنَ الصُّورَةُ؟', 'sentence'],
  ['ar.prompt.print.find-title', 'أَيْنَ عُنْوَانُ الْكِتَابِ؟', 'sentence'],
  ['ar.prompt.print.first-page', 'أَيَّ صَفْحَةٍ نَقْرَأُ أَوَّلًا؟', 'sentence'],
  ['ar.prompt.print.line-start', 'أَيْنَ تَبْدَأُ الْقِرَاءَةُ فِي هٰذَا السَّطْرِ؟', 'sentence'],
  ['ar.prompt.print.next-word', 'أَيُّ كَلِمَةٍ نَقْرَأُ بَعْدَ هٰذِهِ الْكَلِمَةِ؟', 'sentence']
]);

/** Spoken instructions; the kind differs from the practice kind of the skills that use each prompt. */
export function addPrompts(inventory) {
  for (const [id, text, kind] of PROMPTS) {
    textItem(inventory, { id, kind, text, theme: 'school', role: 'stimulus', extraFeatures: ['use:instruction'],
      factory: { use: 'instruction', deliveredAs: 'adult-or-reviewed-tts-audio', decodabilityRequired: false } });
  }
}

const SOUND_POSITION_QUESTIONS = Object.freeze({
  begins: 'بِأَيِّ حَرْفٍ تَبْدَأُ هٰذِهِ الْكَلِمَةُ؟',
  ends: 'بِأَيِّ حَرْفٍ تَنْتَهِي هٰذِهِ الْكَلِمَةُ؟'
});

/**
 * Audio-stimulus items play their prompt, so a sound-position prompt speaks the word, pauses, then asks the
 * question. Created on demand during pool generation (after requirements are assigned), so it sets the
 * instruction defaults itself: no decoding requirement, level 0. Emitted only when a pool uses it.
 */
export function spokenSoundPrompt(inventory, word, position) {
  const id = `ar.prompt.sound.${word.id.replace(/^ar\.word\./u, '')}.${position}`;
  if (!inventory.get(id)) {
    const prompt = textItem(inventory, { id, kind: 'sentence', text: `${word.text}. ${SOUND_POSITION_QUESTIONS[position]}`,
      theme: 'school', role: 'stimulus', extraFeatures: ['use:instruction', `use:sound-${position}`], emitOnlyIfUsed: true,
      factory: { use: 'instruction', deliveredAs: 'adult-or-reviewed-tts-audio', decodabilityRequired: false, spokenWordId: word.id } });
    prompt.required = new Set();
    prompt.level = 0;
  }
  return id;
}

export function addPrintExamples(inventory, storySource) {
  const lines = inventory.ofKind('sentence').filter(item => item.factory.origin === 'standalone'
    && item.textAnalysis.tokens.length >= 3 && item.textAnalysis.tokens.length <= 7);
  for (const line of lines) {
    inventory.add({ id: line.id.replace('ar.sentence.', 'ar.print.line.'), kind: 'print-example', text: line.text, role: 'stimulus',
      theme: line.theme, corpusTheme: line.corpusTheme, features: ['print:line', `tokens:${line.textAnalysis.tokens.length}`],
      required: new Set(), factory: { printType: 'line', tokenCount: line.textAnalysis.tokens.length, basedOn: line.id } });
  }
  for (const story of storySource) {
    inventory.add({ id: `ar.print.cover.${story.slug}`, kind: 'print-example', text: story.title, theme: story.theme, role: 'stimulus',
      features: ['print:cover'], required: new Set(), mediaIds: [`ar.media.cover.${story.slug}`],
      factory: { printType: 'cover', basedOn: `ar.story.${story.slug}` } });
    inventory.add({ id: `ar.print.page.${story.slug}`, kind: 'print-example', text: story.sentences[0], theme: story.theme, role: 'stimulus',
      features: ['print:page'], required: new Set(), mediaIds: [`ar.media.page.${story.slug}`],
      factory: { printType: 'page', basedOn: `ar.story.${story.slug}` } });
    if (story.sentences.length >= 2) {
      inventory.add({ id: `ar.print.spread.${story.slug}`, kind: 'print-example', role: 'stimulus', text: `${story.sentences[0]}\n${story.sentences[1]}`,
        theme: story.theme, features: ['print:spread'], required: new Set(),
        factory: { printType: 'spread', rightPage: story.sentences[0], leftPage: story.sentences[1], basedOn: `ar.story.${story.slug}` } });
    }
  }
}
