import type { Language } from './languages';
import { createTexts, type LanguagePack, type Texts } from './messages';

// One chunk per language, downloaded when it is used; the service worker precaches them all, so switching works offline.
const packs: Readonly<Record<Language, () => Promise<{ readonly pack: LanguagePack }>>> = {
  en: () => import('./language-en'),
  bg: () => import('./language-bg'),
  es: () => import('./language-es'),
};

const loaded = new Map<Language, Texts>();

/** The texts when they are already here, else null. */
export function loadedLanguage(language: Language): Texts | null {
  return loaded.get(language) ?? null;
}

export async function loadLanguage(language: Language): Promise<Texts> {
  const texts = loaded.get(language) ?? createTexts(language, (await packs[language]()).pack);
  loaded.set(language, texts);
  return texts;
}

/** The first of these languages that can be loaded; rejects when none can. */
export async function loadFirst(candidates: readonly Language[]): Promise<Texts> {
  let failure: unknown;
  for (const language of candidates) {
    try {
      return await loadLanguage(language);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}
