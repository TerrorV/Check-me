// Which list something from the inventory section is added to: the one whose ticked items come back to the inventory.
import { readLastListId } from '../routing/lastList';
import type { ListStore } from '../store/types';

/** A list of the household that is still open. */
export interface HouseholdList {
  readonly id: string;
  readonly name: string;
  readonly feedsInventory: boolean;
  /** Who can open it: only the members, or anyone with its link. */
  readonly access?: 'members' | 'link';
}

/**
 * The open list if it feeds the inventory, else the oldest one that does, as InventoryService does with items to reorder;
 * else any. Null when the household has none.
 */
export function shoppingListOf(lists: readonly HouseholdList[], openId: string | undefined): HouseholdList | null {
  const open = lists.find((list) => list.id === openId);
  return open?.feedsInventory === true ? open : (lists.find((list) => list.feedsInventory) ?? open ?? lists[0] ?? null);
}

/**
 * Adds an item to a list, which is the open one from then on; also offline. An item that is there comes back if it was done.
 * @param listId Null without accounts: the list the user had open last, or a new one.
 */
export async function addToShoppingList(store: ListStore, listId: string | null, name: string): Promise<void> {
  const wanted = listId ?? store.getList()?.id ?? readLastListId();
  if (wanted === null) {
    await store.create();
  } else if (store.getList()?.id !== wanted) {
    await store.open(wanted);
  }
  await store.add(name);
}
