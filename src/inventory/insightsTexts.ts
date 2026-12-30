import type { texts as english } from '../i18n/insights/en';
import { createLazyTexts } from '../i18n/lazyTexts';
import type { TranslateFrom } from '../i18n/messages';

export type TranslateInsights = TranslateFrom<typeof english>;

const insights = createLazyTexts<typeof english>({
  en: () => import('../i18n/insights/en'),
  bg: () => import('../i18n/insights/bg'),
  es: () => import('../i18n/insights/es'),
});

export const loadInsightsTexts = insights.load;

/** `t` for the texts of "Insights" in the active language. Needs a Suspense around it: they may still be loading. */
export const useInsightsTexts = insights.useTranslate;
