// The languages the app's own texts exist in (PLAN.md D18), and which one a start uses.
import { brand } from '../brand';

/** Each language by its own name, in the order of the language menu. */
export const languageNames = {
  en: 'English',
  bg: 'Български',
  es: 'Español',
} as const;

export type Language = keyof typeof languageNames;

export const languages = Object.keys(languageNames) as readonly Language[];

/** The user's choice, in this browser only. */
export const languageKey = 'checkme.language';

/** The language of a BCP 47 tag such as `es-MX`, or null when the app has no texts in it. */
export function languageOf(tag: string): Language | null {
  const base = tag.toLowerCase().split('-')[0];
  return languages.find((language) => language === base) ?? null;
}

function chosenLanguage(): Language | null {
  try {
    return languageOf(localStorage.getItem(languageKey) ?? '');
  } catch {
    return null;
  }
}

export function rememberLanguage(language: Language): void {
  try {
    localStorage.setItem(languageKey, language);
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts until the page is closed.
  }
}

/** The user's choice on this device, else the first of the browser's languages the app has, else the brand's, else English. */
export function startLanguage(
  browserLanguages: readonly string[] = navigator.languages,
  brandLanguage: string = brand.language,
): Language {
  const known = [...browserLanguages, brandLanguage].map(languageOf).find((language) => language !== null);
  return chosenLanguage() ?? known ?? 'en';
}
