// Today in a business, for the page “Today”: what InventoryService says to owners and members, and for staff, who do not
// get that answer, the same without money from what they can read: the sales, the batches and the products.
import type { Batch, ConsumptionLine, Recipe, Sale, StockItem } from '../../inventory/client';
import { dayAfter } from '../../inventory/expiry';
import { canMake, missingFor } from '../../inventory/material';
import { inBaseUnit, round3 } from '../../inventory/shortage';
import type { SoonItem } from '../../inventory/useSoon';
import { dayOf, daysSince } from '../../receipts/day';

/** What was sold of one product. */
export interface SoldToday {
  readonly itemId: number;
  readonly name: string;
  readonly quantity: number;
  readonly unit: string;
  /** Never there for staff; null when nothing of it had a price. */
  readonly turnover?: number | null;
  /** The part of `quantity` that the turnover does not cover. */
  readonly unpriced?: number;
}

/** What was made of one product, all batches together. */
export interface MadeToday {
  readonly itemId: number;
  readonly name: string;
  readonly good: number;
  readonly failed: number;
  readonly unit: string;
}

export interface Turnover {
  readonly amount: number;
  /** False: something was sold whose price is not known. */
  readonly isComplete: boolean;
  readonly currency: string;
}

export interface Day {
  /** YYYY-MM-DD, on the calendar of the device. */
  readonly day: string;
  readonly sold: readonly SoldToday[];
  readonly made: readonly MadeToday[];
  /** Null for staff. */
  readonly turnover: Turnover | null;
  /** The day on which an item will probably run out, where that can be told. */
  readonly runsOut: ReadonlyMap<number, string>;
}

/** This many days ahead count as soon, as for InventoryService. */
const daysAhead = 7;

/** What will not last longer than this is to be made now. */
const daysToMake = 2;

/** Batches of the same product and unit as one. */
export function madeOf(batches: readonly MadeToday[]): readonly MadeToday[] {
  const made = new Map<string, MadeToday>();
  for (const batch of batches) {
    const key = `${batch.itemId} ${batch.unit}`;
    const known = made.get(key);
    made.set(key, known === undefined ? batch : { ...known, good: round3(known.good + batch.good), failed: round3(known.failed + batch.failed) });
  }
  return [...made.values()];
}

const isOn = (day: string, createdAt: string): boolean => dayOf(new Date(createdAt)) === day;

