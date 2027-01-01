// What this device remembers about a store for itself. None of it is in the contract (stores-v2.md), so nobody else sees it.
import { ownedName } from '../deviceOwner';
import { isListId as isGuid } from '../routing/shareLink';
import { maxAisle } from './aisles';

export const storeNotesKey = 'checkme.storeNotes';

/** The stores changed longest ago go first beyond this. */
const maxEntries = 100;

/** The two maps a store can have while shopping. */
export type MapKind = 'aisles' | 'layout';

export interface StoreNotes {
  /** How many aisles the user said there are; the sections only know the ones they are in. */
  readonly aisles?: number;
  /** The map to show where a store has both. */
  readonly map?: MapKind;
}

function checked(value: unknown): StoreNotes {
  const { aisles, map } = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  return {
    ...(Number.isInteger(aisles) && (aisles as number) >= 1 && (aisles as number) <= maxAisle && { aisles: aisles as number }),
    ...((map === 'aisles' || map === 'layout') && { map }),
  };
}

function read(): Map<string, StoreNotes> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ownedName(storeNotesKey)) ?? '[]');
    return new Map(
      (Array.isArray(value) ? value : [])
        .filter((pair): pair is [string, unknown] => Array.isArray(pair) && typeof pair[0] === 'string' && isGuid(pair[0]))
        .map(([id, notes]) => [id, checked(notes)]),
    );
  } catch {
    return new Map();
  }
}

export function readStoreNotes(storeId: string): StoreNotes {
  return read().get(storeId) ?? {};
}

export function writeStoreNotes(storeId: string, notes: StoreNotes): void {
  const all = read();
  const merged = { ...all.get(storeId), ...notes };
  all.delete(storeId); // so that it goes to the end, as the newest
  all.set(storeId, merged);
  try {
    localStorage.setItem(ownedName(storeNotesKey), JSON.stringify([...all].slice(-maxEntries)));
  } catch {
    // Storage can be unavailable or full; the choice then lasts while the screen is open.
  }
}
