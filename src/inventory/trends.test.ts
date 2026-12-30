// The calendar, the lines and the main change behind "Insights" (CM-127).
import { describe, expect, it } from 'vitest';
import type { BasketWeek } from './client';
import { boughtMostOften, byMeasure, dayOf, groupLines, mainChange, periodAfter, readHistory, readTrends, roughly, startOfSpan, weeksFrom, weeksSince } from './trends';

describe('the calendar', () => {
  it('starts a span with the whole period that the day was in', () => {
    expect(startOfSpan('2026-12-30', 3, 'week')).toBe('2026-09-28');
    expect(startOfSpan('2026-12-30', 3, 'month')).toBe('2026-09-01');
    expect(startOfSpan('2026-03-31', 12, 'month')).toBe('2025-03-01');
    // There was no 31 February: the last day of that month, a Saturday.
    expect(startOfSpan('2026-05-31', 3, 'week')).toBe('2026-02-23');
    expect(startOfSpan('2026-01-04', 6, 'week')).toBe('2025-06-30');
  });

  it('counts periods and weeks over the end of a year and the change to summer time', () => {
    expect(periodAfter('2026-12-28', 2, 'week')).toBe('2027-01-11');
    expect(periodAfter('2026-11-01', 2, 'month')).toBe('2027-01-01');
    expect(weeksFrom('2026-09-28', '2026-12-30')).toBe(14);
    expect(weeksFrom('2026-12-28', '2027-01-03')).toBe(1);
    expect(weeksFrom('2025-12-01', '2026-12-31')).toBe(57);
    expect(dayOf(new Date(2026, 2, 29, 23, 59))).toBe('2026-03-29');
  });
});

describe('what InventoryService sent', () => {
  it('takes sales from the products, not from the items, and leaves out what was not sold or made', () => {
    const trends = readTrends({
      periods: [{ start: '2026-12-14', purchases: 2 }, { start: '2026-12-21', purchases: 0 }, { start: '2026-12-28' }],
      items: [
        { itemId: 1, name: 'Milk', unit: 'l', sold: [2, 2, 2], made: [0, 0, 0], failed: [0, 0, 0] },
        { itemId: 2, name: 'Muffin', unit: 'pcs', sold: [3, 0, 0], made: [20, 0, 0], failed: [0, 2, 0] },
      ],
      products: [
        { itemId: 2, name: 'Muffin', unit: 'pcs', sold: [900, 0, 0] },
        { itemId: 3, name: 'Latte', unit: 'pcs', sold: [1, 1, 1] },
        { itemId: 4, name: 'Tea', unit: 'pcs', sold: [0, 0, 0] },
        { itemId: 3, name: 'Latte', unit: 'l', sold: null },
      ],
    });
    expect(trends.starts).toEqual(['2026-12-14', '2026-12-21', '2026-12-28']);
    expect(trends.purchases).toEqual([2, 0, 0]);
    // The most regular first.
    expect(trends.sold.map(({ name, unit, amounts }) => [name, unit, amounts])).toEqual([['Latte', 'pcs', [1, 1, 1]], ['Muffin', 'pcs', [900, 0, 0]]]);
    expect(trends.batches).toEqual([{ key: '2 pcs', name: 'Muffin', unit: 'pcs', good: [20, 0, 0], failed: [0, 2, 0] }]);
    expect(readTrends({})).toEqual({ starts: [], purchases: [], sold: [], batches: [] });
  });

  it('cuts the history of an item to the span', () => {
    const periods = [{ start: '2026-12-14', stock: 1 }, { start: '2026-12-21', stock: 2 }, { start: '2026-12-28', stock: 3 }];
    expect(readHistory({ unit: 'kg', averageUsePerWeek: 1.5, periods }, '2026-12-21')).toEqual({ unit: 'kg', averageUsePerWeek: 1.5, starts: ['2026-12-21', '2026-12-28'], stock: [2, 3] });
    expect(readHistory({}, '2026-12-21')).toEqual({ unit: '', averageUsePerWeek: null, starts: [], stock: [] });
  });
});

