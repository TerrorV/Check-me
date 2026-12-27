import type { Texts } from '../i18n/messages';
import type { HouseholdDocument } from './api';

/** Items of a list named to tell it from the others. */
const namedItems = 3;

/** What tells a list without a name from others: "milk, bread, eggs and 2 more". */
export function describeItems(items: readonly string[], { t, formatList }: Texts): string {
  return items.length <= namedItems
    ? formatList(items)
    : t('documents.loose.more', { items: items.slice(0, namedItems).join(', '), count: items.length - namedItems });
}

/** Under the name of a list or a store: who can open it, and whether what is ticked on it goes to the inventory. */
export function describeDocument({ access, feedsInventory }: HouseholdDocument, { t }: Texts): string {
  const who = t(access === 'link' ? 'documents.link' : 'documents.members');
  return __FEATURE_INVENTORY__ && feedsInventory ? `${who} · ${t('inventory.feeds')}` : who;
}
