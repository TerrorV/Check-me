// The calls of InventoryService that only "Insights" and the prices of an item need: trends (INV-107), receipts (INV-110),
// prices and costs (INV-111) and spending (INV-112). Apart from client.ts, which is part of the start.
import { fromRecipe, inOwnZone, isUnit, toRecipe, type InventoryCalls, type InventoryResult, type PeriodLength, type Recipe, type StockItem, type UnitConversion } from './client';
import type { components } from './schema';
import type { Unit } from '../store/types';

type Schemas = components['schemas'];
/** What came in and went out over time, as InventoryService sends it; trends.ts reads it. */
export type SentTrends = Schemas['Trends'];
/** One item's stock over time, as InventoryService sends it. */
export type SentHistory = Schemas['ItemHistory'];
/** What was paid over time, as InventoryService sends it; spending.ts reads it. */
export type SentSpending = Schemas['Spending'];

/** A receipt in a list. Days are YYYY-MM-DD, amounts have at most 2 decimals. */
export interface ReceiptSummary {
  readonly id: number;
  readonly shop: string | null;
  readonly day: string;
  readonly currency: string;
  readonly total: number;
}

export interface ReceiptLine {
  readonly id: number;
  /** As it was printed. */
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: Unit | null;
  /** For all of it. */
  readonly paid: number | null;
  readonly itemId: number | null;
  /** The entry of a list that it ticked off. */
  readonly listId: string | null;
  readonly sourceItemId: string | null;
}

export interface Receipt extends ReceiptSummary {
  readonly fiscalId: string | null;
  readonly lines: readonly ReceiptLine[];
}

export interface ReceiptPage {
  /** Newest first. */
  readonly receipts: readonly ReceiptSummary[];
  /** On all pages. */
  readonly count: number;
}

/** What to change of a line; the rest stays. */
export interface ReceiptLineChange {
  readonly id: number;
  readonly itemId?: number;
  readonly quantity?: number;
  readonly unit?: Unit;
  readonly paid?: number;
  /** What to take away. */
  readonly clear?: readonly Schemas['ReceiptLineField'][];
}

/** What to change of a receipt; the rest stays. Its currency, and the names on it, cannot be changed. */
export interface ReceiptChange {
  /** Empty: no shop. */
  readonly shop?: string;
  readonly day?: string;
  readonly total?: number;
  readonly lines?: readonly ReceiptLineChange[];
}

/** What was paid for an item once: a line of a receipt, or entered by hand. */
export interface ItemPrice {
  readonly day: string;
  readonly shop: string | null;
  /** The line of the receipt; null when it was entered by hand. */
  readonly line: { readonly receiptId: number; readonly lineId: number } | null;
  readonly paid: number | null;
  readonly currency: string;
  readonly quantity: number | null;
  readonly unit: Unit | null;
  /** For one `priceUnit`; null when it gives none. */
  readonly unitPrice: number | null;
  readonly priceUnit: string;
}

/** Why something has no price. */
export type PriceProblem = Schemas['PriceProblem'];

/** What one line of a recipe costs, for all that the recipe makes. */
export interface CostLine {
  readonly lineId: number;
  readonly itemId: number;
  readonly name: string;
  readonly quantity: number;
  readonly unit: string;
  /** As far as it is known; null when nothing is. */
  readonly cost: number | null;
  /** False: a price is missing, so it costs more. */
  readonly complete: boolean;
}

/** An item whose price is missing. */
export interface MissingPrice {
  readonly itemId: number;
  readonly name: string;
  readonly reason: PriceProblem;
  /** Its newest purchase, when that is what gives no price. */
  readonly purchase: ItemPrice | null;
}

/** What a recipe costs at the prices of now. */
export interface RecipeCost {
  readonly currency: string;
  /** What the lines make, in `unit`; null for servings. */
  readonly quantity: number;
  readonly unit: string | null;
  readonly lines: readonly CostLine[];
  /** The other cost of all of it. */
  readonly other: number;
  readonly total: number;
  /** For one `priceUnit`: pcs, kg or l; null for a serving. */
  readonly perPiece: number;
  readonly priceUnit: string | null;
  /** False: the amounts are without the prices that are `missing`. */
  readonly complete: boolean;
  /** Each item once. */
  readonly missing: readonly MissingPrice[];
}

