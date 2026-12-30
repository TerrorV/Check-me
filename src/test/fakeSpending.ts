// Receipts and prices of InventoryService (INV-110 to INV-112) for the component tests: spending is worked out from the receipts
// that are kept, and an item's prices from their lines; the changes of prices are given.
import type { BatchCost, ConsumptionLine, FoodGroup, PeriodLength, ReceiptRequest, Recipe, StockItem, UnitConversion } from '../inventory/client';
import { householdCurrency, sameKind, type EnteredPurchase, type ItemPrice, type MissingPrice, type Receipt, type ReceiptChange, type RecipeCost, type SentSpending } from '../inventory/insightsClient';
import type { Unit } from '../store/types';
import { startsUntilNow } from './fakeTrends';

export interface KeptReceipt {
  readonly id: number;
  readonly memberId: string | null;
  readonly savedAt: string;
  readonly request: ReceiptRequest;
}

/** What the tests give of an answer about spending. */
export interface GivenSpending {
  /** By the name of the line; what is not there is not sorted. Undefined: the household has products not sorted into groups. */
  readonly groups?: Readonly<Record<string, FoodGroup>>;
  readonly priceChanges?: SentSpending['priceChanges'];
  /** What was sold: the amounts are those of the last periods. */
  readonly products?: SentSpending['products'];
  /** The day of the first sale, where that is before the first receipt. */
  readonly firstSale?: string;
}

export const lineId = (receiptId: number, index: number): number => receiptId * 100 + index;

export function asReceipt({ id, request: { shop, day, currency, total, fiscalId, lines } }: KeptReceipt): Receipt {
  return {
    ...{ id, shop: shop ?? null, day, currency, total, fiscalId: fiscalId ?? null },
    lines: lines.map((line, index) => ({
      ...{ id: lineId(id, index), name: line.name, quantity: line.quantity ?? null, unit: line.unit ?? null, paid: line.paid ?? null },
      ...{ itemId: line.itemId ?? null, listId: line.listId ?? null, sourceItemId: line.sourceItemId ?? null },
    })),
  };
}

export const newestFirst = (receipts: readonly KeptReceipt[]): KeptReceipt[] =>
  [...receipts].sort((a, b) => b.request.day.localeCompare(a.request.day) || b.savedAt.localeCompare(a.savedAt) || b.id - a.id);

/** What is left out stays, an empty shop goes, and so does what a line's `clear` names. */
export function changed(receipt: KeptReceipt, { shop, lines = [], ...change }: ReceiptChange): KeptReceipt {
  const { shop: before, ...request } = receipt.request;
  const next = shop ?? before ?? '';
  return {
    ...receipt,
    request: {
      ...{ ...request, ...change, ...(next !== '' && { shop: next }) },
      lines: request.lines.map((line, index) => {
        const found = lines.find(({ id }) => id === lineId(receipt.id, index));
        if (found === undefined) {
          return line;
        }
        const { clear = [], itemId, quantity, unit, paid } = found;
        const set = Object.entries({ itemId, quantity, unit, paid }).filter(([, value]) => value !== undefined);
        const gone: readonly (string | undefined)[] = clear;
        return Object.fromEntries(Object.entries({ ...line, ...Object.fromEntries(set) }).filter(([field]) => !gone.includes(field))) as unknown as typeof line;
      }),
    },
  };
}

const add = (amounts: readonly number[]): number => Math.round(amounts.reduce((sum, x) => sum + x, 0) * 100) / 100;

