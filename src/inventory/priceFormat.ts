// What something cost, in the active language: "13.96 EUR/kg".
import type { Texts } from '../i18n/messages';
import { dayOf, toDate } from '../receipts/day';
import type { TranslateInsights } from './insightsTexts';
import type { PriceChange, PricePaid } from './spending';
import { unitText } from './stockFormat';

const maxDecimals = 6;

function withDecimals(price: number, decimals: number, language: string): string {
  return new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: Math.max(2, decimals) }).format(price);
}

/** Cents are enough for most prices. A screw at 0.0125 needs more, and so do two prices that would look the same. */
function decimalsFor(prices: readonly number[]): number {
  const isEnough = (decimals: number): boolean => {
    const shown = prices.map((price) => price.toFixed(decimals));
    return new Set(shown).size === new Set(prices).size && prices.every((price, i) => Math.abs(Number(shown[i]) - price) <= price * 0.01);
  };
  let decimals = 2;
  while (decimals < maxDecimals && !isEnough(decimals)) {
    decimals += 1;
  }
  return decimals;
}

const ofUnit = (price: string, currency: string, unit: string, texts: Texts): string => `${price}\u00a0${currency}/${unitText(unit, 1, texts)}`;

/** "13.96 EUR/kg". */
export function unitPriceText(price: number, currency: string, unit: string, texts: Texts): string {
  return ofUnit(withDecimals(price, decimalsFor([price]), texts.language), currency, unit, texts);
}

/** "13.96 EUR", for one of whatever: with more decimals where cents would not say it. */
export function exactMoney(price: number, currency: string, { language }: Texts): string {
  return `${withDecimals(price, decimalsFor([price]), language)}\u00a0${currency}`;
}

/** "in November", or the day when that was in the same month. */
function whenBefore(before: PricePaid, now: PricePaid, { language, formatDate, formatMonth }: Texts): { readonly kind: 'In' | 'On'; readonly when: string } {
  if (before.day.slice(0, 7) === now.day.slice(0, 7)) {
    return { kind: 'On', when: formatDate(toDate(before.day)) };
  }
  const isThisYear = before.day.slice(0, 4) === dayOf(new Date()).slice(0, 4);
  return { kind: 'In', when: isThisYear ? new Intl.DateTimeFormat(language, { month: 'long' }).format(toDate(before.day)) : formatMonth(before.day.slice(0, 7)) };
}

/** "Butter 13.96 EUR/kg, was 11.96 at Billa in November". */
export function describePriceChange({ name, currency, unit, now, before }: PriceChange, texts: Texts, t: TranslateInsights): string {
  const decimals = decimalsFor([now.unitPrice, before.unitPrice]);
  const { kind, when } = whenBefore(before, now, texts);
  const said = {
    name,
    now: ofUnit(withDecimals(now.unitPrice, decimals, texts.language), currency, unit, texts),
    then: withDecimals(before.unitPrice, decimals, texts.language),
    when,
  };
  return before.shop === null ? t(`insights.prices.was${kind}`, said) : t(`insights.prices.wasAt${kind}`, { ...said, shop: before.shop });
}

/** "+16.7 %". */
export function percentText(percent: number, { language }: Texts): string {
  return new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(percent / 100);
}

/** "58.7%", of a share from 0 to 1. */
export function shareText(share: number, { language }: Texts): string {
  return new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(share);
}
