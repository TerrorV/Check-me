// Sales that the server does not have yet, in a database of their own for each account: `checkme-sales`. It is made with
// the first sale, not with the first look: nobody who never sells has one.
import { openIfThere, salesTable } from '../../account/accountStorage';
import { brand } from '../../brand';
import type { ConsumptionLine, InventoryFailure } from '../../inventory/client';
import { commit, finished, getAll, openDatabase } from '../../store/localDb';

export interface SoldLine extends ConsumptionLine {
  /** Its name when it was sold: for the screen only. */
  readonly name: string;
}

export interface WaitingSale {
  /** Its `Idempotency-Key`: sent again it is still counted once. */
  readonly id: string;
  /** The key it has when it is recorded although the stock does not cover it: that is another request. */
  readonly shortId: string;
  /** They are sent in this order. */
  readonly seq: number;
  /** When it was sold. */
  readonly at: string;
  /** The business. */
  readonly place: string;
  readonly items: readonly SoldLine[];
  /** It is recorded also when the stock does not cover it. */
  readonly isShort?: true;
  /** It was sent, so that the server may have it although nobody heard. */
  readonly isTried?: true;
  /** It did not happen after all: it is taken back at the server, if it is there. */
  readonly isUndone?: true;
  /** Its ID at the server, once that is known. */
  readonly saleId?: number;
  /** The server never takes it, or never takes it back. */
  readonly refusal?: InventoryFailure;
  /** The page on which somebody waits for the answer, until when: only that page sends it before. */
  readonly page: string;
  readonly pageUntil: number;
}

export type ChangeSale = (sale: WaitingSale) => WaitingSale | undefined;

export class SalesDb {
  private opened: Promise<IDBDatabase | null> | null = null;
  /** Where they are kept when this browser does not store them: until the page is closed. */
  private memory: Map<string, WaitingSale> | null = null;
  private closed = false;

  constructor(private readonly name: string) {}

  /** How many are kept on this page only. */
  get inMemory(): number {
    return this.memory?.size ?? 0;
  }

  async all(): Promise<readonly WaitingSale[]> {
    const db = await this.open(false);
    const stored = db === null ? [] : await getAll<WaitingSale>(db.transaction(salesTable, 'readonly'), salesTable);
    return [...stored, ...(this.memory?.values() ?? [])].sort((a, b) => a.seq - b.seq);
  }

  /** Resolves once it is on the device. Fails only when this is closed. */
  async put(sale: WaitingSale): Promise<void> {
    try {
      const db = await this.open(true);
      if (db !== null) {
        const tx = db.transaction(salesTable, 'readwrite');
        tx.objectStore(salesTable).put(sale);
        await commit(tx);
        return;
      }
    } catch (error) {
      if (!this.closed) {
        console.warn(`${brand.name}: a sale could not be stored on this device; it lasts until the page is closed`, error);
      }
    }
    if (this.closed) {
      throw new Error('The sales of this account are closed');
    }
    this.memory ??= new Map();
    this.memory.set(sale.id, sale);
  }

  /** Changes one as it is now, whatever another tab has done to it; undefined takes it away. Gives what is there then. */
  async change(id: string, to: ChangeSale): Promise<WaitingSale | undefined> {
    const kept = this.memory?.get(id);
    if (kept !== undefined) {
      const now = to(kept);
      if (now === undefined) {
        this.memory?.delete(id);
      } else {
        this.memory?.set(id, now);
      }
      return now;
    }
    const db = await this.open(false);
    if (db === null) {
      return undefined;
    }
    const tx = db.transaction(salesTable, 'readwrite');
    const ended = finished(tx);
    const store = tx.objectStore(salesTable);
    let now: WaitingSale | undefined;
    const request = store.get(id) as IDBRequest<WaitingSale | undefined>;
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
    this.closed = true;
    void this.opened?.then((db) => db?.close());
  }

  /** `make`: also when there is none yet. Null: there is none, or this browser has no databases. One after the other. */
  private open(make: boolean): Promise<IDBDatabase | null> {
    const opening = (this.opened ?? Promise.resolve(null)).then((before) => before ?? this.openNew(make));
    this.opened = opening.catch(() => null);
    return opening;
  }

  private async openNew(make: boolean): Promise<IDBDatabase | null> {
    if (this.closed || globalThis.indexedDB === undefined) {
      return null;
    }
    const db = await (make ? openDatabase(indexedDB, this.name, (created) => created.createObjectStore(salesTable, { keyPath: 'id' })) : openIfThere(this.name));
    if (db !== null) {
      // The account signed out in another tab, and what is kept of it goes.
      db.onversionchange = () => {
        this.closed = true;
        db.close();
      };
      if (this.closed) {
        db.close();
      }
    }
    return db;
  }
}
