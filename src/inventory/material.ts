// What the stock is enough for (InventoryService INV-117, MaterialStock.cs): worked out here because staff do not get that
// answer, and because what is in the order and what still waits on the device is not in stock any more. Amounts are counted
// in thousandths, scaled and rounded as InventoryService does it, so that this much can really be made and no more.
import type { ConsumptionLine, Recipe, StockItem } from './client';
import { inBaseUnit, milli, round3, takenBy } from './shortage';

interface Fraction {
  readonly top: bigint;
  readonly bottom: bigint;
}

interface MaterialLine {
  readonly item: StockItem;
  /** Of the line's unit for one thousandth of the product's base unit. */
  readonly each: Fraction;
  /** One of the line's unit in the item's base unit. */
  readonly inBase: Fraction;
}

const round = (value: Fraction): bigint => (2n * value.top + value.bottom) / (2n * value.bottom);
const atLeastOne = (value: bigint): bigint => (value > 1n ? value : 1n);

/** One of `unit` in the item's base unit. Units are at most 1000 to 1, and conversions have three decimals. */
function unitOf(unit: string, item: StockItem): Fraction | null {
  const conversion = item.conversions?.find((x) => inBaseUnit({ itemId: item.id, quantity: 1, unit }, { ...item, conversions: [x] }) !== null);
  const parts = conversion === undefined ? 1 : conversion.unitAmount;
  const base = inBaseUnit({ itemId: item.id, quantity: parts, unit }, item);
  return base === null ? null : { top: BigInt(Math.round(base * 1_000_000)), bottom: BigInt(Math.round(parts * 1_000_000)) };
}

/** Null when it cannot be told: the recipe has no product or no lines, or a unit does not measure its item. */
function linesOf({ product, lines }: Recipe, items: readonly StockItem[]): readonly MaterialLine[] | null {
  const made = items.find(({ id }) => id === product?.itemId);
  const makes = product === null || made === undefined ? null : unitOf(product.unit, made);
  if (product === null || makes === null) {
    return null;
  }
  const result: MaterialLine[] = [];
  for (const line of lines) {
    const item = items.find(({ id }) => id === line.itemId);
    if (item === undefined) {
      continue; // it was deleted just now, and its line goes with it
    }
    const inBase = unitOf(line.unit, item);
    if (inBase === null) {
      return null;
    }
    result.push({ item, inBase, each: { top: milli(line.quantity) * makes.bottom, bottom: milli(product.quantity) * makes.top } });
  }
  return result.length === 0 ? null : result;
}

/** What `made` thousandths of the product take of each item. What rounds to nothing is still the least there is. */
function neededFor(lines: readonly MaterialLine[], made: bigint): Map<StockItem, bigint> {
  const needed = new Map<StockItem, bigint>();
  for (const { item, each, inBase } of made === 0n ? [] : lines) {
    const scaled = atLeastOne(round({ top: each.top * made, bottom: each.bottom }));
    const amount = atLeastOne(round({ top: inBase.top * scaled, bottom: inBase.bottom }));
    needed.set(item, (needed.get(item) ?? 0n) + amount);
  }
  return needed;
}

/** The most InventoryService records in one go. */
const most = 1_000_000_000_000n;

/** How many more of the product the material is enough for, in its base unit: whole pieces of what is counted. */
export function canMake(recipe: Recipe, items: readonly StockItem[]): number | null {
  const lines = linesOf(recipe, items);
  if (lines === null) {
    return null;
  }
  const step = items.find(({ id }) => id === recipe.product?.itemId)?.baseUnit === 'pcs' ? 1000n : 1n;
  const isEnoughFor = (steps: bigint): boolean => [...neededFor(lines, steps * step)].every(([{ amount }, needed]) => needed <= milli(amount));
  let [enough, tooMany] = [0n, 1n];
  while (tooMany * step < most && isEnoughFor(tooMany)) {
    enough = tooMany;
    tooMany *= 2n;
  }
  while (tooMany - enough > 1n) {
    const middle = (enough + tooMany) / 2n;
    if (isEnoughFor(middle)) {
      enough = middle;
    } else {
      tooMany = middle;
    }
  }
  return Number(enough * step) / 1000;
}

/** What is not there for `made` more, in the unit of the recipe's product: amounts in the base unit of each item. Null when it cannot be told. */
export function missingFor(recipe: Recipe, items: readonly StockItem[], made: number): ConsumptionLine[] | null {
  const lines = linesOf(recipe, items);
  const product = items.find(({ id }) => id === recipe.product?.itemId);
  const amount = product === undefined || recipe.product === null ? null : inBaseUnit({ ...recipe.product, quantity: made }, product);
  if (lines === null || amount === null) {
    return null;
  }
  return [...neededFor(lines, milli(amount))].flatMap(([item, needed]) => {
    const inStock = milli(Math.max(item.amount, 0));
    return needed > inStock ? [{ itemId: item.id, quantity: Number(needed - inStock) / 1000, unit: item.baseUnit }] : [];
  });
}

/** The items with what is left of them once these are sold; less than nothing where that is more than there is. */
export function leftAfter(items: readonly StockItem[], recipes: readonly Recipe[], sold: readonly ConsumptionLine[]): readonly StockItem[] {
  if (sold.length === 0) {
    return items;
  }
  const taken = new Map<number, number>();
  for (const line of takenBy(sold, items, recipes)) {
    const item = items.find(({ id }) => id === line.itemId);
    const amount = item === undefined ? null : inBaseUnit(line, item);
    if (amount !== null) {
      taken.set(line.itemId, (taken.get(line.itemId) ?? 0) + amount);
    }
  }
  return items.map((item) => {
    const amount = taken.get(item.id);
    return amount === undefined ? item : { ...item, amount: round3(item.amount - amount) };
  });
}
