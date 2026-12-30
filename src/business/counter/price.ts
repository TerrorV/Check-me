// What the user takes for something. Only owners and members see it: the server sends staff no prices.
import type { ConsumptionLine, StockItem } from '../../inventory/client';
import { householdCurrency } from '../../inventory/insightsClient';
import { inBaseUnit } from '../../inventory/shortage';
import { unitText } from '../../inventory/stockFormat';
import type { Texts } from '../../i18n/messages';
import { moneyText } from '../../receipts/money';

/** A selling price is for one piece, one kg or one litre. */
const pricedIn = ({ baseUnit }: StockItem): string => (baseUnit === 'g' ? 'kg' : baseUnit === 'ml' ? 'l' : baseUnit);

const money = (amount: number, texts: Texts): string => moneyText(amount, householdCurrency, texts);

/** "2.50 EUR", "12.00 EUR/kg"; null for something without a price. */
export function priceText(item: StockItem, texts: Texts): string | null {
  const unit = pricedIn(item);
  return item.sellingPrice === undefined ? null : `${money(item.sellingPrice, texts)}${unit === 'pcs' ? '' : `/${unitText(unit, 1, texts)}`}`;
}

/** For so much of it, in cents; null when it has no price. */
export function priceOf(line: ConsumptionLine, item: StockItem): number | null {
  const amount = inBaseUnit(line, item);
  return item.sellingPrice === undefined || amount === null ? null : Math.round(item.sellingPrice * 100 * (item.baseUnit === 'g' || item.baseUnit === 'ml' ? amount / 1000 : amount));
}

export const centsText = (cents: number, texts: Texts): string => money(cents / 100, texts);
