import type { ReactNode } from 'react';
import { LanguagesOf } from './LanguagesOf';
import { languageLoader } from './load';

/** The app in the user's language. The portal for businesses has its own (src/business/texts.ts). */
export function LanguageProvider({ children }: { readonly children: ReactNode }) {
  return <LanguagesOf loader={languageLoader}>{children}</LanguagesOf>;
}
