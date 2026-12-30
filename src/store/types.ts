// Client-side model of a Checkme list, shaped after docs/api-v2.md in Checkme.API.
// Screens talk only to `ListStore`: SyncedListStore in the app (IndexedDB + v2 API), MemoryListStore in tests.

export type ItemState = 'outstanding' | 'done';
export type Unit = 'pcs' | 'g' | 'kg' | 'ml' | 'l';

/** Units in the order the picker offers them (api-v2.md `Unit`). */
export const units: readonly Unit[] = ['pcs', 'g', 'kg', 'ml', 'l'];

/** An item's optional amount: `quantity` > 0 with at most 3 decimals; `unit` requires `quantity` (api-v2.md). */
export interface Amount {
  readonly quantity: number;
  readonly unit?: Unit;
}

export interface Item {
  readonly id: string;
  readonly name: string;
  readonly state: ItemState;
  readonly quantity?: number;
  readonly unit?: Unit;
  /** 8 to 14 digits. Two items of a list may carry the same one (api-v2.md). */
  readonly barcode?: string;
  /** The ID of its picture, which `ListStore.loadPicture` takes. */
  readonly picture?: string;
  readonly updatedAt: string;
}

/** A picture that was not saved: `full` when the pictures of the list take all the room there is for them. */
export interface RefusedPicture {
  readonly itemId: string;
  readonly reason: 'full' | 'other';
}

/** `missing`: there is no such picture any more. `unavailable`: it cannot be loaded now; try again later. */
export type LoadedPicture =
  | { readonly state: 'ready'; readonly picture: Blob }
  | { readonly state: 'missing' }
  | { readonly state: 'unavailable' };

/** Live (not removed) items in the order the list keeps them. */
export interface ListView {
  readonly id: string;
  readonly version: number;
  readonly items: readonly Item[];
  /** Made here, and the server does not have it yet. */
  readonly onlyHere?: true;
  /** Why the server does not let the user open it, with accounts (accounts-v1.md): the list is then not to be shown. */
  readonly closed?: ClosedReason;
  /** The server has no list with this ID. Without accounts the first change makes it. */
  readonly missing?: true;
  /** Pictures the server did not take, until the user has read about them; absent for none. */
  readonly refusedPictures?: readonly RefusedPicture[];
}

/** `refused`: it has ended, or it belongs to a household this account is not in. `membersOnly`: one has to sign in first. */
export type ClosedReason = 'refused' | 'membersOnly';

export type Op =
  | {
      readonly opId: string;
      readonly type: 'add';
      readonly itemId: string;
      readonly name: string;
      readonly quantity?: number;
      readonly unit?: Unit;
      readonly barcode?: string;
    }
  | { readonly opId: string; readonly type: 'rename'; readonly itemId: string; readonly name: string }
  | { readonly opId: string; readonly type: 'setState'; readonly itemId: string; readonly state: ItemState }
  /** Both absent clears the amount. */
  | { readonly opId: string; readonly type: 'setQuantity'; readonly itemId: string; readonly quantity?: number; readonly unit?: Unit }
  /** Absent clears the barcode. */
  | { readonly opId: string; readonly type: 'setBarcode'; readonly itemId: string; readonly barcode?: string }
  /** Absent removes the picture. The server has to have it before it gets the op. */
  | { readonly opId: string; readonly type: 'setPicture'; readonly itemId: string; readonly picture?: string }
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
  /**
   * The items of a list as it is now, without opening it: asked of the server, else as this device knows it. None when
   * neither has it, or the user may not open it.
   */
  readItems(listId: string): Promise<readonly Item[]>;
  /** Subscribe to changes of the open list (for useSyncExternalStore). Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** The open list, or null before the first open/create. Same object until something changes. */
  getList(): ListView | null;
  /** Open a list by ID and make it the current one. */
  open(listId: string): Promise<ListView>;
  /** Create a new empty list and make it the current one; `listId` when its ID is given already. */
  create(listId?: string): Promise<ListView>;
  /** Adds an item, optionally with an amount and a barcode; a live item with the same name takes those instead (rule 4). */
  add(name: string, amount?: Amount, barcode?: string): Promise<OpResult>;
  rename(itemId: string, name: string): Promise<OpResult>;
  setState(itemId: string, state: ItemState): Promise<OpResult>;
  /** Sets an item's amount; null clears it. */
  setQuantity(itemId: string, amount: Amount | null): Promise<OpResult>;
  /** Sets an item's barcode; null clears it. */
  setBarcode(itemId: string, barcode: string | null): Promise<OpResult>;
  /**
   * Gives an item this picture instead of the one it has; null removes it. The picture is kept and sent as it is, so it
   * must have been made small and without place and camera data (`preparePicture`). Fails when the device has no room for it.
   * With `listId` it is for that list, also when another one has been opened meanwhile.
   */
  setPicture(itemId: string, picture: Blob | null, listId?: string): Promise<OpResult>;
  /** The picture an item of the open list names. */
  loadPicture(pictureId: string): Promise<LoadedPicture>;
  /**
   * The picture that an item of this name had on the open list before it was removed (PLAN.md D34); null when this device
   * does not have it any more. It is forgotten once an item of this name gets a picture.
   */
  findEarlierPicture(name: string): Promise<Blob | null>;
  /** The user has read which pictures were not saved. */
  dismissRefusedPictures(): void;
  remove(itemId: string): Promise<OpResult>;
}