export function spendingOf(receipts: readonly KeptReceipt[], by: PeriodLength, from: string, { groups, priceChanges = { up: [], down: [] }, products, firstSale }: GivenSpending): SentSpending {
  const first = [...receipts.map(({ request }) => request.day), ...(firstSale === undefined ? [] : [firstSale])].sort()[0] ?? '9999';
  const all = startsUntilNow(by, 60);
  const ends = (i: number): string => all[i + 1] ?? '9999';
  // None before the first receipt.
  const starts = all.filter((_, i) => ends(i) > from && ends(i) > first);
  const inPeriod = (kept: readonly KeptReceipt[]): KeptReceipt[][] =>
    starts.map((start, i) => kept.filter(({ request: { day } }) => day >= start && day < (starts[i + 1] ?? '9999')));
  const totals = (kept: readonly KeptReceipt[]) => inPeriod(kept).map((x) => add(x.map(({ request }) => request.total)));
  const counts = (kept: readonly KeptReceipt[]) => inPeriod(kept).map((x) => x.length);
  const shown = receipts.filter(({ request }) => starts.length > 0 && request.day >= starts[0]);
  const currencies = [...new Set(shown.map(({ request }) => request.currency))].sort((a, b) => Number(b === householdCurrency) - Number(a === householdCurrency) || a.localeCompare(b));
  return {
    by,
    periods: starts.map((start) => ({ start })),
    currencies: currencies.map((currency) => {
      const own = shown.filter(({ request }) => request.currency === currency);
      const lines = (isIn: (name: string) => boolean) =>
        inPeriod(own).map((x) => add(x.flatMap(({ request }) => request.lines.filter(({ name }) => isIn(name)).map(({ paid }) => paid ?? 0))));
      const shops = [...new Set(own.map(({ request }) => request.shop ?? null))].map((shop) => {
        const at = own.filter(({ request }) => (request.shop ?? null) === shop);
        return { shop, total: totals(at), receipts: counts(at) };
      });
      const everyLine = lines(() => true);
      return {
        ...{ currency, total: totals(own), receipts: counts(own) },
        shops: shops.sort((a, b) => add(b.total) - add(a.total)),
        ...(groups !== undefined && {
          groups: [...new Set(Object.values(groups))].map((group) => ({ group, paid: lines((name) => groups[name] === group) })),
          unsorted: lines((name) => !(name in groups)),
        }),
        other: totals(own).map((total, i) => add([total, -everyLine[i]])),
      };
    }),
    priceChanges,
    products: (products ?? []).map(({ quantity, turnover, cost, left, unknown, ...product }) => {
      const last = (amounts: readonly number[] | null | undefined) => starts.map((_, i) => amounts?.at(i - starts.length) ?? 0);
      return { ...product, quantity: last(quantity), turnover: last(turnover), cost: last(cost), left: last(left), unknown: last(unknown) };
    }),
  };
}

const inSmallest: Readonly<Record<Unit, number>> = { pcs: 1, g: 1, kg: 1000, ml: 1, l: 1000 };

/** How much of the item's base unit this is, in g, ml or pieces; null when the unit does not fit. */
function inItem(quantity: number, unit: Unit, baseUnit: Unit, sizes: readonly UnitConversion[]): number | null {
  if (sameKind(baseUnit).includes(unit)) {
    return quantity * inSmallest[unit];
  }
  const size = sizes.find((x) => sameKind(x.unit).includes(unit));
  return size === undefined ? null : ((quantity * inSmallest[unit]) / (size.unitAmount * inSmallest[size.unit])) * size.baseAmount * inSmallest[baseUnit];
}

const ofPriceUnit = (baseUnit: Unit): number => (baseUnit === 'pcs' ? 1 : 1000);

/** Of one unit of the kind the item is measured in; null when the unit does not fit. */
function unitPriceOf(paid: number, quantity: number, unit: Unit, { baseUnit }: StockItem, sizes: readonly UnitConversion[]): number | null {
  const amount = inItem(quantity, unit, baseUnit, sizes);
  return amount === null ? null : paid / (amount / ofPriceUnit(baseUnit));
}

export function pricesOf(item: StockItem, receipts: readonly KeptReceipt[], entered: EnteredPurchase | undefined, sizes: readonly UnitConversion[]): ItemPrice[] {
  const priceUnit = item.baseUnit === 'pcs' ? 'pcs' : sameKind(item.baseUnit).includes('kg') ? 'kg' : 'l';
  const price = (bought: Omit<ItemPrice, 'unitPrice' | 'priceUnit'>): ItemPrice => {
    const { paid, currency, quantity, unit } = bought;
    const counts = paid !== null && quantity !== null && unit !== null && currency === householdCurrency;
    return { ...bought, priceUnit, unitPrice: counts ? unitPriceOf(paid, quantity, unit, item, sizes) : null };
  };
  const onReceipts = newestFirst(receipts).flatMap((kept) => {
    const { id, day, shop, currency, lines } = asReceipt(kept);
    return lines
      .filter(({ itemId }) => itemId === item.id)
      .map((line) => price({ ...{ day, shop, currency }, line: { receiptId: id, lineId: line.id }, paid: line.paid, quantity: line.quantity, unit: line.unit }));
  });
  const byHand = entered === undefined ? [] : [price({ ...entered, shop: null, currency: householdCurrency, line: null })];
  return [...byHand, ...onReceipts].sort((a, b) => b.day.localeCompare(a.day));
}

/** What the costs are worked out from. */
export interface Priced {
  readonly items: readonly StockItem[];
  readonly recipes: readonly Recipe[];
  readonly pricesOf: (item: StockItem) => readonly ItemPrice[];
  readonly sizesOf: (itemId: number) => readonly UnitConversion[];
}

