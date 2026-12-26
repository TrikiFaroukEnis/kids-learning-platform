import { useEffect, useState } from 'preact/hooks';
import { Celebration } from '../child/Celebration';
import { ChildHome, LanguagePicker } from '../child/ChildHome';
import { findLesson } from '../child/lessons';
import { LessonPlayer } from '../child/LessonPlayer';
import { WorldMap } from '../child/WorldMap';
import { uiDir } from '../core/i18n';
import { Onboarding } from '../parent/Onboarding';
import { ParentGate } from '../parent/ParentGate';
import { ParentHome } from '../parent/ParentHome';
import { progressFor } from '../core/progress';
import { useData, useServices, useUiLang } from './context';
import type { Route } from './routes';

export function App() {
  const data = useData();
  const uiLang = useUiLang();
  const { audio, now } = useServices();
  const [route, setRoute] = useState<Route>(data.parent ? { name: 'home' } : { name: 'onboarding' });
  const [visit, setVisit] = useState(0);
  const go = (next: Route) => {
    setVisit(value => value + 1);
    setRoute(next);
  };

  useEffect(() => {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = uiDir(uiLang);
  }, [uiLang]);

  useEffect(() => audio.setPrefs(data.audio), [data.audio]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--bn-scale', String(data.display.scale));
    if (data.display.highContrast) root.dataset.contrast = 'high';
    else delete root.dataset.contrast;
  }, [data.display.scale, data.display.highContrast]);

  const childExists = 'childId' in route && data.children.some(child => child.id === route.childId);
  if ('childId' in route && !childExists) return <ChildHome go={go} />;

  switch (route.name) {
    case 'onboarding':
      return <Onboarding onDone={() => go({ name: 'home' })} />;
    case 'gate':
      return <ParentGate onPass={() => go({ name: 'parent' })} onCancel={() => go({ name: 'home' })} />;
    case 'parent':
      return <ParentHome onClose={() => go({ name: 'home' })} onReset={() => go({ name: 'onboarding' })} />;
    case 'languages':
      return <LanguagePicker childId={route.childId} go={go} />;
    case 'map':
      return <WorldMap key={visit} childId={route.childId} lang={route.lang} geo={route.geo} go={go} />;
    case 'lesson': {
      const { childId, lang, geo, lessonId } = route;
      const child = data.children.find(candidate => candidate.id === childId)!;
      const found = findLesson(child, lang, lessonId, progressFor(data.progress[childId], lang, geo), now(), data.parent?.uiLang, geo);
      if (!found) return <WorldMap key={visit} childId={childId} lang={lang} geo={geo} go={go} />;
      return (
        <LessonPlayer key={visit} childId={childId} lang={lang} geo={geo} lesson={found.lesson}
          onExit={() => go({ name: 'map', childId, lang, geo })}
          onFinish={stars => go({ name: 'done', childId, lang, geo, lessonId, stars })} />
      );
    }
    case 'done':
      return <Celebration key={visit} childId={route.childId} lang={route.lang} geo={route.geo} lessonId={route.lessonId} stars={route.stars} go={go} />;
    default:
      return <ChildHome go={go} />;
  }
}
