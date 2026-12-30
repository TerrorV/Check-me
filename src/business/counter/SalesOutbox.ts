// What was sold, on its way to the server (CM-136). Every sale is first stored on this device and then sent, so that none is
// lost without a connection, with the server away, or with the page closed. Those of a business go in the order they were
// made, one at a time: what comes first may take the last of something. Its key counts a sale once, however often it is sent.
import { brand } from '../../brand';
import type { InventoryApi, InventoryFailure, Sale, Shortfall } from '../../inventory/client';
import { isGone, isNotRecorded } from '../../inventory/failures';
import { newId } from '../../store/newId';
import { ok, SyncLoop, type Outcome, type SyncLoopOptions } from '../../store/sync';
import type { SalesDb, SoldLine, WaitingSale } from './salesDb';

/** What became of a sale while somebody stood there. `short` and `refused`: it is not recorded, and nothing is kept. */
export type SaleOutcome =
  | { readonly kind: 'sent'; readonly sale: Sale }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'undone' }
  | { readonly kind: 'short'; readonly shortfalls: readonly Shortfall[] }
  | { readonly kind: 'refused'; readonly failure: InventoryFailure };

export interface SalesState {
  /** All that the server does not have yet, or did not take, in their order; also those somebody still waits for. */
  readonly sales: readonly WaitingSale[];
  /** Somebody waits for the answer about these on this page: nothing has to be said about them yet. */
  readonly awaited: ReadonlySet<string>;
  /** Why the last try got nowhere, by business. */
  readonly problems: ReadonlyMap<string, InventoryFailure>;
}

export interface SalesOutboxOptions extends Pick<SyncLoopOptions, 'retry' | 'setTimer' | 'connectivity'> {
  readonly db: SalesDb;
  /** In the name of the lock that the tabs share. */
  readonly owner: string;
  /** The inventory of a business, or null while the user does not belong to it. */
  readonly apiOf: (place: string) => InventoryApi | null;
  /** How long somebody waits for an answer before the sale is one that waits. */
  readonly patienceMs?: number;
}

/** Lets one tab at a time send the sales of a business, where the browser can. */
function alone<T>(name: string, run: () => Promise<T>): Promise<T> {
  const { locks } = navigator as { readonly locks?: LockManager };
  return locks === undefined ? run() : locks.request(name, run);
}

/** It may still be taken back with a later try. Anything on the way there says nothing about the sale. */
function mayBeUndoneLater(failure: InventoryFailure): boolean {
  const { status, title, detail } = failure;
  const isAnswer = (title ?? detail) !== undefined;
  return status < 400 || status >= 500 || [401, 408, 429].includes(status) || (status === 403 && !isAnswer) || (status === 404 && !isGone(failure));
}

const without = <T>(set: ReadonlySet<T>, gone: T): ReadonlySet<T> => new Set([...set].filter((x) => x !== gone));

export class SalesOutbox {
  private readonly options: SalesOutboxOptions;
  private readonly db: SalesDb;
  private readonly loop: SyncLoop;
  private readonly page = newId();
  private readonly listeners = new Set<() => void>();
  private readonly sentListeners = new Set<(entry: WaitingSale, sale: Sale) => void>();
  /** Those of `awaited`, with who to tell. */
  private readonly waiters = new Map<string, (outcome: SaleOutcome) => void>();
  private state: SalesState = { sales: [], awaited: new Set(), problems: new Map() };
  private lastSeq = 0;
  /** Being stored now. */
  private readonly storing = new Map<string, Promise<void>>();

