import { useMemo, type ReactNode } from 'react';
import { LanguageContext, useLanguage } from '../i18n/context';
import { createLazyTexts } from '../i18n/lazyTexts';
import type { Translate, Translation } from '../i18n/messages';
import type { texts as inventory } from '../i18n/inventory/en';
import type { texts as scan } from '../i18n/scan/en';
import type { texts as business } from '../i18n/business/en';
import { useBusinessTexts } from './texts';

/** The texts of the pages about the stock, which are those of the first app: they load with these pages, not with the start. */
type StockMessages = typeof inventory & typeof scan;

const scanning = {
  en: () => import('../i18n/scan/en'),
  bg: () => import('../i18n/scan/bg'),
  es: () => import('../i18n/scan/es'),
};

/** A portal that cannot scan has no texts for it; nothing there asks for them. */
async function together(of: Promise<{ readonly texts: Translation<typeof inventory> }>, language: keyof typeof scanning): Promise<{ readonly texts: Translation<StockMessages> }> {
  const [stock, more] = await Promise.all([of, __FEATURE_SCAN__ ? scanning[language]() : { texts: {} }]);
  return { texts: { ...stock.texts, ...more.texts } as Translation<StockMessages> };
}

const stockTexts = createLazyTexts<StockMessages>({
  en: () => together(import('../i18n/inventory/en'), 'en'),
  bg: () => together(import('../i18n/inventory/bg'), 'bg'),
  es: () => together(import('../i18n/inventory/es'), 'es'),
});

/** Said here in other words: nobody at a counter knows what InventoryService is, and a business is not a household. */
const reworded: Partial<Record<keyof StockMessages, keyof typeof business>> = {
  'inventory.failure.server': 'business.problem.server',
  'inventory.failure.other': 'business.problem.other',
  'inventory.failure.noHousehold': 'business.problem.noStock',
  'inventory.failure.notThere': 'business.problem.noStock',
  'inventory.failure.repeated': 'business.problem.repeated',
};

/** Gives what is in it the texts of the inventory and the scanner as well, through `useTexts`. Needs a Suspense around it. */
export function StockTexts({ children }: { readonly children: ReactNode }) {
  const language = useLanguage();
  const { t: own } = useBusinessTexts();
  const t = stockTexts.useTranslate();
  const value = useMemo(() => {
    const say = (key: string, params?: Readonly<Record<string, string | number>>): string => {
      const said = reworded[key as keyof StockMessages] ?? key;
      return ((/^(?:inventory|scan)\./.test(said) ? t : own) as (key: string, params?: Readonly<Record<string, string | number>>) => string)(said, params);
    };
    return { ...language, texts: { ...language.texts, t: say as Translate } };
  }, [language, own, t]);
  return <LanguageContext value={value}>{children}</LanguageContext>;
}
