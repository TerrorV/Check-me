import { describe, expect, it, vi } from 'vitest';
import { applyOp, emptyListState, type ListState } from './applyOp';
import { MemoryListStore } from './MemoryListStore';
import type { Item } from './types';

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
