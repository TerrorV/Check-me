// What something costs to make, in words (InventoryService INV-111). While a price is missing an amount is "at least" that.
import type { Texts } from '../i18n/messages';
import { moneyText, sumOf, toCents } from '../receipts/money';
import type { Batch } from './client';
import type { RecipeCost } from './insightsClient';
import type { TranslateInsights } from './insightsTexts';
import { shareText } from './priceFormat';
import { formatQuantity } from './stockFormat';

/** "piece", "kg", "litre": what a price is for. */
export function pricedUnit(unit: string | null, t: TranslateInsights): string {
  return t(unit === 'kg' || unit === 'g' ? 'insights.cost.unit.kg' : unit === 'l' || unit === 'ml' ? 'insights.cost.unit.l' : 'insights.cost.unit.pcs');
}

/** "0.42 EUR", or "at least 0.42 EUR". */
export function costText(amount: number, currency: string, complete: boolean, texts: Texts, t: TranslateInsights): string {
  const money = moneyText(amount, currency, texts);
  return complete ? money : t('insights.cost.atLeast', { amount: money });
}

/** What one piece costs: "0.62 EUR", or "at least 0.42 EUR, the price of Eggs is missing". */
export function describeCost({ perPiece, currency, complete, lines, other, missing }: RecipeCost, texts: Texts, t: TranslateInsights): string {
  const amount = moneyText(perPiece, currency, texts);
  if (complete) {
    return amount;
  }
  const names = [...new Map(missing.map(({ itemId, name }) => [itemId, name])).values()];
  const said = { count: names.length, names: new Intl.ListFormat(texts.language, { type: 'conjunction' }).format(names) };
  return other === 0 && lines.every(({ cost }) => cost === null) ? t('insights.cost.unknown', said) : t('insights.cost.missing', { ...said, amount });
}

/** What is left of the selling price: "0.88 EUR (58.7% of the price)". */
export function describeLeft(sellingPrice: number, { perPiece, currency, complete }: Pick<RecipeCost, 'perPiece' | 'currency' | 'complete'>, texts: Texts, t: TranslateInsights): { readonly text: string; readonly isLoss: boolean } {
  const left = sumOf([sellingPrice, -perPiece]);
  const amount = moneyText(left, currency, texts);
  const text = sellingPrice === 0 ? amount : t('insights.cost.leftOf', { amount, percent: shareText(left / sellingPrice, texts) });
  return { text: complete ? text : t('insights.cost.atMost', { amount: text }), isLoss: left < 0 };
}

/** What a batch cost, a sentence each: "This batch cost 4.40 EUR: 1.47 EUR per good piece. One failed piece cost 1.10 EUR." */
export function describeBatchCost({ cost, good, failed, unit }: Batch, texts: Texts, t: TranslateInsights): string[] {
  if (cost === undefined) {
    return [];
  }
  const money = (amount: number): string => costText(amount, cost.currency, cost.complete, texts, t);
  const amount = money(cost.total);
  const each = cost.perPiece === null || toCents(cost.perPiece) === toCents(cost.total) ? null : { amount, each: money(cost.perPiece), unit: pricedUnit(unit, t) };
  // A piece that failed took as much as a good one.
  const lost = money(Math.round((toCents(cost.total) * failed) / (good + failed)) / 100);
  return [
    each === null ? t('insights.batch.cost', { amount }) : t(failed > 0 ? 'insights.batch.costGood' : 'insights.batch.costEach', each),
    // When nothing was good, that is said already.
    ...(failed === 0 || good === 0
      ? []
      : [unit === 'pcs' && failed === 1 ? t('insights.batch.failedOne', { amount: lost }) : t('insights.batch.failed', { quantity: formatQuantity(failed, unit, texts), amount: lost })]),
    ...(cost.complete ? [] : [t('insights.batch.missing')]),
  ];
}
