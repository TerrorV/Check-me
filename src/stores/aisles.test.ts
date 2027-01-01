import { beforeEach, describe, expect, it } from 'vitest';
import { applyStoreChange } from './applyStoreChange';
import { corridorsOf, followsAisles, moveInAisle, walkChanges, walkOrder, wayTo, type Corridor } from './aisles';
import { byAisle } from './groupItems';
import { readStoreNotes, storeNotesKey, writeStoreNotes } from './storeNotes';
import type { Section, StoreChange, StoreContent } from './types';

/** "C3 A1 D" is C in aisle 3, A in aisle 1 and D in none, in walking order. */
const sectionsOf = (text: string): readonly Section[] =>
  text.split(' ').map((word) => ({ id: word[0], name: word[0], ...(word.length > 1 && { aisle: Number(word.slice(1)) }) }));
const ids = (sections: readonly Section[]): string => sections.map(({ id }) => id).join('');
const apply = (sections: readonly Section[], changes: readonly StoreChange[]): string =>
  ids(changes.reduce<StoreContent>((store, change) => applyStoreChange(store, change).store, { name: 'Shop', sections, placements: [] }).sections);

describe('walking the aisles', () => {
  it.each([
    ['one aisle', 'X B1 Y A1', 'BAXY'],
    ['two aisles', 'C2 A1 D2 B1', 'ABCD'],
    ['five aisles, one of them empty', 'F5 E4 X C2 A1 D4 B1', 'ABCEDFX'],
    ['no aisle', 'B A', 'BA'],
  ])('%s: aisle by aisle, in each as one meets them, the rest at the end', (_, text, expected) => {
    const sections = sectionsOf(text);
    expect(ids(walkOrder(sections))).toBe(expected);
    expect(apply(sections, walkChanges(sections))).toBe(expected);
    expect(followsAisles(walkOrder(sections))).toBe(true);
    // A second time changes nothing.
    expect(ids(walkOrder(walkOrder(sections)))).toBe(expected);
  });

  it('puts any order right', () => {
    const sections = Array.from({ length: 60 }, (_, i): Section => ({ id: String(i), name: String(i), ...(i % 7 > 0 && { aisle: ((i * 37) % 11) + 1 }) }));
    expect(apply(sections, walkChanges(sections))).toBe(ids(walkOrder(sections)));
  });
});

describe('moving inside an aisle', () => {
  const sections = sectionsOf('A1 X2 B1 C1 Y');
  it.each([
    ['C', 'A', 'CAXBY'],
    ['A', 'C', 'XBACY'],
    ['A', undefined, 'XBCAY'],
    ['X', undefined, 'AXBCY'],
    ['Y', undefined, 'AXBCY'],
  ])('%s before %s', (id, before, expected) => {
    expect(apply(sections, [moveInAisle(sections, id, before)])).toBe(expected);
  });
});

describe('the corridors', () => {
  it('are side by side from 1 on, the empty ones too', () => {
    const shown = (corridors: readonly Corridor[]) => corridors.map(({ aisle, sections }) => `${aisle}:${ids(sections)}`);
    expect(shown(corridorsOf(sectionsOf('C3 A1 D B1')))).toEqual(['1:AB', '2:', '3:C']);
    expect(shown(corridorsOf(sectionsOf('A1'), 2))).toEqual(['1:A', '2:']);
    expect(corridorsOf(sectionsOf('A'))).toEqual([]);
  });
});

describe('the way to the next section', () => {
  /** Each corridor from top to bottom: the way across at the top, the halves beside its sections, the way across at the bottom. */
  const way = (text: string, from: string | null, to: string): Record<number, string> =>
    Object.fromEntries(
      [...wayTo(corridorsOf(sectionsOf(text)), from, to)].map(([aisle, { top, bottom, cells }]) => {
        const across = ({ left, right }: { left: boolean; right: boolean }) => `${left ? '<' : '.'}${right ? '>' : '.'}`;
        return [aisle, [across(top), ...cells.map(({ upper, lower }) => `${upper ? '^' : '.'}${lower ? 'v' : '.'}`), across(bottom)].join(' ')];
      }),
    );
  const store = 'A1 B1 C2 D2 E3 F3 G';

  it('starts at the beginning of aisle 1', () => {
    expect(way(store, null, 'A')).toEqual({ 1: '.. ^. .. ..' });
    expect(way(store, null, 'B')).toEqual({ 1: '.. ^v ^. ..' });
    // Aisle 2 is walked back up: C, its first one, is at the bottom.
    expect(way(store, null, 'C')).toEqual({ 1: '.. ^v ^v .>', 2: '.. .. .v <.' });
    expect(way(store, null, 'F')).toEqual({ 1: '.> .. .. ..', 2: '<> .. .. ..', 3: '<. ^v ^. ..' });
  });

  it('goes on from where one is, also back', () => {
    expect(way(store, 'A', 'B')).toEqual({ 1: '.. .v ^. ..' });
    expect(way(store, 'B', 'D')).toEqual({ 1: '.. .. .v .>', 2: '.. .v ^v <.' });
    expect(way(store, 'D', 'E')).toEqual({ 2: '.> ^. .. ..', 3: '<. ^. .. ..' });
    expect(way(store, 'F', 'A')).toEqual({ 1: '.> ^. .. ..', 2: '<> .. .. ..', 3: '<. ^v ^. ..' });
    expect(way(store, 'B', 'B')).toEqual({ 1: '.. .. .. ..' });
  });

  it('goes through an empty aisle, starts anew from a section in no aisle, and leads to none there', () => {
    expect(way('C2', null, 'C')).toEqual({ 1: '.. ^v .>', 2: '.. .v <.' });
    expect(way(store, 'G', 'A')).toEqual({ 1: '.. ^. .. ..' });
    expect(way(store, 'A', 'G')).toEqual({});
  });
});

describe('byAisle', () => {
  it('puts the sections of an aisle together where the first one is', () => {
    const groups = [...sectionsOf('A1 X B2 C1').map((section) => ({ section, items: [] })), { section: null, items: [] }];
    expect(byAisle(groups).map(({ aisle, groups: together }) => `${aisle}:${together.map(({ section }) => section?.id ?? '?').join('')}`)).toEqual([
      '1:AC',
      'null:X',
      '2:B',
      'null:?',
    ]);
  });
});

describe('what the device remembers about a store', () => {
  const id = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
  const other = '3d1f8a52-90ab-4cde-8f01-23456789abcd';
  beforeEach(() => localStorage.clear());

  it('keeps one thing when the other changes, for each store', () => {
    writeStoreNotes(id, { aisles: 4 });
    writeStoreNotes(id, { map: 'layout' });
    writeStoreNotes(other, { map: 'aisles' });
    expect(readStoreNotes(id)).toEqual({ aisles: 4, map: 'layout' });
    expect(readStoreNotes(other)).toEqual({ map: 'aisles' });
  });

  it.each(['nonsense', '{}', '[1, ["x", {}]]', `[["${id}", null]]`, `[["${id}", {"aisles": 100, "map": "x"}]]`, `[["${id}", {"aisles": 1.5}]]`])(
    'takes %s for nothing',
    (stored) => {
      localStorage.setItem(storeNotesKey, stored);
      expect(readStoreNotes(id)).toEqual({});
    },
  );
});