function soldOf(sales: readonly Sale[], items: readonly StockItem[]): readonly SoldToday[] {
  const sold = new Map<string, SoldToday>();
  for (const { itemId, name, quantity, unit } of sales.flatMap((sale) => sale.items)) {
    const item = items.find(({ id }) => id === itemId);
    const amount = item === undefined ? null : inBaseUnit({ itemId, quantity, unit }, item);
    const line = { itemId, name: item?.name ?? name, quantity: amount ?? quantity, unit: amount === null ? unit : (item?.baseUnit ?? unit) };
    const key = `${itemId} ${line.unit}`;
    sold.set(key, { ...line, quantity: round3(line.quantity + (sold.get(key)?.quantity ?? 0)) });
  }
  return [...sold.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** So many days of sales and batches say how fast something is used up. */
const paceDays = 28;

/** From what was sold and used up in the last weeks. One day says nothing yet about the next ones. */
function runsOutOf(sales: readonly Sale[], batches: readonly Batch[], items: readonly StockItem[], now: Date): ReadonlyMap<number, string> {
  const today = dayOf(now);
  const used = new Map<number, { amount: number; readonly days: Set<string>; first: string }>();
  const take = (createdAt: string, line: ConsumptionLine): void => {
    const day = dayOf(new Date(createdAt));
    const item = items.find(({ id }) => id === line.itemId);
    const amount = item === undefined ? null : inBaseUnit(line, item);
    if (amount !== null && daysSince(day, now) < paceDays) {
      const known = used.get(line.itemId) ?? { amount: 0, days: new Set<string>(), first: day };
      known.amount += amount;
      known.days.add(day);
      known.first = day < known.first ? day : known.first;
      used.set(line.itemId, known);
    }
  };
  for (const { createdAt, items: sold } of sales) {
    sold.forEach(({ lines }) => lines.forEach(({ itemId, taken, baseUnit }) => take(createdAt, { itemId, quantity: taken, unit: baseUnit })));
  }
  for (const { createdAt, lines } of batches) {
    lines.forEach((line) => take(createdAt, line));
  }
  const runsOut = new Map<number, string>();
  for (const [itemId, { amount, days, first }] of used) {
    const left = items.find(({ id }) => id === itemId)?.amount ?? 0;
    if (days.size > 1 && amount > 0 && left > 0) {
      const aDay = amount / Math.max(daysAhead, daysSince(first, now) + 1);
      const lasts = Math.floor(left / aDay);
      if (lasts <= paceDays) {
        runsOut.set(itemId, dayAfter(today, lasts));
      }
    }
  }
  return runsOut;
}

/** For staff: without a word about money, which they do not get and do not see. */
export function dayFromStock(sales: readonly Sale[], batches: readonly Batch[], items: readonly StockItem[], now = new Date()): Day {
  const day = dayOf(now);
  const [sold, made] = [sales.filter(({ undoneAt }) => undoneAt === null), batches.filter(({ undoneAt }) => undoneAt === null)];
  return {
    day,
    sold: soldOf(
      sold.filter(({ createdAt }) => isOn(day, createdAt)),
      items,
    ),
    made: madeOf(
      made
        .filter(({ createdAt }) => isOn(day, createdAt))
        .reverse() // the first one first
        .map(({ itemId, recipeName, good, failed, unit }) => ({ itemId, name: items.find(({ id }) => id === itemId)?.name ?? recipeName, good, failed, unit })),
    ),
    turnover: null,
    runsOut: runsOutOf(sold, made, items, now),
  };
}

const isAtThreshold = ({ amount, reorderThreshold }: StockItem): boolean => reorderThreshold !== null && amount <= reorderThreshold;

/** What there is none of first, then what runs out first, then by name. */
const byNeed =
  (runsOut: ReadonlyMap<number, string>) =>
  (a: { readonly item: StockItem }, b: { readonly item: StockItem }): number => {
    const [first, second] = [a, b].map(({ item }) => (item.amount <= 0 ? '' : (runsOut.get(item.id) ?? '9999')));
    return first < second ? -1 : first > second ? 1 : a.item.name.localeCompare(b.item.name);
  };

/** A product to make now, and what the materials say to that. */
export interface NextToMake {
  readonly item: StockItem;
  readonly recipe: Recipe;
  /** Null: it will not run out in the next days, or that cannot be told. */
  readonly runsOutOn: string | null;
  /** How many more can be made, in the item's base unit; null when that cannot be told. */
  readonly canMake: number | null;
  /** For as many as the recipe makes. */
  readonly missing: readonly ConsumptionLine[];
}

/** Of what is made ahead: what there is none of, what is at the least that someone wants to have, and what will not last until the day after tomorrow. */
export function nextToMake(items: readonly StockItem[], recipes: readonly Recipe[], runsOut: Day['runsOut'], today: string): readonly NextToMake[] {
  const until = dayAfter(today, daysToMake);
  return items
    .flatMap((item) => {
      const recipe = recipes.find(({ product }) => product?.itemId === item.id && product.mode === 'forStock');
      const runsOutOn = runsOut.get(item.id) ?? null;
      const isNext = item.amount <= 0 || isAtThreshold(item) || (runsOutOn !== null && runsOutOn <= until);
      return recipe === undefined || !isNext
        ? []
        : [{ item, recipe, runsOutOn: item.amount > 0 ? runsOutOn : null, canMake: canMake(recipe, items), missing: missingFor(recipe, items, recipe.product?.quantity ?? 1) ?? [] }];
    })
    .sort(byNeed(runsOut));
}

/** Something to buy. */
export interface LowItem {
  readonly item: StockItem;
  /** The day on which it will probably run out; null for what there is none of, and when that cannot be told. */
  readonly runsOutOn: string | null;
}

/**
 * What no recipe makes and is at its threshold or runs out within a week, as InventoryService says it too, and what there is
 * none of although something is made of it or it was sold lately: few set a threshold for everything.
 */
export function lowItems(items: readonly StockItem[], recipes: readonly Recipe[], runsOut: Day['runsOut'], sold: Readonly<Record<string, number>>, today: string): readonly LowItem[] {
  const until = dayAfter(today, daysAhead);
  const isWanted = (id: number): boolean => (sold[id] ?? 0) > 0 || recipes.some(({ lines }) => lines.some(({ itemId }) => itemId === id));
  return items
    .filter(({ madeBy }) => madeBy === null)
    .flatMap((item) => {
      const runsOutOn = runsOut.get(item.id) ?? null;
      const isLow = isAtThreshold(item) || (item.amount <= 0 && isWanted(item.id)) || (runsOutOn !== null && runsOutOn <= until);
      return isLow ? [{ item, runsOutOn: item.amount > 0 ? runsOutOn : null }] : [];
    })
    .sort(byNeed(runsOut));
}

/** What is past its date or has it within a week, by the oldest date of each item. */
export function soonItems(items: readonly StockItem[], today: string): readonly SoonItem[] {
  const until = dayAfter(today, daysAhead);
  return items
    .flatMap(({ id, name, baseUnit, locations, portions = [] }) => {
      const dates = portions
        .flatMap(({ expiresAt, amount }) => (expiresAt !== null && expiresAt <= until && amount > 0 ? [{ expiresAt, amount }] : []))
        .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
      return dates.length === 0 ? [] : [{ itemId: id, itemName: name, unit: baseUnit, locations, dates }];
    })
    .sort((a, b) => a.dates[0].expiresAt.localeCompare(b.dates[0].expiresAt) || a.itemName.localeCompare(b.itemName));
}
