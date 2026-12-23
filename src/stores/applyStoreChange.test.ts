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

describe('applyStoreChange (stores-v2.md rules 2, 3 and 8)', () => {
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
  ])('rejects %j: %s', (change, reason) => {
    expect(applyStoreChange(store, change)).toEqual({ store, result: { status: 'rejected', reason } });
  });

  it('holds 100 sections', () => {
    const full: StoreContent = { ...store, sections: Array.from({ length: 100 }, (_, i) => ({ id: `s${i}`, name: `Aisle ${i}` })) };
    expect(applyStoreChange(full, { type: 'addSection', sectionId: 'd', name: 'New' }).result).toEqual({ status: 'rejected', reason: 'store_full' });
    // The name comes first (rule 3).
    expect(applyStoreChange(full, { type: 'addSection', sectionId: 'd', name: 'aisle 5' }).result).toEqual({ status: 'rejected', reason: 'name_taken' });
  });
});
