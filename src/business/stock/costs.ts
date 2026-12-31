// What one piece, kg or litre of everything in stock costs: what is made, by its recipe; the rest, what was paid for it last.
import type { InventoryApi, InventoryFailure, InventoryResult, Recipe, StockItem } from '../../inventory/client';
import { createInsightsApi, type InsightsApi } from '../../inventory/insightsClient';
import { createStockApi, type StockPrice } from './stockClient';

export interface Cost {
  readonly amount: number;
  /** False: a price is missing, so it costs more. */
  readonly complete: boolean;
}

/** By the ID of the item; null where nothing is known. */
export type Costs = ReadonlyMap<number, Cost | null>;

/** The file of the stock has whole cents. Below this a cent says too little, and the price is read as it is: a screw at 0.0125. */
const centsSuffice = 0.1;
/** So many calls at a time. */
const atOnce = 4;

/** Calls `read` for each, a few at a time, and stops at the first failure. */
async function forEach<T>(all: readonly T[], read: (one: T) => Promise<InventoryFailure | null>): Promise<InventoryFailure | null> {
  const left = [...all];
  let failure: InventoryFailure | null = null;
  const work = async (): Promise<void> => {
    for (let next = left.shift(); next !== undefined && failure === null; next = left.shift()) {
      failure = (await read(next)) ?? failure;
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));
  return failure;
}

/** The file has names and no IDs, and those with the same name in the order of their IDs. */
export function matchPrices(items: readonly StockItem[], prices: readonly StockPrice[]): Map<number, number | null> {
  const keyOf = (name: string, unit: string): string => `${unit} ${name.trim()}`;
  const byKey = new Map<string, (number | null)[]>();
  prices.forEach(({ name, baseUnit, price }) => {
    const key = keyOf(name, baseUnit);
    byKey.set(key, [...(byKey.get(key) ?? []), price]);
  });
  return new Map([...items].sort((a, b) => a.id - b.id).map(({ id, name, baseUnit }) => [id, byKey.get(keyOf(name, baseUnit))?.shift() ?? null]));
}

async function costOfMaking(insights: InsightsApi, recipe: Recipe): Promise<InventoryResult<Cost | null>> {
  const result = await insights.getRecipeCost(recipe.id);
  if (!result.ok) {
    // It has nothing in it, or is gone since: that is no reason to know nothing of the others.
    return result.code === 'recipe-empty' || (result.status === 404 && result.code === undefined) ? { ok: true, value: null } : result;
  }
  const { perPiece, complete, other, lines } = result.value;
  const isKnown = other !== 0 || lines.some(({ cost }) => cost !== null);
  return { ok: true, value: isKnown ? { amount: perPiece, complete } : null };
}

export async function readCosts(api: InventoryApi, items: readonly StockItem[], recipes: readonly Recipe[]): Promise<InventoryResult<Costs>> {
  const insights = api.insights(createInsightsApi);
  const prices = await api.insights(createStockApi).getStockPrices();
  if (!prices.ok) {
    return prices;
  }
  const costs = new Map<number, Cost | null>([...matchPrices(items, prices.value)].map(([id, price]) => [id, price === null ? null : { amount: price, complete: true }]));
  const small = items.filter(({ id, madeBy }) => madeBy === null && (costs.get(id)?.amount ?? centsSuffice) < centsSuffice);
  const made = recipes.filter(({ product }) => items.some(({ id }) => id === product?.itemId));
  const failure =
    (await forEach(small, async ({ id }) => {
      const result = await insights.getPrices(id);
      const price = result.ok ? result.value.find(({ unitPrice }) => unitPrice !== null)?.unitPrice : undefined;
      if (price != null) {
        costs.set(id, { amount: price, complete: true });
      }
      return result.ok || result.status === 404 ? null : result;
    })) ??
    (await forEach(made, async (recipe) => {
      const result = await costOfMaking(insights, recipe);
      if (!result.ok) {
        return result;
      }
      if (recipe.product !== null) {
        costs.set(recipe.product.itemId, result.value);
      }
      return null;
    }));
  return failure ?? { ok: true, value: costs };
}
