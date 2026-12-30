// The receipts the user confirmed (CM-128), on their way to the inventory of the household. As a change of a list does,
// each waits on this device until the server has it, and "Undo" of it does too.
import { brand } from '../brand';
import type { InventoryApi, InventoryFailure, ReceiptRequest } from '../inventory/client';
import { newId } from '../store/newId';
import { ok, SyncLoop, type Log, type Outcome, type SyncLoopOptions } from '../store/sync';
import { MemoryReceiptsDb, type ReceiptsDb, type WaitingReceipt } from './receiptsDb';

/** What became of a receipt, to be told once. */
export interface ReceiptNotice {
  readonly id: string;
  readonly receipt: ReceiptRequest;
  /**
   * `waiting`: no answer yet, it goes on trying. `exists`: the household has it already (`savedAt`). `refused`: the server
   * never takes it. `undone`: the user does not want it after all.
   */
  readonly state: 'waiting' | 'saved' | 'exists' | 'refused' | 'undone';
  readonly savedAt?: string;
  /** Another member saved it. */
  readonly byOther?: boolean;
  readonly failure?: InventoryFailure;
}

export interface ReceiptOutboxOptions extends Pick<SyncLoopOptions, 'retry' | 'setTimer' | 'connectivity'> {
  readonly db: Promise<ReceiptsDb>;
  /** The inventory of a place (`WaitingReceipt.place`), or null while there is no way to it. */
  readonly apiOf: (place: string) => InventoryApi | null;
  /** The account whose receipts they are; null without accounts. */
  readonly owner?: string | null;
  /** How long the user hears nothing while there is no answer. */
  readonly tellAfterMs?: number;
  readonly log?: Log;
}

/** The receipt may still be saved, or be taken away, with a later try. A 404 without a word is not from InventoryService. */
function isPassing({ status, code, title, detail }: InventoryFailure): boolean {
  return status < 400 || status >= 500 || [401, 403, 408, 429].includes(status) || (status === 404 && (code ?? title ?? detail) === undefined);
}

/** Lets one tab at a time send a receipt, where the browser can: "Undo" in one must not cross with a second try in another. */
function alone<T>(id: string, run: () => Promise<T>): Promise<T> {
  const { locks } = navigator as { readonly locks?: LockManager };
  return locks === undefined ? run() : locks.request(`receipt ${id}`, run);
}

export class ReceiptOutbox {
  private readonly options: ReceiptOutboxOptions;
  private readonly log: Log;
  private readonly loop: SyncLoop;
  private readonly listeners = new Set<() => void>();
  private db: Promise<ReceiptsDb>;
  /** The IDs of what waits, as last read and changed since: what there is to count when the database cannot be read. */
  private known = new Set<string>();
  /** What is being written for the user now; the database stays open until it is done. */
  private readonly writing = new Set<Promise<void>>();
  /** Saved on this page and not told about yet, with what stops the clock. */
  private readonly quiet = new Map<string, () => void>();
  private notice: ReceiptNotice | null = null;
  /** The record behind `notice`: what "Undo" needs when it has left the database. */
  private told: WaitingReceipt | null = null;

