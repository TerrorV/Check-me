// Browser persistence for stores: a database of its own, `checkme-stores`, so that the lists' database (src/store/localDb.ts)
// needs no upgrade, which another open tab could block.
import { brand } from '../brand';
import { commit, getAll, openDatabase } from '../store/localDb';
import type { RefusedChange, StoreContent, StoreOp } from './types';

export interface StoreRecord extends StoreContent {
  readonly id: string;
  /** Server version; null until first fetched. */
  readonly version: number | null;
  /** Made in this browser and not yet confirmed by `POST /stores`. */
  readonly needsCreate: boolean;
  /** Changes the server did not accept and the user has not been told about yet. */
  readonly refused: readonly RefusedChange[];
}

export interface StoreOutboxRecord {
  readonly opId: string;
  readonly storeId: string;
  /** Send order (ascending). */
  readonly seq: number;
  readonly op: StoreOp;
}

/** What is written is on the device once the promise resolves, and is there after a reload. */
export interface StoresDb {
  load(): Promise<{ stores: StoreRecord[]; outbox: StoreOutboxRecord[] }>;
  putStore(store: StoreRecord): Promise<void>;
  /** Queues ops, all or none. */
  putOps(records: readonly StoreOutboxRecord[]): Promise<void>;
  /** Keeps the new state of a store and drops the ops it confirms, in one transaction. */
  commit(store: StoreRecord, confirmedOpIds: readonly string[]): Promise<void>;
  /** Drops a store and its unsent ops. */
  forget(storeId: string, opIds: readonly string[]): Promise<void>;
  close(): void;
}

const storesStore = 'stores';
const outboxStore = 'outbox';

class IndexedStoresDb implements StoresDb {
  constructor(private readonly db: IDBDatabase) {}

  async load(): Promise<{ stores: StoreRecord[]; outbox: StoreOutboxRecord[] }> {
    const tx = this.db.transaction([storesStore, outboxStore], 'readonly');
    const [stores, outbox] = await Promise.all([
      getAll<StoreRecord>(tx, storesStore),
      getAll<StoreOutboxRecord>(tx, outboxStore),
    ]);
    return { stores, outbox: outbox.sort((a, b) => a.seq - b.seq) };
  }

  putStore(store: StoreRecord): Promise<void> {
    const tx = this.db.transaction(storesStore, 'readwrite');
    tx.objectStore(storesStore).put(store);
    return commit(tx);
  }

  putOps(records: readonly StoreOutboxRecord[]): Promise<void> {
    const tx = this.db.transaction(outboxStore, 'readwrite');
    for (const record of records) {
      tx.objectStore(outboxStore).put(record);
    }
    return commit(tx);
  }

  commit(store: StoreRecord, confirmedOpIds: readonly string[]): Promise<void> {
    return this.write((stores) => stores.put(store), confirmedOpIds);
  }

  forget(storeId: string, opIds: readonly string[]): Promise<void> {
    return this.write((stores) => stores.delete(storeId), opIds);
  }

  close(): void {
    this.db.close();
  }

  private write(change: (stores: IDBObjectStore) => void, dropOpIds: readonly string[]): Promise<void> {
    const tx = this.db.transaction([storesStore, outboxStore], 'readwrite');
    change(tx.objectStore(storesStore));
    const outbox = tx.objectStore(outboxStore);
    for (const opId of dropOpIds) {
      outbox.delete(opId);
    }
    return commit(tx);
  }
}

/** Keeps nothing: SyncedStores holds everything in memory anyway, so the app works until reload. */
const noStoresDb: StoresDb = {
  load: async () => ({ stores: [], outbox: [] }),
  putStore: async () => {},
  putOps: async () => {},
  commit: async () => {},
  forget: async () => {},
  close: () => {},
};

/** Opens the database; without IndexedDB (some private modes) stores last until the page is reloaded. */
export async function openStoresDb(
  name = 'checkme-stores',
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<StoresDb> {
  try {
    if (factory === undefined) {
      throw new Error('indexedDB is not defined');
    }
    const db = await openDatabase(factory, name, (created) => {
      created.createObjectStore(storesStore, { keyPath: 'id' });
      created.createObjectStore(outboxStore, { keyPath: 'opId' });
    });
    return new IndexedStoresDb(db);
  } catch (error) {
    console.warn(`${brand.name}: IndexedDB unavailable, stores are not kept`, error);
    return noStoresDb;
  }
}
