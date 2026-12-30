import { newId } from './newId';
import { amountFields, applyOp, emptyListState, nameKey, type ListState } from './applyOp';
import type { Amount, Item, ItemState, ListStore, ListView, LoadedPicture, Op, OpResult } from './types';

export interface MemoryListStoreOptions {
  /** Lists the store starts with, e.g. in tests. */
  readonly lists?: readonly { readonly id: string; readonly items: readonly Item[] }[];
  readonly newId?: () => string;
  readonly now?: () => string;
}

/**
 * Keeps lists in memory only. Opening an unknown ID starts that list empty, the way an
 * offline-first store shows a list before its first fetch. Used in component tests; the app runs SyncedListStore.
 */
export class MemoryListStore implements ListStore {
  private readonly lists = new Map<string, ListState>();
  private readonly pictures = new Map<string, Blob>();
  /** Of removed items, by list and name. */
  private readonly earlier = new Map<string, Blob>();
  private readonly listeners = new Set<() => void>();
  private readonly newId: () => string;
  private readonly now: () => string;
  private currentId: string | null = null;
  private view: ListView | null = null;

  constructor(options: MemoryListStoreOptions = {}) {
    this.newId = options.newId ?? newId;
    this.now = options.now ?? (() => new Date().toISOString());
    for (const list of options.lists ?? []) {
      this.lists.set(list.id, { ...emptyListState(list.id), items: list.items });
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getList(): ListView | null {
    return this.view;
  }

  async readItems(listId: string): Promise<readonly Item[]> {
    return this.lists.get(listId)?.items ?? [];
  }

  async open(listId: string): Promise<ListView> {
    if (!this.lists.has(listId)) {
      this.lists.set(listId, emptyListState(listId));
    }
    return this.select(listId);
  }

  async create(id = this.newId()): Promise<ListView> {
    this.lists.set(id, emptyListState(id));
    return this.select(id);
  }

  add(name: string, amount?: Amount, barcode?: string): Promise<OpResult> {
    return this.apply({
      opId: this.newId(),
      type: 'add',
      itemId: this.newId(),
      name,
      ...amountFields(amount),
      ...(barcode !== undefined && { barcode }),
    });
  }

  rename(itemId: string, name: string): Promise<OpResult> {
    return this.apply({ opId: this.newId(), type: 'rename', itemId, name });
  }

  setState(itemId: string, state: ItemState): Promise<OpResult> {
    return this.apply({ opId: this.newId(), type: 'setState', itemId, state });
  }

  setQuantity(itemId: string, amount: Amount | null): Promise<OpResult> {
    return this.apply({ opId: this.newId(), type: 'setQuantity', itemId, ...amountFields(amount) });
  }

  setBarcode(itemId: string, barcode: string | null): Promise<OpResult> {
    return this.apply({ opId: this.newId(), type: 'setBarcode', itemId, ...(barcode !== null && { barcode }) });
  }

  setPicture(itemId: string, picture: Blob | null, listId = this.currentId): Promise<OpResult> {
    if (picture === null) {
      return this.apply({ opId: this.newId(), type: 'setPicture', itemId }, listId);
    }
    const id = this.newId();
    this.pictures.set(id, picture);
    return this.apply({ opId: this.newId(), type: 'setPicture', itemId, picture: id }, listId);
  }

  async loadPicture(pictureId: string): Promise<LoadedPicture> {
    const picture = this.pictures.get(pictureId);
    return picture === undefined ? { state: 'missing' } : { state: 'ready', picture };
  }

  async findEarlierPicture(name: string): Promise<Blob | null> {
    return this.earlier.get(`${this.currentId} ${nameKey(name)}`) ?? null;
  }

  dismissRefusedPictures(): void {} // it has no server that refuses any

  remove(itemId: string): Promise<OpResult> {
    return this.apply({ opId: this.newId(), type: 'remove', itemId });
  }

  private async apply(op: Op, listId = this.currentId): Promise<OpResult> {
    const current = listId === null ? undefined : this.lists.get(listId);
    if (current === undefined) {
      throw new Error('No list is open');
    }
    const { list, result } = applyOp(current, op, this.now());
    if (list !== current) {
      this.noteEarlier(current, op);
      this.lists.set(list.id, list);
      if (list.id === this.currentId) {
        this.publish(list);
      }
    }
    return result;
  }

  private noteEarlier({ id, items }: ListState, op: Op): void {
    const item = items.find((x) => x.id === op.itemId);
    if (item === undefined || (op.type !== 'remove' && op.type !== 'setPicture')) {
      return;
    }
    const picture = op.type === 'remove' && item.picture !== undefined ? this.pictures.get(item.picture) : undefined;
    const key = `${id} ${nameKey(item.name)}`;
    if (picture !== undefined) {
      this.earlier.set(key, picture);
    } else if (op.type === 'setPicture') {
      this.earlier.delete(key);
    }
  }

  private select(listId: string): ListView {
    this.currentId = listId;
    // A list is always in the map here: open() and create() add it first.
    return this.publish(this.lists.get(listId) as ListState);
  }

  private publish(list: ListState): ListView {
    this.view = { id: list.id, version: list.version, items: list.items };
    for (const listener of this.listeners) {
      listener();
    }
    return this.view;
  }
}
