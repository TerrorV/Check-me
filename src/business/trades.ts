// What a business does. It only changes the examples on the pages, so it stays on this device (accountStorage.ts); the
// server keeps nothing of it.

export const trades = ['bakery', 'cafe', 'workshop', 'other'] as const;

export type Trade = (typeof trades)[number];

export function isTrade(value: unknown): value is Trade {
  return trades.some((trade) => trade === value);
}
