// "Insights" with an item chosen, `#/inventory/insights/{id}`, and its other tab, `#/inventory/insights/spending`. Not in route.ts, which is part of the start.
import { inventoryHash } from './route';

export function itemInsightsHash(itemId: number): string {
  return `${inventoryHash('insights')}/${itemId}`;
}

/** The item in such a hash, or null. */
export function itemOfInsights(hash: string): number | null {
  const [, id] = /\/insights\/(\d+)$/.exec(hash) ?? [];
  return id === undefined ? null : Number(id);
}

export const spendingHash = `${inventoryHash('insights')}/spending`;

export const isSpendingHash = (hash: string): boolean => /\/insights\/spending\/*$/.test(hash);
