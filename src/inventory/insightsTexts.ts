// The texts of "Insights" load with the page, one file per language, so that the start does not carry them.
import { use, useMemo } from 'react';
import { useTexts } from '../i18n/context';
import type { texts as english } from '../i18n/insights/en';
import type { Language } from '../i18n/languages';
import { createTranslate, type TranslateFrom, type Translation } from '../i18n/messages';

type Catalogue = Translation<typeof english>;

const files: Readonly<Record<Language, () => Promise<{ readonly texts: Catalogue }>>> = {
  en: () => import('../i18n/insights/en'),
  bg: () => import('../i18n/insights/bg'),
  es: () => import('../i18n/insights/es'),
};

const loaded = new Map<Language, Catalogue>();
/** Also those that failed, as with `lazy`: asking again on every render would never end without a connection. */
const loads = new Map<Language, Promise<Catalogue>>();

export function loadInsightsTexts(language: Language): Promise<Catalogue> {
  const load =
    loads.get(language) ??
    files[language]().then(({ texts }) => {
      loaded.set(language, texts);
      return texts;
    });
  loads.set(language, load);
  return load;
}

export type TranslateInsights = TranslateFrom<typeof english>;

/** `t` for the texts of "Insights" in the active language. Needs a Suspense around it: they may still be loading. */
export function useInsightsTexts(): TranslateInsights {
  const { language, formatNumber } = useTexts();
  const catalogue = loaded.get(language) ?? use(loadInsightsTexts(language));
  return useMemo(() => createTranslate<typeof english>(language, catalogue, formatNumber), [language, catalogue, formatNumber]);
}
