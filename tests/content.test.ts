import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PACKS } from '../src/content';
import { BLANK, DIALOGUES } from '../src/content/dialogues';
import { emojiKey } from '../src/content/pictures';
import { hasPicture, type LanguagePack } from '../src/content/types';

const OPENMOJI = join(process.cwd(), 'node_modules', 'openmoji', 'color', 'svg');
const hasOpenMoji = (emoji: string) => {
  const full = [...emoji].map(char => char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join('-');
  return existsSync(join(OPENMOJI, `${full}.svg`)) || existsSync(join(OPENMOJI, `${emojiKey(emoji)}.svg`));
};

describe.each(Object.values(PACKS))('content pack $code', (pack: LanguagePack) => {
  it('has unique word ids, texts and pictures', () => {
    const pictured = pack.words.filter(hasPicture);
    const pictures = pictured.map(word => word.emoji ?? word.color ?? `count:${word.count}`);
    expect(new Set(pack.words.map(word => word.id)).size).toBe(pack.words.length);
    expect(new Set(pack.words.map(word => word.text)).size).toBe(pack.words.length);
    expect(new Set(pictures.map(picture => picture.replace(/\uFE0F/g, ''))).size).toBe(pictured.length);
  });

  it('has a large vocabulary, with pictures for the picture games', () => {
    expect(pack.words.length).toBeGreaterThan(1200);
    expect(pack.words.filter(hasPicture).length).toBeGreaterThan(350);
  });

  it('only uses pictures available in OpenMoji', () => {
    const missing = pack.words.filter(word => word.emoji && !hasOpenMoji(word.emoji));
    expect(missing.map(word => word.id)).toEqual([]);
  });

  it('gives every letter and sound an illustrated example', () => {
    expect(pack.letters.filter(letter => !hasOpenMoji(letter.example.emoji)).map(letter => letter.id)).toEqual([]);
    expect(pack.graphemes.filter(grapheme => !hasOpenMoji(grapheme.example.emoji)).map(grapheme => grapheme.id)).toEqual([]);
  });

  it('finds the first letter of words that start with a letter of the alphabet', () => {
    const unknown = pack.words.filter(word => /^\p{L}/u.test(word.text) && !pack.firstLetterOf(word));
    expect(unknown.map(word => word.id)).toEqual([]);
  });

  it('teaches sounds and sight words that never sound alike in the same game', () => {
    for (const items of [pack.graphemes, pack.sightWords]) {
      const speeches = items.map(item => item.speech.toLowerCase());
      expect(new Set(speeches).size).toBe(speeches.length);
      expect(new Set(items.map(item => item.id)).size).toBe(items.length);
    }
  });
});

describe.each(['ar', 'en', 'fr', 'es'] as const)('dialogues in %s', lang => {
  it('have one blank, an answer that is not in the text and three different options', () => {
    const broken = DIALOGUES.filter(dialogue => {
      const text = dialogue.text[lang];
      const options = [text.answer, ...text.distractors];
      return text.lines.join('\n').split(BLANK).length !== 2 || text.lines.join(' ').includes(text.answer)
        || new Set(options).size !== 3 || dialogue.speakers.some(emoji => !hasOpenMoji(emoji));
    });
    expect(broken.map(dialogue => dialogue.id)).toEqual([]);
  });
});

describe('Arabic pack', () => {
  const pack = PACKS.ar;

  it('covers the 28 letters with 6 syllables each', () => {
    expect(pack.letters).toHaveLength(28);
    expect(pack.syllables).toHaveLength(28 * 6);
  });

  it('maps hamza forms of alif to the letter alif', () => {
    const lion = pack.words.find(word => word.id === 'lion')!;
    expect(pack.firstLetterOf(lion)).toBe('alif');
  });

  it('spells words without short vowels but keeps hamza and ta marbuta', () => {
    const apple = pack.words.find(word => word.id === 'apple')!;
    expect(pack.spellingOf(apple)).toEqual(['ت', 'ف', 'ا', 'ح', 'ة']);
    expect(pack.displayText(apple, false)).toBe('تفاحة');
  });

  it('builds short and long syllables', () => {
    expect(pack.syllables.filter(syllable => syllable.letterId === 'ba').map(syllable => syllable.text))
      .toEqual(['بَ', 'بُ', 'بِ', 'بَا', 'بُو', 'بِي']);
  });
});

describe('French pack', () => {
  const pack = PACKS.fr;
  const word = (id: string) => pack.words.find(candidate => candidate.id === id)!;

  it('shows words with their article but spells and starts them without it', () => {
    expect(pack.displayText(word('elephant'), true)).toBe("l'éléphant");
    expect(pack.spellingOf(word('elephant'))).toEqual([...'éléphant']);
    expect(pack.firstLetterOf(word('elephant'))).toBe('e');
    expect(pack.firstLetterOf(word('egg'))).toBe('o');
  });

  it('builds simple consonant-vowel syllables without c and g', () => {
    expect(pack.syllables.filter(syllable => syllable.letterId === 'b').map(syllable => syllable.text)).toEqual(['ba', 'be', 'bi', 'bo', 'bu', 'bé']);
    expect(pack.syllables.some(syllable => ['c', 'g'].includes(syllable.letterId))).toBe(false);
  });
});

describe('Spanish pack', () => {
  const pack = PACKS.es;
  const word = (id: string) => pack.words.find(candidate => candidate.id === id)!;

  it('treats ñ as a letter of its own and ignores accents and the article for the first letter', () => {
    expect(pack.letters).toHaveLength(27);
    expect(pack.spellingOf(word('spider'))).toEqual([...'araña']);
    expect(pack.firstLetterOf(word('fingernail'))).toBe('u');
    expect(pack.firstLetterOf(word('tree'))).toBe('a');
    expect(pack.displayText(word('tree'), true)).toBe('el árbol');
  });

  it('builds syllables only with consonants that keep one sound (no c, g, v)', () => {
    expect(pack.syllables.filter(syllable => syllable.letterId === 'enye').map(syllable => syllable.text)).toEqual(['ña', 'ñe', 'ñi', 'ño', 'ñu']);
    expect(pack.syllables.some(syllable => ['c', 'g', 'v', 'q', 'h'].includes(syllable.letterId))).toBe(false);
  });
});
