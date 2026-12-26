import { useState } from 'preact/hooks';
import { useServices, useT, useUiLang } from '../app/context';
import { itemOf, PACKS, type Item } from '../content';
import type { ItemKind, LangCode } from '../content/types';
import { newId, type AppData, type ChildProfile } from '../core/data';
import { ageOf, effectiveBand, knownItems, nextLesson, secondsLastDays, secondsOn, weakItems } from '../core/progress';
import { Emoji, Picture } from '../ui/Picture';
import { curriculumFor } from '../child/lessons';
import { newChild, ProfileForm } from './ProfileForm';

const minutes = (seconds: number) => Math.round(seconds / 60);

function safeItem(lang: LangCode, key: string): Item | undefined {
  const [kind, id] = key.split(':') as [ItemKind, string];
  try {
    return itemOf(PACKS[lang], kind, id);
  } catch {
    return undefined;
  }
}

export function ChildrenTab({ data }: { data: AppData }) {
  const t = useT();
  const { store, now } = useServices();
  const [editing, setEditing] = useState<string | 'new' | null>(data.children.length ? null : 'new');

  const save = (id: string | 'new', profile: Omit<ChildProfile, 'id' | 'createdAt'>) => {
    store.update(draft => {
      if (id === 'new') {
        const childId = newId();
        draft.children.push({ ...profile, id: childId, createdAt: now().toISOString() });
        draft.progress[childId] = { byLang: {}, seconds: {} };
      } else {
        const index = draft.children.findIndex(child => child.id === id);
        draft.children[index] = { ...draft.children[index], ...profile };
      }
    });
    setEditing(null);
  };

  const remove = (child: ChildProfile) => {
    if (!globalThis.confirm(t('confirmDelete', { name: child.name }))) return;
    store.update(draft => {
      draft.children = draft.children.filter(candidate => candidate.id !== child.id);
      delete draft.progress[child.id];
    });
    setEditing(null);
  };

  return (
    <>
      {data.children.map(child => (
        <section key={child.id} class="card child-card">
          {editing === child.id ? (
            <ProfileForm initial={child} onSave={profile => save(child.id, profile)} onCancel={() => setEditing(null)} onDelete={() => remove(child)} />
          ) : (
            <div class="child-summary">
              <Emoji emoji={child.avatar} size="lg" />
              <div>
                <h2 dir="auto">{child.name}</h2>
                <p>{t('age', { n: ageOf(child, now()) })} · {t(`band_${effectiveBand(child, now())}`)}</p>
                <p>{child.languages.map(lang => `${t(`lang_${lang}`)} (${t(child.tracks[lang] === 'reading' ? 'trackReading' : 'trackOral')})`).join(' · ')}</p>
              </div>
              <button type="button" onClick={() => setEditing(child.id)}>{t('edit')}</button>
            </div>
          )}
        </section>
      ))}
      {editing === 'new' ? (
        <section class="card">
          <h2>{t('addChild')}</h2>
          <ProfileForm initial={newChild(now())} onSave={profile => save('new', profile)} onCancel={data.children.length ? () => setEditing(null) : undefined} />
        </section>
      ) : (
        <button type="button" class="primary add-child" onClick={() => setEditing('new')}>＋ {t('addChild')}</button>
      )}
    </>
  );
}

function ItemChips({ lang, keys }: { lang: LangCode; keys: string[] }) {
  const items = keys.map(key => safeItem(lang, key)).filter((item): item is Item => !!item);
  return (
    <ul class="chips">
      {items.map(item => (
        <li key={item.key} class="chip">
          {item.kind === 'word' && item.picture && <Picture picture={item.picture} size="sm" />}
          <span lang={lang} dir="auto">{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

export function ProgressTab({ data }: { data: AppData }) {
  const t = useT();
  const uiLang = useUiLang();
  const { now } = useServices();
  return (
    <>
      {data.children.map(child => {
        const progress = data.progress[child.id];
        return (
          <section key={child.id} class="card">
            <h2 class="child-heading"><Emoji emoji={child.avatar} size="md" /> <span dir="auto">{child.name}</span></h2>
            <p class="stats">
              <span>⏱️ {t('timeToday')} : {t('minutes', { n: minutes(secondsOn(progress, now())) })}</span>
              <span>📅 {t('timeWeek')} : {t('minutes', { n: minutes(secondsLastDays(progress, now(), 7)) })}</span>
            </p>
            {child.languages.map(lang => {
              const langProgress = progress?.byLang[lang];
              const worlds = curriculumFor(child, lang, now(), data.parent?.uiLang);
              const lessons = worlds.flatMap(world => world.lessons);
              const done = lessons.filter(lesson => (langProgress?.lessons[lesson.id]?.stars ?? 0) > 0).length;
              const stars = lessons.reduce((sum, lesson) => sum + (langProgress?.lessons[lesson.id]?.stars ?? 0), 0);
              const next = nextLesson(worlds, langProgress, child.unlockAll);
              const known = knownItems(langProgress);
              const weak = weakItems(langProgress, 20);
              return (
                <div key={lang} class="language-progress">
                  <h3>{t(`lang_${lang}`)}</h3>
                  {!langProgress ? <p class="hint">{t('noActivity')}</p> : (
                    <>
                      <div class="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={lessons.length} aria-valuenow={done}>
                        <span style={{ width: `${(done / Math.max(1, lessons.length)) * 100}%` }} />
                      </div>
                      <p class="stats">
                        <span>📘 {t('lessonsDone')} : {done} / {lessons.length}</span>
                        <span>★ {t('stars')} : {stars}</span>
                        <span>✅ {t('known')} : {known.length}</span>
                      </p>
                      {weak.length > 0 && (<><h4>{t('toReview')}</h4><ItemChips lang={lang} keys={weak} /></>)}
                    </>
                  )}
                  <p>
                    <strong>{t('nextStep')} : </strong>
                    {next ? <span>{next.world.title[uiLang]} — {next.world.lessons.indexOf(next.lesson) + 1}</span> : t('allDone')}
                  </p>
                </div>
              );
            })}
            {progress?.geo && (
              <div class="language-progress">
                <h3>{t('geography')}</h3>
                <p class="stats">
                  <span>📘 {t('lessonsDone')} : {Object.values(progress.geo.lessons).filter(lesson => lesson.stars > 0).length}</span>
                  <span>★ {t('stars')} : {Object.values(progress.geo.lessons).reduce((sum, lesson) => sum + lesson.stars, 0)}</span>
                  <span>✅ {t('known')} : {knownItems(progress.geo).length}</span>
                </p>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
