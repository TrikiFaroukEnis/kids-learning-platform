import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServicesContext, type Services } from '../src/app/context';
import { LessonPlayer } from '../src/child/LessonPlayer';
import type { Lesson } from '../src/content/types';
import type { AudioService } from '../src/core/audio/audio-service';
import type { RecordingStore } from '../src/core/audio/recordings';
import { createStore } from '../src/core/data';
import { seededRandom } from './random';

afterEach(cleanup);

function setup() {
  const store = createStore({ getItem: () => null, setItem: () => undefined });
  store.update(draft => {
    draft.parent = { uiLang: 'fr', pin: null };
    draft.children.push({
      id: 'kid', name: 'Sara', avatar: '🦁', birthYear: 2020, languages: ['en'], tracks: { ar: 'reading', en: 'oral', fr: 'reading', es: 'oral' },
      bandOverride: null, showMarks: true, instructions: 'target', dailyMinutes: 0, unlockAll: false, createdAt: ''
    });
  });
  const audio = { say: vi.fn(async () => undefined), stop: vi.fn(), subscribe: () => () => undefined } as unknown as AudioService;
  const services: Services = { store, audio, recordings: {} as RecordingStore, now: () => new Date('2026-12-25T10:00:00'), random: seededRandom(5) };
  return { store, services };
}

async function answerRound() {
  for (const option of screen.getAllByRole('button').filter(button => button.classList.contains('option'))) {
    if ((option as HTMLButtonElement).disabled) continue;
    fireEvent.click(option);
    if (option.className.includes('right')) return;
  }
}

describe('LessonPlayer', () => {
  it('starts each activity of a lesson from its first round and saves the stars', async () => {
    const lesson: Lesson = {
      id: 'en:4-5:test:1', badge: '🦁', badgeIsText: false,
      activities: [
        { type: 'listen-tap', kind: 'word', pool: ['cat', 'dog', 'sun'], rounds: 1, choices: 2, showText: false },
        { type: 'picture-word', pool: ['cat', 'dog', 'sun'], rounds: 1, choices: 2 }
      ]
    };
    const { store, services } = setup();
    const onFinish = vi.fn();
    render(
      <ServicesContext.Provider value={services}>
        <LessonPlayer childId="kid" lang="en" lesson={lesson} onExit={() => undefined} onFinish={onFinish} />
      </ServicesContext.Provider>
    );

    await answerRound();
    await vi.waitFor(() => expect(document.querySelector('.picture-word')).not.toBeNull(), { timeout: 2000 });
    expect(screen.getByText('1 / 1')).toBeTruthy();

    await answerRound();
    await vi.waitFor(() => expect(onFinish).toHaveBeenCalled(), { timeout: 2000 });
    expect(store.get().progress.kid.byLang.en?.lessons[lesson.id]?.stars).toBeGreaterThan(0);
  });
});
