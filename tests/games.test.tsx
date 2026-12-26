import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServicesContext, type Services } from '../src/app/context';
import { itemOf, PACKS } from '../src/content';
import type { Activity } from '../src/content/types';
import type { AudioService } from '../src/core/audio/audio-service';
import type { RecordingStore } from '../src/core/audio/recordings';
import { createStore } from '../src/core/data';
import { ChoiceGame } from '../src/games/ChoiceGame';
import { DialogueGame } from '../src/games/DialogueGame';
import { FreeDictationGame } from '../src/games/FreeDictationGame';
import { MeaningGame } from '../src/games/MeaningGame';
import { buildChoiceRounds, buildSpellRounds, pickDistractors, pickTargets } from '../src/games/logic';
import { SpellGame } from '../src/games/SpellGame';
import type { GameContext } from '../src/games/speech';
import { ParentGate } from '../src/parent/ParentGate';
import { seededRandom } from './random';

afterEach(cleanup);

describe('round building', () => {
  it('asks missed items first and never the same item twice in a game', () => {
    const targets = pickTargets(['a', 'b', 'c', 'd'], 7, id => id === 'c', seededRandom(1));
    expect(targets[0]).toBe('c');
    expect(targets).toHaveLength(4);
    expect(new Set(targets).size).toBe(4);
  });

  it('never offers two options with the same picture', () => {
    const pack = PACKS.en;
    const cat = itemOf(pack, 'word', 'cat');
    const lookalike = { ...itemOf(pack, 'word', 'dog'), picture: cat.picture };
    const distractors = pickDistractors(cat, [lookalike, itemOf(pack, 'word', 'sun')], 2, seededRandom(1));
    expect(distractors.map(item => item.id)).toEqual(['sun']);
  });
});

function fakeAudio() {
  return { say: vi.fn(async () => undefined), stop: vi.fn(), subscribe: () => () => undefined } as unknown as AudioService;
}

describe('ChoiceGame', () => {
  const activity: Extract<Activity, { type: 'listen-tap' }> = {
    type: 'listen-tap', kind: 'word', pool: ['cat', 'dog', 'sun'], rounds: 1, choices: 3, showText: false
  };

  it('speaks the instruction, shows a hint after two misses and records a late success as a miss', async () => {
    const record = vi.fn();
    const audio = fakeAudio();
    const context: GameContext = {
      pack: PACKS.en, band: '4-5', showMarks: true, phrases: PACKS.en.phrases, phraseLang: 'en', audio, volume: 0,
      rng: seededRandom(3), weak: new Set(), record
    };
    const [round] = buildChoiceRounds(PACKS.en, activity, new Set(), seededRandom(3));
    const onDone = vi.fn();
    render(<ChoiceGame context={context} activity={activity} onDone={onDone} />);

    expect(audio.say).toHaveBeenCalledWith([
      { text: 'Where is the', lang: 'en' }, { text: `${round.subject.speech}?`, lang: 'en', key: `en:${round.subject.key}` }
    ], { delay: 700 });
    const wrong = round.options.filter(option => option.key !== round.answerKey);
    fireEvent.click(screen.getByLabelText(wrong[0].id));
    fireEvent.click(screen.getByLabelText(wrong[1].id));
    expect(screen.getByLabelText(round.subject.id).className).toContain('hint');

    fireEvent.click(screen.getByLabelText(round.subject.id));
    expect(record).toHaveBeenCalledWith(round.answerKey, false);
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith({ correct: 0, total: 1 }), { timeout: 2000 });
  });
});

describe('SpellGame', () => {
  it('moves to the next word with an empty answer', async () => {
    const activity: Extract<Activity, { type: 'spell' }> = { type: 'spell', pool: ['cat', 'dog'], rounds: 2, extraTiles: 0 };
    const context: GameContext = {
      pack: PACKS.en, band: '8-10', showMarks: true, phrases: PACKS.en.phrases, phraseLang: 'en', audio: fakeAudio(), volume: 0,
      rng: seededRandom(9), weak: new Set(), record: vi.fn()
    };
    const [first, second] = buildSpellRounds(PACKS.en, activity, new Set(), seededRandom(9));
    const { container } = render(<SpellGame context={context} activity={activity} onDone={vi.fn()} />);
    for (const letter of first.letters) {
      fireEvent.click([...container.querySelectorAll<HTMLButtonElement>('.tile:not([disabled])')].find(tile => tile.textContent === letter)!);
    }
    expect(container.querySelector('.spelled')!.textContent).toBe(first.word.text);
    await vi.waitFor(() => expect(context.audio.say).toHaveBeenLastCalledWith(
      [{ text: 'Spell the word', lang: 'en' }, { text: second.word.speech, lang: 'en', key: `en:${second.word.key}` }], { delay: 300 }
    ), { timeout: 2000 });
    expect(container.querySelector('.spelled')!.textContent).toBe('\u00A0');
    expect(context.record).toHaveBeenCalledWith(first.word.key, true);
  });
});

