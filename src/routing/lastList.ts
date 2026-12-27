import { ownedName } from '../deviceOwner';
import { isListId } from './shareLink';

/** Browser-local pointer to the last open list. Not the legacy `list` key, whose data is ignored. */
export const lastListKey = 'checkme.lastListId';

export function readLastListId(): string | null {
  try {
    const value = localStorage.getItem(ownedName(lastListKey));
    return value !== null && isListId(value) ? value : null;
  } catch {
    return null;
  }
}

/** The list can no longer be opened. */
export function forgetLastListId(listId: string): void {
  if (readLastListId() === listId) {
    localStorage.removeItem(ownedName(lastListKey));
  }
}

export function writeLastListId(listId: string): void {
  try {
    localStorage.setItem(ownedName(lastListKey), listId);
  } catch {
    // Storage can be unavailable (private mode); the share link still works.
  }
}
