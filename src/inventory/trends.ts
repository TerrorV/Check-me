// "Insights" (PLAN.md D31): the answers of InventoryService (INV-106 to INV-108) made ready for the charts, the calendar
// behind them, and what changed most. Days are YYYY-MM-DD, as InventoryService sends them.
import { foodGroups, type BasketWeek, type FoodGroup, type PeriodLength } from './client';
import type { SentHistory, SentTrends } from './insightsClient';

/** One amount for each period. */
export type Amounts = readonly number[];

/** Something with an amount in each period, in one unit. */
export interface Line {
  /** An item whose unit was changed can be there twice. */
  readonly key: string;
  readonly name: string;
  readonly unit: string;
  readonly amounts: Amounts;
}

export interface BatchLine extends Omit<Line, 'amounts'> {
  readonly good: Amounts;
  readonly failed: Amounts;
}

export interface Trends {
  /** The first day of each period, oldest first; the last one is the current period, which is not over. */
  readonly starts: readonly string[];
  readonly purchases: Amounts;
  /** What was sold, the most regular first. */
  readonly sold: readonly Line[];
  readonly batches: readonly BatchLine[];
}

export interface History {
  readonly starts: readonly string[];
  /** At the end of each period; the last one is the stock now. */
  readonly stock: Amounts;
  readonly unit: string;
  /** Null while there are fewer than four weeks. */
  readonly averageUsePerWeek: number | null;
}

/** A chart needs as many periods. */
export const minPeriods = 3;

export const sum = (amounts: Amounts): number => amounts.reduce((total, x) => total + x, 0);

/** What there was in the most periods comes first: amounts of pieces and of litres cannot be compared. */
function regularFirst<T>(lines: readonly T[], amountsOf: (line: T) => Amounts): T[] {
  const periods = (line: T): number => amountsOf(line).filter((amount) => amount > 0).length;
  return [...lines].sort((a, b) => periods(b) - periods(a) || sum(amountsOf(b)) - sum(amountsOf(a)));
}

export function readTrends({ periods, items, products }: SentTrends): Trends {
  const starts = (periods ?? []).map(({ start }) => start ?? '');
  const amounts = (sent: readonly number[] | null | undefined): Amounts => starts.map((_, i) => sent?.[i] ?? 0);
  const about = ({ itemId, name, unit }: { itemId?: number; name?: string | null; unit?: string | null }) => ({
    key: `${itemId} ${unit}`,
    name: name ?? '',
    unit: unit ?? '',
  });
  const sold = (products ?? []).map((x) => ({ ...about(x), amounts: amounts(x.sold) })).filter((x) => sum(x.amounts) > 0);
  const batches = (items ?? []).map((x) => ({ ...about(x), good: amounts(x.made), failed: amounts(x.failed) })).filter((x) => sum(x.good) + sum(x.failed) > 0);
  return {
    starts,
    purchases: (periods ?? []).map((x) => x.purchases ?? 0),
    sold: regularFirst(sold, (x) => x.amounts),
    batches: regularFirst(batches, (x) => x.good.map((good, i) => good + x.failed[i])),
  };
}

/** @param from What is before the period that begins on this day is left out. */
export function readHistory({ periods, unit, averageUsePerWeek }: SentHistory, from: string): History {
  const shown = (periods ?? []).filter(({ start }) => (start ?? '') >= from);
  return {
    starts: shown.map(({ start }) => start ?? ''),
    stock: shown.map(({ stock }) => stock ?? 0),
    unit: unit ?? '',
    averageUsePerWeek: averageUsePerWeek ?? null,
  };
}

const dayLength = 86_400_000;
const toDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const mondayOf = (day: string): string => toDay(Date.parse(day) - ((new Date(day).getUTCDay() + 6) % 7) * dayLength);