describe('FreeDictationGame', () => {
  const context = (record = vi.fn()): GameContext => ({
    pack: PACKS.fr, band: '11-12', showMarks: true, phrases: PACKS.fr.phrases, phraseLang: 'fr', audio: fakeAudio(), volume: 0,
    rng: seededRandom(2), weak: new Set(), record
  });
  const key = (container: Element, label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('.key')].find(button => button.textContent === label || button.getAttribute('aria-label') === label)!;

  it('accepts the typed word (accents included) and records it', async () => {
    const record = vi.fn();
    const onDone = vi.fn();
    const { container } = render(<FreeDictationGame context={context(record)} activity={{ type: 'free-dictation', pool: ['elephant'], rounds: 1 }} onDone={onDone} />);
    for (const letter of 'éléphant') fireEvent.click(key(container, letter));
    expect(container.querySelector('.typed')!.textContent).toBe('éléphant');
    fireEvent.click(key(container, '✓'));
    expect(record).toHaveBeenCalledWith('word:elephant', true);
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith({ correct: 1, total: 1 }), { timeout: 3000 });
  });

  it('shows the answer after two wrong tries and lets the child correct it', () => {
    const record = vi.fn();
    const { container } = render(<FreeDictationGame context={context(record)} activity={{ type: 'free-dictation', pool: ['cat'], rounds: 1 }} onDone={vi.fn()} />);
    fireEvent.click(key(container, 'x'));
    fireEvent.click(key(container, '✓'));
    expect(container.querySelector('.typing-hint')).toBeNull();
    fireEvent.click(key(container, '✓'));
    expect(container.querySelector('.typing-hint')!.textContent).toBe('chat');
    fireEvent.click(key(container, '⌫'));
    for (const letter of 'chat') fireEvent.click(key(container, letter));
    fireEvent.click(key(container, '✓'));
    expect(record).toHaveBeenCalledWith('word:cat', false);
  });
});

describe('DialogueGame', () => {
  it('fills the gap with the right answer and speaks the completed line', async () => {
    const context: GameContext = {
      pack: PACKS.en, band: '8-10', showMarks: true, phrases: PACKS.en.phrases, phraseLang: 'en', audio: fakeAudio(), volume: 0,
      rng: seededRandom(4), weak: new Set(), record: vi.fn()
    };
    const onDone = vi.fn();
    const { container } = render(<DialogueGame context={context} activity={{ type: 'dialogue', dialogues: ['rain'] }} onDone={onDone} />);
    expect(container.querySelectorAll('.dialogue-line')).toHaveLength(3);
    fireEvent.click(screen.getByText('umbrella'));
    expect(container.querySelector('.blank.filled')!.textContent).toBe('umbrella');
    expect(context.audio.say).toHaveBeenLastCalledWith([
      { text: 'Take your umbrella!', lang: 'en', caption: false }, expect.objectContaining({ lang: 'en' })
    ]);
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith({ correct: 1, total: 1 }), { timeout: 2000 });
  });
});

describe('MeaningGame', () => {
  it('shows the word learned and records it when its translation is chosen', async () => {
    const record = vi.fn();
    const context: GameContext = {
      pack: PACKS.es, band: '8-10', showMarks: true, phrases: PACKS.es.phrases, phraseLang: 'es', audio: fakeAudio(), volume: 0,
      rng: seededRandom(5), weak: new Set(), record
    };
    const onDone = vi.fn();
    const { container } = render(<MeaningGame context={context} activity={{ type: 'meaning', pool: ['cat'], rounds: 1, choices: 3, help: 'fr' }} onDone={onDone} />);
    expect(container.querySelector('.word.big')!.textContent).toBe('el gato');
    expect(container.querySelectorAll('.option')).toHaveLength(3);
    fireEvent.click(screen.getByText('le chat'));
    expect(record).toHaveBeenCalledWith('word:cat', true);
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith({ correct: 1, total: 1 }), { timeout: 2000 });
  });
});

describe('ParentGate', () => {
  function renderGate(pin: string | null) {
    const store = createStore({ getItem: () => null, setItem: () => undefined });
    store.update(draft => { draft.parent = { uiLang: 'fr', pin }; });
    const services: Services = {
      store, audio: fakeAudio(), recordings: {} as RecordingStore, now: () => new Date('2026-12-25'), random: () => 0
    };
    const onPass = vi.fn();
    render(<ServicesContext.Provider value={services}><ParentGate onPass={onPass} onCancel={() => undefined} /></ServicesContext.Provider>);
    return onPass;
  }

  const press = (keys: string) => [...keys].forEach(key => fireEvent.click(screen.getByRole('button', { name: key })));

  it('asks a multiplication when no PIN is set', () => {
    const onPass = renderGate(null);
    expect(screen.getByText('Combien font 3 × 3 ?')).toBeTruthy();
    press('8');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onPass).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Ce n’est pas ça, réessayez.');
    press('9');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onPass).toHaveBeenCalled();
  });

  it('asks the PIN when one is set', () => {
    const onPass = renderGate('2468');
    press('2468');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onPass).toHaveBeenCalled();
  });
});
