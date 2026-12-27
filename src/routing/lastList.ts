import { ownedName } from '../deviceOwner';
import { isListId } from './shareLink';

/** Browser-local pointer to the last open list. Not the legacy `list` key, whose data is ignored. */
export const lastListKey = 'checkme.lastListId';

/** @param owner Whose; left out: that of whoever's data the page works with (deviceOwner.ts). */
export function readLastListId(owner?: string | null): string | null {
  try {
    const value = localStorage.getItem(ownedName(lastListKey, owner));
    return value !== null && isListId(value) ? value : null;
  } catch {
    return null;
  }
}

/** The list can no longer be opened. */
export function forgetLastListId(listId: string, owner?: string | null): void {
  if (readLastListId(owner) === listId) {
    localStorage.removeItem(ownedName(lastListKey, owner));
  }
}

export function writeLastListId(listId: string): void {
  try {
    localStorage.setItem(ownedName(lastListKey), listId);
  } catch {
    // Storage can be unavailable (private mode); the share link still works.
  }
}
