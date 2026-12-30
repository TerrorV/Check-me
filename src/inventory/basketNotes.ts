// What this browser remembers about "Our basket" for each household: which ideas are not for it, and in which week the
// page was opened or its card closed. InventoryService has no place for either.
import { ownedName } from '../deviceOwner';

export const basketNotesKey = 'checkme.basket';

interface Notes {
  /** IDs of ideas. */
  readonly notForUs: readonly string[];
  /** The Monday of the week in which the page was last opened, or its card closed. */
  readonly seenWeek: string | null;
}

function readAll(): Readonly<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ownedName(basketNotesKey)) ?? '{}');
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** @param householdId Null without accounts: there is only one inventory then. */
function read(householdId: string | null): Notes {
  const found = readAll()[householdId ?? ''];
  const { notForUs, seenWeek } = (typeof found === 'object' && found !== null ? found : {}) as Record<string, unknown>;
  return {
    notForUs: Array.isArray(notForUs) ? notForUs.filter((id) => typeof id === 'string') : [],
    seenWeek: typeof seenWeek === 'string' ? seenWeek : null,
  };
}

function write(householdId: string | null, notes: Partial<Notes>): void {
  try {
    const all = { ...readAll(), [householdId ?? '']: { ...read(householdId), ...notes } };
    localStorage.setItem(ownedName(basketNotesKey), JSON.stringify(all));
  } catch {
    // Storage can be unavailable or full; an idea then comes back, and so does the card.
  }
}

export function readNotForUs(householdId: string | null): readonly string[] {
  return read(householdId).notForUs;
}

export function writeNotForUs(householdId: string | null, ideas: readonly string[]): void {
  write(householdId, { notForUs: ideas });
}

/** The Monday of this week on the device's calendar, YYYY-MM-DD. */
function thisWeek(): string {
  const now = new Date();
  const monday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
  return monday.toISOString().slice(0, 10);
}

/** The page was opened this week, or its card closed: the card is not shown again before the next one. */
export function wasSeenThisWeek(householdId: string | null): boolean {
  return read(householdId).seenWeek === thisWeek();
}

export function markSeenThisWeek(householdId: string | null): void {
  write(householdId, { seenWeek: thisWeek() });
}
