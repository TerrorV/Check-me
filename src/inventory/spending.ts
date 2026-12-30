// "Spending" (PLAN.md D32): what InventoryService says was paid (INV-112), made ready for the page. Amounts of different currencies
// are never added up.
import { sumOf } from '../receipts/money';
import { foodGroups, type FoodGroup } from './client';
import type { SentSpending } from './insightsClient';
import { sum, type Amounts } from './trends';

/** Where some of the money went, over all of the periods. */
export interface Share<Name> {
  readonly name: Name;
  readonly paid: number;
}

export type SpentOn = FoodGroup | 'unsorted' | 'other';

export interface CurrencySpending {
  readonly currency: string;
  /** What was paid in each period, and on how many receipts. */
  readonly paid: Amounts;
  readonly receipts: Amounts;
  /** The most first. Null: the receipts that name no shop. */
  readonly shops: readonly Share<string | null>[];
  /**
   * The most first, then `unsorted` products, then what is `other` than products: that can be less than nothing. Together they are
   * all that was paid. Null while the household has its products not sorted into groups.
   */
  readonly groups: readonly Share<SpentOn>[] | null;
}

/** What one unit cost on one receipt. */
export interface PricePaid {
  readonly receiptId: number;
  readonly day: string;
  readonly shop: string | null;
  readonly unitPrice: number;
}

/** An item that cost more or less than the time before. */
export interface PriceChange {
  readonly key: string;
  readonly name: string;
  readonly currency: string;
  readonly unit: string;
  readonly percent: number;
  readonly now: PricePaid;
  readonly before: PricePaid;
}

/** What one product was sold for and what it cost, in each period: only of sales of which both are known. */
export interface ProductResult {
  readonly key: string;
  readonly name: string;
  readonly unit: string;
  readonly currency: string;
  readonly quantity: Amounts;
  readonly turnover: Amounts;
  readonly cost: Amounts;
  readonly left: Amounts;
  /** How much was sold without a price or without a known cost. */
  readonly unknown: Amounts;
}

export interface Spending {
  /** The first day of each period, oldest first; the last one is the current period, which is not over. */
  readonly starts: readonly string[];
  readonly currencies: readonly CurrencySpending[];
  /** The largest change first. */
  readonly dearer: readonly PriceChange[];
  readonly cheaper: readonly PriceChange[];
  /** What was sold, the most money first. */
  readonly products: readonly ProductResult[];
}

type SentPrice = NonNullable<NonNullable<NonNullable<SentSpending['priceChanges']>['up']>[number]>;

const toPaid = ({ receiptId, day, shop, unitPrice }: NonNullable<SentPrice['now']>): PricePaid => ({
  receiptId: receiptId ?? 0,
  day: day ?? '',
  shop: shop ?? null,
  unitPrice: unitPrice ?? 0,
});

const toChange = ({ name, currency, priceUnit, changePercent, now = {}, before = {} }: SentPrice): PriceChange => ({
  key: `${now.receiptId} ${now.lineId}`,
  name: name ?? '',
  currency: currency ?? '',
  unit: priceUnit ?? '',
  percent: changePercent ?? 0,
  now: toPaid(now),
  before: toPaid(before),
});

export function readSpending({ periods, currencies, priceChanges, products }: SentSpending): Spending {
  const starts = (periods ?? []).map(({ start }) => start ?? '');
  const amounts = (sent: readonly number[] | null | undefined): Amounts => starts.map((_, i) => sent?.[i] ?? 0);
  const paidFor = <Name>(name: Name, sent: readonly number[] | null | undefined): Share<Name>[] => {
    const paid = sumOf(amounts(sent));
    return paid === 0 ? [] : [{ name, paid }];
  };
  return {
    starts,
    currencies: (currencies ?? []).map(({ currency, total, receipts, shops, groups, unsorted, other }) => {
      // One this client does not know is not sorted, as far as it can tell.
      const isKnown = ({ group }: { group?: FoodGroup }): boolean => group !== undefined && foodGroups.includes(group);
      const unknown = (groups ?? []).filter((x) => !isKnown(x)).map(({ paid }) => amounts(paid));
      const unsortedToo = amounts(unsorted).map((paid, i) => sumOf([paid, ...unknown.map((x) => x[i])]));
      return {
        currency: currency ?? '',
        paid: amounts(total),
        receipts: amounts(receipts),
        shops: (shops ?? []).filter((x) => sum(amounts(x.receipts)) > 0).map(({ shop, total: paid }) => ({ name: shop ?? null, paid: sumOf(amounts(paid)) })),
        groups:
          groups == null
            ? null
            : [
                ...groups
                  .filter(isKnown)
                  .flatMap(({ group, paid }): Share<SpentOn>[] => paidFor(group as FoodGroup, paid))
                  .sort((a, b) => b.paid - a.paid),
                ...paidFor('unsorted' as const, unsortedToo),
                ...paidFor('other' as const, other),
              ],
      };
    }),
    dearer: (priceChanges?.up ?? []).map(toChange),
    cheaper: (priceChanges?.down ?? []).map(toChange),
    products: (products ?? [])
      .map(({ itemId, name, unit, currency, quantity, turnover, cost, left, unknown }) => ({
        ...{ key: `${itemId} ${currency} ${unit}`, name: name ?? '', unit: unit ?? '', currency: currency ?? '' },
        ...{ quantity: amounts(quantity), turnover: amounts(turnover), cost: amounts(cost), left: amounts(left), unknown: amounts(unknown) },
      }))
      .filter((product) => sum(product.quantity) + sum(product.unknown) > 0)
      .sort((a, b) => sumOf(b.turnover) - sumOf(a.turnover)),
  };
}

export interface MonthSpending {
  readonly paid: number;
  readonly receipts: number;
}

/**
 * This month so far, and the one before; null where nothing was recorded then or earlier, so that there is nothing to compare with.
 *
 * @param months By month, up to the current one.
 */
export function lastMonths({ starts, currencies }: Spending, currency: string): { readonly now: MonthSpending; readonly before: MonthSpending | null } {
  const found = currencies.find((x) => x.currency === currency);
  const at = (index: number): MonthSpending => ({ paid: found?.paid.at(index) ?? 0, receipts: found?.receipts.at(index) ?? 0 });
  return { now: at(-1), before: starts.length > 1 ? at(-2) : null };
}
