// What was ticked off by its barcode a short while ago, so that a photo of the same purchase does not count it again
// (PLAN.md D29). In memory only: a reload is the end of it, and the user still confirms every line of a photo.
import type { Item } from '../store/types';

/** Longer than a trip to the shop; the same product on a later photo was bought again. */
const maxAgeMs = 6 * 60 * 60 * 1000;

const ticks = new Map<string, { readonly barcode: string; readonly at: number }>();

export function noteTick(itemId: string, barcode: string): void {
  ticks.set(itemId, { barcode, at: Date.now() });
}

/** The tick was undone. */
export function forgetTick(itemId: string): void {
  ticks.delete(itemId);
}

/** The barcode each of these items was ticked off with, by item ID; only of those that are still ticked off. */
export function recentTicks(items: readonly Item[]): ReadonlyMap<string, string> {
  const oldest = Date.now() - maxAgeMs;
  return new Map(
    items.flatMap(({ id, state }) => {
      const tick = state === 'done' ? ticks.get(id) : undefined;
      return tick === undefined || tick.at < oldest ? [] : [[id, tick.barcode] as const];
    }),
  );
}
