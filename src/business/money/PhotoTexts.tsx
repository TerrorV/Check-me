import { useMemo, type ReactNode } from 'react';
import { LanguageContext, useLanguage } from '../../i18n/context';
import { createLazyTexts } from '../../i18n/lazyTexts';
import type { Translate } from '../../i18n/messages';
import type { texts as recognition } from '../../i18n/recognition/en';

const photoTexts = createLazyTexts<typeof recognition>({
  en: () => import('../../i18n/recognition/en'),
  bg: () => import('../../i18n/recognition/bg'),
  es: () => import('../../i18n/recognition/es'),
});

/** Gives what is in it the texts of photo recognition as well, through `useTexts`, as `StockTexts` does with those of the stock. */
export function PhotoTexts({ children }: { readonly children: ReactNode }) {
  const language = useLanguage();
  const { t: outer } = language.texts;
  const t = photoTexts.useTranslate();
  const value = useMemo(() => {
    const say = (key: string, params?: Readonly<Record<string, string | number>>): string =>
      ((key.startsWith('recognition.') ? t : outer) as (key: string, params?: Readonly<Record<string, string | number>>) => string)(key, params);
    return { ...language, texts: { ...language.texts, t: say as Translate } };
  }, [language, outer, t]);
  return <LanguageContext value={value}>{children}</LanguageContext>;
}
