import type { Item } from '../store/types';
import type { MapBox } from './storeMap';

/** Where one stops while shopping: a section, or the unsorted items, with what is still to get there. */
export interface Stop {
  readonly id: string;
  readonly name: string;
  /** Its place in walking order, from 1; null for the unsorted items. */
  readonly number: number | null;
  readonly box: MapBox | undefined;
  readonly aisle: number | undefined;
  readonly items: readonly Item[];
  /** The first section in walking order that still has items. */
  readonly next: boolean;
  /** Its aisle, or that the map does not show it; null when there is nothing to say. */
  readonly where: string | null;
  /** How many items are left, whether it is the next one, and `where`. */
  readonly details: string;
}
