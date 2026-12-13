// Client-side model of a Checkme list, shaped after docs/api-v2.md in Checkme.API.
// Screens talk only to `ListStore`: SyncedListStore in the app (IndexedDB + v2 API), MemoryListStore in tests.

export type ItemState = 'outstanding' | 'done';
export type Unit = 'pcs' | 'g' | 'kg' | 'ml' | 'l';

export interface Item {
  readonly id: string;
  readonly name: string;
  readonly state: ItemState;
  readonly quantity?: number;
  readonly unit?: Unit;
  readonly updatedAt: string;
}

/** Live (not removed) items in the order the list keeps them. */
export interface ListView {
  readonly id: string;
  readonly version: number;
  readonly items: readonly Item[];
}

export type Op =
  | { readonly opId: string; readonly type: 'add'; readonly itemId: string; readonly name: string }
  | { readonly opId: string; readonly type: 'rename'; readonly itemId: string; readonly name: string }
  | { readonly opId: string; readonly type: 'setState'; readonly itemId: string; readonly state: ItemState }
  | { readonly opId: string; readonly type: 'remove'; readonly itemId: string };

export type OpStatus = 'applied' | 'duplicate' | 'merged' | 'noop' | 'rejected';
export type RejectReason = 'name_taken' | 'not_found' | 'invalid_name';

export interface OpResult {
  readonly opId: string;
  readonly status: OpStatus;
  readonly itemId: string;
  readonly reason?: RejectReason;
}

export const maxNameLength = 200;

/** What every screen needs from a list store. All actions apply to the open list. */
export interface ListStore {
  /** Subscribe to changes of the open list (for useSyncExternalStore). Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** The open list, or null before the first open/create. Same object until something changes. */
  getList(): ListView | null;
  /** Open a list by ID and make it the current one. */
  open(listId: string): Promise<ListView>;
  /** Create a new empty list and make it the current one. */
  create(): Promise<ListView>;
  add(name: string): Promise<OpResult>;
  rename(itemId: string, name: string): Promise<OpResult>;
  setState(itemId: string, state: ItemState): Promise<OpResult>;
  remove(itemId: string): Promise<OpResult>;
}
