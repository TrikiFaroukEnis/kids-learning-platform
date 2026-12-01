import { LETTER_BY_CHAR, MARK } from './arabic.js';
import { AUDIO_MEDIA_PREFIX, CREATED_AT, FACTORY_AUTHOR, imagePromptFor } from './records.js';

const MARK_NAMES = Object.freeze({
  [MARK.FATHA]: 'fatha', [MARK.KASRA]: 'kasra', [MARK.DAMMA]: 'damma', [MARK.FATHATAN]: 'tanwin-fath',
  [MARK.KASRATAN]: 'tanwin-kasr', [MARK.DAMMATAN]: 'tanwin-damm', [MARK.SHADDA]: 'shadda', [MARK.SUKUN]: 'sukun',
  [MARK.DAGGER_ALIF]: 'dagger-alif'
});

export const AUDIO_FALLBACK = Object.freeze(['reviewed-local-tts', 'reviewed-human-recording-if-critical', 'silent-text-with-accessible-notice']);

export const audioAssetId = (contentId, context) => `${AUDIO_MEDIA_PREFIX}${contentId.replace(/^ar\./u, '')}.${context}`;

function asset(record, context, transcript, details) {
  return {
    id: audioAssetId(record.id, context), version: 1, contentId: record.id, contentVersion: record.version,
    context, locale: 'ar', source: 'browser-tts', status: 'draft', transcriptVersion: 1,
    authoring: { transcript, ...details }
  };
}

/** Pronunciation-asset inventory: one draft per item and speech context, to be listened to on reviewed local voices. */
export function buildAudioLibrary(items) {
  const assets = [];
  for (const record of items) {
    const meta = record.authoring;
    if (record.kind === 'letter') {
      assets.push(asset(record, 'isolated', record.pronunciationText, { usage: 'letter-name', cuePolicy: 'allowed-as-measured-stimulus' }));
    } else if (record.kind === 'syllable') {
      assets.push(asset(record, 'syllable', record.pronunciationText, { expectedIpa: meta.ipa, usage: 'syllable-model',
        cuePolicy: 'stimulus-for-sound-mapping-only' }));
    } else if (record.kind === 'word') {
      assets.push(asset(record, 'isolated', record.pronunciationText, { expectedIpa: meta.pronunciationModel.pausePronunciation,
        usage: meta.role === 'stimulus' ? 'sound-or-familiar-word-stimulus' : 'post-response-model',
        cuePolicy: meta.role === 'stimulus' ? 'allowed-as-measured-stimulus' : 'never-before-a-decoding-response' }));
      if (meta.formName === 'citation') {
        assets.push(asset(record, 'connected', `وَ${record.pronunciationText}`, {
          expectedIpa: meta.pronunciationModel.connectedPronunciation, usage: 'connected-model', cuePolicy: 'never-before-a-decoding-response' }));
      }
    } else if (['phrase', 'sentence', 'story', 'question'].includes(record.kind)) {
      const spoken = record.features.includes('use:instruction') || meta.construct === 'listening-comprehension'
        || meta.group === 'listening';
      assets.push(asset(record, 'phrase', record.pronunciationText, { expectedIpa: meta.connectedPronunciation,
        usage: spoken ? 'spoken-instruction-or-read-aloud' : `${record.kind}-model`,
        cuePolicy: spoken ? 'allowed-as-measured-stimulus' : 'never-before-a-reading-response' }));
    }
  }
  return assets;
}

function ambiguityChecks(entry) {
  const checks = ['identify-without-label', 'single-intended-concept', 'no-text-letters-or-logos',
    'compare-against-all-assessment-distractors', 'reveal-only-after-decoding-response'];
  if (entry.flags.includes('amb')) checks.push('category-ambiguity:animal-vs-food');
  if (entry.number !== 'singular') checks.push('show-several-identical-items');
  if (entry.category === 'color') checks.push('solid-swatch-not-colored-object');
  if (entry.category === 'number') checks.push('countable-identical-units');
  if (entry.category === 'family') checks.push('respectful-diverse-representation', 'no-identity-inference-from-appearance');
  return checks;
}

