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

/** Also those that failed, as with `lazy`: asking again on every render would never end without a connection. */
const loads = new Map<Language, Promise<Catalogue>>();

export function loadInsightsTexts(language: Language): Promise<Catalogue> {
  const known = loads.get(language);
  if (known !== undefined) {
    return known;
  }
  const load = files[language]().then(({ texts }) => {
    // How React marks a promise whose value it has: then `use` gives it at once, instead of waiting once more.
    Object.assign(load, { status: 'fulfilled', value: texts });
    return texts;
  });
  loads.set(language, load);
  return load;
}

export type TranslateInsights = TranslateFrom<typeof english>;

/** `t` for the texts of "Insights" in the active language. Needs a Suspense around it: they may still be loading. */
export function useInsightsTexts(): TranslateInsights {
  const { language, formatNumber } = useTexts();
  // Always `use`: React renders again when the texts are there, and must find the same hooks then.
  const catalogue = use(loadInsightsTexts(language));
  return useMemo(() => createTranslate<typeof english>(language, catalogue, formatNumber), [language, catalogue, formatNumber]);
}
