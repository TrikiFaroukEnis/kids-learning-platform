import type { LangCode } from '../content/types';

export type Route =
  | { name: 'home' }
  | { name: 'onboarding' }
  | { name: 'gate' }
  | { name: 'parent' }
  | { name: 'languages'; childId: string }
  /** `geo` = geography section, `lang` then being the language it is shown in. */
  | { name: 'map'; childId: string; lang: LangCode; geo?: boolean }
  | { name: 'lesson'; childId: string; lang: LangCode; geo?: boolean; lessonId: string }
  | { name: 'done'; childId: string; lang: LangCode; geo?: boolean; lessonId: string; stars: number };

export type Navigate = (route: Route) => void;
