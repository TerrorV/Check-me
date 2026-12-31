// What to make, what to buy and what to use soon, and the day of staff from what they can read (CM-138).
import { describe, expect, it } from 'vitest';
import type { Batch, Recipe, Sale, StockItem } from '../../inventory/client';
import { dayAfter } from '../../inventory/expiry';
import { stockItem } from '../../test/fakeInventory';
import { dayFromStock, lowItems, nextToMake, soonItems } from './day';
import { recentWork } from './recent';

const now = new Date(2026, 11, 30, 15);
const today = '2026-12-30';
const at = (daysAgo: number, hour = 9): string => new Date(2026, 11, 30 - daysAgo, hour).toISOString();
const line = (id: number, itemId: number, quantity: number, unit: string) => ({ id, itemId, quantity, unit });
const rolls: Recipe = { id: 1, name: 'Rolls', servings: 1, product: { itemId: 1, quantity: 20, unit: 'pcs', mode: 'forStock' }, lines: [line(11, 5, 500, 'g')] };
const coffee: Recipe = { id: 2, name: 'Coffee', servings: 1, product: { itemId: 3, quantity: 1, unit: 'pcs', mode: 'toOrder' }, lines: [line(21, 7, 18, 'g')] };
const recipes = [rolls, coffee];
const made = (recipe: Recipe): StockItem['madeBy'] => ({ recipeId: recipe.id, recipeName: recipe.name, mode: recipe.product?.mode ?? 'forStock' });
const roll = (amount: number, part: Partial<StockItem> = {}) => stockItem(1, 'Roll', { amount, madeBy: made(rolls), ...part });
const flour = (amount: number, part: Partial<StockItem> = {}) => stockItem(5, 'Flour', { baseUnit: 'g', amount, ...part });
const sale = (id: number, daysAgo: number, itemId: number, quantity: number, unit = 'pcs', part: Partial<Sale> = {}): Sale => ({
  ...{ id, createdAt: at(daysAgo), memberId: 'ana', undoneAt: null, undoneByMemberId: null, missing: [] },
  items: [{ itemId, quantity, unit, name: `#${itemId}`, recipeId: null, lines: [{ itemId, quantity, unit, baseUnit: unit, taken: quantity, missing: 0 }] }],
  ...part,
});
const batch = (id: number, daysAgo: number, good: number, failed = 0, part: Partial<Batch> = {}): Batch => ({
  ...{ id, createdAt: at(daysAgo), memberId: 'boris', undoneAt: null, undoneByMemberId: null, recipeName: 'Rolls', itemId: 1, good, failed, unit: 'pcs', expiresOn: null },
  lines: [{ itemId: 5, quantity: ((good + failed) * 500) / 20, unit: 'g' }],
  ...part,
});

describe('the day of staff', () => {
  it('has what was sold and made today, each product once, and nothing of money', () => {
    const items = [roll(8, { sellingPrice: 0.5 }), stockItem(9, 'Olives', { baseUnit: 'g', amount: 900 })];
    const sales = [sale(5, 0, 1, 2), sale(4, 0, 9, 0.25, 'kg'), sale(3, 0, 9, 100, 'g'), sale(2, 0, 1, 7, 'pcs', { undoneAt: at(0, 10) }), sale(1, 1, 1, 30)];
    const batches = [batch(3, 0, 20, 1), batch(2, 0, 18, 2), batch(1, 0, 40, 0, { undoneAt: at(0) })];
    const day = dayFromStock(sales, batches, items, now);
    expect(day).toMatchObject({ day: today, turnover: null });
    expect(day.sold).toEqual([
      { itemId: 9, name: 'Olives', quantity: 350, unit: 'g' },
      { itemId: 1, name: 'Roll', quantity: 2, unit: 'pcs' },
    ]);
    expect(day.made).toEqual([{ itemId: 1, name: 'Roll', good: 38, failed: 3, unit: 'pcs' }]);
  });

  it('names what was deleted since as it was sold, in the unit it was sold in', () => {
    expect(dayFromStock([sale(1, 0, 77, 2, 'kg')], [batch(1, 0, 3)], [], now)).toMatchObject({ sold: [{ name: '#77', quantity: 2, unit: 'kg' }], made: [{ name: 'Rolls', good: 3 }] });
  });

  it('works out when something runs out from the last weeks, but not from one day', () => {
    const items = [roll(10), flour(3500), stockItem(2, 'Bread', { amount: 4 })];
    // 70 rolls in 14 days: 5 a day. Flour: 1000 g within the last days count as one week.
    const sales = [sale(3, 13, 1, 35), sale(2, 0, 1, 35), sale(1, 0, 2, 40), sale(9, 60, 1, 5000)];
    const batches = [batch(2, 0, 20), batch(1, 1, 20)];
    const { runsOut } = dayFromStock(sales, batches, items, now);
    expect(Object.fromEntries(runsOut)).toEqual({ 1: '2027-01-01', 5: '2027-01-23' });
  });
});

