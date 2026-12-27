import type { Texts } from '../i18n/messages';
import type { HouseholdDocument } from './api';

/** Under the name of a list or a store: who can open it, and whether what is ticked on it goes to the inventory. */
export function describeDocument({ access, feedsInventory }: HouseholdDocument, { t }: Texts): string {
  const who = t(access === 'link' ? 'documents.link' : 'documents.members');
  return __FEATURE_INVENTORY__ && feedsInventory ? `${who} · ${t('inventory.feeds')}` : who;
}