/** A purchase entered by hand, in the currency of the household. */
export interface EnteredPurchase {
  readonly paid: number;
  readonly quantity: number;
  readonly unit: Unit;
  readonly day: string;
}

export interface InsightsApi {
  /** The weeks or months from the one that the day `from` (YYYY-MM-DD) is in up to now, in the device's time zone; none before the first record. */
  getTrends(by: PeriodLength, from: string): Promise<InventoryResult<SentTrends>>;
  /** From the item's first movement to now. */
  getItemHistory(itemId: number, by: PeriodLength): Promise<InventoryResult<SentHistory>>;
  /** As for trends; 404 from an InventoryService without it. */
  getSpending(by: PeriodLength, from: string): Promise<InventoryResult<SentSpending>>;
  /** @param page From 1, with `receiptsPerPage` on each. */
  getReceipts(page: number): Promise<InventoryResult<ReceiptPage>>;
  readReceipt(receiptId: number): Promise<InventoryResult<Receipt>>;
  /** All of it or nothing. 400: not valid, or an item is missing. */
  changeReceipt(receiptId: number, change: ReceiptChange): Promise<InventoryResult<Receipt>>;
  /** Newest first. 404 without a word from an InventoryService that knows no prices. */
  getPrices(itemId: number): Promise<InventoryResult<readonly ItemPrice[]>>;
  /** An item has one such price: it takes the place of the one before. 422: the item cannot be measured in the unit. */
  enterPurchase(itemId: number, purchase: EnteredPurchase): Promise<InventoryResult<readonly ItemPrice[]>>;
  /** Says how much of the item an amount in another kind of unit is, in place of what was said about that kind before. */
  setPackSize(itemId: number, size: UnitConversion): Promise<InventoryResult<StockItem>>;
  /** 404 from an InventoryService without it, or when the recipe is gone; 409 `recipe-empty`; 403 for staff, who see no prices. */
  getRecipeCost(recipeId: number): Promise<InventoryResult<RecipeCost>>;
  /** What anything else costs, for one of what the recipe makes. The rest of the recipe stays; null takes it away. */
  setOtherCost(recipeId: number, otherCost: number | null): Promise<InventoryResult<Recipe>>;
  /** For one piece, kg or l. The rest of the item stays; null takes it away. */
  setSellingPrice(itemId: number, sellingPrice: number | null): Promise<InventoryResult<StockItem>>;
}

export const receiptsPerPage = 20;

/** A purchase entered by hand has no other. */
export const householdCurrency = 'EUR';

const kinds: readonly (readonly string[])[] = [['pcs'], ['g', 'kg'], ['ml', 'l']];

/** The units that measure the same as this one: pieces, weight or volume. */
export const sameKind = (unit: Unit): readonly Unit[] => (kinds.find((kind) => kind.includes(unit)) ?? [unit]) as readonly Unit[];

const toUnit = (unit: string | null | undefined): Unit | null => (isUnit(unit) ? unit : null);

const toSummary = ({ id, shop, day, currency, total }: Omit<Schemas['ReceiptSummary'], 'lineCount'>): ReceiptSummary => ({
  id: id ?? 0,
  shop: shop ?? null,
  day: day ?? '',
  currency: currency ?? '',
  total: total ?? 0,
});

const toReceipt = ({ fiscalId, lines, ...receipt }: Schemas['Receipt']): Receipt => ({
  ...toSummary(receipt),
  fiscalId: fiscalId ?? null,
  lines: (lines ?? []).map((line) => ({
    id: line.id ?? 0,
    name: line.name ?? '',
    quantity: line.quantity ?? null,
    unit: toUnit(line.unit),
    paid: line.paid ?? null,
    itemId: line.itemId ?? null,
    listId: line.listId ?? null,
    sourceItemId: line.sourceItemId ?? null,
  })),
});

const toPrice = ({ day, shop, receiptId, lineId, paid, currency, quantity, unit, unitPrice, priceUnit }: Schemas['ItemPrice']): ItemPrice => ({
  day: day ?? '',
  shop: shop ?? null,
  line: receiptId == null || lineId == null ? null : { receiptId, lineId },
  paid: paid ?? null,
  currency: currency ?? '',
  quantity: quantity ?? null,
  unit: toUnit(unit),
  unitPrice: unitPrice ?? null,
  priceUnit: priceUnit ?? '',
});

