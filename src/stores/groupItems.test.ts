import { describe, expect, it } from 'vitest';
import type { Item } from '../store/types';
import { groupItems } from './groupItems';
import type { Placement, StoreContent } from './types';

const milkCode = '4006381333931';

const item = (name: string, barcode?: string): Item => ({
  id: name,
  name,
  state: 'outstanding',
  ...(barcode !== undefined && { barcode }),
  updatedAt: '2026-12-22T00:00:00.000Z',
});

const storeWith = (placements: Placement[]): StoreContent => ({
  name: 'Lidl',
  sections: [
    { id: 'bakery', name: 'Bakery' },
    { id: 'dairy', name: 'Dairy' },
    { id: 'drinks', name: 'Drinks' },
  ],
  placements,
});

const grouped = (placements: Placement[], ...items: Item[]) =>
  groupItems(storeWith(placements), items).map((group) => `${group.section?.name ?? '-'}: ${group.items.map((x) => x.name).join(', ')}`);

describe('groupItems', () => {
  it('follows the order of the sections, leaves empty ones out and puts the rest last', () => {
    const placements = [
      { name: 'juice', sectionId: 'drinks' },
      { name: 'tea', sectionId: 'drinks' },
      { name: 'bread', sectionId: 'bakery' },
    ];
    expect(grouped(placements, item('nails'), item('tea'), item('bread'), item('juice'))).toEqual(['Bakery: bread', 'Drinks: tea, juice', '-: nails']);
    expect(grouped(placements, item('bread'))).toEqual(['Bakery: bread']);
    expect(grouped(placements)).toEqual([]);
  });

  it('finds a name ignoring case and spaces around it, for Cyrillic too', () => {
    expect(grouped([{ name: 'Мляко', sectionId: 'dairy' }], item(' МЛЯКО '))).toEqual(['Dairy:  МЛЯКО ']);
  });

  it('takes the barcode first, then the name (rule 6)', () => {
    const placements = [
      { name: 'milk', sectionId: 'drinks' },
      { name: 'whole milk', barcode: milkCode, sectionId: 'dairy' },
    ];
    expect(grouped(placements, item('milk', milkCode))).toEqual(['Dairy: milk']);
    expect(grouped(placements, item('milk'))).toEqual(['Drinks: milk']);
    expect(grouped(placements, item('milk', '96385074'))).toEqual(['Drinks: milk']);
    expect(grouped(placements, item('oat milk', '96385074'))).toEqual(['-: oat milk']);
  });

  it('finds a barcode written with other leading zeros, but the very same one wins', () => {
    const upcA = { name: 'soap', barcode: '036000291452', sectionId: 'bakery' };
    const ean = { name: 'hand soap', barcode: '0036000291452', sectionId: 'drinks' };
    expect(grouped([upcA], item('x', '0036000291452'))).toEqual(['Bakery: x']);
    expect(grouped([ean], item('x', '036000291452'))).toEqual(['Drinks: x']);
    for (const placements of [
      [upcA, ean],
      [ean, upcA],
    ]) {
      expect(grouped(placements, item('x', upcA.barcode), item('y', ean.barcode))).toEqual(['Bakery: x', 'Drinks: y']);
    }
  });

  it('does not lose an item whose section is not there', () => {
    expect(grouped([{ name: 'tea', sectionId: 'gone' }], item('tea'))).toEqual(['-: tea']);
  });
});
