import { useState } from 'preact/hooks';
import { useServices, useT, useUiLang } from '../app/context';
import type { UiLang } from '../content/types';
import { newId } from '../core/data';
import { Keypad } from './ParentGate';
import { newChild, ProfileForm } from './ProfileForm';

type Step = 'language' | 'pin' | 'confirm' | 'child';

/** First launch: parent language, optional PIN, first child. */
export function Onboarding({ onDone }: { onDone(): void }) {
  const t = useT();
  const uiLang = useUiLang();
  const { store, now } = useServices();
  const [step, setStep] = useState<Step>('language');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(false);

  const chooseLanguage = (lang: UiLang) => {
    store.update(draft => { draft.parent = { uiLang: lang, pin: null }; });
    setStep('pin');
  };

  return (
    <main class="screen onboarding">
      <img class="logo big" src={`${import.meta.env.BASE_URL}brand/brand-logo.png`} alt={t('appName')} />
      {step === 'language' && (
        <section class="card narrow">
          <h1>{t('welcomeTitle')}</h1>
          <p>{t('welcomeText')}</p>
          <h2>{t('chooseUiLang')}</h2>
          <div class="choice-list">
            {(['fr', 'ar', 'en'] as const).map(lang => (
              <button key={lang} type="button" class={lang === uiLang ? 'primary' : ''} lang={lang} onClick={() => chooseLanguage(lang)}>
                {t(`ui_${lang}`)}
              </button>
            ))}
          </div>
        </section>
      )}
      {step === 'pin' && (
        <section class="card narrow">
          <h1>{t('pinTitle')}</h1>
          <p class="hint">{t('pinHelp')}</p>
          <Keypad value={pin} onChange={setPin} masked onSubmit={() => pin.length === 4 && setStep('confirm')} />
          <button type="button" class="link" onClick={() => setStep('child')}>{t('skip')}</button>
        </section>
      )}
      {step === 'confirm' && (
        <section class="card narrow">
          <h1>{t('pinConfirm')}</h1>
          <Keypad value={confirm} onChange={value => { setConfirm(value); setError(false); }} masked onSubmit={() => {
            if (confirm !== pin) {
              setError(true);
              setConfirm('');
              return;
            }
            store.update(draft => { if (draft.parent) draft.parent.pin = pin; });
            setStep('child');
          }} />
          {error && <p class="error" role="alert">{t('pinMismatch')}</p>}
        </section>
      )}
      {step === 'child' && (
        <section class="card">
          <h1>{t('firstChild')}</h1>
          <ProfileForm initial={newChild(now())} onSave={profile => {
            const id = newId();
            store.update(draft => {
              draft.children.push({ ...profile, id, createdAt: now().toISOString() });
              draft.progress[id] = { byLang: {}, seconds: {} };
            });
            onDone();
          }} />
        </section>
      )}
    </main>
  );
}
