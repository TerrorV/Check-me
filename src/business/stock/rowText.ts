// What the lines of the page Stock say, in the active language: the same in a table, on a card and at the side.
import { costText, describeLeft } from '../../inventory/costFormat';
import { formatExpiry } from '../../inventory/expiry';
import { householdCurrency } from '../../inventory/insightsClient';
import type { TranslateInsights } from '../../inventory/insightsTexts';
import { exactMoney } from '../../inventory/priceFormat';
import { formatQuantity } from '../../inventory/stockFormat';
import type { Texts } from '../../i18n/messages';
import { toDate } from '../../receipts/day';
import { forOne, priceText } from '../counter/price';
import type { BusinessTexts } from '../texts';
import type { Column, StockRow } from './stockRows';

/** What cannot be said, or is not there. */
export const nothing = '–';
const notYet = '…';

export interface RowTexts {
  readonly texts: Texts;
  readonly own: BusinessTexts['t'];
  readonly insights: TranslateInsights;
}

/** "0.62 EUR", "at least 12.00 EUR/kg". */
export function costOf({ cost, item }: StockRow, { texts, insights }: RowTexts): string {
  if (cost == null) {
    return cost === null ? nothing : notYet;
  }
  const amount = forOne(cost.complete ? exactMoney(cost.amount, householdCurrency, texts) : costText(cost.amount, householdCurrency, true, texts, insights), item, texts);
  return cost.complete ? amount : insights('insights.cost.atLeast', { amount });
}

/** "0.88 EUR (58.7% of the price)"; null without a price or a cost. */
export function leftOf({ cost, item }: StockRow, { texts, insights }: RowTexts): { readonly text: string; readonly isLoss: boolean } | null {
  return cost == null || item.sellingPrice === undefined
    ? null
    : describeLeft(item.sellingPrice, { perPiece: cost.amount, currency: householdCurrency, complete: cost.complete }, texts, insights);
}

export function amountOf({ item, isToOrder, amount }: StockRow, { texts, own }: RowTexts): string {
  if (amount === null) {
    return texts.t('inventory.recipes.is.toOrder');
  }
  const text = formatQuantity(amount, item.baseUnit, texts);
  return isToOrder ? own('business.sell.enoughFor', { amount: text }) : text;
}

export function cellText(row: StockRow, column: Column, how: RowTexts): string {
  const { item, place, soonest } = row;
  const { texts } = how;
  switch (column) {
    case 'name':
      return item.name;
    case 'amount':
      return amountOf(row, how);
    case 'threshold':
      return item.reorderThreshold === null ? nothing : formatQuantity(item.reorderThreshold, item.baseUnit, texts);
    case 'place':
      return place === '' ? nothing : place;
    case 'soonest':
      return soonest === null ? nothing : texts.formatDate(toDate(soonest));
    case 'cost':
      return costOf(row, how);
    case 'price':
      return priceText(item, texts) ?? nothing;
    case 'left':
      return leftOf(row, how)?.text ?? (row.cost === undefined && item.sellingPrice !== undefined ? notYet : nothing);
  }
}

export const soonText = (day: string, texts: Texts): string => formatExpiry(day, texts);
