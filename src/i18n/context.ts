import { createContext, useContext } from 'react';
import type { Language } from './languages';
import type { SharedMessages, Texts, TranslateFrom } from './messages';

export interface LanguageContextValue {
  readonly texts: Texts;
  /** Switches and keeps the choice on this device. False: the language could not be loaded and nothing changed. */
  readonly setLanguage: (language: Language) => Promise<boolean>;
}

export const LanguageContext = createContext<LanguageContextValue | null>(null);

export function useLanguage(): LanguageContextValue {
  const value = useContext(LanguageContext);
  if (value === null) {
    throw new Error('useLanguage needs a LanguageProvider');
  }
  return value;
}

/** The texts in the active language: `const { t } = useTexts()`. */
export function useTexts(): Texts {
  return useLanguage().texts;
}

export interface SharedTexts extends Omit<Texts, 't'> {
  readonly t: TranslateFrom<SharedMessages>;
}

/** The same for a component that both apps use: only the texts that the portal for businesses has too (i18n/shared). */
export function useSharedTexts(): SharedTexts {
  return useTexts();
}
