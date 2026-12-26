import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PACKS } from '../src/content';
import { displaySentence, sentenceTokens, STORIES, storyById } from '../src/content/stories';
import type { AudioService } from '../src/core/audio/audio-service';
import { LANGS } from '../src/core/data';
import type { GameContext } from '../src/games/speech';
import { StoryGame, WordOrderGame } from '../src/games/StoryGames';
import { seededRandom } from './random';

afterEach(cleanup);

describe('story content', () => {
  it('has the same sentences and questions in every language', () => {
    for (const story of STORIES) {
      const counts = LANGS.map(lang => [story.text[lang].sentences.length, story.text[lang].questions.length].join('/'));
      expect(new Set(counts).size, story.id).toBe(1);
      expect(story.text.ar.questions.length).toBe(story.questions.length);
    }
  });

  it('answers every question with words illustrated in the three languages', () => {
    for (const story of STORIES) {
      for (const question of story.questions) {
        for (const id of [question.answer, ...question.distractors]) {
          for (const pack of Object.values(PACKS)) expect(pack.words.some(word => word.id === id), `${story.id}: ${id} (${pack.code})`).toBe(true);
        }
        expect(question.sentence).toBeLessThan(story.text.ar.sentences.length);
      }
    }
  });

  it('cuts sentences into words without punctuation and hides harakat on request', () => {
    expect(sentenceTokens('Huda a dit : comme le ciel est beau !')).toEqual(['Huda', 'a', 'dit', 'comme', 'le', 'ciel', 'est', 'beau']);
    expect(sentenceTokens('Huda dijo: ¡qué bonito!')).toEqual(['Huda', 'dijo', 'qué', 'bonito']);
    expect(displaySentence('ar', 'رَأَتْ هُدَى نَجْمَةً لَامِعَةً.', false)).toBe('رأت هدى نجمة لامعة.');
  });
});

function context(lang: 'fr' | 'ar' = 'fr'): GameContext {
  const pack = PACKS[lang];
  const audio = { say: vi.fn(async () => undefined), stop: vi.fn(), subscribe: () => () => undefined } as unknown as AudioService;
  return {
    pack, band: '8-10', showMarks: true, phrases: pack.phrases, phraseLang: pack.speechLang, audio, volume: 0,
    rng: seededRandom(4), weak: new Set(), record: vi.fn()
  };
}

describe('StoryGame', () => {
  it('shows the story page by page, then asks the questions with pictures', async () => {
    const game = context();
    const story = storyById('layla-cat');
    const onDone = vi.fn();
    const { container } = render(<StoryGame context={game} activity={{ type: 'story', story: story.id, listen: true }} onDone={onDone} />);

    expect(screen.getByText(story.text.fr.sentences[0])).toBeTruthy();
    expect(container.querySelectorAll('.story-scene image').length).toBeGreaterThan(1);
    expect(game.audio.say).toHaveBeenLastCalledWith([
      { text: 'Écoute l’histoire', lang: 'fr' },
      { text: story.text.fr.sentences[0], lang: 'fr', key: 'fr:sentence:layla-cat-0', caption: false }
    ], { delay: 700 });
    for (let page = 1; page < story.text.fr.sentences.length; page++) fireEvent.click(screen.getByRole('button', { name: '▶' }));
    expect(screen.getByText(story.text.fr.sentences.at(-1)!)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '▶' }));

    expect(screen.getByText(story.text.fr.questions[0])).toBeTruthy();
    const milk = [...container.querySelectorAll<HTMLButtonElement>('.option')].find(option => option.textContent === 'le lait')!;
    fireEvent.click(milk);
    expect(milk.className).toContain('right');
    await vi.waitFor(() => expect(screen.getByText(story.text.fr.questions[1])).toBeTruthy(), { timeout: 2000 });
    const pillow = [...container.querySelectorAll<HTMLButtonElement>('.option')].find(option => option.textContent === "l'oreiller")!;
    fireEvent.click(pillow);
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith({ correct: 2, total: 2 }), { timeout: 2000 });
  });
});

describe('WordOrderGame', () => {
  it('rebuilds the Arabic sentence word by word, right to left', async () => {
    const game = context('ar');
    const story = storyById('the-star');
    const words = sentenceTokens(story.text.ar.sentences[0]);
    const onDone = vi.fn();
    const { container } = render(<WordOrderGame context={game} activity={{ type: 'word-order', story: story.id, sentences: [0] }} onDone={onDone} />);
    expect(container.querySelector('.tiles')!.getAttribute('dir')).toBe('rtl');

    for (const word of words) {
      fireEvent.click([...container.querySelectorAll<HTMLButtonElement>('.tile:not([disabled])')].find(tile => tile.textContent === word)!);
    }
    expect(container.querySelector('.spelled')!.textContent).toBe(words.join(' '));
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith({ correct: 1, total: 1 }), { timeout: 3000 });
  });
});
