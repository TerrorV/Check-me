// What came in from sales, what it cost and what is left, in a sentence.
import type { Texts } from '../i18n/messages';
import { moneyText, sumOf } from '../receipts/money';
import type { TranslateInsights } from './insightsTexts';
import type { ProductResult } from './spending';
import { sum } from './trends';

/** Both its price and its cost are known of some of what was sold. */
export const isKnown = ({ quantity }: ProductResult): boolean => sum(quantity) > 0;

export function describeResult(products: readonly ProductResult[], texts: Texts, t: TranslateInsights): string {
  // Never across currencies; today InventoryService has one for all sales.
  const currencies = [...new Set(products.filter(isKnown).map(({ currency }) => currency))];
  const sentence = (currency: string): string => {
    const all = products.filter((product) => product.currency === currency);
    const total = (part: 'turnover' | 'cost' | 'left'): number => sumOf(all.flatMap((product) => product[part]));
    const money = (amount: number): string => moneyText(amount, currency, texts);
    const [said, left] = [{ turnover: money(total('turnover')), cost: money(total('cost')) }, total('left')];
    return left < 0 ? t('insights.sales.loss', { ...said, loss: money(-left) }) : t('insights.sales.sum', { ...said, left: money(left) });
  };
  return currencies.length === 0 ? t('insights.sales.none', { madeOf: texts.t('inventory.recipes.madeOf') }) : currencies.map(sentence).join(' ');
}
