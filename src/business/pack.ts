import type { Localization } from '@mui/material/locale';
import type { texts as business } from '../i18n/business/en';
import type { LanguagePack, SharedMessages, Translation } from '../i18n/messages';

export type BusinessMessages = SharedMessages & typeof business;

/**
 * A language of the portal. The context both apps share (i18n/context.ts) is typed with the texts of the first app; here
 * only those of `BusinessMessages` are there, and `useBusinessTexts` and `useSharedTexts` give no others.
 */
export function packOf(messages: Translation<BusinessMessages>, mui: Localization): LanguagePack {
  return { messages: messages as unknown as LanguagePack['messages'], mui };
}