/** The day on the device's calendar. */
export function dayOf(date: Date): string {
  return toDay(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}

/** The first day of the period that begins so many periods after the one that begins on `start`. */
export function periodAfter(start: string, count: number, by: PeriodLength): string {
  const [year, month] = start.split('-').map(Number);
  return by === 'month' ? toDay(Date.UTC(year, month - 1 + count, 1)) : toDay(Date.parse(start) + count * 7 * dayLength);
}

/** The first day of the period in which this day was so many months ago. */
export function startOfSpan(today: string, months: number, by: PeriodLength): string {
  const month = periodAfter(today, -months, 'month');
  const lastDay = Date.parse(periodAfter(month, 1, 'month')) - dayLength;
  const sameDay = Math.min(Date.parse(month) + (Number(today.slice(8)) - 1) * dayLength, lastDay);
  return by === 'month' ? month : mondayOf(toDay(sameDay));
}

/** How many weeks there are from the one with the day `from` to the one with `today`, both included. */
export function weeksFrom(from: string, today: string): number {
  return Math.round((Date.parse(mondayOf(today)) - Date.parse(mondayOf(from))) / (7 * dayLength)) + 1;
}

/** The weeks from the one with this day on. */
export function weeksSince(weeks: readonly BasketWeek[], day: string): BasketWeek[] {
  return weeks.filter((week) => week.start >= mondayOf(day));
}

export interface GroupLine {
  /** `unsorted`: products that nobody has sorted yet. */
  readonly group: Exclude<FoodGroup, 'notFood'> | 'unsorted';
  readonly amounts: Amounts;
}

/** How many different products of each food group there were, added up over the weeks that begin in a period. */
export function groupLines(weeks: readonly BasketWeek[], starts: readonly string[], by: PeriodLength): GroupLine[] {
  const isIn = (week: BasketWeek, start: string): boolean => (by === 'month' ? week.start.slice(0, 7) === start.slice(0, 7) : week.start === start);
  const line = (group: GroupLine['group'], productsIn: (week: BasketWeek) => readonly string[] | undefined): GroupLine => ({
    group,
    amounts: starts.map((start) => sum(weeks.filter((week) => isIn(week, start)).map((week) => productsIn(week)?.length ?? 0))),
  });
  return [
    ...foodGroups.filter((group) => group !== 'notFood').map((group) => line(group, (week) => week.groups[group])),
    line('unsorted', (week) => week.unsorted),
  ].filter(({ amounts }) => sum(amounts) > 0);
}

export interface Bought {
  readonly name: string;
  /** In how many of the weeks. */
  readonly weeks: number;
}

/** What was scanned or ticked off in the most weeks, by the name it had last. */
export function boughtMostOften(weeks: readonly BasketWeek[], count: number): Bought[] {
  const found = new Map<string, Bought>();
  for (const week of weeks) {
    const names = [...Object.values(week.groups).flat(), ...week.unsorted].map((name) => name.trim());
    // InventoryService compares names like this, and has each one once in a week.
    new Map(names.map((name) => [name.toLowerCase(), name])).forEach((name, key) => found.set(key, { name, weeks: (found.get(key)?.weeks ?? 0) + 1 }));
  }
  return [...found.values()].sort((a, b) => b.weeks - a.weeks || a.name.localeCompare(b.name)).slice(0, count);
}

/** What changed most from the last but one finished period to the last one. */
export type Change<T> = { readonly kind: 'more' | 'less'; readonly of: T; readonly now: number; readonly then: number } | { readonly kind: 'same' | 'none' };

/**
 * `same` and `none` are about every line: they are sentences about the whole chart.
 *
 * @param groups All lines of the chart, those that can be compared with each other together. The first group in which something
 *   changed has the main change. The last amount of a line is of the current period, which cannot be compared yet.
 */
export function mainChange<T extends { readonly amounts: Amounts; readonly unit?: string }>(...groups: readonly (readonly T[])[]): Change<T> {
  const changes = groups.map((lines) => lines.map((of) => ({ of, now: of.amounts.at(-2) ?? 0, then: of.amounts.at(-3) ?? 0 })));
  const size = ({ of, now, then }: (typeof changes)[number][number]): number => Math.abs(now - then) * inSmaller(of.unit ?? '').factor;
  for (const group of changes) {
    const [first] = group.filter(({ now, then }) => now !== then).sort((a, b) => size(b) - size(a));
    if (first !== undefined) {
      return { kind: first.now > first.then ? 'more' : 'less', ...first };
    }
  }
  return { kind: changes.flat().some(({ now }) => now > 0) ? 'same' : 'none' };
}

/** Pieces, weights and volumes apart, in the order in which the lines have them. */
export function byMeasure<T extends { readonly unit: string }>(lines: readonly T[]): T[][] {
  const measures = new Map<string, T[]>();
  for (const line of lines) {
    const { unit } = inSmaller(line.unit);
    measures.set(unit, [...(measures.get(unit) ?? []), line]);
  }
  return [...measures.values()];
}

const larger: Readonly<Record<string, string>> = { g: 'kg', ml: 'l' };
const smaller: Readonly<Record<string, string>> = { kg: 'g', l: 'ml' };

/** The unit in which this one is compared with others, and how many of it one is: 1000 g for kg. */
function inSmaller(unit: string): { readonly unit: string; readonly factor: number } {
  return unit in smaller ? { unit: smaller[unit], factor: 1000 } : { unit, factor: 1 };
}

/** Two digits are enough for "about", in the unit in which one would say it: 1483 g is 1.5 kg. */
export function roughly(quantity: number, unit: string): { readonly quantity: number; readonly unit: string } {
  const rough = Number(quantity.toPrecision(2));
  if (rough >= 1000 && unit in larger) {
    return { quantity: rough / 1000, unit: larger[unit] };
  }
  return rough > 0 && rough < 1 && unit in smaller ? { quantity: Number((rough * 1000).toPrecision(2)), unit: smaller[unit] } : { quantity: rough, unit };
}