describe('what to make next', () => {
  const nextIds = (items: readonly StockItem[], runsOut: Record<number, string> = {}) =>
    nextToMake(items, recipes, new Map(Object.entries(runsOut).map(([id, day]) => [Number(id), day])), today).map(({ item }) => item.id);

  it.each([
    ['there is none of', roll(0), {}, true],
    ['is at the least someone wants', roll(8, { reorderThreshold: 8 }), {}, true],
    ['will not last until the day after tomorrow', roll(8), { 1: '2027-01-01' }, true],
    ['lasts longer', roll(8, { reorderThreshold: 7 }), { 1: '2027-01-02' }, false],
    ['is made to order', stockItem(3, 'Coffee', { amount: 0, madeBy: made(coffee) }), {}, false],
    ['is bought', flour(0), {}, false],
  ] as const)('what %s', (_, item, runsOut, isNext) => expect(nextIds([item], runsOut)).toEqual(isNext ? [item.id] : []));

  it('says what the material is enough for, or what is missing', () => {
    const [next] = nextToMake([roll(0), flour(800)], recipes, new Map(), today);
    expect(next).toMatchObject({ canMake: 32, missing: [], runsOutOn: null });
    expect(nextToMake([roll(0), flour(200)], recipes, new Map(), today)[0]).toMatchObject({ canMake: 8, missing: [{ itemId: 5, quantity: 300, unit: 'g' }] });
  });
});

describe('what to buy', () => {
  const low = (items: readonly StockItem[], runsOut: Record<number, string> = {}, sold: Record<string, number> = {}) =>
    lowItems(items, recipes, new Map(Object.entries(runsOut).map(([id, day]) => [Number(id), day])), sold, today).map(({ item, runsOutOn }) => [item.name, runsOutOn]);

  it('is what is at its threshold or runs out within a week, what there is none of first', () => {
    const items = [flour(900, { reorderThreshold: 1000 }), stockItem(7, 'Beans', { baseUnit: 'g', amount: 0 }), stockItem(8, 'Cup', { amount: 40 }), stockItem(6, 'Yeast', { amount: 5 })];
    expect(low(items, { 6: '2027-01-06', 8: '2027-01-07', 5: '2027-02-20' })).toEqual([['Beans', null], ['Yeast', '2027-01-06'], ['Flour', '2027-02-20']]);
  });

  it('is not what a recipe makes, nor something there is none of that nobody misses', () => {
    const items = [roll(0, { reorderThreshold: 5 }), stockItem(8, 'Cup'), stockItem(2, 'Jam')];
    expect(low(items)).toEqual([]);
    expect(low(items, {}, { 2: 3 })).toEqual([['Jam', null]]); // it was sold lately
  });
});

it('what to use soon is what has a date within a week or past it, by the oldest one', () => {
  const portions = (...days: readonly [number, number][]) => ({ portions: [...days.map(([days, amount]) => ({ expiresAt: dayAfter(today, days), amount })), { expiresAt: null, amount: 1 }] });
  const items = [
    stockItem(1, 'Milk', { amount: 5, ...portions([8, 1], [7, 2], [2, 2]) }),
    stockItem(2, 'Cream', { amount: 1, ...portions([-1, 1]) }),
    stockItem(3, 'Jam', { amount: 1, ...portions([9, 1]) }),
    stockItem(4, 'Salt', { amount: 1 }),
  ];
  expect(soonItems(items, today).map(({ itemName, dates }) => [itemName, dates.map(({ expiresAt }) => expiresAt)])).toEqual([
    ['Cream', ['2026-12-29']],
    ['Milk', ['2027-01-01', '2027-01-06']],
  ]);
});

it('who did what: the last seven days, by person, whoever was there last first; what was undone does not count', () => {
  const work = recentWork([sale(3, 0, 1, 2), sale(2, 1, 1, 2, 'pcs', { undoneAt: at(1) }), sale(1, 8, 1, 2)], [batch(1, 0, 20, 0, { createdAt: at(0, 11) }), batch(2, 2, 20, 0, { memberId: null })], now.getTime());
  expect(work.map(({ memberId, sales, batches, records }) => [memberId, sales, batches, records.length])).toEqual([['boris', 0, 1, 1], ['ana', 1, 0, 2], [null, 0, 1, 1]]);
});