  constructor(options: SalesOutboxOptions) {
    this.options = options;
    this.db = options.db;
    this.loop = new SyncLoop({
      targets: async () => new Set((await this.read()).filter(({ refusal }) => refusal === undefined).map(({ place }) => place)),
      syncOne: (place) => alone(`checkme sales ${options.owner} ${place}`, () => this.sendAll(place)),
      log: (message, detail) => console.warn(`${brand.name}: sales: ${message}`, detail ?? ''),
      retry: options.retry ?? { baseMs: 2_000, maxMs: 60_000 },
      setTimer: options.setTimer,
      connectivity: options.connectivity,
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): SalesState => this.state;

  /** Hears of every sale of this page's queue that the server recorded, whether somebody waited for it or not. */
  onSent(listener: (entry: WaitingSale, sale: Sale) => void): () => void {
    this.sentListeners.add(listener);
    return () => {
      this.sentListeners.delete(listener);
    };
  }

  /** How many this page alone knows of, because the browser did not store them. */
  get inMemory(): number {
    return this.db.inMemory;
  }

  /**
   * Records what was sold: stored first, then sent. Tells what became of it, at the latest when nobody should stand there
   * any longer. `isShort`: also when the stock does not cover it. Fails when the account is not this one any more.
   */
  async record(id: string, place: string, items: readonly SoldLine[], isShort: boolean): Promise<SaleOutcome> {
    const patience = this.options.patienceMs ?? 4_000;
    const now = Date.now();
    this.lastSeq = Math.max(now, this.lastSeq + 1);
    const entry: WaitingSale = {
      ...{ id, shortId: newId(), seq: this.lastSeq, at: new Date(now).toISOString(), place, items },
      ...(isShort && { isShort }),
      ...{ page: this.page, pageUntil: now + patience },
    };
    const outcome = new Promise<SaleOutcome>((resolve) => {
      const timer = setTimeout(() => this.tell(id, { kind: 'waiting' }), patience);
      this.waiters.set(id, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
    });
    this.publish({ awaited: new Set([...this.state.awaited, id]) });
    const stored = this.db.put(entry);
    this.storing.set(id, stored);
    try {
      await stored;
    } catch (error) {
      this.tell(id, { kind: 'waiting' });
      throw error;
    } finally {
      this.storing.delete(id);
    }
    await this.show();
    void this.loop.sync();
    return outcome;
  }

  /** Takes back a sale of the queue: it is not sent, or taken back once it is. False: it is not in the queue any more. */
  async undo(id: string): Promise<boolean> {
    let isThere = false;
    await this.storing.get(id);
    await this.db.change(id, (sale) => {
      isThere = sale.saleId === undefined;
      return sale.isTried || sale.saleId !== undefined ? { ...sale, isUndone: true } : undefined;
    });
    if (isThere) {
      this.tell(id, { kind: 'undone' });
    }
    await this.show();
    void this.loop.sync();
    return isThere;
  }

  /** Forgets one that the server did not take. */
  async remove(id: string): Promise<void> {
    await this.db.change(id, (sale) => (sale.refusal === undefined ? sale : undefined));
    await this.show();
  }

  /** Sends what waits, now. */
  async sync(): Promise<void> {
    await this.loop.sync();
    await this.show();
  }

  /** Stops. What waits stays on the device. */
  async close(): Promise<void> {
    const closing = this.loop.close();
    [...this.waiters.keys()].forEach((id) => this.tell(id, { kind: 'waiting' }));
    this.listeners.clear();
    this.sentListeners.clear();
    this.db.close();
    await closing;
  }

  private async read(): Promise<readonly WaitingSale[]> {
    const sales = await this.db.all();
    this.lastSeq = Math.max(this.lastSeq, ...sales.map(({ seq }) => seq));
    if (JSON.stringify(sales) !== JSON.stringify(this.state.sales)) {
      this.publish({ sales });
    }
    return sales;
  }

  /** The same for the screen: what cannot be read now stays as it is there. */
  private async show(): Promise<void> {
    await this.read().catch((error: unknown) => {
      if (!this.loop.closed) {
        console.warn(`${brand.name}: the waiting sales could not be read`, error);
      }
    });
  }

  private publish(part: Partial<SalesState>): void {
    this.state = { ...this.state, ...part };
    this.listeners.forEach((listener) => listener());
  }

  /** Who waits for this one, if somebody still does. From now on nobody does: what it becomes is theirs to hear. */
  private claim(id: string): ((outcome: SaleOutcome) => void) | null {
    const waiter = this.waiters.get(id) ?? null;
    if (waiter !== null) {
      this.waiters.delete(id);
      this.publish({ awaited: without(this.state.awaited, id) });
    }
    return waiter;
  }

  private tell(id: string, outcome: SaleOutcome): void {
    this.claim(id)?.(outcome);
  }

  private noteProblem(place: string, failure: InventoryFailure | null): void {
    const { problems } = this.state;
    if (failure !== null || problems.has(place)) {
      const next = new Map(problems);
      if (failure === null) {
        next.delete(place);
      } else {
        next.set(place, failure);
      }
      this.publish({ problems: next });
    }
  }

  /** One after the other, up to the first that got no answer: those after it wait too. */
  private async sendAll(place: string): Promise<Outcome> {
    while (!this.loop.closed) {
      // Read anew each time: another tab may have sent some, and more may have been sold.
      const next = (await this.read()).find((sale) => sale.place === place && sale.refusal === undefined);
      if (next === undefined) {
        break;
      }
      const ownFor = next.page === this.page ? 0 : next.pageUntil - Date.now();
      // Where the stock is short, the page on which it was sold asks first; not for longer than it can still be waiting.
      if (ownFor > 0 && ownFor < 60_000) {
        return { ok: false, status: 0, retryAfterMs: ownFor };
      }
      const failure = await this.sendOne(next.id, place);
      if (failure !== null) {
        this.noteProblem(place, failure);
        await this.stopWaitingFor(place);
        return { ok: false, status: failure.status };
      }
    }
    this.noteProblem(place, null);
    return ok;
  }

  /** There is no answer now: nobody stands there for these any longer, and any page may send them. */
  private async stopWaitingFor(place: string): Promise<void> {
    for (const { id, page, pageUntil } of this.state.sales.filter((sale) => sale.place === place)) {
      this.tell(id, { kind: 'waiting' });
      if (page === this.page && pageUntil > Date.now()) {
        await this.db.change(id, (sale) => ({ ...sale, pageUntil: 0 }));
      }
    }
  }

  /** Null when this one is dealt with, or can go on at once; else why it has to wait. */
  private async sendOne(id: string, place: string): Promise<InventoryFailure | null> {
    const api = this.options.apiOf(place);
    if (api === null) {
      return { ok: false, status: 404, code: 'not_found' };
    }
    // Noted before it is sent, not after.
    const entry = await this.db.change(id, (sale) => (sale.isUndone && !sale.isTried ? undefined : { ...sale, isTried: true }));
    if (entry === undefined) {
      return null;
    }
    if (entry.saleId !== undefined) {
      return this.takeBack(api, id, entry.saleId);
    }
    const items = entry.items.map(({ itemId, quantity, unit }) => ({ itemId, quantity, unit }));
    const result = await api.createSale({ items, recordShort: entry.isShort === true }, entry.isShort ? entry.shortId : id);
    if (result.ok) {
      const left = await this.db.change(id, (sale) => (sale.isUndone ? { ...sale, saleId: result.value.id } : undefined));
      if (left === undefined) {
        this.sentListeners.forEach((listener) => listener(entry, result.value));
        this.tell(id, { kind: 'sent', sale: result.value });
      }
      return null;
    }
    if (!isNotRecorded(result) && result.code !== 'idempotency-key-conflict') {
      return result;
    }
    // From here on the server has said that it is not recorded, by this key now or earlier. Whoever still stands there
    // decides, and only then it leaves the queue: nobody may hear that it waits here once it does not.
    const waiter = this.claim(id);
    if (result.code === 'insufficient-stock' && !entry.isShort) {
      // Nobody stands there any more: it was sold, so it is recorded, with what was missing. With that key it is not tried yet.
      await this.db.change(id, (sale) => (sale.isUndone || waiter !== null ? undefined : { ...sale, isTried: undefined, isShort: true }));
      waiter?.({ kind: 'short', shortfalls: result.shortfalls ?? [] });
      return null;
    }
    await this.db.change(id, (sale) => (sale.isUndone || waiter !== null ? undefined : { ...sale, refusal: result }));
    waiter?.({ kind: 'refused', failure: result });
    return null;
  }

  private async takeBack(api: InventoryApi, id: string, saleId: number): Promise<InventoryFailure | null> {
    const result = await api.undoSale(saleId);
    if (!result.ok && mayBeUndoneLater(result)) {
      return result;
    }
    await this.db.change(id, (sale) => (result.ok ? undefined : { ...sale, refusal: result }));
    return null;
  }
}
