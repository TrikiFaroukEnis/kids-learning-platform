import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { summarizeFamilyProgress } from '../src/family/insights.js';

const attempt = (skillId, outcome) => ({ skill: { id: skillId, version: 1 }, firstResponse: { value: 'x', outcome } });
const state = (skillId, value, reasonCodes = []) => ({ skillId, state: value, reasonCodes });

describe('family progress insights', () => {
  it('separates strengths from skills needing support and counts overall progress', () => {
    const result = summarizeFamilyProgress({
      skillIds: ['mastered', 'accurate', 'struggling', 'due', 'conflict', 'untouched'],
      skillStates: [state('mastered', 'demonstrated'), state('due', 'retain'),
        state('conflict', 'demonstrated', ['conflicting-evidence']), state('struggling', 'practicing')],
      attempts: [
        ...['correct', 'correct', 'correct'].map(outcome => attempt('accurate', outcome)),
        ...['incorrect', 'incorrect', 'correct'].map(outcome => attempt('struggling', outcome)),
        attempt('untracked-skill', 'incorrect')
      ],
      sessions: [{ skillId: 'accurate' }],
      dueSkillIds: ['due']
    });
    assert.deepEqual(result.strengths.map(entry => [entry.skillId, entry.reason]),
      [['mastered', 'demonstrated'], ['accurate', 'accurate']]);
    assert.deepEqual(result.needsSupport.map(entry => [entry.skillId, entry.reason]),
      [['struggling', 'low-accuracy'], ['due', 'review-due'], ['conflict', 'conflicting-evidence']]);
    assert.deepEqual(result.counts, { total: 6, started: 5, demonstrated: 3, practicing: 1 });
  });

  it('ignores accuracy until enough answers are scored', () => {
    const result = summarizeFamilyProgress({
      skillIds: ['new'], skillStates: [], sessions: [], dueSkillIds: [],
      attempts: [attempt('new', 'incorrect'), attempt('new', 'incorrect'), attempt('new', 'unscored')]
    });
    assert.deepEqual(result.needsSupport, []);
    assert.deepEqual(result.strengths, []);
  });
});
