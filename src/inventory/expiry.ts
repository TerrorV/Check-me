// Best-before dates (PLAN.md D33, InventoryService INV-113): the quick choices, and how a date is written. A date belongs to
// what was put in together. Days are YYYY-MM-DD on the device's calendar.
import { useEffect, useState } from 'react';
import type { Texts } from '../i18n/messages';
import { dayOf, daysSince, toDate } from '../receipts/day';
import type { InventoryApi, StockItem, StockMovement } from './client';

/**
 * Whether InventoryService keeps a best-before date for each purchase; one from before INV-113 would drop it without a word.
 * The items tell; while there are none, the call for what expires does.
 */
export async function keepsDates(api: InventoryApi, items: readonly StockItem[]): Promise<boolean> {
  return items.length > 0 ? items.some(({ portions }) => portions !== undefined) : (await api.getExpiring()).ok;
}

/** How long something keeps: this many days, or until the same day of the next month. */
export type Span = number | 'month';

/** What is chosen: a span, a date that is typed, or nothing. */
export interface Expiry {
  readonly choice: Span | 'date' | null;
  readonly typed: string;
}

export const noExpiry: Expiry = { choice: null, typed: '' };

const quickSpans: readonly Span[] = [3, 7, 'month'];

/** The same day of the next month, or that month's last day. */
function nextMonth(day: string): string {
  const date = toDate(day);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 2, 0).getDate();
  return dayOf(new Date(date.getFullYear(), date.getMonth() + 1, Math.min(date.getDate(), lastDay), 12));
}

export function dayAfter(day: string, span: Span): string {
  if (span === 'month') {
    return nextMonth(day);
  }
  const date = toDate(day);
  date.setDate(date.getDate() + span);
  return dayOf(date);
}

/** The date that is chosen; null for none, and for one that is not typed yet. */
export function expiryDay({ choice, typed }: Expiry, today = dayOf(new Date())): string | null {
  return choice === null ? null : choice === 'date' ? (typed === '' ? null : typed) : dayAfter(today, choice);
}

/** "A date" is chosen, and it is not all there or was before today. */
export function isExpiryWrong({ choice, typed }: Expiry, today = dayOf(new Date())): boolean {
  return choice === 'date' && typed < today;
}

/** The spans to offer: the one from last time first, each once, and always the one that is chosen. */
export function spansToOffer(last: Span | null, choice: Expiry['choice']): readonly Span[] {
  const chosen = typeof choice === 'number' ? [choice] : [];
  return [...new Set([...(last === null ? [] : [last]), ...quickSpans, ...chosen])];
}

/** From the day it was put in to its date, the last time that something with a date was put in; null when there was none. */
export function lastSpan(movements: readonly StockMovement[]): Span | null {
  const dated = movements.filter(({ expiresAt, reason }) => expiresAt !== undefined && (reason === 'intake' || reason === 'production'));
  const last = dated.at(-1);
  if (last?.expiresAt === undefined) {
    return null;
  }
  const from = dayOf(new Date(last.createdAt));
  const days = -daysSince(last.expiresAt, toDate(from));
  return days < 1 ? null : nextMonth(from) === last.expiresAt ? 'month' : days;
}

/** The span from last time of an item whose dates are as in `key`; null also when it cannot be found out. */
export type ReadLastSpan = (itemId: number, key: string) => Promise<Span | null>;

/** Asks for the same item again only when its dates have changed: several purchases can be of one item. */
export function createReadLastSpan(api: InventoryApi): ReadLastSpan {
  const known = new Map<string, Promise<Span | null>>();
  return (itemId, key) => {
    const found = known.get(key) ?? api.getMovements(itemId).then((result) => (result.ok ? lastSpan(result.value) : null));
    known.set(key, found);
    return found;
  };
}

/** The span from last time of this item; null while it is not known, and from an InventoryService without dates. */
export function useLastSpan(read: ReadLastSpan, item: StockItem | undefined): Span | null {
  const [known, setKnown] = useState<{ readonly itemId: number; readonly span: Span | null } | null>(null);
  const itemId = item?.id;
  const key = item?.portions === undefined ? null : JSON.stringify([item.id, item.portions]);
  useEffect(() => {
    if (itemId === undefined || key === null) {
      return;
    }
    let live = true;
    void read(itemId, key).then((span) => {
      if (live) {
        setKnown({ itemId, span });
      }
    });
    return () => {
      live = false;
    };
  }, [read, itemId, key]);
  return known !== null && known.itemId === itemId ? known.span : null;
}

/** "3 days", "A week", "A month"; "About 24 months" for what keeps long. */
export function describeSpan(span: Span, { t }: Texts): string {
  if (span === 'month') {
    return t('inventory.expiry.month');
  }
  if (span === 7) {
    return t('inventory.expiry.week');
  }
  return span > 60 ? t('inventory.expiry.months', { count: Math.round(span / 30.44) }) : t('inventory.expiry.days', { count: span });
}

/** "Jan 2, 2027 (in 3 days)", "Dec 29, 2026 (yesterday)"; how far away it is only when that says something. */
export function formatExpiry(day: string, texts: Texts): string {
  const date = texts.formatDate(toDate(day));
  const days = -daysSince(day);
  return Math.abs(days) > 31 ? date : `${date} (${new Intl.RelativeTimeFormat(texts.language, { numeric: 'auto' }).format(days, 'day')})`;
}
