// Days as the calendar has them, YYYY-MM-DD, without a time zone: the day a receipt was printed on.

const pad = (part: number): string => String(part).padStart(2, '0');

/** The day it is on this device, or was at that moment. */
export function dayOf(moment: Date): string {
  return `${String(moment.getFullYear()).padStart(4, '0')}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
}

/** At noon, so that no time zone and no change of the clocks makes it another day. */
export const toDate = (day: string): Date => new Date(`${day}T12:00:00`);

/** A day a receipt can have: it exists, and is no later than tomorrow, which it can be already where the receipt is from. */
export function isReceiptDay(day: string, now = new Date()): boolean {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const date = /^20\d\d-\d\d-\d\d$/.test(day) ? toDate(day) : null;
  return date !== null && !Number.isNaN(date.getTime()) && dayOf(date) === day && day <= dayOf(tomorrow);
}

/** How many days ago that day was: 0 for today. */
export function daysSince(day: string, now = new Date()): number {
  return Math.round((toDate(dayOf(now)).getTime() - toDate(day).getTime()) / 86_400_000);
}
