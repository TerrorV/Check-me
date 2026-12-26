// Which store each list is shopped in, on this device only (stores-v2.md: a list and a store never refer to each other).
import { ownedName } from '../deviceOwner';
import { isListId as isGuid } from '../routing/shareLink';

export const listStoresKey = 'checkme.listStores';

/** The lists used longest ago go first beyond this. */
const maxEntries = 100;

function read(): Map<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ownedName(listStoresKey)) ?? '[]');
    const pairs = Array.isArray(value) ? value : [];
    return new Map(
      pairs.filter(
        (pair): pair is [string, string] =>
          Array.isArray(pair) && pair.length === 2 && pair.every((part) => typeof part === 'string' && isGuid(part)),
      ),
    );
  } catch {
    return new Map();
  }
}

/** The store chosen for a list, or null. This device may have forgotten that store since. */
export function readListStore(listId: string): string | null {
  return read().get(listId) ?? null;
}

export function writeListStore(listId: string, storeId: string | null): void {
  const chosen = read();
  chosen.delete(listId); // so that it goes to the end, as the newest
  if (storeId !== null) {
    chosen.set(listId, storeId);
  }
  try {
    localStorage.setItem(ownedName(listStoresKey), JSON.stringify([...chosen].slice(-maxEntries)));
  } catch {
    // Storage can be unavailable or full; the choice then lasts while the list is on screen.
  }
}
