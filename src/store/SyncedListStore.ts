import { newId } from './newId';
import type { ApiFailure, CheckmeApi } from '../api/client';
import { brand } from '../brand';
import { amountFields, applyOp, type ListState } from './applyOp';
import type { ListRecord, LocalDb, OutboxRecord } from './localDb';
import { applyChanges, fromList, unknownServerState, type ServerState } from './serverState';
import type { Amount, Item, ItemState, ListStore, ListView, Op, OpResult } from './types';

export interface RetryOptions {
  /** First retry delay; doubles per failed pass. */
  readonly baseMs: number;
  readonly maxMs: number;
}

export interface SyncedListStoreOptions {
  readonly api: CheckmeApi;
  readonly db: LocalDb | Promise<LocalDb>;
  readonly newId?: () => string;
  readonly now?: () => string;
  readonly retry?: RetryOptions;
  /** Timer used for retries (tests record the delays). Returns a cancel function. */
  readonly setTimer?: (run: () => void, ms: number) => () => void;
  /** Where `online` events come from; null to ignore them. Defaults to `window`. */
  readonly connectivity?: EventTarget | null;
  readonly log?: (message: string, detail?: unknown) => void;
}

export interface SyncStatus {
  /** Ops waiting for the server to confirm them, across all lists. */
  readonly pendingOps: number;
  /** Failed passes since the last good one. */
  readonly failures: number;
  /** Delay of the scheduled retry, or null when none is scheduled. */
  readonly retryInMs: number | null;
}

/** Most ops in one `POST /ops` (api-v2.md). */
const maxBatch = 100;

interface Entry extends ServerState {
  readonly id: string;
  readonly needsCreate: boolean;
}

type Outcome = { readonly ok: true } | ApiFailure;
const ok: Outcome = { ok: true };

function toRecord(entry: Entry): ListRecord {
  return {
    id: entry.id,
    version: entry.version,
    items: entry.items,
    removedIds: [...entry.removedIds],
    needsCreate: entry.needsCreate,
  };
}

function fromRecord(record: ListRecord): Entry {
  return { ...record, removedIds: new Set(record.removedIds) };
}

function sameItem(a: Item, b: Item): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.state === b.state &&
    a.quantity === b.quantity &&
    a.unit === b.unit &&
    a.barcode === b.barcode &&
    a.updatedAt === b.updatedAt
  );
}

function sameView(a: ListView | null, b: ListView): boolean {
  return (
    a !== null &&
    a.id === b.id &&
    a.version === b.version &&
    a.items.length === b.items.length &&
    a.items.every((item, i) => sameItem(item, b.items[i]))
  );
}

/**
 * The real store (PLAN.md D4). Every action is an op: applied locally at once, written to the
 * IndexedDB outbox, then sent in order. The screen shows the server state plus the ops still in
 * the outbox, so a change from the server never loses a queued op. An op leaves the outbox only
 * once the server state that includes it has been fetched; resending is harmless because the
 * server applies an `opId` once (api-v2.md rule 2).
 *
 * A sync pass, per list: create it on the server if this browser made it, send the outbox, then
 * fetch changes since the stored version (`410` or never fetched: the whole list). Failures retry
 * with exponential backoff, and at once when the browser comes back online.
 */
export class SyncedListStore implements ListStore {
  private readonly api: CheckmeApi;
  private readonly newId: () => string;
  private readonly now: () => string;
  private readonly retry: RetryOptions;
  private readonly setTimer: (run: () => void, ms: number) => () => void;
  private readonly connectivity: EventTarget | null;
  private readonly log: (message: string, detail?: unknown) => void;
  private readonly listeners = new Set<() => void>();
  private readonly lists = new Map<string, Entry>();
  private readonly ready: Promise<LocalDb>;
  private outbox: OutboxRecord[] = [];
  private seq = 0;
  private currentId: string | null = null;
  private view: ListView | null = null;
  private viewState: ListState | null = null;
  private running: Promise<void> | null = null;
  private queued: Promise<void> | null = null;
  private failures = 0;
  private cancelRetry: (() => void) | null = null;
  private retryInMs: number | null = null;
  private closed = false;
  /** Highest version the server reported per list (live updates, CM-033); only the open list's counts. */
  private readonly reported = new Map<string, number>();