const toPrices = ({ prices }: Schemas['ItemPrices']): readonly ItemPrice[] => (prices ?? []).map(toPrice);

const toMissing = ({ itemId, itemName, reason, purchase }: Schemas['MissingPrice']): MissingPrice => ({
  itemId: itemId ?? 0,
  name: itemName ?? '',
  reason: reason ?? 'noPrice',
  purchase: purchase == null ? null : toPrice(purchase),
});

const toRecipeCost = ({ lines, missing, ...cost }: Schemas['RecipeCost']): RecipeCost => ({
  currency: cost.currency ?? '',
  quantity: cost.quantity ?? 0,
  unit: cost.unit ?? null,
  lines: (lines ?? []).map((line) => ({
    ...{ lineId: line.lineId ?? 0, itemId: line.itemId ?? 0, name: line.itemName ?? '', quantity: line.quantity ?? 0, unit: line.unit ?? '' },
    ...{ cost: line.cost ?? null, complete: line.complete ?? false },
  })),
  ...{ other: cost.other ?? 0, total: cost.total ?? 0, perPiece: cost.perPiece ?? 0, priceUnit: cost.priceUnit ?? null, complete: cost.complete ?? false },
  // One can be missing in a line and in the recipe of another line: that is one price to enter.
  missing: [...new Map((missing ?? []).map((x) => [`${x.itemId} ${x.reason}`, toMissing(x)])).values()],
});

const asSent = <T>(answer: T): T => answer;

export function createInsightsApi({ client, call, changeItem }: InventoryCalls): InsightsApi {
  return {
    getTrends: (by, from) => inOwnZone((zone) => call(() => client.GET('/api/insights/trends', { params: { query: { by, from, ...zone } } }), asSent)),
    getItemHistory: (id, by) =>
      inOwnZone((zone) => call(() => client.GET('/api/Items/{id}/history', { params: { path: { id }, query: { by, ...zone } } }), asSent)),
    getSpending: (by, from) => inOwnZone((zone) => call(() => client.GET('/api/insights/spending', { params: { query: { by, from, ...zone } } }), asSent)),
    getReceipts: (page) =>
      call(
        () => client.GET('/api/receipts', { params: { query: { page, pageSize: receiptsPerPage } } }),
        ({ receipts, count }) => ({ receipts: (receipts ?? []).map(toSummary), count: count ?? 0 }),
      ),
    readReceipt: (id) => call(() => client.GET('/api/receipts/{id}', { params: { path: { id } } }), toReceipt),
    changeReceipt: (id, { lines, ...change }) =>
      call(
        () =>
          client.PATCH('/api/receipts/{id}', {
            params: { path: { id } },
            body: { ...change, ...(lines !== undefined && { lines: lines.map(({ clear, ...line }) => ({ ...line, ...(clear !== undefined && { clear: [...clear] }) })) }) },
          }),
        toReceipt,
      ),
    getPrices: (id) => call(() => client.GET('/api/Items/{id}/prices', { params: { path: { id } } }), toPrices),
    enterPurchase: (id, { day, ...purchase }) =>
      call(() => client.PUT('/api/Items/{id}/price', { params: { path: { id } }, body: { ...purchase, date: day } }), toPrices),
    setPackSize: (id, size) =>
      changeItem(id, ({ conversions }) => ({
        conversions: [...(conversions ?? []).filter(({ unit }) => !isUnit(unit) || !sameKind(size.unit).includes(unit)), size],
      })),
    getRecipeCost: (id) => call(() => client.GET('/api/recipes/{id}/cost', { params: { path: { id } } }), toRecipeCost),
    setOtherCost: async (id, otherCost) => {
      // InventoryService only replaces a whole recipe.
      const current = await call(() => client.GET('/api/recipes/{id}', { params: { path: { id } } }), toRecipe);
      return current.ok
        ? call(() => client.PUT('/api/recipes/{id}', { params: { path: { id } }, body: fromRecipe({ ...current.value, otherCost: otherCost ?? undefined }) }), toRecipe)
        : current;
    },
    setSellingPrice: (id, sellingPrice) => changeItem(id, () => ({ sellingPrice })),
  };
}
