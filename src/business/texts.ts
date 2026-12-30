import { useSharedTexts, type SharedTexts } from '../i18n/context';
import { createLanguageLoader } from '../i18n/loader';
import type { TranslateFrom } from '../i18n/messages';
import type { BusinessMessages } from './pack';

/** The portal's own chunks, one per language: the texts of both apps and its own. */
export const businessLanguages = createLanguageLoader({
  en: () => import('./language-en'),
  bg: () => import('./language-bg'),
  es: () => import('./language-es'),
});

export interface BusinessTexts extends Omit<SharedTexts, 't'> {
  readonly t: TranslateFrom<BusinessMessages>;
}

export function useBusinessTexts(): BusinessTexts {
  return useSharedTexts() as unknown as BusinessTexts;
}
