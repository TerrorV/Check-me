import { createLanguageLoader } from './loader';

// One chunk per language, downloaded when it is used; the service worker precaches them all, so switching works offline.
export const languageLoader = createLanguageLoader({
  en: () => import('./language-en'),
  bg: () => import('./language-bg'),
  es: () => import('./language-es'),
});

export const loadLanguage = languageLoader.load;
