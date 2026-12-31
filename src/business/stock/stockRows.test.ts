import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recipe } from '../../inventory/client';
import { stockItem } from '../../test/fakeInventory';
import { matchPrices, type Costs } from './costs';
import { search, sortRows, toRows, type Column } from './stockRows';

const place = (id: number, name: string) => ({ id, name });
const portion = (expiresAt: string | null, amount: number) => ({ expiresAt, amount });
const coffee: Recipe = { id: 1, name: 'Coffee', servings: 1, product: { itemId: 3, quantity: 1, unit: 'pcs', mode: 'toOrder' }, lines: [{ id: 1, itemId: 4, quantity: 20, unit: 'g' }] };
const items = [
  stockItem(1, 'Roll 10', { amount: 8, sellingPrice: 0.5, madeBy: { recipeId: 9, recipeName: 'Rolls', mode: 'forStock' }, reorderThreshold: 10, reorderMode: 'suggest' }),
  stockItem(2, 'Roll 9', { amount: 3 }),
  stockItem(3, 'Coffee', { sellingPrice: 1.5, madeBy: { recipeId: 1, recipeName: 'Coffee', mode: 'toOrder' } }),
  stockItem(4, 'Beans', { baseUnit: 'g', amount: 90, locations: [place(1, 'Shelf')], portions: [portion('2027-01-04', 40), portion(null, 50)] }),
  stockItem(5, 'Flour', { baseUnit: 'kg', amount: 2, locations: [place(2, 'Attic'), place(1, 'Shelf')], portions: [portion('2027-03-01', 2)] }),
  stockItem(6, 'Milk', { baseUnit: 'l', amount: 0 }),
];
const costs: Costs = new Map([[1, { amount: 0.7, complete: true }], [2, { amount: 1, complete: true }], [3, null], [4, { amount: 20, complete: true }], [5, null], [6, null]]);
const rows = (options: Partial<Parameters<typeof toRows>[1]> = {}) => toRows(items, { recipes: [coffee], sold: { 2: 4 }, costs, seesPrices: true, ...options });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-31T10:00:00'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the rows', () => {
  it('are products when they are made or sold, and materials else', () => {
    expect(rows().filter(({ kind }) => kind === 'product').map(({ item }) => item.name)).toEqual(['Roll 10', 'Roll 9', 'Coffee']);
  });

  it('say what is low, what to use soon and what has no price', () => {
    expect(rows().map(({ item, marks }) => [item.name, ...marks])).toEqual([
      ['Roll 10', 'low'],
      ['Roll 9', 'noPrice'], // sold, for nobody knows how much
      ['Coffee'],
      ['Beans', 'soon'],
      ['Flour', 'noPrice'],
      ['Milk', 'low', 'noPrice'],
    ]);
  });

  it('say no price is missing while costs are not read, and never to staff', () => {
    expect(rows({ costs: null }).filter(({ marks }) => marks.includes('noPrice')).map(({ item }) => item.name)).toEqual(['Roll 9']);
    expect(rows({ costs: null, seesPrices: false }).some(({ marks }) => marks.includes('noPrice'))).toBe(false);
  });

  it('have what the material allows of what is made to order, and what is left of a price', () => {
    const [roll, , cup] = rows();
    expect(cup.amount).toBe(4);
    expect(cup.left).toBeNull();
    expect(roll.left).toBeCloseTo(-0.2);
  });

  it('are found by name and by place', () => {
    expect(search(rows(), ' shelf').map(({ item }) => item.name)).toEqual(['Beans', 'Flour']);
    expect(search(rows(), 'ROLL')).toHaveLength(2);
  });
});

describe('sorting', () => {
  const sorted = (by: Column, isDown = false) => sortRows(rows(), { by, isDown }, 'en').map(({ item }) => item.name);

  it('takes numbers in a name as numbers', () => expect(sorted('name')).toEqual(['Beans', 'Coffee', 'Flour', 'Milk', 'Roll 9', 'Roll 10']));
  it('compares 90 g with 2 kg', () => {
    expect(sorted('amount')).toEqual(['Roll 9', 'Coffee', 'Roll 10', 'Beans', 'Flour', 'Milk']);
    expect(sorted('amount', true)).toEqual(['Milk', 'Flour', 'Beans', 'Roll 10', 'Coffee', 'Roll 9']);
  });
  it('has what says nothing last, both ways', () => {
    expect(sorted('cost')).toEqual(['Roll 10', 'Roll 9', 'Beans', 'Coffee', 'Flour', 'Milk']);
    expect(sorted('cost', true)).toEqual(['Beans', 'Roll 9', 'Roll 10', 'Coffee', 'Flour', 'Milk']);
    expect(sorted('soonest', true).slice(0, 2)).toEqual(['Flour', 'Beans']);
    expect(sorted('place').slice(0, 3)).toEqual(['Flour', 'Beans', 'Coffee']);
  });
});

it('matches the prices of the file, those of the same name in the order of their IDs', () => {
  const two = [stockItem(8, 'Salt'), stockItem(7, 'Salt'), stockItem(9, 'Salt', { baseUnit: 'g' })];
  const prices = [{ name: 'Salt', baseUnit: 'pcs', price: 1 }, { name: 'Salt', baseUnit: 'pcs', price: null }, { name: 'Salt', baseUnit: 'g', price: 3 }];
  expect([...matchPrices(two, prices)].sort((a, b) => a[0] - b[0])).toEqual([[7, 1], [8, null], [9, 3]]);
});
