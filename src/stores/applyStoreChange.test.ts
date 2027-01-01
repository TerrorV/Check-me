import { describe, expect, it } from 'vitest';
import { applyStoreChange } from './applyStoreChange';
import type { StoreChange, StoreContent } from './types';

const store: StoreContent = {
  name: 'Corner shop',
  sections: [
    { id: 'a', name: 'Bakery', box: { x: 0, y: 0, width: 2, height: 1 } },
    { id: 'b', name: 'Мляко' },
    { id: 'c', name: 'Drinks' },
  ],
  placements: [
    { name: 'milk', sectionId: 'b' },
    { name: 'tea', sectionId: 'c' },
  ],
  map: { columns: 10, rows: 10 },
};

const order = (change: StoreChange) => applyStoreChange(store, change).store.sections.map((x) => x.id).join('');

describe('applyStoreChange (stores-v2.md rules 2, 3, 4, 7, 8 and 9)', () => {
  it('trims names and compares them ignoring case, for Cyrillic too', () => {
    expect(applyStoreChange(store, { type: 'addSection', sectionId: 'd', name: ' МЛЯКО ' }).result).toEqual({
      status: 'rejected',
      reason: 'name_taken',
    });
    expect(applyStoreChange(store, { type: 'renameSection', sectionId: 'c', name: 'bakery' }).result).toEqual({
      status: 'rejected',
      reason: 'name_taken',
    });
    expect(applyStoreChange(store, { type: 'addSection', sectionId: 'd', name: ' Frozen ' }).store.sections[3]).toEqual({ id: 'd', name: 'Frozen' });
  });

  it('renames a section, also to another case of its own name, and keeps its box', () => {
    const { store: after, result } = applyStoreChange(store, { type: 'renameSection', sectionId: 'a', name: 'BAKERY' });
    expect(result).toEqual({ status: 'applied' });
    expect(after.sections[0]).toEqual({ ...store.sections[0], name: 'BAKERY' });
    expect(after.map).toBe(store.map);
  });

  it('moves a section before another one or to the end', () => {
    expect(order({ type: 'moveSection', sectionId: 'c', beforeSectionId: 'a' })).toBe('cab');
    expect(order({ type: 'moveSection', sectionId: 'a', beforeSectionId: 'c' })).toBe('bac');
    expect(order({ type: 'moveSection', sectionId: 'a' })).toBe('bca');
  });

  it.each<StoreChange>([
    { type: 'moveSection', sectionId: 'a', beforeSectionId: 'b' },
    { type: 'moveSection', sectionId: 'a', beforeSectionId: 'a' },
    { type: 'moveSection', sectionId: 'c' },
    { type: 'renameSection', sectionId: 'a', name: ' Bakery' },
    { type: 'renameStore', name: 'Corner shop ' },
    { type: 'addSection', sectionId: 'a', name: 'New' },
  ])('%j changes nothing', (change) => {
    expect(applyStoreChange(store, change)).toEqual({ store, result: { status: 'noop' } });
    expect(applyStoreChange(store, change).store).toBe(store);
  });

  it('removes a section with its placements', () => {
    const { store: after } = applyStoreChange(store, { type: 'removeSection', sectionId: 'b' });
    expect(after.sections.map((x) => x.id)).toEqual(['a', 'c']);
    expect(after.placements).toEqual([{ name: 'tea', sectionId: 'c' }]);
  });

  it.each<[StoreChange, string]>([
    [{ type: 'renameSection', sectionId: 'x', name: 'New' }, 'not_found'],
    [{ type: 'moveSection', sectionId: 'x' }, 'not_found'],
    [{ type: 'moveSection', sectionId: 'a', beforeSectionId: 'x' }, 'not_found'],
    [{ type: 'removeSection', sectionId: 'x' }, 'not_found'],
    [{ type: 'addSection', sectionId: 'd', name: ' ' }, 'invalid_name'],
    [{ type: 'addSection', sectionId: 'd', name: 'x'.repeat(61) }, 'invalid_name'],
    [{ type: 'renameStore', name: 'x'.repeat(101) }, 'invalid_name'],
    [{ type: 'place', name: 'milk', sectionId: 'x' }, 'not_found'],
    [{ type: 'place', name: ' ', sectionId: 'a' }, 'invalid_name'],
    [{ type: 'place', name: 'x'.repeat(201), sectionId: 'a' }, 'invalid_name'],
  ])('rejects %j: %s', (change, reason) => {
    expect(applyStoreChange(store, change)).toEqual({ store, result: { status: 'rejected', reason } });
  });

  it('holds 100 sections', () => {
    const full: StoreContent = { ...store, sections: Array.from({ length: 100 }, (_, i) => ({ id: `s${i}`, name: `Aisle ${i}` })) };
    expect(applyStoreChange(full, { type: 'addSection', sectionId: 'd', name: 'New' }).result).toEqual({ status: 'rejected', reason: 'store_full' });
    // The name comes first (rule 3).
    expect(applyStoreChange(full, { type: 'addSection', sectionId: 'd', name: 'aisle 5' }).result).toEqual({ status: 'rejected', reason: 'name_taken' });
  });

  describe('the map (rule 7)', () => {
    const box = { x: 7, y: 8, width: 3, height: 2 };
    const drawn = applyStoreChange(store, { type: 'setBox', sectionId: 'b', box }).store;

    it('draws a section, moves its box and takes it off, one section at a time', () => {
      expect(drawn.sections).toEqual([store.sections[0], { ...store.sections[1], box }, store.sections[2]]);
      expect(applyStoreChange(drawn, { type: 'setBox', sectionId: 'b' }).store).toEqual(store);
    });

    it('replaces the whole map, entrance included, and keeps the boxes', () => {
      const withEntrance = applyStoreChange(drawn, { type: 'setMap', map: { columns: 10, rows: 12, entrance: { x: 9, y: 11 } } }).store;
      expect(withEntrance.map).toEqual({ columns: 10, rows: 12, entrance: { x: 9, y: 11 } });
      expect(withEntrance.sections).toBe(drawn.sections);
      expect(applyStoreChange(withEntrance, { type: 'setMap', map: { columns: 10, rows: 10 } }).store.map).toEqual({ columns: 10, rows: 10 });
    });

    it('removes the map with every box, and nothing else', () => {
      const { store: after } = applyStoreChange(drawn, { type: 'setMap' });
      expect(after.map).toBeUndefined();
      expect(after.sections).toEqual(store.sections.map(({ id, name }) => ({ id, name })));
      expect(after.placements).toBe(store.placements);
      expect(applyStoreChange(after, { type: 'setMap' })).toEqual({ store: after, result: { status: 'noop' } });
      expect(applyStoreChange(after, { type: 'setBox', sectionId: 'a', box }).result).toEqual({ status: 'rejected', reason: 'no_map' });
      expect(applyStoreChange(after, { type: 'setBox', sectionId: 'a' }).result).toEqual({ status: 'noop' });
    });

    it.each<StoreChange>([
      { type: 'setBox', sectionId: 'b', box: { ...box } },
      { type: 'setBox', sectionId: 'c' },
      { type: 'setMap', map: { columns: 10, rows: 10 } },
    ])('%j changes nothing', (change) => {
      expect(applyStoreChange(drawn, change)).toEqual({ store: drawn, result: { status: 'noop' } });
    });

    it.each<[StoreChange, string]>([
      [{ type: 'setBox', sectionId: 'x', box }, 'not_found'],
      [{ type: 'setBox', sectionId: 'x' }, 'not_found'],
      [{ type: 'setBox', sectionId: 'b', box: { ...box, x: 8 } }, 'out_of_bounds'],
      [{ type: 'setBox', sectionId: 'b', box: { ...box, height: 3 } }, 'out_of_bounds'],
      [{ type: 'setBox', sectionId: 'b', box: { ...box, x: -1 } }, 'out_of_bounds'],
      [{ type: 'setMap', map: { columns: 9, rows: 10 } }, 'out_of_bounds'],
      [{ type: 'setMap', map: { columns: 10, rows: 10, entrance: { x: 0, y: 10 } } }, 'out_of_bounds'],
    ])('rejects %j: %s', (change, reason) => {
      expect(applyStoreChange(drawn, change)).toEqual({ store: drawn, result: { status: 'rejected', reason } });
    });
  });

  describe('the aisles (rule 9)', () => {
    const inAisle = applyStoreChange(store, { type: 'setAisle', sectionId: 'a', aisle: 2 }).store;

    it('gives a section an aisle, which others may share, another one, or none', () => {
      expect(inAisle.sections).toEqual([{ ...store.sections[0], aisle: 2 }, store.sections[1], store.sections[2]]);
      const shared = applyStoreChange(inAisle, { type: 'setAisle', sectionId: 'b', aisle: 2 }).store;
      expect(shared.sections.map((x) => x.aisle)).toEqual([2, 2, undefined]);
      expect(applyStoreChange(shared, { type: 'setAisle', sectionId: 'b', aisle: 7 }).store.sections[1].aisle).toBe(7);
      const without = applyStoreChange(inAisle, { type: 'setAisle', sectionId: 'a' }).store;
      expect(without).toEqual(store);
      expect('aisle' in without.sections[0]).toBe(false);
    });

    it.each<StoreChange>([
      { type: 'renameSection', sectionId: 'a', name: 'Bread' },
      { type: 'moveSection', sectionId: 'a' },
      { type: 'setBox', sectionId: 'a', box: { x: 1, y: 1, width: 1, height: 1 } },
      { type: 'setBox', sectionId: 'a' },
      { type: 'setMap', map: { columns: 12, rows: 12 } },
      { type: 'setMap' },
    ])('%j leaves it alone', (change) => {
      const { store: after, result } = applyStoreChange(inAisle, change);
      expect(result.status).toBe('applied');
      expect(after.sections.find((x) => x.id === 'a')?.aisle).toBe(2);
    });

    it('changes nothing when it is so already, and refuses a section that is not there', () => {
      expect(applyStoreChange(inAisle, { type: 'setAisle', sectionId: 'a', aisle: 2 })).toEqual({ store: inAisle, result: { status: 'noop' } });
      expect(applyStoreChange(store, { type: 'setAisle', sectionId: 'a' })).toEqual({ store, result: { status: 'noop' } });
      expect(applyStoreChange(store, { type: 'setAisle', sectionId: 'x', aisle: 1 }).result).toEqual({ status: 'rejected', reason: 'not_found' });
    });
  });

  describe('place (rule 4)', () => {
    const milkCode = '4006381333931';
    const place = (from: StoreContent, name: string, sectionId: string, barcode?: string) =>
      applyStoreChange(from, { type: 'place', name, sectionId, ...(barcode !== undefined && { barcode }) });

    it('adds a placement, or replaces the one with the name, which takes the new spelling', () => {
      expect(place(store, ' Bread ', 'a').store.placements).toEqual([...store.placements, { name: 'Bread', sectionId: 'a' }]);
      expect(place(store, 'MILK', 'c').store.placements).toEqual([
        { name: 'tea', sectionId: 'c' },
        { name: 'MILK', sectionId: 'c' },
      ]);
    });

    it('keeps the barcode when none is given, and takes it off another name', () => {
      const withCode = place(store, 'milk', 'b', milkCode).store;
      expect(place(withCode, 'milk', 'a').store.placements).toContainEqual({ name: 'milk', barcode: milkCode, sectionId: 'a' });
      expect(place(withCode, 'oat milk', 'c', milkCode).store.placements).toEqual([
        { name: 'tea', sectionId: 'c' },
        { name: 'milk', sectionId: 'b' },
        { name: 'oat milk', barcode: milkCode, sectionId: 'c' },
      ]);
    });

    it('changes nothing when the item is there already', () => {
      expect(place(store, 'milk', 'b')).toEqual({ store, result: { status: 'noop' } });
      const withCode = place(store, 'milk', 'b', milkCode).store;
      expect(place(withCode, 'milk', 'b').store).toBe(withCode);
    });

    it('holds 2,000 placements; one that is there can still move', () => {
      const full: StoreContent = { ...store, placements: Array.from({ length: 2000 }, (_, i) => ({ name: `item ${i}`, sectionId: 'a' })) };
      expect(place(full, 'milk', 'b').result).toEqual({ status: 'rejected', reason: 'store_full' });
      expect(place(full, 'Item 5', 'b').result).toEqual({ status: 'applied' });
    });
  });
});
