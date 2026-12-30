// "Probably running out" (PLAN.md D33, InventoryService INV-114): which estimates are shown, and how a day and its reason
// are worded. An estimate is never worded to the hour, and further away only in weeks or months.
import type { Texts } from '../i18n/messages';
import { dayOf, daysSince, toDate } from '../receipts/day';
import type { Unit } from '../store/types';
import type { ItemForecast } from './client';
import { dayAfter } from './expiry';
import { formatQuantity } from './stockFormat';

/** The card looks so many days ahead, and "Still enough" keeps something off it for as many. */
const soonDays = 7;
const weeksUntil = 56;
const daysPerMonth = 30.44;

const daysUntil = (day: string): number => -daysSince(day);

/** An item that has an estimate. */
export type Estimated = ItemForecast & { readonly runsOutOn: string };

export const isEstimated = (item: ItemForecast): item is Estimated => item.runsOutOn !== null;

/** An estimate that nobody has put off or switched off. */
export const isWanted = (item: ItemForecast): item is Estimated => isEstimated(item) && !item.off && item.snoozedUntil === null;

/** Runs out within seven days, or has already. */
export const isSoon = (item: ItemForecast): boolean => isWanted(item) && daysUntil(item.runsOutOn) <= soonDays;

/** The day on which something with "Still enough" may come up again. */
export const nextTime = (): string => dayAfter(dayOf(new Date()), soonDays);

/** "today", "yesterday", "tomorrow". */
const nearDay = (days: number, { language }: Texts): string => new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(days, 'day');
const weekday = (day: string, { language }: Texts): string => new Intl.DateTimeFormat(language, { weekday: 'long' }).format(toDate(day));

/** "Around Friday", "In 1 to 2 weeks", "In about 3 months". */
export function describeWhen({ runsOutOn, earliest, latest, isOut }: Pick<Estimated, 'runsOutOn' | 'earliest' | 'latest' | 'isOut'>, texts: Texts): string {
  const { t } = texts;
  const days = daysUntil(runsOutOn);
  if (isOut) {
    return t('inventory.forecast.when.out');
  }
  if (days < 0) {
    return t('inventory.forecast.when.past');
  }
  if (days < 2) {
    return t('inventory.forecast.when.near', { day: nearDay(days, texts) });
  }
  if (days < 7) {
    return t('inventory.forecast.when.weekday', { day: weekday(runsOutOn, texts) });
  }
  if (days > 365) {
    return t('inventory.forecast.when.years');
  }
  const [first, last] = [daysUntil(earliest ?? runsOutOn), daysUntil(latest ?? runsOutOn)];
  if (days <= weeksUntil) {
    const [from, to] = [Math.round(first / 7), Math.round(last / 7)];
    if (to < 2) {
      return t('inventory.forecast.when.aWeek');
    }
    if (from < 1) {
      return t('inventory.forecast.when.withinWeeks', { to });
    }
    return from < to ? t('inventory.forecast.when.weeks', { from, to }) : t('inventory.forecast.when.aboutWeeks', { number: to });
  }
  const [from, to] = [Math.max(Math.round(first / daysPerMonth), 1), Math.round(last / daysPerMonth)];
  if (from < to && to <= 12) {
    return t('inventory.forecast.when.months', { from, to });
  }
  const months = Math.round(days / daysPerMonth);
  return t('inventory.forecast.when.aboutMonths', { number: months });
}

const larger: Partial<Record<Unit, Unit>> = { g: 'kg', ml: 'l' };
const smaller: Partial<Record<Unit, Unit>> = { kg: 'g', l: 'ml' };

/** In the unit one would say it in: 1500 g are 1.5 kg, and 0.6 kg are 600 g. */
function plainAmount(amount: number, unit: Unit, texts: Texts): string {
  const [up, down] = [larger[unit], smaller[unit]];
  if (up !== undefined && amount >= 1000) {
    return formatQuantity(amount / 1000, up, texts);
  }
  return down !== undefined && amount > 0 && amount < 1 ? formatQuantity(amount * 1000, down, texts) : formatQuantity(amount, unit, texts);
}

/** To two digits: more would say that it is known better than it is. */
const roughly = (amount: number): number => Number(amount.toPrecision(2));

function lastTime(day: string, texts: Texts): string {
  const ago = daysSince(day);
  if (ago < 2) {
    return texts.t('inventory.forecast.why.lastNear', { day: nearDay(-ago, texts) });
  }
  return texts.t('inventory.forecast.why.lastOn', { day: ago < 7 ? weekday(day, texts) : texts.formatDate(toDate(day)) });
}

/**
 * What the estimate comes from: "You buy milk about every 4 days, last on Friday." or "About 1.5 kg a week, 600 g left."
 * @param left How much there is, in the item's base unit; undefined when that is not known.
 */
export function describeReason({ name, use, purchases, isOut }: ItemForecast, left: number | undefined, texts: Texts): string {
  const { t } = texts;
  if (use !== null) {
    // Less than one piece a week says more as pieces a month.
    const isRare = use.unit === 'pcs' && use.averagePerWeek < 1;
    const amount = plainAmount(roughly(isRare ? (use.averagePerWeek * daysPerMonth) / 7 : use.averagePerWeek), use.unit, texts);
    const pace = t(isRare ? 'inventory.forecast.why.aMonth' : 'inventory.forecast.why.aWeek', { amount });
    return isOut || left === undefined ? `${pace}.` : t('inventory.forecast.why.left', { pace, left: plainAmount(left, use.unit, texts) });
  }
  if (purchases === null) {
    return '';
  }
  const days = Math.round(purchases.days);
  const last = lastTime(purchases.last, texts);
  return days < 2 ? t('inventory.forecast.why.daily', { name, last }) : t('inventory.forecast.why.purchases', { name, days, last });
}
