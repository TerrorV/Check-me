// How much a sale or a batch takes, and what is missing for it. InventoryService decides; it lists the lines that are
// short, but not how much is missing of an item that several lines take from.
import type { Unit } from '../store/types';
import { isUnit, type ConsumptionLine, type Recipe, type Shortfall, type StockItem } from './client';

/** Not enough of an item: amounts in `unit`, its base unit. */
export interface Shortage {
  readonly itemId: number;
  readonly unit: string;
  readonly missing: number;
  /** In stock when that was found out. */
  readonly available: number;
}

const measures: Readonly<Record<Unit, readonly [kind: string, size: number]>> = {
  pcs: ['count', 1],
  g: ['weight', 1],
  kg: ['weight', 1000],
  ml: ['volume', 1],
  l: ['volume', 1000],
};

/** InventoryService keeps three decimal places. */
export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** In thousandths. */
export const milli = (value: number): bigint => BigInt(Math.round(value * 1000));

/** `quantity` for a recipe that makes `makes`, for `made` instead: rounded as InventoryService does. */
export function scaled(quantity: number, made: number, makes: number): number {
  const [amount, whole] = [milli(quantity) * milli(made), milli(makes)];
  return Number((2n * amount + whole) / (2n * whole)) / 1000;
}

/** In the item's base unit; null when that cannot be said. */
export function inBaseUnit({ quantity, unit }: ConsumptionLine, item: Pick<StockItem, 'baseUnit' | 'conversions'>): number | null {
  const convert = (from: string, to: string): number | null => {
    if (!isUnit(from) || !isUnit(to) || measures[from][0] !== measures[to][0]) {
      return null;
    }
    return measures[from][1] / measures[to][1];
  };
  const direct = convert(unit, item.baseUnit);
  if (direct !== null) {
    return quantity * direct;
  }
  for (const conversion of item.conversions ?? []) {
    const step = convert(unit, conversion.unit);
    if (step !== null) {
      return (quantity * step * conversion.baseAmount) / conversion.unitAmount;
    }
  }
  return null;
}

/** What a sale takes from stock: the items, or what goes into those that are made to order. */
export function takenBy(sold: readonly ConsumptionLine[], items: readonly StockItem[], recipes: readonly Recipe[]): ConsumptionLine[] {
  return sold.flatMap((line) => {
    const recipe = recipes.find(({ product }) => product?.itemId === line.itemId && product.mode === 'toOrder');
    const item = items.find((x) => x.id === line.itemId);
    if (recipe?.product == null || item === undefined) {
      return [line];
    }
    const [amount, makes] = [inBaseUnit(line, item), inBaseUnit(recipe.product, item)];
    return amount === null || makes === null
      ? []
      : recipe.lines.map(({ itemId, quantity, unit }) => ({ itemId, unit, quantity: round3((quantity * amount) / makes) }));
  });
}

/** What is missing of each short item. `lines` is all that is to be taken, `items` the stock now. */
export function shortagesOf(shortfalls: readonly Shortfall[], lines: readonly ConsumptionLine[], items: readonly StockItem[]): Shortage[] {
  return [...new Set(shortfalls.map(({ itemId }) => itemId))].map((itemId) => {
    const short = shortfalls.filter((x) => x.itemId === itemId);
    const item = items.find((x) => x.id === itemId);
    const last = short[short.length - 1];
    // Less than what is missing only when a smaller line after them still found enough.
    const atLeast = short.reduce((sum, { required }) => sum + required, 0) - last.available;
    const needed =
      item === undefined ? 0 : lines.filter((x) => x.itemId === itemId).reduce((sum, line) => sum + (inBaseUnit(line, item) ?? 0), 0) - item.amount;
    return {
      itemId,
      unit: last.baseUnit,
      missing: round3(Math.max(atLeast, needed)),
      available: item?.amount ?? short[0].available,
    };
  });
}

/** What is still missing after the stock has changed. */
export function stillMissing(shortages: readonly Shortage[], items: readonly StockItem[]): Shortage[] {
  return shortages.flatMap((shortage) => {
    const available = items.find((x) => x.id === shortage.itemId)?.amount ?? shortage.available;
    const missing = round3(shortage.missing - (available - shortage.available));
    return missing > 0 ? [{ ...shortage, missing, available }] : [];
  });
}
