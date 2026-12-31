import { createLazyTexts } from '../../i18n/lazyTexts';
import type { texts as english } from '../../i18n/money/en';

const money = createLazyTexts<typeof english>({
  en: () => import('../../i18n/money/en'),
  bg: () => import('../../i18n/money/bg'),
  es: () => import('../../i18n/money/es'),
});

/** `t` for the texts of “Money” in the active language. Needs a Suspense around it: they may still be loading. */
export const useMoneyTexts = money.useTranslate;
