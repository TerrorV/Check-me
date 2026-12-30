// Which products the page Sell shows, and in what order.
import type { Recipe, Sale, StockItem } from '../../inventory/client';
import { stepOf } from '../../inventory/saleUnit';

const lately = 28 * 24 * 60 * 60 * 1000;

/** How often each was sold in the last four weeks, counted as taps: 300 g and 3 pieces are both three. */
export function soldLately(sales: readonly Sale[], now: number): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const { createdAt, undoneAt, items } of sales) {
    if (undoneAt === null && now - Date.parse(createdAt) < lately) {
      for (const { itemId, quantity, unit } of items) {
        counts[itemId] = (counts[itemId] ?? 0) + quantity / stepOf(unit);
      }
    }
  }
  return counts;
}

/** The same counts after one more sale, or, with -1, after one was undone. */
export function countedWith(sold: Readonly<Record<string, number>>, { items }: Sale, times: 1 | -1): Readonly<Record<string, number>> {
  const counts = { ...sold };
  for (const { itemId, quantity, unit } of items) {
    counts[itemId] = Math.max(0, (counts[itemId] ?? 0) + (times * quantity) / stepOf(unit));
  }
  return counts;
}

/** Something that only goes into other things is not for sale: flour, but not bread, which has a recipe of its own, nor water that was sold. */
export function isForSale(item: StockItem, recipes: readonly Recipe[], sold: Readonly<Record<string, number>>): boolean {
  return item.madeBy !== null || item.sellingPrice !== undefined || (sold[item.id] ?? 0) > 0 || !recipes.some(({ lines }) => lines.some(({ itemId }) => itemId === item.id));
}

/** By the owner's order, what has no place in it last; without one the most sold first. */
export function inTileOrder(items: readonly StockItem[], sold: Readonly<Record<string, number>>, own: readonly number[] | null): readonly StockItem[] {
  const places = new Map(own?.map((id, i) => [id, i]));
  const placeOf = ({ id }: StockItem): number => places.get(id) ?? places.size;
  return [...items].sort((a, b) => placeOf(a) - placeOf(b) || (sold[b.id] ?? 0) - (sold[a.id] ?? 0) || a.name.localeCompare(b.name));
}

/** A colour of its own for each product, always the same one, dark enough for white letters. */
export function tileColor(name: string): string {
  let hash = 0;
  for (const letter of name.toLocaleLowerCase()) {
    hash = (hash * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
  }
  return `hsl(${(hash * 47) % 360} 45% 30%)`;
}

/** One or two letters for it. */
export function tileLetters(name: string): string {
  const words = name.trim().split(/\s+/u).filter((word) => /^[\p{L}\p{N}]/u.test(word));
  return words
    .slice(0, 2)
    .map((word) => [...word][0])
    .join('')
    .toLocaleUpperCase();
}
