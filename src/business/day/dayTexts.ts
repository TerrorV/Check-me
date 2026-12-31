import { createLazyTexts } from '../../i18n/lazyTexts';
import type { TranslateFrom } from '../../i18n/messages';
import type { texts as english } from '../../i18n/day/en';

export type TranslateDay = TranslateFrom<typeof english>;

const day = createLazyTexts<typeof english>({
  en: () => import('../../i18n/day/en'),
  bg: () => import('../../i18n/day/bg'),
  es: () => import('../../i18n/day/es'),
});

/** `t` for the texts of “Today” in the active language. Needs a Suspense around it: they may still be loading. */
export const useDayTexts = day.useTranslate;