describe('what was bought', () => {
  const week = (start: string, groups: BasketWeek['groups'], unsorted: string[] = []): BasketWeek => ({ start, groups, unsorted });
  const weeks = [
    week('2026-11-23', { fruit: ['Pears'] }),
    week('2026-11-30', { fruit: ['Pears', 'Apples'], notFood: ['Soap'] }),
    week('2026-12-07', { sweets: ['Cake'], fruit: ['pears'] }, ['X1']),
    week('2026-12-14', {}),
  ];

  it('adds up the groups by week, or by the month in which a week begins', () => {
    expect(groupLines(weeks, ['2026-11-30', '2026-12-07', '2026-12-14'], 'week')).toEqual([
      { group: 'fruit', amounts: [2, 1, 0] },
      { group: 'sweets', amounts: [0, 1, 0] },
      { group: 'unsorted', amounts: [0, 1, 0] },
    ]);
    expect(groupLines(weeks, ['2026-11-01', '2026-12-01'], 'month')).toEqual([
      { group: 'fruit', amounts: [3, 1] },
      { group: 'sweets', amounts: [0, 1] },
      { group: 'unsorted', amounts: [0, 1] },
    ]);
  });

  it('counts the weeks of each product, whatever its case, with the name it had last', () => {
    expect(boughtMostOften(weeks, 3)).toEqual([{ name: 'pears', weeks: 3 }, { name: 'Apples', weeks: 1 }, { name: 'Cake', weeks: 1 }]);
    expect(weeksSince(weeks, '2026-12-01').map((x) => x.start)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
  });
});

describe('the main change', () => {
  it('compares the last two finished periods, never the current one', () => {
    const [cake, pears] = [{ amounts: [9, 7, 3, 50] }, { amounts: [0, 2, 3, 0] }];
    expect(mainChange([pears, cake])).toEqual({ kind: 'less', of: cake, now: 3, then: 7 });
    expect(mainChange([pears])).toEqual({ kind: 'more', of: pears, now: 3, then: 2 });
    expect(mainChange([{ amounts: [1, 4, 4, 0] }])).toEqual({ kind: 'same' });
    expect(mainChange([{ amounts: [1, 0, 0, 5] }])).toEqual({ kind: 'none' });
    expect(mainChange([])).toEqual({ kind: 'none' });
  });

  it('does not compare pieces, weights and volumes with each other, but grams with kilograms', () => {
    const units = ['pcs', 'g', 'l', 'pcs', 'kg', 'ml', 'box'];
    expect(byMeasure(units.map((unit) => ({ unit }))).map((lines) => lines.map((x) => x.unit))).toEqual([['pcs', 'pcs'], ['g', 'kg'], ['l', 'ml'], ['box']]);
    const beans = { unit: 'g', amounts: [100, 110, 0] };
    const bread = { unit: 'kg', amounts: [1, 30, 0] };
    expect(mainChange([beans, bread])).toEqual({ kind: 'more', of: bread, now: 30, then: 1 });
  });

  it('takes the next group when nothing changed in the first one; "same" and "none" are about all of them', () => {
    const [none, same, less] = [{ amounts: [3, 0, 0, 5] }, { amounts: [0, 2, 2, 0] }, { amounts: [0, 2, 1, 0] }];
    expect(mainChange([none], [less])).toEqual({ kind: 'less', of: less, now: 1, then: 2 });
    expect(mainChange([same], [less])).toEqual({ kind: 'less', of: less, now: 1, then: 2 });
    expect(mainChange([none], [same])).toEqual({ kind: 'same' });
    expect(mainChange([none], [none])).toEqual({ kind: 'none' });
  });
});

it.each([
  [1.483, 'kg', 1.5, 'kg'],
  [1483, 'g', 1.5, 'kg'],
  [996, 'ml', 1, 'l'],
  [0.254, 'kg', 250, 'g'],
  [0.05, 'l', 50, 'ml'],
  [0.4, 'pcs', 0.4, 'pcs'],
  [12.4, 'pcs', 12, 'pcs'],
  [0, 'kg', 0, 'kg'],
])('about %d %s is %d %s', (quantity, unit, about, said) => {
  expect(roughly(quantity, unit)).toEqual({ quantity: about, unit: said });
});
