import { describe, expect, it, vi } from 'vitest';
import { applyOp, emptyListState, type ListState } from './applyOp';
import { MemoryListStore } from './MemoryListStore';
import type { Item, Op } from './types';

const now = '2026-12-13T10:00:00.000Z';
const milk: Item = { id: 'i-milk', name: 'Milk', state: 'outstanding', updatedAt: '2026-12-01T00:00:00.000Z' };
const tea: Item = { id: 'i-tea', name: 'tea', state: 'done', updatedAt: '2026-12-01T00:00:00.000Z' };

function state(items: Item[], removed: string[] = []): ListState {
  return { ...emptyListState('l'), items, removedIds: new Set(removed) };
}

describe('applyOp (api-v2.md rules)', () => {
  it('adds a new item with a trimmed name and bumps the version', () => {
    const { list, result } = applyOp(state([]), { opId: 'o', type: 'add', itemId: 'n', name: ' eggs ' }, now);
    expect(result).toEqual({ opId: 'o', status: 'applied', itemId: 'n' });
    expect(list.items).toEqual([{ id: 'n', name: 'eggs', state: 'outstanding', updatedAt: now }]);
    expect(list.version).toBe(1);
  });

  it('treats an add with a known or removed item ID as a duplicate', () => {
    const start = state([milk], ['gone']);
    expect(applyOp(start, { opId: 'o', type: 'add', itemId: 'i-milk', name: 'x' }, now).result.status).toBe('duplicate');
    expect(applyOp(start, { opId: 'o', type: 'add', itemId: 'gone', name: 'x' }, now).list).toBe(start);
  });

  it('merges an add into a live item with the same name, reviving it when done', () => {
    const start = state([milk, tea]);
    const same = applyOp(start, { opId: 'o', type: 'add', itemId: 'n', name: 'MILK' }, now);
    expect(same.result).toEqual({ opId: 'o', status: 'merged', itemId: 'i-milk' });
    expect(same.list).toBe(start);

    const revived = applyOp(start, { opId: 'o', type: 'add', itemId: 'n', name: 'Tea ' }, now);
    expect(revived.result.status).toBe('merged');
    expect(revived.list.items.find((x) => x.id === 'i-tea')?.state).toBe('outstanding');
    expect(revived.list.version).toBe(1);
  });

  it('rejects a rename to a name another item has', () => {
    const { list, result } = applyOp(state([milk, tea]), { opId: 'o', type: 'rename', itemId: 'i-milk', name: 'TEA' }, now);
    expect(result).toEqual({ opId: 'o', status: 'rejected', itemId: 'i-milk', reason: 'name_taken' });
    expect(list.version).toBe(0);
  });

  it('rejects ops on unknown or removed items', () => {
    const result = applyOp(state([], ['i-milk']), { opId: 'o', type: 'setState', itemId: 'i-milk', state: 'done' }, now).result;
    expect(result).toEqual({ opId: 'o', status: 'rejected', itemId: 'i-milk', reason: 'not_found' });
  });

  it('reports a change-nothing op as noop without a version bump', () => {
    const start = state([milk]);
    const { list, result } = applyOp(start, { opId: 'o', type: 'setState', itemId: 'i-milk', state: 'outstanding' }, now);
    expect(result.status).toBe('noop');
    expect(list).toBe(start);
  });

  it('removes an item for good', () => {
    const removed = applyOp(state([milk]), { opId: 'o', type: 'remove', itemId: 'i-milk' }, now).list;
    expect(removed.items).toEqual([]);
    expect(applyOp(removed, { opId: 'p', type: 'add', itemId: 'i-milk', name: 'Milk' }, now).result.status).toBe('duplicate');
  });
});