function illustration(id, content, brief) {
  return {
    id, version: 1, content: { id: content, version: 1 }, altText: null, uri: null, checksum: null,
    rights: { license: null, attribution: null }, review: { status: 'pending' },
    authoring: { lifecycleStatus: 'brief-only', createdAt: CREATED_AT, author: FACTORY_AUTHOR, imageId: id,
      style: 'factory-default-2d-v1', ...brief }
  };
}

/** Illustration briefs only: no image exists until it is created, rights-cleared and reviewed against its content. */
export function buildIllustrationLibrary(lexicon, stories) {
  const words = lexicon.flatMap(entry => {
    const prompt = imagePromptFor(entry);
    if (!prompt) return [];
    return [illustration(`ar.media.word.${entry.slug}`, entry.id, {
      targetConcept: { contentId: entry.id, gloss: entry.gloss, category: entry.category }, prompt,
      ambiguityChecks: ambiguityChecks(entry), usage: ['vocabulary-meaning', 'post-response-feedback'] })];
  });
  const scenes = stories.flatMap(story => [['cover', story.title], ['page', story.sentences[0]]].map(([scene, text]) =>
    illustration(`ar.media.${scene}.${story.slug}`, `ar.print.${scene}.${story.slug}`, {
      targetConcept: { contentId: `ar.print.${scene}.${story.slug}`, gloss: `${story.slug.replace(/-/gu, ' ')} (${scene})`, category: 'story-scene' },
      prompt: `Original simple 2D illustration for a children's story ${scene}: ${story.slug.replace(/-/gu, ' ')}. `
        + 'Calm everyday scene, diverse respectful characters, uncluttered background, no letters or text in the image.',
      sceneText: text,
      ambiguityChecks: ['picture-region-clearly-separate-from-text-region', 'no-text-letters-or-logos', 'scene-matches-stated-event',
        'does-not-answer-comprehension-questions-before-response'],
      usage: [scene === 'cover' ? 'print-awareness-cover' : 'print-awareness-page'] })));
  return [...words, ...scenes];
}

function contextualPosition(graphemes, index) {
  const joining = grapheme => LETTER_BY_CHAR.get([...grapheme][0])?.joining || 'none';
  const joinsPrevious = index > 0 && joining(graphemes[index - 1]) === 'dual' && joining(graphemes[index]) !== 'none';
  const joinsNext = index < graphemes.length - 1 && joining(graphemes[index]) === 'dual' && joining(graphemes[index + 1]) !== 'none';
  if (joinsPrevious && joinsNext) return 'medial';
  if (joinsPrevious) return 'final';
  return joinsNext ? 'initial' : 'isolated';
}

function graphemeSkills(letter) {
  if (letter.role !== 'base') return [`ar.form.${letter.role}`];
  return letter.ipa ? [`ar.recognize.${letter.id}`, `ar.sound.${letter.id}`] : [`ar.recognize.${letter.id}`];
}

/** Distinct base+mark graphemes used by the corpus, with observed positional contexts and occurrence counts. */
export function buildGraphemeInventory(items) {
  const graphemes = new Map();
  for (const record of items) {
    record.exactGraphemes.forEach((grapheme, index) => {
      const letter = LETTER_BY_CHAR.get([...grapheme][0]);
      if (!letter) return;
      if (!graphemes.has(grapheme)) {
        const marks = [...grapheme].slice(1).map(mark => MARK_NAMES[mark]).filter(Boolean).sort();
        graphemes.set(grapheme, {
          id: `ar.grapheme.${letter.id}.${marks.length ? marks.join('.') : 'bare'}`, version: 1, text: grapheme,
          codePoints: [...grapheme].map(character => `U+${character.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`),
          baseLetterId: `ar.letter.${letter.id}`, marks, observedContexts: new Set(), occurrences: 0,
          skillIds: graphemeSkills(letter), review: { orthography: 'pending', rendering: 'pending' }
        });
      }
      const entry = graphemes.get(grapheme);
      entry.occurrences += 1;
      entry.observedContexts.add(contextualPosition(record.exactGraphemes, index));
    });
  }
  return [...graphemes.values()].map(entry => ({ ...entry, observedContexts: [...entry.observedContexts].sort() }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
