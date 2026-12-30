// What the material is enough for, by the rules of InventoryService (INV-117).
import { describe, expect, it } from 'vitest';
import { stockItem } from '../test/fakeInventory';
import type { Recipe } from './client';
import { canMake, leftAfter, missingFor } from './material';

const flour = stockItem(1, 'Flour', { baseUnit: 'g', amount: 200 });
const eggs = stockItem(2, 'Eggs', { amount: 12 });
const roll = stockItem(3, 'Roll', { amount: 4 });
const coffee = stockItem(4, 'Coffee', { amount: 0, madeBy: { recipeId: 11, recipeName: 'Coffee', mode: 'toOrder' } });
const beans = stockItem(5, 'Beans', { baseUnit: 'g', amount: 90 });
const items = [flour, eggs, roll, coffee, beans];

const recipe = (part: Partial<Recipe>): Recipe => ({ id: 10, name: 'Rolls', servings: 1, lines: [], product: { itemId: 3, quantity: 20, unit: 'pcs', mode: 'forStock' }, ...part });
const line = (itemId: number, quantity: number, unit: string) => ({ id: itemId * 100, itemId, quantity, unit });
const rolls = recipe({ lines: [line(1, 0.5, 'kg'), line(2, 2, 'pcs')] });
const toOrder = recipe({ id: 11, product: { itemId: 4, quantity: 1, unit: 'pcs', mode: 'toOrder' }, lines: [line(5, 18, 'g')] });

describe('how many more the material allows', () => {
  it('is what the scarcest one is enough for, in whole pieces', () => {
    expect(canMake(rolls, items)).toBe(8); // 25 g each
    expect(canMake(toOrder, items)).toBe(5);
  });

  it('counts an item once that is in the recipe twice', () => {
    expect(canMake(recipe({ lines: [line(1, 0.3, 'kg'), line(1, 200, 'g')] }), items)).toBe(8);
  });

  it('is in thousandths for what is weighed', () => {
    const dough = stockItem(6, 'Dough', { baseUnit: 'kg' });
    expect(canMake(recipe({ product: { itemId: 6, quantity: 3, unit: 'kg', mode: 'forStock' }, lines: [line(1, 1000, 'g')] }), [...items, dough])).toBe(0.6);
  });

  it('is nothing when there is less than nothing left', () => {
    expect(canMake(toOrder, [coffee, { ...beans, amount: -10 }])).toBe(0);
  });

  it('measures by the conversions of the item', () => {
    const packed = { ...flour, conversions: [{ unit: 'pcs' as const, unitAmount: 2, baseAmount: 100 }] };
    expect(canMake(recipe({ lines: [line(1, 1, 'pcs')] }), [packed, roll])).toBe(80);
  });

  it('cannot be told without lines, or when a unit does not measure its item', () => {
    expect(canMake(recipe({}), items)).toBeNull();
    expect(canMake(recipe({ lines: [line(1, 1, 'l')] }), items)).toBeNull();
    expect(missingFor(recipe({ lines: [line(1, 1, 'l')] }), items, 1)).toBeNull();
  });

  it('counts the least there is for what rounds to nothing', () => {
    expect(canMake(recipe({ product: { itemId: 3, quantity: 1000, unit: 'pcs', mode: 'forStock' }, lines: [line(2, 0.001, 'pcs')] }), [roll, { ...eggs, amount: 0.002 }])).toBe(2499);
  });
});

describe('what is missing', () => {
  it('is what is not there, in the base unit of each item', () => {
    expect(missingFor(rolls, items, 20)).toEqual([{ itemId: 1, quantity: 300, unit: 'g' }]);
    expect(missingFor(rolls, items, 8)).toEqual([]);
    expect(missingFor(rolls, items, 200)).toEqual([{ itemId: 1, quantity: 4800, unit: 'g' }, { itemId: 2, quantity: 8, unit: 'pcs' }]);
  });
});

describe('what is left after a sale', () => {
  it('takes what goes into something made to order, and the thing itself otherwise', () => {
    const left = leftAfter(items, [rolls, toOrder], [{ itemId: 4, quantity: 2, unit: 'pcs' }, { itemId: 3, quantity: 5, unit: 'pcs' }]);
    expect(Object.fromEntries(left.map(({ name, amount }) => [name, amount]))).toEqual({ Flour: 200, Eggs: 12, Roll: -1, Coffee: 0, Beans: 54 });
  });
});
