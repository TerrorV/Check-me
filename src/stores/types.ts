// Client-side model of a store: a shop with its sections in walking order (docs/stores-v2.md in Checkme.API).
// Not to be confused with src/store/, which keeps the lists.
import type { components } from '../api/schema';
import type { MapBox, StoreMap } from './storeMap';

type Schemas = components['schemas'];

/** `box` is the section's place on the store's map; without it the section is not drawn. `aisle` is the number of its aisle, if it is in one. */
export type Section = Readonly<Schemas['SectionDto']>;
export type Placement = Readonly<Schemas['PlacementDto']>;

/** What a store holds. Section order is walking order; the order of placements has no meaning. */
export interface StoreContent {
  readonly name: string;
  readonly sections: readonly Section[];
  readonly placements: readonly Placement[];
  readonly map?: StoreMap;
}

/** One change to a store; an op is a change with an `opId`. */
export type StoreChange =
  | { readonly type: 'renameStore'; readonly name: string }
  /** Adds at the end. */
  | { readonly type: 'addSection'; readonly sectionId: string; readonly name: string }
  | { readonly type: 'renameSection'; readonly sectionId: string; readonly name: string }
  /** Without `beforeSectionId`: to the end. */
  | { readonly type: 'moveSection'; readonly sectionId: string; readonly beforeSectionId?: string }
  /** Its placements go too. */
  | { readonly type: 'removeSection'; readonly sectionId: string }
  /** Remembers the section of the item with this name, in place of an earlier one. Without `barcode` it keeps the one it has. */
  | { readonly type: 'place'; readonly name: string; readonly barcode?: string; readonly sectionId: string }
  /** Replaces the whole map, entrance included; the boxes stay. Without `map` it goes, with every box. */
  | { readonly type: 'setMap'; readonly map?: StoreMap }
  /** Without `box` the section is taken off the map. */
  | { readonly type: 'setBox'; readonly sectionId: string; readonly box?: MapBox }
  /** Without `aisle` the section is in no aisle any more. */
  | { readonly type: 'setAisle'; readonly sectionId: string; readonly aisle?: number };

export type StoreOp = StoreChange & { readonly opId: string };

export type StoreRejectReason = 'invalid_name' | 'name_taken' | 'not_found' | 'store_full' | 'no_map' | 'out_of_bounds';

/** What a change does here; the server has the last word when it gets the op. */
export type StoreChangeResult =
  | { readonly status: 'applied' | 'noop' }
  | { readonly status: 'rejected'; readonly reason: StoreRejectReason };

/** A change that looked fine here and that the server did not accept. */
export interface RefusedChange {
  readonly opId: string;
  readonly type: StoreChange['type'];
  /** The name the change was to give, or that of the section whose place on the map, or whose aisle, it was to change. */
  readonly name?: string;
  /** From the server; absent when it called the change malformed. */
  readonly reason?: string;
}

export interface StoreView extends StoreContent {
  readonly id: string;
  /**
   * `ready`: there is content to show, also offline. Without content yet: `loading`, `unreachable`
   * (tried again by itself), `unknown` (the server has no such store, or not for this person) or `membersOnly` (one has
   * to sign in first).
   */
  readonly state: 'ready' | 'loading' | 'unreachable' | 'unknown' | 'membersOnly';
  /** Content is shown, but the server no longer has the store or does not open it: changes stay on this device. */
  readonly gone: boolean;
  /** Made here and not on the server yet, so its link does not work for others. */
  readonly onlyHere: boolean;
  /** Changes the server has not confirmed yet. */
  readonly unsent: number;
  readonly refused: readonly RefusedChange[];
}

/** Limits of stores-v2.md. */
export const maxStoreNameLength = 100;
export const maxSectionNameLength = 60;
export const maxSections = 100;
export const maxPlacements = 2000;
