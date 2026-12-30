// Receipts on their way to the household (CM-128): in a database of their own, `checkme-receipts`, as the pictures are,
// because the one with the lists keeps the version every tab and every earlier build of the app can open.
import { brand } from '../brand';
import type { ReceiptRequest } from '../inventory/client';
import { commit, finished, getAll, openDatabase } from '../store/localDb';

export interface WaitingReceipt {
  /** Its `Idempotency-Key`: sent again it is still saved once. */
  readonly id: string;
  /** The household it is for; without accounts the address of the inventory. */
  readonly place: string;
  /** When the user confirmed it. */
  readonly at: string;
  readonly receipt: ReceiptRequest;
  /** It was sent, so that the server may have it although nobody heard. */
  readonly isTried?: true;
  /** The user does not want it any more: it goes from the server, if it is there. */
  readonly isUndone?: true;
  /** Its ID at the server, once that is known. */
  readonly receiptId?: number;
}

export interface ReceiptsDb {
  all(): Promise<readonly WaitingReceipt[]>;
  put(record: WaitingReceipt): Promise<void>;
  /** Changes a record as it is now, whatever another tab has done to it; undefined takes it away. Answers what is there then. */
  change(id: string, to: (record: WaitingReceipt) => WaitingReceipt | undefined): Promise<WaitingReceipt | undefined>;
  close(): void;
}

const receiptsStore = 'receipts';

class IndexedReceiptsDb implements ReceiptsDb {
  constructor(private readonly db: IDBDatabase) {}

  all(): Promise<readonly WaitingReceipt[]> {
    return getAll<WaitingReceipt>(this.db.transaction(receiptsStore, 'readonly'), receiptsStore);
  }

  put(record: WaitingReceipt): Promise<void> {
    const tx = this.db.transaction(receiptsStore, 'readwrite');
    tx.objectStore(receiptsStore).put(record);
    return commit(tx);
  }

  async change(id: string, to: (record: WaitingReceipt) => WaitingReceipt | undefined): Promise<WaitingReceipt | undefined> {
    const tx = this.db.transaction(receiptsStore, 'readwrite');
    const ended = finished(tx);
    const store = tx.objectStore(receiptsStore);
    let now: WaitingReceipt | undefined;
    const request = store.get(id) as IDBRequest<WaitingReceipt | undefined>;
    request.onsuccess = () => {
      if (request.result !== undefined) {
        now = to(request.result);
        if (now === undefined) {
          store.delete(id);
        } else {
          store.put(now);
        }
      }
    };
    await ended;
    return now;
  }

  close(): void {
    this.db.close();
  }
}

/** Keeps them in memory: the fallback when IndexedDB is unavailable, and handy in tests. */
export class MemoryReceiptsDb implements ReceiptsDb {
  private readonly records = new Map<string, WaitingReceipt>();

  async all(): Promise<readonly WaitingReceipt[]> {
    return [...this.records.values()];
  }

  async put(record: WaitingReceipt): Promise<void> {
    this.records.set(record.id, record);
  }

  async change(id: string, to: (record: WaitingReceipt) => WaitingReceipt | undefined): Promise<WaitingReceipt | undefined> {
    const before = this.records.get(id);
    const now = before === undefined ? undefined : to(before);
    if (now === undefined) {
      this.records.delete(id);
    } else {
      this.records.set(id, now);
    }
    return now;
  }

  close(): void {}
}

/** Opens the database `name`; without IndexedDB a receipt waits until the page is closed, as every change does then. */
export async function openReceiptsDb(name: string, factory: IDBFactory | undefined = globalThis.indexedDB): Promise<ReceiptsDb> {
  try {
    if (factory === undefined) {
      throw new Error('indexedDB is not defined');
    }
    return new IndexedReceiptsDb(await openDatabase(factory, name, (db) => db.createObjectStore(receiptsStore, { keyPath: 'id' })));
  } catch (error) {
    console.warn(`${brand.name}: receipts are kept in memory only`, error);
    return new MemoryReceiptsDb();
  }
}
