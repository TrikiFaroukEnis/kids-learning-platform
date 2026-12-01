import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { buildPictureRounds, isCorrectChoice, picturableWords } from '../src/games/picture-game.js';
import { PICTURE_WORDS } from '../src/media/picture-words.js';
import { pictogramFor, sceneFor } from '../src/media/pictograms.js';
import { expectedPrintTarget } from '../src/media/print-illustration.js';

const seeded = (seed = 7) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

describe('picture game', () => {
  const words = picturableWords(PICTURE_WORDS);

  it('keeps one word per picture and one picture per word', () => {
    assert.ok(words.length >= 150, `only ${words.length} picturable words`);
    assert.equal(new Set(words.map(word => word.pictureKey)).size, words.length);
    assert.equal(new Set(words.map(word => word.text)).size, words.length);
  });

  it('builds rounds whose options are distinct pictures and include the target once', () => {
    for (const category of [undefined, 'animal', 'food']) {
      const rounds = buildPictureRounds(words, { rounds: 8, category, random: seeded() });
      assert.equal(rounds.length, 8);
      for (const round of rounds) {
        assert.equal(round.options.length, 3);
        assert.equal(new Set(round.options.map(word => word.pictureKey)).size, 3);
        assert.equal(round.options.filter(word => isCorrectChoice(round, word)).length, 1);
        if (category) assert.ok(round.options.every(word => word.category === category));
      }
    }
  });

  it('returns no rounds when a category has too few pictures', () => {
    assert.deepEqual(buildPictureRounds(words, { category: 'missing-category' }), []);
  });
});

describe('print illustrations', () => {
  it('draws a specific scene for every corpus book cover, page and spread', () => {
    const url = new URL('../content/sentences/print-examples.json', import.meta.url);
    const records = JSON.parse(readFileSync(url, 'utf8')).records
      .filter(record => ['cover', 'page', 'spread'].includes(record.authoring.printType));
    const generic = records.filter(record =>
      sceneFor(String(record.authoring.basedOn || record.id).split('.').pop())[0] === '📖');
    assert.deepEqual(generic.map(record => record.id), []);
  });

  it('maps print prompts to the region the child should point at', () => {
    assert.equal(expectedPrintTarget('ar.prompt.print.find-picture'), 'picture');
    assert.equal(expectedPrintTarget('ar.prompt.print.first-page'), 'first-page');
    assert.equal(expectedPrintTarget('ar.prompt.print.next-word'), undefined);
  });

  it('renders colours and small numbers without image files', () => {
    assert.deepEqual(pictogramFor('red'), { kind: 'color', color: '#d62828' });
    assert.deepEqual(pictogramFor('three'), { kind: 'count', count: 3 });
    assert.equal(pictogramFor('mastery'), undefined);
  });
});