interface Known {
  /** Exact; null when nothing is known. */
  readonly cost: number | null;
  readonly missing: readonly MissingPrice[];
}

const cents = (amount: number): number => Math.round(amount * 100 + 1e-7) / 100;
const addUp = (parts: readonly Known[]): number => parts.reduce((sum, { cost }) => sum + (cost ?? 0), 0);
/** How many pcs, kg or l the recipe makes. */
const made = ({ product, servings }: Recipe): number => (product === null ? servings : (product.quantity * inSmallest[product.unit as Unit]) / ofPriceUnit(product.unit as Unit));

/** What a line costs at the newest purchase that gives a price, or at the recipe that makes the item, one level deep. */
function costOfLine({ itemId, quantity, unit }: ConsumptionLine, priced: Priced, isNested = false): Known {
  const item = priced.items.find((x) => x.id === itemId)!;
  const amount = inItem(quantity, unit as Unit, item.baseUnit, priced.sizesOf(itemId));
  const missing = (reason: MissingPrice['reason'], purchase: ItemPrice | null = null): Known => ({ cost: null, missing: [{ itemId, name: item.name, reason, purchase }] });
  if (amount === null) {
    return missing('recipeUnitNotAllowed');
  }
  const maker = isNested ? undefined : priced.recipes.find(({ product }) => product?.itemId === itemId);
  if (maker !== undefined) {
    const lines = maker.lines.map((line) => costOfLine(line, priced, true));
    const all = addUp(lines) + (maker.otherCost ?? 0) * made(maker);
    const isKnown = maker.otherCost !== undefined || lines.some(({ cost }) => cost !== null);
    return maker.lines.length === 0 ? missing('recipeEmpty') : { cost: isKnown ? (all / made(maker)) * (amount / ofPriceUnit(item.baseUnit)) : null, missing: lines.flatMap((x) => x.missing) };
  }
  const prices = priced.pricesOf(item);
  const [newest] = prices;
  const price = prices.find(({ unitPrice }) => unitPrice !== null)?.unitPrice;
  if (price != null) {
    return { cost: price * (amount / ofPriceUnit(item.baseUnit)), missing: [] };
  }
  if (newest === undefined || newest.paid === null) {
    return missing('noPrice', newest ?? null);
  }
  const reason = newest.currency !== householdCurrency ? 'otherCurrency' : newest.quantity === null ? 'noQuantity' : newest.unit === null ? 'noUnit' : 'unitNotAllowed';
  return missing(reason, newest);
}

/** `GET /api/recipes/{id}/cost`, as the client reads it. */
export function recipeCostOf(recipe: Recipe, priced: Priced): RecipeCost {
  const lines = recipe.lines.map((line) => ({ line, ...costOfLine(line, priced) }));
  const missing = lines.flatMap((x) => x.missing);
  const other = (recipe.otherCost ?? 0) * made(recipe);
  const total = addUp(lines) + other;
  const { product } = recipe;
  return {
    currency: householdCurrency,
    ...(product === null ? { quantity: recipe.servings, unit: null, priceUnit: null } : { quantity: product.quantity, unit: product.unit, priceUnit: product.unit === 'pcs' ? 'pcs' : sameKind(product.unit as Unit).includes('kg') ? 'kg' : 'l' }),
    lines: lines.map(({ line: { id, itemId, quantity, unit }, cost, missing }) => ({
      ...{ lineId: id, itemId, name: priced.items.find((x) => x.id === itemId)?.name ?? '', quantity, unit },
      ...{ cost: cost === null ? null : cents(cost), complete: missing.length === 0 },
    })),
    ...{ other: cents(other), total: cents(total), perPiece: cents(total / made(recipe)), complete: missing.length === 0 },
    missing: [...new Map(missing.map((x) => [`${x.itemId} ${x.reason}`, x])).values()],
  };
}

/** What a batch costs that used these lines; undefined when nothing is known. */
export function batchCostOf(recipe: Recipe, lines: readonly ConsumptionLine[], good: number, failed: number, priced: Priced): BatchCost | undefined {
  const parts = lines.map((line) => costOfLine(line, priced));
  if (recipe.otherCost === undefined && parts.every(({ cost }) => cost === null)) {
    return undefined;
  }
  const of = (quantity: number): number => (recipe.product === null ? quantity : made({ ...recipe, product: { ...recipe.product, quantity } }));
  const total = addUp(parts) + (recipe.otherCost ?? 0) * of(good + failed);
  return { currency: householdCurrency, total: cents(total), perPiece: good === 0 ? null : cents(total / of(good)), complete: parts.every(({ missing }) => missing.length === 0) };
}
