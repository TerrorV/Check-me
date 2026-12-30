import { describe, expect, it } from 'vitest';
import { stockItem } from '../test/fakeInventory';
import type { Recipe } from './client';
import { scaled, shortagesOf, stillMissing, takenBy } from './shortage';

const milk = stockItem(1, 'Milk', { baseUnit: 'l', amount: 0.5 });
const latte = stockItem(2, 'Latte');
const muffin = stockItem(3, 'Muffin', { amount: 2 });
const lattes: Recipe = {
  ...{ id: 9, name: 'Latte', servings: 1, lines: [{ id: 1, itemId: 1, quantity: 250, unit: 'ml' }] },
  product: { itemId: 2, quantity: 1, unit: 'pcs', mode: 'toOrder' },
};
const short = (itemId: number, available: number, required: number, baseUnit = 'l') => ({ itemId, available, required, baseUnit });

describe('what a sale or a batch takes', () => {
  it('is rounded to three places, half up', () => {
    expect(scaled(500, 20, 12)).toBe(833.333);
    expect(scaled(0.001, 1, 2)).toBe(0.001);
    expect(scaled(1.005, 1, 1)).toBe(1.005);
    expect(scaled(2, 0, 12)).toBe(0);
  });

  it('is the item, or what goes into it when it is made to order', () => {
    const sold = [
      { itemId: 2, quantity: 3, unit: 'pcs' },
      { itemId: 3, quantity: 1, unit: 'pcs' },
    ];
    expect(takenBy(sold, [milk, latte, muffin], [lattes])).toEqual([{ itemId: 1, quantity: 750, unit: 'ml' }, sold[1]]);
    const forStock: Recipe = { ...lattes, product: { itemId: 3, quantity: 12, unit: 'pcs', mode: 'forStock' } };
    expect(takenBy([sold[1]], [milk, muffin], [forStock])).toEqual([sold[1]]);
  });
});

describe('what is missing', () => {
  it('is the need of all lines, also of those that still found enough', () => {
    const lines = [
      { itemId: 1, quantity: 600, unit: 'ml' },
      { itemId: 1, quantity: 0.4, unit: 'l' },
    ];
    expect(shortagesOf([short(1, 0.5, 0.6)], lines, [milk])).toEqual([{ itemId: 1, unit: 'l', missing: 0.5, available: 0.5 }]);
  });

  it('is counted once for an item that several lines are short of', () => {
    expect(shortagesOf([short(1, 0.5, 0.6), short(1, 0.5, 0.7)], [], [milk])).toEqual([{ itemId: 1, unit: 'l', missing: 0.8, available: 0.5 }]);
  });

  it('follows the units an item has of its own', () => {
    const flour = stockItem(4, 'Flour', { baseUnit: 'pcs', amount: 1, conversions: [{ unit: 'kg', unitAmount: 1, baseAmount: 2 }] });
    expect(shortagesOf([short(4, 1, 1.5, 'pcs')], [{ itemId: 4, quantity: 1500, unit: 'g' }], [flour])).toEqual([
      { itemId: 4, unit: 'pcs', missing: 2, available: 1 },
    ]);
  });

  it('is said also when the item can no longer be read', () => {
    expect(shortagesOf([short(8, 1, 3)], [], [])).toEqual([{ itemId: 8, unit: 'l', missing: 2, available: 1 }]);
  });

  it('gets less as the stock grows, and is gone when there is enough', () => {
    const missing = [{ itemId: 1, unit: 'l', missing: 0.5, available: 0.5 }];
    expect(stillMissing(missing, [{ ...milk, amount: 0.7 }])).toEqual([{ itemId: 1, unit: 'l', missing: 0.3, available: 0.7 }]);
    expect(stillMissing(missing, [{ ...milk, amount: 1 }])).toEqual([]);
    expect(stillMissing(missing, [])).toEqual(missing);
  });
});
