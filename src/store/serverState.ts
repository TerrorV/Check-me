import type { ChangesResponse, ListDto } from '../api/client';
import type { Item } from './types';

/**
 * What the client last heard from the server about one list. The screen shows this plus
 * the outbox ops not yet confirmed (see SyncedListStore), so a server change never drops a queued op.
 */
export interface ServerState {
  /** Server version this state reflects; null until the list was first fetched. */
  readonly version: number | null;
  readonly items: readonly Item[];
  /** Items the server removed; their IDs never come back (api-v2.md rule 6). */
  readonly removedIds: ReadonlySet<string>;
}

export const unknownServerState: ServerState = { version: null, items: [], removedIds: new Set() };

/** Replaces the state with a full list from `GET /lists/{id}` (first open, or after `410`). */
export function fromList(state: ServerState, list: ListDto): ServerState {
  return { version: list.version, items: list.items, removedIds: state.removedIds };
}

/** Applies `GET /lists/{id}/changes` to the state. Changes at or below the known version are skipped. */
export function applyChanges(state: ServerState, response: ChangesResponse): ServerState {
  const known = state.version ?? -1;
  let items = state.items;
  let removedIds = state.removedIds;
  for (const change of response.changes) {
    if (change.version <= known) {
      continue;
    }
    const item: Item = change.item;
    if (change.kind === 'removed') {
      items = items.filter((x) => x.id !== item.id);
      removedIds = new Set(removedIds).add(item.id);
    } else if (items.some((x) => x.id === item.id)) {
      items = items.map((x) => (x.id === item.id ? item : x));
    } else {
      items = [...items, item];
    }
  }
  return { version: Math.max(known, response.version), items, removedIds };
}
