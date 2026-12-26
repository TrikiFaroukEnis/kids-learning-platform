import { describe, expect, it } from 'vitest';
import { PACKS } from '../src/content';
import { buildCurriculum, buildReviewLesson, THEMES } from '../src/content/curriculum';
import { BLANK } from '../src/content/dialogues';
import { questionRef, storyById } from '../src/content/stories';
import { AGE_BANDS, type Activity, type LangCode, type Track } from '../src/content/types';
import {
  buildChoiceRounds, buildDialogueRounds, buildMeaningRounds, buildMemoryDeck, buildQuestionRounds, buildSpellRounds, buildTypingRounds, buildWordOrderRounds, keyboardOf
} from '../src/games/logic';
import { seededRandom } from './random';

const combinations = (['ar', 'en', 'fr', 'es'] as LangCode[]).flatMap(lang =>
  AGE_BANDS.flatMap(band => (['reading', 'oral'] as Track[]).map(track => ({ lang, band, track }))));

function playable(lang: LangCode, activity: Activity) {
  const pack = PACKS[lang];
  const rng = seededRandom(7);
  const weak = new Set<string>();
  switch (activity.type) {
    case 'discover':
      return activity.items.every(id => (activity.kind === 'letter' ? pack.letters : pack.graphemes).some(item => item.id === id));
    case 'memory':
      return buildMemoryDeck(pack, activity, weak, rng).length >= 4;
    case 'spell':
      return buildSpellRounds(pack, activity, weak, rng).every(round => round.letters.every(letter => round.tiles.some(tile => tile.letter === letter)));
    case 'story':
      return storyById(activity.story).text[lang].sentences.length > 0
        && buildQuestionRounds(pack, storyById(activity.story).questions.map((_, index) => questionRef(activity.story, index)), rng).length > 0;
    case 'sentence-picture':
      return buildQuestionRounds(pack, activity.refs, rng).every(round => {
        const pictures = round.options.map(option => option.picture?.emoji ?? option.picture?.color ?? option.text);
        return round.options.length === 3 && new Set(pictures).size === 3;
      });
    case 'word-order':
      return buildWordOrderRounds(lang, storyById(activity.story), activity.sentences, true, rng)
        .every(round => round.words.length >= 3 && round.tiles.map(tile => tile.unit).join(' ') !== round.words.join(' '));
    case 'free-dictation': {
      const keys = keyboardOf(pack);
      return buildTypingRounds(pack, activity, weak, rng).every(round => [...round.answer].every(char => keys.includes(char.toLowerCase())));
    }
    case 'dialogue':
      return buildDialogueRounds(lang, activity.dialogues, rng).every(round =>
        round.text.lines.join('').split(BLANK).length === 2 && new Set(round.options.map(option => option.text)).size === 3);
    case 'meaning': {
      const rounds = buildMeaningRounds(pack, PACKS[activity.help], activity, weak, rng);
      return rounds.length === activity.rounds && rounds.every(round => round.options.length === activity.choices
        && new Set(round.options.map(option => option.text)).size === activity.choices);
    }
    case 'geo-explore':
    case 'geo-map':
    case 'geo-quiz':
      return false;
    default: {
      const rounds = buildChoiceRounds(pack, activity, weak, rng);
      const asked = rounds.map(round => round.subject.key);
      const needsPictures = activity.type === 'listen-tap' && activity.kind === 'word' && !activity.showText;
      return new Set(asked).size === asked.length && rounds.every(round => {
        const texts = round.options.map(option => option.text);
        const pictures = round.options.map(option => option.picture?.emoji ?? option.picture?.color ?? option.text);
        return round.options.length === activity.choices
          && round.options.filter(option => option.key === round.answerKey).length === 1
          && (!needsPictures || round.options.every(option => option.picture))
          && new Set(texts).size === texts.length && new Set(pictures).size === pictures.length;
      });
    }
  }
}

const helpFor = (lang: LangCode) => PACKS[lang === 'fr' ? 'en' : 'fr'];

