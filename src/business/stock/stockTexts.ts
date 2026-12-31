import { createLazyTexts } from '../../i18n/lazyTexts';
import type { TranslateFrom } from '../../i18n/messages';
import type { texts as english } from '../../i18n/stock/en';

export type TranslateStock = TranslateFrom<typeof english>;

const stock = createLazyTexts<typeof english>({
  en: () => import('../../i18n/stock/en'),
  bg: () => import('../../i18n/stock/bg'),
  es: () => import('../../i18n/stock/es'),
});

/** `t` for the texts of the page Stock in the active language. Needs a Suspense around it: they may still be loading. */
export const useStockTexts = stock.useTranslate;
