import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emojiKey } from '../src/content/pictures';
import { STORIES } from '../src/content/stories';
import { BACKGROUNDS, sceneOf, STORY_SCENES } from '../src/content/story-scenes';

const OPENMOJI = join(process.cwd(), 'node_modules', 'openmoji', 'color', 'svg');
const hasOpenMoji = (emoji: string) => {
  const full = [...emoji].map(char => char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join('-');
  return existsSync(join(OPENMOJI, `${full}.svg`)) || existsSync(join(OPENMOJI, `${emojiKey(emoji)}.svg`));
};

const allScenes = Object.entries(STORY_SCENES).flatMap(([id, scenes]) => scenes.map((scene, page) => ({ where: `${id}#${page}`, scene })));

describe('story scenes', () => {
  it('illustrates every page of every story, and nothing else', () => {
    for (const story of STORIES) expect(STORY_SCENES[story.id]?.length, story.id).toBe(story.text.en.sentences.length);
    expect(Object.keys(STORY_SCENES).sort()).toEqual(STORIES.map(story => story.id).sort());
    expect(sceneOf('sami-ball', 2)?.items.some(item => item.emoji === '⚽')).toBe(true);
  });

  it('uses known backgrounds and 2 to 6 OpenMoji pictures per scene', () => {
    const broken = allScenes.filter(({ scene }) => !(BACKGROUNDS as readonly string[]).includes(scene.bg)
      || scene.items.length < 2 || scene.items.length > 6 || scene.items.some(item => !hasOpenMoji(item.emoji)));
    expect(broken.map(({ where }) => where)).toEqual([]);
  });

  it('keeps every picture inside the 160×100 frame', () => {
    const outside = allScenes.flatMap(({ where, scene }) => scene.items
      .filter(({ x, y, size }) => !(size >= 6 && size <= 80 && x - size / 2 >= 0 && x + size / 2 <= 160 && y - size >= 0 && y <= 100))
      .map(item => `${where} ${item.emoji}`));
    expect(outside).toEqual([]);
  });
});
