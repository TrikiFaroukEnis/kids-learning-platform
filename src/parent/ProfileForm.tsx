import { useState } from 'preact/hooks';
import { useServices, useT } from '../app/context';
import { AGE_BANDS, type AgeBand, type LangCode, type Track } from '../content/types';
import { AVATARS, DEFAULT_TRACKS, LANGS, type ChildProfile, type InstructionLang } from '../core/data';
import { ageOf, bandForAge } from '../core/progress';
import { Emoji } from '../ui/Picture';

const DAILY_MINUTES = [0, 10, 15, 20, 30, 45, 60];

export function newChild(now: Date): Omit<ChildProfile, 'id' | 'createdAt'> {
  return {
    name: '',
    avatar: AVATARS[0],
    birthYear: now.getFullYear() - 6,
    languages: ['ar'],
    tracks: { ...DEFAULT_TRACKS },
    bandOverride: null,
    showMarks: true,
    instructions: 'target',
    dailyMinutes: 0,
    unlockAll: false
  };
}

export function ProfileForm({ initial, onSave, onCancel, onDelete }: {
  initial: Omit<ChildProfile, 'id' | 'createdAt'>;
  onSave(profile: Omit<ChildProfile, 'id' | 'createdAt'>): void;
  onCancel?(): void;
  onDelete?(): void;
}) {
  const t = useT();
  const { now } = useServices();
  const [profile, setProfile] = useState(initial);
  const set = <K extends keyof typeof profile>(key: K, value: (typeof profile)[K]) => setProfile({ ...profile, [key]: value });
  const year = now().getFullYear();
  const years = Array.from({ length: 11 }, (_, index) => year - 3 - index);
  const autoBand = bandForAge(ageOf(profile, now()));

  const toggleLanguage = (lang: LangCode) => {
    const languages = profile.languages.includes(lang) ? profile.languages.filter(item => item !== lang) : [...profile.languages, lang];
    if (languages.length) set('languages', LANGS.filter(item => languages.includes(item)));
  };

  return (
    <form class="profile-form" onSubmit={event => { event.preventDefault(); if (profile.name.trim()) onSave({ ...profile, name: profile.name.trim() }); }}>
      <label>
        <span>{t('childName')}</span>
        <input type="text" value={profile.name} maxLength={40} required dir="auto" autocomplete="off"
          onInput={event => set('name', event.currentTarget.value)} />
      </label>

      <fieldset>
        <legend>{t('avatar')}</legend>
        <div class="avatar-picker">
          {AVATARS.map(avatar => (
            <button key={avatar} type="button" class={avatar === profile.avatar ? 'selected' : ''} aria-pressed={avatar === profile.avatar}
              aria-label={`${t('avatar')} ${avatar}`} onClick={() => set('avatar', avatar)}>
              <Emoji emoji={avatar} size="md" />
            </button>
          ))}
        </div>
      </fieldset>

      <label>
        <span>{t('birthYear')}</span>
        <select value={profile.birthYear} onChange={event => set('birthYear', Number(event.currentTarget.value))}>
          {years.map(value => <option key={value} value={value}>{value} — {t('age', { n: year - value })}</option>)}
        </select>
      </label>

      <label>
        <span>{t('band')}</span>
        <select value={profile.bandOverride ?? ''} onChange={event => {
          const band = (event.currentTarget.value || null) as AgeBand | null;
          setProfile({ ...profile, bandOverride: band, showMarks: (band ?? autoBand) !== '11-12' });
        }}>
          <option value="">{t('bandAuto', { band: t(`band_${autoBand}`) })}</option>
          {AGE_BANDS.map(band => <option key={band} value={band}>{t(`band_${band}`)}</option>)}
        </select>
      </label>

      <fieldset>
        <legend>{t('languages')}</legend>
        {LANGS.map(lang => (
          <div key={lang} class="language-setting">
            <label class="check">
              <input type="checkbox" checked={profile.languages.includes(lang)} onChange={() => toggleLanguage(lang)} />
              <span>{t(`lang_${lang}`)}</span>
            </label>
            {profile.languages.includes(lang) && (
              <div class="radio-row" role="radiogroup" aria-label={t('track')}>
                <span class="hint">{t('track')}</span>
                {(['reading', 'oral'] as Track[]).map(track => (
                  <label key={track} class="radio">
                    <input type="radio" name={`track-${lang}`} checked={profile.tracks[lang] === track}
                      onChange={() => set('tracks', { ...profile.tracks, [lang]: track })} />
                    <span>{t(track === 'reading' ? 'trackReading' : 'trackOral')}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        ))}
      </fieldset>

      {profile.languages.includes('ar') && (
        <label class="check">
          <input type="checkbox" checked={profile.showMarks} onChange={event => set('showMarks', event.currentTarget.checked)} />
          <span>{t('showMarks')}</span>
        </label>
      )}

      <label>
        <span>{t('instructions')}</span>
        <select value={profile.instructions} onChange={event => set('instructions', event.currentTarget.value as InstructionLang)}>
          <option value="target">{t('instructionsTarget')}</option>
          <option value="fr">Français</option>
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </label>

      <label>
        <span>{t('dailyMinutes')}</span>
        <select value={profile.dailyMinutes} onChange={event => set('dailyMinutes', Number(event.currentTarget.value))}>
          {DAILY_MINUTES.map(value => <option key={value} value={value}>{value ? t('minutes', { n: value }) : t('unlimited')}</option>)}
        </select>
      </label>

      <label class="check">
        <input type="checkbox" checked={profile.unlockAll} onChange={event => set('unlockAll', event.currentTarget.checked)} />
        <span>{t('unlockAll')}</span>
      </label>

      <div class="form-actions">
        <button type="submit" class="primary">{t('save')}</button>
        {onCancel && <button type="button" onClick={onCancel}>{t('cancel')}</button>}
        {onDelete && <button type="button" class="danger" onClick={onDelete}>{t('delete')}</button>}
      </div>
    </form>
  );
}