describe.each(combinations)('curriculum $lang $band $track', ({ lang, band, track }) => {
  const worlds = buildCurriculum(PACKS[lang], band, track, helpFor(lang));

  it('has worlds with lessons and unique lesson ids', () => {
    const ids = worlds.flatMap(world => world.lessons.map(lesson => lesson.id));
    expect(worlds.length).toBeGreaterThan(3);
    expect(worlds.every(world => world.lessons.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('only contains activities that can be played', () => {
    const broken = worlds.flatMap(world => world.lessons.flatMap(lesson =>
      lesson.activities.filter(activity => !playable(lang, activity)).map(activity => `${lesson.id}:${activity.type}`)));
    expect(broken).toEqual([]);
  });
});

describe('learning path order', () => {
  it('starts Arabic reading with letters and spoken Arabic with vocabulary', () => {
    expect(buildCurriculum(PACKS.ar, '4-5', 'reading')[0].id).toBe('letters-1');
    expect(buildCurriculum(PACKS.ar, '4-5', 'oral')[0].id).toBe('animals');
  });

  it('hides pictures from 4-5 year olds only in listening games, never asks them to spell', () => {
    const activities = buildCurriculum(PACKS.ar, '4-5', 'reading').flatMap(world => world.lessons.flatMap(lesson => lesson.activities));
    expect(activities.some(activity => activity.type === 'spell' || activity.type === 'dictation')).toBe(false);
  });

  it('adds the French sounds world to the reading path and keeps long vowels for Arabic', () => {
    const french = buildCurriculum(PACKS.fr, '6-7', 'reading').map(world => world.id);
    expect(french).toContain('sounds');
    expect(french).not.toContain('long-vowels');
    expect(buildCurriculum(PACKS.ar, '6-7', 'reading').map(world => world.id)).toContain('long-vowels');
    expect(buildCurriculum(PACKS.fr, '6-7', 'oral').map(world => world.id)).not.toContain('sounds');
  });

  it('builds a review lesson from missed items', () => {
    const lesson = buildReviewLesson(PACKS.ar, '6-7', ['word:lion', 'word:cat', 'letter:ba', 'syllable:ba-u']);
    expect(lesson?.activities.map(activity => activity.type === 'listen-tap' && activity.kind)).toEqual(['word', 'letter', 'syllable']);
    expect(buildReviewLesson(PACKS.ar, '6-7', [])).toBeUndefined();
  });
});

describe('stories', () => {
  it('are read from 8 years old, listened to at 6–7 and absent for 4–5', () => {
    const activities = (band: '4-5' | '6-7' | '8-10') => buildCurriculum(PACKS.fr, band, 'reading')
      .flatMap(world => world.lessons.flatMap(lesson => lesson.activities));
    expect(activities('4-5').some(activity => activity.type === 'story')).toBe(false);
    expect(activities('6-7').filter(activity => activity.type === 'story').every(activity => activity.type === 'story' && activity.listen)).toBe(true);
    expect(activities('6-7').some(activity => activity.type === 'word-order')).toBe(false);
    expect(activities('8-10').some(activity => activity.type === 'word-order')).toBe(true);
    expect(buildCurriculum(PACKS.ar, '8-10', 'reading')[0].id).toBe('stories');
  });
});

describe('advanced worlds (lots C2 and D)', () => {
  const worldIds = (lang: LangCode, band: '6-7' | '8-10' | '11-12', track: Track = 'reading') =>
    buildCurriculum(PACKS[lang], band, track).map(world => world.id);

  it('adds English sounds and sight words for young readers, and Arabic frequent words from the lexicon', () => {
    expect(worldIds('en', '8-10')).toEqual(expect.arrayContaining(['sounds', 'sight-words']));
    expect(worldIds('fr', '6-7')).toContain('sight-words');
    expect(worldIds('en', '6-7', 'oral')).not.toContain('sight-words');
    expect(worldIds('ar', '8-10')).toContain('sight-words');
  });

  it('offers dialogues from 8 years old in every language', () => {
    expect(worldIds('ar', '6-7')).not.toContain('dialogues');
    for (const lang of ['ar', 'en', 'fr', 'es'] as const) expect(worldIds(lang, '11-12')).toContain('dialogues');
  });

  it('replaces the multiple-choice dictation by typing at 11–12 in picture themes', () => {
    const pictureThemes = (band: '8-10' | '11-12') => buildCurriculum(PACKS.fr, band, 'reading')
      .filter(world => THEMES.some(theme => world.id === theme.id || world.id.startsWith(`${theme.id}-`)))
      .flatMap(world => world.lessons.flatMap(lesson => lesson.activities));
    expect(pictureThemes('11-12').some(activity => activity.type === 'free-dictation')).toBe(true);
    expect(pictureThemes('8-10').some(activity => activity.type === 'free-dictation')).toBe(false);
  });

  it('reviews missed sight words', () => {
    const lesson = buildReviewLesson(PACKS.en, '8-10', ['sight:the', 'sight:was']);
    expect(lesson?.activities).toEqual([expect.objectContaining({ type: 'listen-tap', kind: 'sight' })]);
  });
});

describe('vocabulary and variety', () => {
  const words = (worlds: ReturnType<typeof buildCurriculum>) =>
    new Set(worlds.flatMap(world => world.lessons.flatMap(lesson => lesson.activities.flatMap(activity => 'pool' in activity ? activity.pool : []))));

  it('uses the whole Arabic lexicon: picture themes plus reading worlds for words without a picture', () => {
    const worlds = buildCurriculum(PACKS.ar, '8-10', 'reading', PACKS.fr);
    expect(words(worlds).size).toBeGreaterThan(1000);
    expect(worlds.map(world => world.id)).toEqual(expect.arrayContaining(['read-actions', 'read-describe']));
    expect(buildCurriculum(PACKS.ar, '4-5', 'reading').some(world => world.id.startsWith('read-'))).toBe(false);
  });

  it('gives the meaning of new words in the language the child knows, never in the language learned', () => {
    const meaning = (help?: typeof PACKS.fr) => buildCurriculum(PACKS.es, '8-10', 'oral', help)
      .flatMap(world => world.lessons.flatMap(lesson => lesson.activities)).filter(activity => activity.type === 'meaning');
    expect(meaning(PACKS.fr).length).toBeGreaterThan(10);
    expect(meaning(PACKS.fr).every(activity => activity.type === 'meaning' && activity.help === 'fr')).toBe(true);
    expect(meaning(PACKS.es)).toEqual([]);
    expect(meaning()).toEqual([]);
  });

  it('splits long themes into several worlds so the map alternates themes', () => {
    const ids = buildCurriculum(PACKS.ar, '8-10', 'reading', PACKS.fr).map(world => world.id);
    expect(ids).toContain('read-actions-2');
    expect(ids.indexOf('read-animals')).toBeLessThan(ids.indexOf('read-actions-2'));
  });
});
