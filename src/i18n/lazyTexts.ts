// Texts that load with the page they are for, one file per language, so that the start does not carry them.
import { use, useMemo } from 'react';
import { useSharedTexts } from './context';
import type { Language } from './languages';
import { createTranslate, type TranslateFrom, type Translation } from './messages';

export interface LazyTexts<English> {
  /** Loads them ahead, so that nothing waits; after a failure it tries again. */
  readonly load: (language: Language) => Promise<Translation<English>>;
  /** `t` for these texts in the active language. Needs a Suspense around it: they may still be loading. */
  readonly useTranslate: () => TranslateFrom<English>;
}

export function createLazyTexts<English>(
  files: Readonly<Record<Language, () => Promise<{ readonly texts: Translation<English> }>>>,
): LazyTexts<English> {
  /** Also those that failed, as with `lazy`: asking again on every render would never end without a connection. */
  const loads = new Map<Language, Promise<Translation<English>>>();

  const failed = new Set<Language>();

  const get = (language: Language): Promise<Translation<English>> => {
    const known = loads.get(language);
    if (known !== undefined) {
      return known;
    }
    const loading = files[language]().then(({ texts }) => {
      // How React marks a promise whose value it has: then `use` gives it at once, instead of waiting once more.
      Object.assign(loading, { status: 'fulfilled', value: texts });
      return texts;
    });
    loading.catch(() => failed.add(language));
    loads.set(language, loading);
    return loading;
  };

  const load = (language: Language): Promise<Translation<English>> => {
    if (failed.delete(language)) {
      loads.delete(language);
    }
    return get(language);
  };

  const useTranslate = (): TranslateFrom<English> => {
    const { language, formatNumber } = useSharedTexts();
    // Always `use`: React renders again when the texts are there, and must find the same hooks then.
    const catalogue = use(get(language));
    return useMemo(() => createTranslate<English>(language, catalogue, formatNumber), [language, catalogue, formatNumber]);
  };

  return { load, useTranslate };
}