describe('applyOp: quantity and unit (api-v2.md rule 4, setQuantity)', () => {
  const flour: Item = { ...milk, id: 'i-flour', name: 'flour', quantity: 1, unit: 'kg' };

  it('adds an item with an amount', () => {
    const { list } = applyOp(state([]), { opId: 'o', type: 'add', itemId: 'n', name: 'flour', quantity: 0.5, unit: 'kg' }, now);
    expect(list.items).toEqual([{ id: 'n', name: 'flour', state: 'outstanding', quantity: 0.5, unit: 'kg', updatedAt: now }]);
  });

  it('lets an add of the same name replace the amount, and keeps it when the add has none', () => {
    const start = state([flour]);
    const replaced = applyOp(start, { opId: 'o', type: 'add', itemId: 'n', name: 'FLOUR', quantity: 3 }, now);
    expect(replaced.result).toEqual({ opId: 'o', status: 'merged', itemId: 'i-flour' });
    expect(replaced.list.items).toEqual([{ ...flour, quantity: 3, unit: undefined, updatedAt: now }]);
    expect(replaced.list.items[0]).not.toHaveProperty('unit');
    expect(replaced.list.version).toBe(1);

    const same = applyOp(start, { opId: 'o', type: 'add', itemId: 'n', name: 'flour', quantity: 1, unit: 'kg' }, now);
    expect(same.list).toBe(start);
    expect(applyOp(start, { opId: 'o', type: 'add', itemId: 'n', name: 'flour' }, now).list).toBe(start);
  });

  it('revives a done item and sets its amount in one change', () => {
    const { list, result } = applyOp(state([tea]), { opId: 'o', type: 'add', itemId: 'n', name: 'tea', quantity: 2, unit: 'pcs' }, now);
    expect(result.status).toBe('merged');
    expect(list.items).toEqual([{ ...tea, state: 'outstanding', quantity: 2, unit: 'pcs', updatedAt: now }]);
    expect(list.version).toBe(1);
  });

  it('sets, changes and clears the amount; the same amount is a noop', () => {
    const set = applyOp(state([milk]), { opId: 'o', type: 'setQuantity', itemId: 'i-milk', quantity: 2, unit: 'l' }, now);
    expect(set.result.status).toBe('applied');
    expect(set.list.items[0]).toMatchObject({ quantity: 2, unit: 'l', updatedAt: now });

    const same = applyOp(set.list, { opId: 'p', type: 'setQuantity', itemId: 'i-milk', quantity: 2, unit: 'l' }, now);
    expect(same.result.status).toBe('noop');
    expect(same.list).toBe(set.list);

    const cleared = applyOp(set.list, { opId: 'q', type: 'setQuantity', itemId: 'i-milk' }, now);
    expect(cleared.result.status).toBe('applied');
    expect(cleared.list.items[0]).not.toHaveProperty('quantity');
    expect(cleared.list.items[0]).not.toHaveProperty('unit');

    expect(applyOp(state([]), { opId: 'r', type: 'setQuantity', itemId: 'i-milk', quantity: 1 }, now).result.reason).toBe('not_found');
  });
});

describe('applyOp: barcode (api-v2.md rule 4, setBarcode)', () => {
  const add = (opId: string, itemId: string, barcode?: string): Op => ({ opId, type: 'add', itemId, name: 'milk', barcode });
  const bare = applyOp(emptyListState('l'), add('o1', 'milk'), now).list;

  it('adds an item with a barcode, and without the field when there is none', () => {
    expect(applyOp(emptyListState('l'), add('o1', 'milk', '4006381333931'), now).list.items[0].barcode).toBe('4006381333931');
    expect(bare.items[0]).not.toHaveProperty('barcode');
  });

  it('lets an add of the same name replace the barcode, and keeps it when the add has none', () => {
    const given = applyOp(bare, add('o2', 'x', '4006381333931'), now);
    expect(given.result).toMatchObject({ status: 'merged', itemId: 'milk' });
    expect(given.list.version).toBe(bare.version + 1);
    expect(given.list.items).toEqual([{ ...bare.items[0], barcode: '4006381333931' }]);

    expect(applyOp(given.list, add('o3', 'y'), now).list).toBe(given.list);
    expect(applyOp(given.list, add('o4', 'z', '4006381333931'), now).list).toBe(given.list);
  });

  it('sets, changes and clears the barcode; the same one is a noop', () => {
    const set = (list: ListState, barcode?: string) => applyOp(list, { opId: 'o', type: 'setBarcode', itemId: 'milk', barcode }, now);
    const first = set(bare, '96385074');
    expect(first.result.status).toBe('applied');
    expect(first.list.items[0].barcode).toBe('96385074');
    expect(set(first.list, '96385074').result.status).toBe('noop');
    expect(set(first.list, '4006381333931').list.items[0].barcode).toBe('4006381333931');
    const cleared = set(first.list);
    expect(cleared.list.items[0]).not.toHaveProperty('barcode');
    expect(set(cleared.list).result.status).toBe('noop');
  });
});

describe('MemoryListStore', () => {
  it('notifies subscribers only when the open list changes', async () => {
    const store = new MemoryListStore({ lists: [{ id: 'l', items: [milk] }] });
    const listener = vi.fn();
    store.subscribe(listener);
    await store.open('l');
    const opened = store.getList();
    expect(listener).toHaveBeenCalledTimes(1);

    await store.setState('i-milk', 'outstanding');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getList()).toBe(opened);

    await store.setState('i-milk', 'done');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.getList()?.items[0].state).toBe('done');
  });

  it('keeps each list when switching between them', async () => {
    const store = new MemoryListStore();
    const first = await store.create();
    await store.add('milk');
    await store.open('other');
    expect(store.getList()?.items).toEqual([]);
    await store.open(first.id);
    expect(store.getList()?.items.map((x) => x.name)).toEqual(['milk']);
  });

  it('refuses actions before a list is open', async () => {
    await expect(new MemoryListStore().add('milk')).rejects.toThrow('No list is open');
  });
});
