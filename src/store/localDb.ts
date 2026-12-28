// Browser persistence for the synced store: what the server last said about each list, and the
// outbox of ops not yet confirmed. IndexedDB database `checkme`, stores `lists` and `outbox`.
import { brand } from '../brand';
import type { Item, Op } from './types';

export interface ListRecord {
  readonly id: string;
  /** Server version; null until first fetched. */
  readonly version: number | null;
  readonly items: readonly Item[];
  readonly removedIds: readonly string[];
  /** Created in this browser and not yet confirmed by `POST /lists`. */
  readonly needsCreate: boolean;
}

export interface OutboxRecord {
  readonly opId: string;
  readonly listId: string;
  /** Send order (ascending). */
  readonly seq: number;
  /** When the user acted; used as `updatedAt` while the op is only local. */
  readonly at: string;
  readonly op: Op;
}

/** What is written is on the device once the promise resolves, and is there after a reload. */
export interface LocalDb {
  load(): Promise<{ lists: ListRecord[]; outbox: OutboxRecord[] }>;
  putList(list: ListRecord): Promise<void>;
  /** Queues ops: all of them or, when it breaks off, none. */
  putOps(records: readonly OutboxRecord[]): Promise<void>;
  /** Stores the new server state of a list and drops the ops it confirms, in one transaction. */
  commit(list: ListRecord, confirmedOpIds: readonly string[]): Promise<void>;
  /** Drops a list and its unsent ops. */
  forget(listId: string, opIds: readonly string[]): Promise<void>;
  /** The same, but only when these are all its ops; false when it has others, and nothing is dropped. */
  forgetIfOnly(listId: string, opIds: ReadonlySet<string>): Promise<boolean>;
  close(): void;
}

const listsStore = 'lists';
const outboxStore = 'outbox';

export function done(request: IDBRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

/**
 * Ends a transaction whose requests are all made, and resolves once it is stored. Not at the `success` of a request: a
 * page that is closed or reloaded between that and `complete` takes the change with it. The browser would end the
 * transaction by itself, but only after telling the page about each request.
 */
export function commit(tx: IDBTransaction): Promise<void> {
  const ended = finished(tx);
  tx.commit();
  return ended;
}

export function getAll<T>(tx: IDBTransaction, store: string): Promise<T[]> {
  const request = tx.objectStore(store).getAll();
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
}

/** Opens version 1 of a database; `create` makes its object stores the first time. */
export function openDatabase(factory: IDBFactory, name: string, create: (db: IDBDatabase) => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => create(request.result);
    request.onsuccess = () => {
      const db = request.result;
      // Another tab deletes the database (its account signed out): let go of it, or the data would stay.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error(`IndexedDB "${name}" is blocked by another tab`));
  });
}

class IndexedLocalDb implements LocalDb {
  constructor(private readonly db: IDBDatabase) {}

  async load(): Promise<{ lists: ListRecord[]; outbox: OutboxRecord[] }> {
    const tx = this.db.transaction([listsStore, outboxStore], 'readonly');
    const [lists, outbox] = await Promise.all([
      getAll<ListRecord>(tx, listsStore),
      getAll<OutboxRecord>(tx, outboxStore),
    ]);
    return { lists, outbox: outbox.sort((a, b) => a.seq - b.seq) };
  }

  putList(list: ListRecord): Promise<void> {
    const tx = this.db.transaction(listsStore, 'readwrite');
    tx.objectStore(listsStore).put(list);
    return commit(tx);
  }

  putOps(records: readonly OutboxRecord[]): Promise<void> {
    const tx = this.db.transaction(outboxStore, 'readwrite');
    const outbox = tx.objectStore(outboxStore);
    for (const record of records) {
      outbox.put(record);
    }
    return commit(tx);
  }

  commit(list: ListRecord, confirmedOpIds: readonly string[]): Promise<void> {
    return this.write((lists) => lists.put(list), confirmedOpIds);
  }

  forget(listId: string, opIds: readonly string[]): Promise<void> {
    return this.write((lists) => lists.delete(listId), opIds);
  }

  async forgetIfOnly(listId: string, opIds: ReadonlySet<string>): Promise<boolean> {
    const tx = this.db.transaction([listsStore, outboxStore], 'readwrite');
    const ended = finished(tx);
    const mine = (await getAll<OutboxRecord>(tx, outboxStore)).filter((record) => record.listId === listId);
    const isAll = mine.every((record) => opIds.has(record.opId));
    if (isAll) {
      tx.objectStore(listsStore).delete(listId);
      for (const { opId } of mine) {
        tx.objectStore(outboxStore).delete(opId);
      }
    }
    await ended;
    return isAll;
  }

  close(): void {
    this.db.close();
  }

  private write(change: (lists: IDBObjectStore) => void, dropOpIds: readonly string[]): Promise<void> {
    const tx = this.db.transaction([listsStore, outboxStore], 'readwrite');
    change(tx.objectStore(listsStore));
    const outbox = tx.objectStore(outboxStore);
    for (const opId of dropOpIds) {
      outbox.delete(opId);
    }
    return commit(tx);
  }
}

/** Keeps everything in memory: the fallback when IndexedDB is unavailable, and handy in tests. */
export class MemoryLocalDb implements LocalDb {
  private readonly lists = new Map<string, ListRecord>();
  private readonly outbox = new Map<string, OutboxRecord>();

  async load(): Promise<{ lists: ListRecord[]; outbox: OutboxRecord[] }> {
    return { lists: [...this.lists.values()], outbox: [...this.outbox.values()].sort((a, b) => a.seq - b.seq) };
  }

  async putList(list: ListRecord): Promise<void> {
    this.lists.set(list.id, list);
  }

  async putOps(records: readonly OutboxRecord[]): Promise<void> {
    for (const record of records) {
      this.outbox.set(record.opId, record);
    }
  }

  async commit(list: ListRecord, confirmedOpIds: readonly string[]): Promise<void> {
    this.lists.set(list.id, list);
    for (const opId of confirmedOpIds) {
      this.outbox.delete(opId);
    }
  }

  async forget(listId: string, opIds: readonly string[]): Promise<void> {
    this.lists.delete(listId);
    for (const opId of opIds) {
      this.outbox.delete(opId);
    }
  }

  async forgetIfOnly(listId: string, opIds: ReadonlySet<string>): Promise<boolean> {
    const mine = [...this.outbox.values()].filter((record) => record.listId === listId);
    const isAll = mine.every((record) => opIds.has(record.opId));
    if (isAll) {
      await this.forget(listId, mine.map((record) => record.opId));
    }
    return isAll;
  }

  close(): void {}
}

/**
 * Opens the IndexedDB database `name`. If IndexedDB is missing or refuses (some private modes),
 * falls back to memory and reports why through `onFallback`; the app then works until reload.
 */
export async function openLocalDb(
  name = 'checkme',
  factory: IDBFactory | undefined = globalThis.indexedDB,
  onFallback: (error: unknown) => void = (error) => console.warn(`${brand.name}: IndexedDB unavailable, using memory`, error),
): Promise<LocalDb> {
  if (factory === undefined) {
    onFallback(new Error('indexedDB is not defined'));
    return new MemoryLocalDb();
  }
  try {
    const db = await openDatabase(factory, name, (created) => {
      created.createObjectStore(listsStore, { keyPath: 'id' });
      created.createObjectStore(outboxStore, { keyPath: 'opId' });
    });
    return new IndexedLocalDb(db);
  } catch (error) {
    onFallback(error);
    return new MemoryLocalDb();
  }
}