  constructor(options: SyncedListStoreOptions) {
    this.api = options.api;
    this.newId = options.newId ?? newId;
    this.now = options.now ?? (() => new Date().toISOString());
    this.retry = options.retry ?? { baseMs: 1_000, maxMs: 60_000 };
    this.setTimer =
      options.setTimer ??
      ((run, ms) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      });
    this.connectivity = options.connectivity === undefined ? window : options.connectivity;
    this.log = options.log ?? ((message, detail) => console.warn(`${brand.name}: ${message}`, detail ?? ''));
    this.ready = this.load(options.db);
    this.connectivity?.addEventListener('online', this.onOnline);
    // On start: send whatever the outbox still holds, then catch up.
    void this.ready.then(() => this.sync());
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

  async open(listId: string): Promise<ListView> {
    await this.ready;
    if (!this.lists.has(listId)) {
      this.lists.set(listId, { id: listId, ...unknownServerState, needsCreate: false });
    }
    this.currentId = listId;
    const view = this.refreshView(true);
    void this.sync();
    return view;
  }

  async create(): Promise<ListView> {
    const db = await this.ready;
    const entry: Entry = { id: this.newId(), ...unknownServerState, needsCreate: true };
    this.lists.set(entry.id, entry);
    await db.putList(toRecord(entry));
    this.currentId = entry.id;
    const view = this.refreshView(true);
    void this.sync();
    return view;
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

  remove(itemId: string): Promise<OpResult> {
    return this.apply({ opId: this.newId(), type: 'remove', itemId });
  }

  status(): SyncStatus {
    return { pendingOps: this.outbox.length, failures: this.failures, retryInMs: this.retryInMs };
  }

  /**
   * The server reports that a list is at `version` (event stream or poll, PLAN.md D6). Fetches
   * changes when that is newer than what this browser holds. While a pass runs nothing starts: the
   * pass may already bring the list up to date (e.g. the version our own ops made), and its end
   * checks again.
   */
  onServerVersion(listId: string, version: number): void {
    if (this.closed || !Number.isInteger(version)) {
      return;
    }
    this.reported.set(listId, Math.max(version, this.reported.get(listId) ?? -1));
    if (this.running === null && this.queued === null && this.behind()) {
      void this.sync();
    }
  }

  /** Version this browser holds for a list from the server; null when never fetched or unknown. */
  serverVersion(listId: string): number | null {
    return this.lists.get(listId)?.version ?? null;
  }

  /**
   * Runs a sync pass after the one in progress, if any, and resolves when it ends. Called on
   * start, after every action, on `online`, on a poll tick and when the server reports a new version.
   */
  sync(): Promise<void> {
    if (this.closed) {
      return Promise.resolve();
    }
    if (this.queued !== null) {
      return this.queued;
    }
    if (this.running !== null) {
      const queued = this.running.then(() => {
        this.queued = null;
        return this.startPass();
      });
      this.queued = queued;
      return queued;
    }
    return this.startPass();
  }

  /** Resolves when no sync pass is running or queued. */
  async idle(): Promise<void> {
    while (this.running !== null || this.queued !== null) {
      await (this.queued ?? this.running);
    }
  }

  /** Stops syncing and closes the database (a page unload, or a reload in tests). */
  async close(): Promise<void> {
    this.closed = true;
    this.connectivity?.removeEventListener('online', this.onOnline);
    this.clearRetry();
    await this.queued;
    await this.running;
    (await this.ready).close();
  }

  private readonly onOnline = (): void => {
    this.clearRetry();
    void this.sync();
  };

  private async load(db: LocalDb | Promise<LocalDb>): Promise<LocalDb> {
    const local = await db;
    const { lists, outbox } = await local.load();
    for (const record of lists) {
      this.lists.set(record.id, fromRecord(record));
    }
    for (const record of outbox) {
      if (!this.lists.has(record.listId)) {
        this.lists.set(record.listId, { id: record.listId, ...unknownServerState, needsCreate: false });
      }
    }
    this.outbox = outbox;
    this.seq = outbox.reduce((max, record) => Math.max(max, record.seq), 0);
    return local;
  }

  private async apply(op: Op): Promise<OpResult> {
    const db = await this.ready;
    const listId = this.currentId;
    const state = this.viewState;
    if (listId === null || state === null) {
      throw new Error('No list is open');
    }
    const at = this.now();
    const { list, result } = applyOp(state, op, at);
    if (list === state) {
      // Rejected, noop, duplicate or a merge that changes nothing: the server would do nothing either.
      return result;
    }
    this.seq += 1;
    const record: OutboxRecord = { opId: op.opId, listId, seq: this.seq, at, op };
    this.outbox = [...this.outbox, record];
    this.refreshView();
    await db.putOp(record);
    void this.sync();
    return result;
  }

  /** Recomputes the open list: server state plus queued ops. Publishes only when it differs. */
  private refreshView(force = false): ListView {
    const entry = this.currentId === null ? undefined : this.lists.get(this.currentId);
    if (entry === undefined) {
      throw new Error('No list is open');
    }
    let state: ListState = { id: entry.id, version: entry.version ?? 0, items: entry.items, removedIds: entry.removedIds };
    for (const record of this.outbox) {
      if (record.listId === entry.id) {
        state = applyOp(state, record.op, record.at).list;
      }
    }
    this.viewState = state;
    const view: ListView = { id: entry.id, version: entry.version ?? 0, items: state.items };
    if (force || !sameView(this.view, view)) {
      this.view = view;
      for (const listener of this.listeners) {
        listener();
      }
    }
    return this.view as ListView;
  }

  private startPass(): Promise<void> {
    const pass = this.pass()
      .catch((error: unknown) => this.log('sync pass failed', error))
      .finally(() => {
        if (this.running === pass) {
          this.running = null;
        }
        // A version reported during the pass that the pass did not reach. After a failed pass the
        // scheduled retry catches up instead, so a dead server does not cause a busy loop.
        // Once per report: a server that answers with an older version cannot start a loop.
        if (this.running === null && this.queued === null && this.failures === 0 && this.behind()) {
          this.reported.clear();
          void this.sync();
        }
      });
    this.running = pass;
    return pass;
  }

  private async pass(): Promise<void> {
    const db = await this.ready;
    if (this.closed) {
      return;
    }
    this.clearRetry();
    const ids = new Set<string>();
    if (this.currentId !== null) {
      ids.add(this.currentId);
    }
    for (const record of this.outbox) {
      ids.add(record.listId);
    }
    for (const entry of this.lists.values()) {
      if (entry.needsCreate) {
        ids.add(entry.id);
      }
    }

    let failed = false;
    let retryAfterMs = 0;
    for (const id of ids) {
      let outcome: Outcome;
      try {
        outcome = await this.syncList(db, id);
      } catch (error) {
        this.log('sync failed', error);
        outcome = { ok: false, status: 0 };
      }
      if (!outcome.ok) {
        failed = true;
        retryAfterMs = Math.max(retryAfterMs, outcome.retryAfterMs ?? 0);
      }
      if (this.closed) {
        return;
      }
    }

    if (!failed) {
      this.failures = 0;
    } else {
      this.failures += 1;
      const backoff = Math.min(this.retry.maxMs, this.retry.baseMs * 2 ** (this.failures - 1));
      this.scheduleRetry(Math.max(backoff, retryAfterMs));
    }
  }

  private async syncList(db: LocalDb, id: string): Promise<Outcome> {
    // 1. A list made in this browser goes to the server first.
    const entry = this.lists.get(id);
    if (entry === undefined) {
      return ok;
    }
    if (entry.needsCreate) {
      const created = await this.ensureCreated(db, id);
      if (!created.ok) {
        return created;
      }
    }

    // 2. Send the outbox in order. An op is confirmed once the server answered for it.
    const confirmed = new Set<string>();
    let sendFailure: ApiFailure | null = null;
    let limit = maxBatch;
    let createdOnDemand = false;
    for (;;) {
      const batch = this.outbox.filter((r) => r.listId === id && !confirmed.has(r.opId)).slice(0, limit);
      if (batch.length === 0) {
        break;
      }
      const sent = await this.api.postOps(id, batch.map((r) => r.op));
      if (sent.ok) {
        for (const record of batch) {
          confirmed.add(record.opId);
        }
        for (const result of sent.value.results) {
          if (result.status === 'rejected') {
            this.log(`server rejected op ${result.opId}`, result.reason);
          }
        }
        continue;
      }
      if (sent.status === 404 && !createdOnDemand) {
        // Opened from a link the server does not know yet: the first op creates the list.
        createdOnDemand = true;
        const created = await this.ensureCreated(db, id);
        if (created.ok) {
          continue;
        }
        sendFailure = created;
        break;
      }
      if (sent.status === 400 || sent.status === 413) {
        if (batch.length > 1) {
          limit = 1; // find the op the server refuses
          continue;
        }
        this.log(`server refused op ${batch[0].opId} (${sent.status}); dropping it`, batch[0].op);
        confirmed.add(batch[0].opId);
        continue;
      }
      sendFailure = sent;
      break;
    }
    if (sendFailure !== null && sendFailure.status === 0) {
      return sendFailure; // offline: nothing to fetch either
    }

    // 3. Catch up with the server, then drop the confirmed ops in the same transaction.
    const fetched = await this.fetchServerState(id);
    if (!fetched.ok) {
      return fetched;
    }
    const current = this.lists.get(id) ?? entry;
    const next: Entry = { ...current, ...fetched.state };
    this.lists.set(id, next);
    this.outbox = this.outbox.filter((r) => !confirmed.has(r.opId));
    await db.commit(toRecord(next), [...confirmed]);
    if (id === this.currentId) {
      this.refreshView();
    }
    return sendFailure ?? ok;
  }

  /** `POST /lists` with our ID; `409` means it exists already, which is just as good. */
  private async ensureCreated(db: LocalDb, id: string): Promise<Outcome> {
    const created = await this.api.createList(id);
    if (!created.ok && created.status !== 409) {
      return created;
    }
    const entry = this.lists.get(id);
    if (entry?.needsCreate === true) {
      const next: Entry = { ...entry, needsCreate: false };
      this.lists.set(id, next);
      await db.putList(toRecord(next));
    }
    return ok;
  }

  private async fetchServerState(
    id: string,
  ): Promise<{ readonly ok: true; readonly state: ServerState } | ApiFailure> {
    const entry = this.lists.get(id);
    const state: ServerState = entry ?? unknownServerState;
    if (state.version !== null) {
      const changes = await this.api.getChanges(id, state.version);
      if (changes.ok) {
        return { ok: true, state: applyChanges(state, changes.value) };
      }
      if (changes.status !== 410) {
        return changes.status === 404 ? { ok: true, state } : changes;
      }
      // 410: the log no longer reaches back to our version. Reload the list; the outbox is re-applied on top.
    }
    const list = await this.api.getList(id);
    if (list.ok) {
      return { ok: true, state: fromList(state, list.value) };
    }
    // 404: nobody has written to this list yet; it stays empty until the first op creates it.
    return list.status === 404 ? { ok: true, state } : list;
  }

  /** True when the server reported a newer version of the open list than this browser holds. */
  private behind(): boolean {
    const id = this.currentId;
    const reported = id === null ? undefined : this.reported.get(id);
    const entry = id === null ? undefined : this.lists.get(id);
    return reported !== undefined && entry !== undefined && reported > (entry.version ?? -1);
  }

  private scheduleRetry(ms: number): void {
    this.clearRetry();
    this.retryInMs = ms;
    this.cancelRetry = this.setTimer(() => {
      this.cancelRetry = null;
      this.retryInMs = null;
      void this.sync();
    }, ms);
  }

  private clearRetry(): void {
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.retryInMs = null;
  }
}
