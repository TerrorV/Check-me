// What to use soon (PLAN.md D33), ready for the card.
import type { ExpiringStock } from './client';

/** One item with what of it expires soon. */
export interface SoonItem extends Pick<ExpiringStock, 'itemId' | 'itemName' | 'unit' | 'locations'> {
  /** The oldest first: whatever is used is taken from that one. */
  readonly dates: readonly Pick<ExpiringStock, 'expiresAt' | 'amount'>[];
}

/** Each item once, by its oldest date, in the order they come. */
export function byItem(stock: readonly ExpiringStock[]): SoonItem[] {
  const items = new Map<number, SoonItem>();
  for (const { itemId, itemName, unit, locations, expiresAt, amount } of stock) {
    const known = items.get(itemId) ?? { itemId, itemName, unit, locations, dates: [] };
    items.set(itemId, { ...known, dates: [...known.dates, { expiresAt, amount }] });
  }
  return [...items.values()];
}
