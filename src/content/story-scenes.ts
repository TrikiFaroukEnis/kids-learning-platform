import data from './story-scenes.json';

export const BACKGROUNDS = [
  'garden', 'park', 'farm', 'field', 'beach', 'river', 'desert', 'street',
  'market', 'kitchen', 'room', 'bedroom', 'classroom', 'zoo', 'night', 'sky'
] as const;

export type BackgroundId = (typeof BACKGROUNDS)[number];

/** A picture placed in a 160×100 scene: `x` = horizontal centre, `y` = bottom, `size` = visible width. */
export interface SceneItem {
  emoji: string;
  x: number;
  y: number;
  size: number;
  flip?: boolean;
  /** Degrees, around the centre of the picture. */
  rotate?: number;
}

/** The illustration of one story page: a drawn setting and the pictures placed in it. */
export interface Scene {
  bg: BackgroundId;
  items: SceneItem[];
}

export const STORY_SCENES = data as Record<string, Scene[]>;

export function sceneOf(storyId: string, page: number): Scene | undefined {
  return STORY_SCENES[storyId]?.[page];
}
