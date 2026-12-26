import { useEffect } from 'preact/hooks';
import { PACKS } from '../content';
import { GEO_PHRASES } from '../content/geo';
import { geoLanguage } from './lessons';
import type { LangCode, Tone } from '../content/types';
import { useData, useServices, useT } from '../app/context';
import type { Navigate } from '../app/routes';
import { Emoji } from '../ui/Picture';

export function ChildHome({ go }: { go: Navigate }) {
  const data = useData();
  const t = useT();
  const { audio } = useServices();

  useEffect(() => () => audio.stop(), []);

  const open = (childId: string) => {
    audio.unlock();
    const child = data.children.find(candidate => candidate.id === childId)!;
    const first = PACKS[child.languages[0]];
    void audio.say({ text: first.phrases.hello.replace('{x}', child.name), lang: first.speechLang });
    go(child.languages.length === 1 ? { name: 'map', childId, lang: child.languages[0] } : { name: 'languages', childId });
  };

  return (
    <main class="screen child-home">
      <header class="topbar">
        <img class="logo" src={`${import.meta.env.BASE_URL}brand/brand-logo.png`} alt={t('appName')} />
        <button type="button" class="icon-button parent-lock" onClick={() => go({ name: 'gate' })} aria-label={t('parentSpace')} title={t('parentSpace')}>
          <span aria-hidden="true">🔒</span>
        </button>
      </header>
      <h1 class="child-title">{t('whoPlays')}</h1>
      {data.children.length === 0 && <p class="empty">{t('noChildren')}</p>}
      <div class="avatars">
        {data.children.map(child => (
          <button key={child.id} type="button" class="avatar-button" onClick={() => open(child.id)}>
            <Emoji emoji={child.avatar} size="xl" />
            <span class="avatar-name" dir="auto">{child.name}</span>
          </button>
        ))}
      </div>
    </main>
  );
}

const LANGUAGE_CARDS: Record<LangCode, { glyph: string; name: string; tone: Tone }> = {
  ar: { glyph: 'ع', name: 'العربية', tone: 'green' },
  en: { glyph: 'Aa', name: 'English', tone: 'blue' },
  fr: { glyph: 'Éé', name: 'Français', tone: 'gold' },
  es: { glyph: 'Ññ', name: 'Español', tone: 'terracotta' }
};

export function LanguagePicker({ childId, go }: { childId: string; go: Navigate }) {
  const data = useData();
  const t = useT();
  const { audio } = useServices();
  const child = data.children.find(candidate => candidate.id === childId);
  if (!child) return null;
  const geoLang = geoLanguage(child, data.parent?.uiLang);
  return (
    <main class="screen language-picker">
      <header class="topbar">
        <button type="button" class="icon-button" onClick={() => go({ name: 'home' })} aria-label={t('back')}><span aria-hidden="true">🏠</span></button>
        <span class="who"><Emoji emoji={child.avatar} size="sm" /> <span dir="auto">{child.name}</span></span>
      </header>
      <h1 class="child-title">{t('chooseLanguage')}</h1>
      <div class="language-cards">
        {child.languages.map(lang => {
          const card = LANGUAGE_CARDS[lang];
          return (
            <button key={lang} type="button" class={`language-card tone-${card.tone}`}
              onClick={() => {
                void audio.say({ text: card.name, lang: PACKS[lang].speechLang });
                go({ name: 'map', childId, lang });
              }}>
              <span class="glyph huge" lang={lang}>{card.glyph}</span>
              <span class="language-name" lang={lang}>{card.name}</span>
            </button>
          );
        })}
        <button type="button" class="language-card tone-sky" onClick={() => {
          void audio.say({ text: GEO_PHRASES[geoLang].title, lang: PACKS[geoLang].speechLang });
          go({ name: 'map', childId, lang: geoLang, geo: true });
        }}>
          <Emoji emoji="🌍" size="xl" />
          <span class="language-name" lang={geoLang}>{GEO_PHRASES[geoLang].title}</span>
        </button>
      </div>
    </main>
  );
}