  constructor(options: ReceiptOutboxOptions) {
    this.options = options;
    this.log = options.log ?? ((message, detail) => console.warn(`${brand.name}: receipts: ${message}`, detail ?? ''));
    this.db = options.db;
    this.loop = new SyncLoop({
      targets: async () => [...(await this.all())].sort((a, b) => a.at.localeCompare(b.at)).map(({ id }) => id),
      syncOne: (id) => alone(id, () => this.send(id)),
      log: this.log,
      retry: options.retry,
      setTimer: options.setTimer,
      connectivity: options.connectivity,
    });
    void this.loop.sync(); // what is left from last time
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getNotice = (): ReceiptNotice | null => this.notice;

  dismissNotice(): void {
    this.publish(null, null);
  }

  /** Keeps a receipt for this place; resolves once this device has it, and then sends it. Fails when it is closed already. */
  async save(place: string, receipt: ReceiptRequest): Promise<void> {
    const record: WaitingReceipt = { id: newId(), place, at: new Date().toISOString(), receipt };
    const timer = setTimeout(() => this.tellWaiting(record), this.options.tellAfterMs ?? 4_000);
    this.quiet.set(record.id, () => clearTimeout(timer)); // before it is kept: from then on a pass can send it
    await this.beforeClosing(() => this.keep(record));
    void this.loop.sync();
  }

  /** Takes back the receipt the notice is about, wherever it is by now. Never fails; does nothing once this is closed. */
  async undo(): Promise<void> {
    const { told, notice } = this;
    if (told === null || this.loop.closed || (notice?.state !== 'saved' && notice?.state !== 'waiting')) {
      return;
    }
    this.publish({ id: told.id, receipt: told.receipt, state: 'undone' }, null);
    await this.beforeClosing(async () => {
      const left = await this.change(await this.db, told.id, (now) => ({ ...now, isUndone: true })).catch((error: unknown) => {
        this.log('a receipt could not be read to undo it', error);
        return undefined;
      });
      if (left === undefined) {
        await this.keep({ ...told, isTried: true, isUndone: true });
      }
    }).catch((error: unknown) => this.log('an "Undo" could not be stored on this device', error));
    void this.loop.sync();
  }

  /**
   * Receipts, and "Undo" of some, that the server has not heard of. Never fails: when the database cannot be read, as when
   * this or another tab has closed it, it is what this page knows to wait.
   */
  async unsent(): Promise<number> {
    try {
      return (await this.all()).length;
    } catch (error) {
      if (!this.loop.closed) {
        this.log('the receipts could not be counted; these are the ones this page knows of', error);
      }
      return this.known.size;
    }
  }

  sync(): Promise<void> {
    return this.loop.sync();
  }

  /** The user is not in that household any more: what waits for it can never be sent. Fails when it is still there. */
  async forget(place: string): Promise<void> {
    await this.beforeClosing(async () => {
      const db = await this.db;
      const mine = (await this.all()).filter((record) => record.place === place);
      await Promise.all(mine.map(({ id }) => this.change(db, id, () => undefined)));
    });
  }

  /** Stops; what the call in progress answers is still noted, and what the user did before is still stored. */
  async abandon(): Promise<void> {
    this.quiet.forEach((stop) => stop());
    this.quiet.clear();
    await this.loop.close();
    await Promise.allSettled(this.writing);
    (await this.db).close();
  }

  private async beforeClosing(write: () => Promise<void>): Promise<void> {
    const written = write();
    this.writing.add(written);
    try {
      await written;
    } finally {
      this.writing.delete(written);
    }
  }

  private async all(): Promise<readonly WaitingReceipt[]> {
    const records = await (await this.db).all();
    this.known = new Set(records.map(({ id }) => id));
    return records;
  }

  private async change(db: ReceiptsDb, id: string, to: (record: WaitingReceipt) => WaitingReceipt | undefined): Promise<WaitingReceipt | undefined> {
    const left = await db.change(id, to);
    if (left === undefined) {
      this.known.delete(id);
    }
    return left;
  }

  private async keep(record: WaitingReceipt): Promise<void> {
    try {
      await (await this.db).put(record);
    } catch (error) {
      if (this.loop.closed) {
        throw error;
      }
      this.log('a receipt could not be stored on this device; it lasts until the page is closed', error);
      const memory = new MemoryReceiptsDb();
      await memory.put(record);
      this.db = Promise.resolve(memory);
    }
    this.known.add(record.id);
  }

  private async send(id: string): Promise<Outcome> {
    const db = await this.db;
    const way: { api: InventoryApi | null } = { api: null };
    // Read anew: another tab may have sent it, and the user may have undone it. Noted before it is sent, not after.
    const record = await this.change(db, id, (now) => {
      way.api = this.options.apiOf(now.place);
      return way.api === null ? now : now.isUndone && !now.isTried ? undefined : { ...now, isTried: true };
    });
    return record === undefined || way.api === null ? ok : this.sendTo(way.api, db, record);
  }

  private async sendTo(api: InventoryApi, db: ReceiptsDb, record: WaitingReceipt): Promise<Outcome> {
    const { id, receipt } = record;
    let { receiptId } = record;
    if (receiptId === undefined) {
      const sent = await api.createReceipt(receipt, id);
      if (!sent.ok && isPassing(sent)) {
        this.tellWaiting(record);
        return { ok: false, status: sent.status };
      }
      const savedAs = sent.ok ? sent.value.id : undefined;
      let isUndone = false;
      await this.change(db, id, (now) => {
        isUndone = now.isUndone === true;
        return isUndone && savedAs !== undefined ? { ...now, receiptId: savedAs } : undefined;
      });
      if (!isUndone) {
        const notice = sent.ok ? { state: 'saved' as const } : await this.whyNot(api, sent);
        this.publish({ id, receipt, ...notice }, sent.ok ? { ...record, receiptId: savedAs } : null);
        return ok;
      }
      if (savedAs === undefined) {
        return ok; // it was never saved
      }
      receiptId = savedAs;
    }
    const removed = await api.deleteReceipt(receiptId);
    if (!removed.ok && isPassing(removed)) {
      return { ok: false, status: removed.status };
    }
    await this.change(db, id, () => undefined);
    return ok;
  }

  private async whyNot(api: InventoryApi, failure: InventoryFailure): Promise<Pick<ReceiptNotice, 'state' | 'savedAt' | 'byOther' | 'failure'>> {
    const { code, savedAt, receiptId } = failure;
    if (code !== 'receipt-exists' || savedAt === undefined) {
      return { state: 'refused', failure };
    }
    const { owner = null } = this.options;
    const before = owner === null || receiptId === undefined ? null : await api.getReceipt(receiptId);
    const by = before?.ok === true ? before.value.memberId : null;
    return { state: 'exists', savedAt, byOther: by !== null && by !== owner };
  }

  /** Says once that a receipt of this page has to wait. */
  private tellWaiting(record: WaitingReceipt): void {
    if (this.quiet.has(record.id) && !this.loop.closed) {
      this.publish({ id: record.id, receipt: record.receipt, state: 'waiting' }, record);
    }
  }

  private publish(notice: ReceiptNotice | null, told: WaitingReceipt | null): void {
    if (notice !== null) {
      this.quiet.get(notice.id)?.();
      this.quiet.delete(notice.id);
    }
    this.notice = notice;
    this.told = told;
    this.listeners.forEach((listener) => listener());
  }
}
