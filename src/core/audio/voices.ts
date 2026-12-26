import type { SpeechLang } from '../../content/types';

export interface VoiceLike {
  name: string;
  lang: string;
  voiceURI: string;
  localService: boolean;
}

const REGION_RANK: Record<SpeechLang, Record<string, number>> = {
  ar: { 'ar-SA': 9, 'ar-EG': 8, ar: 7, 'ar-AE': 6, 'ar-JO': 6, 'ar-MA': 5 },
  en: { 'en-US': 9, 'en-GB': 8, en: 7, 'en-AU': 6, 'en-CA': 6, 'en-IE': 5 },
  fr: { 'fr-FR': 9, fr: 8, 'fr-CA': 7, 'fr-BE': 6, 'fr-CH': 6 },
  es: { 'es-ES': 9, es: 8, 'es-MX': 8, 'es-US': 7, 'es-419': 7, 'es-CO': 6, 'es-AR': 6 }
};

/** Name patterns of browser voices, from the most natural to the most robotic. */
const QUALITY_TIERS: { pattern: RegExp; bonus: number }[] = [
  { pattern: /natural|neural|wavenet/i, bonus: 10 },
  { pattern: /online|network/i, bonus: 7 },
  { pattern: /enhanced|premium|siri/i, bonus: 6 },
  { pattern: /google/i, bonus: 5 },
  { pattern: /espeak|compact|eloquence/i, bonus: -5 }
];

/** Warm or child voices known to suit young learners (Edge Natural voices, Apple voices). */
const PREFERRED: Record<SpeechLang, RegExp> = {
  ar: /zariyah|hamed|salma|shakir|maged|laila|tarik/i,
  en: /\bana\b|jenny|aria|samantha|guy/i,
  fr: /eloise|denise|vivienne|henri|amelie|am[ée]lie|thomas/i,
  es: /elvira|alvaro|ximena|dalia|jorge|m[oó]nica|paulina|helena|laura/i
};

export const DEFAULT_LOCALE: Record<SpeechLang, string> = { ar: 'ar-SA', en: 'en-US', fr: 'fr-FR', es: 'es-ES' };

export const normalizeLang = (lang: string) => {
  const [language, region] = lang.replace('_', '-').split('-');
  return region ? `${language.toLowerCase()}-${region.toUpperCase()}` : language.toLowerCase();
};

const qualityBonus = (voice: VoiceLike) => QUALITY_TIERS.find(tier => tier.pattern.test(voice.name))?.bonus ?? 0;

/** True for the voices that sound natural (neural / online); others tend to sound robotic. */
export const isQualityVoice = (voice: VoiceLike) => qualityBonus(voice) >= 7;

export function scoreVoice(voice: VoiceLike, lang: SpeechLang): number {
  return (REGION_RANK[lang][normalizeLang(voice.lang)] ?? 4) + qualityBonus(voice) + (PREFERRED[lang].test(voice.name) ? 3 : 0);
}

/** Voices for a language, best first. Online voices are accepted: they are often the best ones. */
export function rankVoices(all: readonly VoiceLike[], lang: SpeechLang): VoiceLike[] {
  return all
    .filter(voice => normalizeLang(voice.lang).split('-')[0] === lang)
    .sort((left, right) => scoreVoice(right, lang) - scoreVoice(left, lang) || left.name.localeCompare(right.name));
}
