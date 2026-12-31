// The lines of the tables of the page Stock: what they say, and which of them show in what order.
import type { Recipe, StockItem } from '../../inventory/client';
import { canMake } from '../../inventory/material';
import { inBaseUnit } from '../../inventory/shortage';
import { daysSince } from '../../receipts/day';
import type { Cost, Costs } from './costs';

export const kinds = ['product', 'material'] as const;
export type Kind = (typeof kinds)[number];

export const filters = ['low', 'soon', 'noPrice'] as const;
export type Filter = (typeof filters)[number];

export const columns = ['name', 'amount', 'threshold', 'place', 'soonest', 'cost', 'price', 'left'] as const;
export type Column = (typeof columns)[number];

export interface Sorting {
  readonly by: Column;
  readonly isDown: boolean;
}

export interface StockRow {
  readonly item: StockItem;
  readonly kind: Kind;
  /** It is made only when somebody orders it: `amount` is how many the material allows. */
  readonly isToOrder: boolean;
  /** Null when that cannot be told. */
  readonly amount: number | null;
  /** "Storeroom, Shop"; empty for none. */
  readonly place: string;
  /** The first best-before date, YYYY-MM-DD. */
  readonly soonest: string | null;
  /** Undefined while the costs are not read, or not to be seen. */
  readonly cost: Cost | null | undefined;
  /** Of the selling price; null when it or the cost is not known. */
  readonly left: number | null;
  readonly marks: readonly Filter[];
}

/** A product is what is made or sold; everything else goes into products. `sold`: how often lately, by ID. */
const kindOf = (item: StockItem, sold: Readonly<Record<string, number>>): Kind => (item.madeBy !== null || item.sellingPrice !== undefined || (sold[item.id] ?? 0) > 0 ? 'product' : 'material');

const soonDays = 7;

interface RowsOptions {
  readonly recipes: readonly Recipe[];
  readonly sold: Readonly<Record<string, number>>;
  readonly costs: Costs | null;
  readonly seesPrices: boolean;
}

export function toRows(items: readonly StockItem[], { recipes, sold, costs, seesPrices }: RowsOptions): StockRow[] {
  return items.map((item) => {
    const { id, madeBy, sellingPrice, reorderThreshold } = item;
    const kind = kindOf(item, sold);
    const isToOrder = madeBy?.mode === 'toOrder';
    const recipe = isToOrder ? recipes.find(({ product }) => product?.itemId === id) : undefined;
    const amount = !isToOrder ? item.amount : recipe === undefined ? null : canMake(recipe, items);
    const soonest = item.portions?.find(({ expiresAt }) => expiresAt !== null)?.expiresAt ?? null;
    const cost = costs === null ? undefined : (costs.get(id) ?? null);
    const isLow = amount !== null && (amount <= 0 || (!isToOrder && reorderThreshold !== null && amount <= reorderThreshold));
    // Of what is made the prices of the material are missing, and those are to be entered there.
    const hasNoPrice = seesPrices && ((kind === 'product' && sellingPrice === undefined) || (madeBy === null && cost === null));
    return {
      ...{ item, kind, isToOrder, amount, soonest, cost },
      place: item.locations.map(({ name }) => name).join(', '),
      left: sellingPrice === undefined || cost == null ? null : sellingPrice - cost.amount,
      marks: [...(isLow ? (['low'] as const) : []), ...(soonest !== null && daysSince(soonest) >= -soonDays ? (['soon'] as const) : []), ...(hasNoPrice ? (['noPrice'] as const) : [])],
    };
  });
}

/** Whose name or place has these letters. */
export function search(rows: readonly StockRow[], query: string): readonly StockRow[] {
  const needle = query.trim().toLocaleLowerCase();
  return needle === '' ? rows : rows.filter(({ item, place }) => item.name.toLocaleLowerCase().includes(needle) || place.toLocaleLowerCase().includes(needle));
}

/** Pieces, weight and volume cannot be compared, so they stand after each other. */
const measured = (row: StockRow, quantity: number | null): readonly [number, number] | null => {
  if (quantity === null) {
    return null;
  }
  const { baseUnit } = row.item;
  const [kind, smallest] = baseUnit === 'pcs' ? [0, 'pcs' as const] : baseUnit === 'g' || baseUnit === 'kg' ? [1, 'g' as const] : [2, 'ml' as const];
  return [kind, inBaseUnit({ itemId: row.item.id, quantity, unit: baseUnit }, { baseUnit: smallest }) ?? quantity];
};

const valueOf = (row: StockRow, by: Column): readonly [number, number] | number | string | null => {
  switch (by) {
    case 'name':
      return row.item.name;
    case 'amount':
      return measured(row, row.amount);
    case 'threshold':
      return measured(row, row.item.reorderThreshold);
    case 'place':
      return row.place === '' ? null : row.place;
    case 'soonest':
      return row.soonest;
    case 'cost':
      return row.cost?.amount ?? null;
    case 'price':
      return row.item.sellingPrice ?? null;
    case 'left':
      return row.left;
  }
};

/** What has nothing there comes last, whichever way it is sorted; what is the same is in the order of its name. */
export function sortRows(rows: readonly StockRow[], { by, isDown }: Sorting, language: string): StockRow[] {
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
  const byName = (a: StockRow, b: StockRow): number => collator.compare(a.item.name, b.item.name) || a.item.id - b.item.id;
  return rows
    .map((row) => ({ row, value: valueOf(row, by) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        return Number(a.value === null) - Number(b.value === null) || byName(a.row, b.row);
      }
      const difference = Array.isArray(a.value) && Array.isArray(b.value) ? a.value[0] - b.value[0] || a.value[1] - b.value[1] : typeof a.value === 'number' ? a.value - (b.value as number) : collator.compare(String(a.value), String(b.value));
      return (isDown ? -difference : difference) || byName(a.row, b.row);
    })
    .map(({ row }) => row);
}
