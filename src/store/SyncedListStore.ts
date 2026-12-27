import { newId } from './newId';
import { isRefusedByGateway, waitsForHousehold, type ApiFailure, type CheckmeApi, type OpResultDto } from '../api/client';
import { brand } from '../brand';
import { amountFields, applyOp, type ListState } from './applyOp';
import type { ListRecord, LocalDb, OutboxRecord } from './localDb';
import { applyChanges, fromList, unknownServerState, type ServerState } from './serverState';
import { ok, sendOutbox, SyncLoop, type Log, type Outcome, type RetryOptions, type SetTimer } from './sync';
import type { Amount, ClosedReason, Item, ItemState, ListStore, ListView, Op, OpResult } from './types';

export interface SyncedListStoreOptions {
  readonly api: CheckmeApi;
  readonly db: LocalDb | Promise<LocalDb>;
  readonly newId?: () => string;
  readonly now?: () => string;
  readonly retry?: RetryOptions;
  /** Timer used for retries (tests record the delays). */
  readonly setTimer?: SetTimer;
  /** Where `online` events come from; null to ignore them. Defaults to `window`. */
  readonly connectivity?: EventTarget | null;
  readonly log?: Log;
  /** Nobody is signed in: `401` then means that the list is for members only. Otherwise it means that the session has ended. */
  readonly signedOut?: boolean;
}

/** A list this device has. */
export interface KnownList {
  readonly id: string;
  readonly items: readonly Item[];
  readonly onlyHere: boolean;
}

export interface SyncStatus {
  /** Ops waiting for the server to confirm them, across all lists. */
  readonly pendingOps: number;
  /** Failed passes since the last good one. */
  readonly failures: number;
  /** Delay of the scheduled retry, or null when none is scheduled. */
  readonly retryInMs: number | null;
}

interface Entry extends ServerState {
  readonly id: string;
  readonly needsCreate: boolean;
  /** What the last answer said; neither is kept. */
  readonly closed?: ClosedReason;
  readonly missing?: boolean;
}

type Fetched = { readonly ok: true; readonly state: ServerState } & Pick<Entry, 'closed' | 'missing'>;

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
    a.onlyHere === b.onlyHere &&
    a.closed === b.closed &&
    a.missing === b.missing &&
    a.items.length === b.items.length &&
    a.items.every((item, i) => sameItem(item, b.items[i]))
  );
}

/** The server's items with the ops on top that it does not have yet. */
export function withOutbox(
  { id, version, items, removedIds }: Pick<Entry, 'id' | 'version' | 'items'> & { readonly removedIds: Iterable<string> },
  outbox: readonly OutboxRecord[],
): ListState {
  return outbox
    .filter((record) => record.listId === id)
    .reduce<ListState>((state, record) => applyOp(state, record.op, record.at).list, {
      id,
      version: version ?? 0,
      items,
      removedIds: new Set(removedIds),
    });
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
 *
 * With accounts the server may let nobody open a list, or not this person (accounts-v1.md). That is an answer and not a
 * failure: the list is `closed`, and a list that was refused is removed from this browser with its unsent ops.
 */
export class SyncedListStore implements ListStore {
  private readonly api: CheckmeApi;
  private readonly newId: () => string;
  private readonly now: () => string;
  private readonly log: Log;
  private readonly signedOut: boolean;
  private readonly loop: SyncLoop;
  private readonly listeners = new Set<() => void>();
  private readonly lists = new Map<string, Entry>();
  private readonly ready: Promise<LocalDb>;
  private outbox: OutboxRecord[] = [];
  private seq = 0;
  private currentId: string | null = null;
  private view: ListView | null = null;
  private viewState: ListState | null = null;
  /** Highest version the server reported per list (live updates, CM-033); only the open list's counts. */
  private readonly reported = new Map<string, number>();
  /** Items, per list, with a change that the server did not take and never will. */
  private readonly refused = new Map<string, Set<string>>();

  constructor(options: SyncedListStoreOptions) {
    this.api = options.api;
    this.newId = options.newId ?? newId;
    this.now = options.now ?? (() => new Date().toISOString());
    this.log = options.log ?? ((message, detail) => console.warn(`${brand.name}: ${message}`, detail ?? ''));
    this.signedOut = options.signedOut ?? false;
    this.ready = this.load(options.db);
    this.loop = new SyncLoop({
      targets: () => this.targets(),
      syncOne: (id) => this.syncList(id),
      afterPass: () => {
        // A version reported during the pass that the pass did not reach. After a failed pass the
        // scheduled retry catches up instead, so a dead server does not cause a busy loop.
        // Once per report: a server that answers with an older version cannot start a loop.
        if (this.behind()) {
          this.reported.clear();
          void this.sync();
        }
      },
      log: this.log,
      retry: options.retry,
      setTimer: options.setTimer,
      connectivity: options.connectivity,
    });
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

  async create(listId = this.newId()): Promise<ListView> {
    const db = await this.ready;
    const entry: Entry = { id: listId, ...unknownServerState, needsCreate: true };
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
    return { pendingOps: this.outbox.length, failures: this.loop.failures, retryInMs: this.loop.retryInMs };
  }

  /**
   * The server reports that a list is at `version` (event stream or poll, PLAN.md D6). Fetches
   * changes when that is newer than what this browser holds. While a pass runs nothing starts: the
   * pass may already bring the list up to date (e.g. the version our own ops made), and its end
   * checks again.
   */
  onServerVersion(listId: string, version: number): void {
    if (this.loop.closed || !Number.isInteger(version)) {
      return;
    }
    this.reported.set(listId, Math.max(version, this.reported.get(listId) ?? -1));
    if (!this.loop.busy && this.behind()) {
      void this.sync();
    }
  }

  /** Version this browser holds for a list from the server; null when never fetched or unknown. */
  serverVersion(listId: string): number | null {
    return this.lists.get(listId)?.version ?? null;
  }

  /** True for a list made in this browser that the server does not have yet. */
  isOnlyHere(listId: string): boolean {
    return this.lists.get(listId)?.needsCreate === true;
  }

  /** The lists this device has, in no particular order. */
  async known(): Promise<readonly KnownList[]> {
    await this.ready;
    return [...this.lists.values()]
      .filter((entry) => (entry.version !== null || entry.needsCreate) && entry.closed === undefined)
      .map((entry) => ({ id: entry.id, items: withOutbox(entry, this.outbox).items, onlyHere: entry.needsCreate }));
  }

  /** The server has the list with every change made here, but for those it did not take (`refusedItems`). */
  isSent(listId: string): boolean {
    const entry = this.lists.get(listId);
    return (
      entry !== undefined &&
      entry.version !== null &&
      !entry.needsCreate &&
      entry.closed === undefined &&
      !this.outbox.some((record) => record.listId === listId)
    );
  }

  /** Items the server did not add, or has without a change it called malformed; as far as sent since this page was opened. */
  refusedItems(listId: string): ReadonlySet<string> {
    return this.refused.get(listId) ?? new Set();
  }

  /**
   * Takes over ops that were made elsewhere on this device and not sent, all or none. An op the server has already does
   * no harm (rule 2).
   */
  async adopt(listId: string, records: readonly OutboxRecord[]): Promise<void> {
    const db = await this.ready;
    if (!this.lists.has(listId)) {
      this.lists.set(listId, { id: listId, ...unknownServerState, needsCreate: false });
    }
    const withoutKnown = (all: readonly OutboxRecord[]): readonly OutboxRecord[] => {
      const known = new Set(this.outbox.map((record) => record.opId));
      return all.filter(({ opId }) => !known.has(opId));
    };
    const first = this.seq + 1;
    const mine = withoutKnown(records).map((record, i): OutboxRecord => ({ ...record, listId, seq: first + i }));
    this.seq += mine.length;
    if (mine.length > 0) {
      await db.putOps(mine);
      this.outbox = [...this.outbox, ...withoutKnown(mine)].sort((a, b) => a.seq - b.seq);
    }
    if (listId === this.currentId) {
      this.refreshView();
    }
    void this.sync();
  }

  /** Drops a list from this device, unsent ops included, because nobody here may open it any more. */
  async forget(listId: string): Promise<void> {
    const db = await this.ready;
    const opIds = this.outbox.filter((record) => record.listId === listId).map((record) => record.opId);
    this.outbox = this.outbox.filter((record) => record.listId !== listId);
    if (listId === this.currentId) {
      this.lists.set(listId, { id: listId, ...unknownServerState, needsCreate: false, closed: 'refused' });
      this.refreshView();
    } else {
      this.lists.delete(listId);
    }
    await db.forget(listId, opIds);
  }

  /**
   * Runs a sync pass after the one in progress, if any, and resolves when it ends. Called on
   * start, after every action, on `online`, on a poll tick and when the server reports a new version.
   */
  sync(): Promise<void> {
    return this.loop.sync();
  }

  /** Resolves when no sync pass is running or queued. */
  idle(): Promise<void> {
    return this.loop.idle();
  }

  /** Stops syncing and closes the database (a page unload, or a reload in tests). */
  async close(): Promise<void> {
    await this.loop.close();
    (await this.ready).close();
  }

  /** Stops at once: a call in progress is not waited for, and its answer is not kept. */
  async abandon(): Promise<void> {
    void this.loop.close();
    (await this.ready).close();
  }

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
    const state = withOutbox(entry, this.outbox);
    this.viewState = state;
    const view: ListView = {
      id: entry.id,
      version: entry.version ?? 0,
      items: state.items,
      ...(entry.needsCreate && { onlyHere: true }),
      ...(entry.closed !== undefined && { closed: entry.closed }),
      ...(entry.missing === true && { missing: true }),
    };
    if (force || !sameView(this.view, view)) {
      this.view = view;
      for (const listener of this.listeners) {
        listener();
      }
    }
    return this.view as ListView;
  }

  /** The open list, lists with unsent changes, and lists the server does not have yet. */
  private async targets(): Promise<Iterable<string>> {
    await this.ready;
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
    return ids;
  }

  private async syncList(id: string): Promise<Outcome> {
    const db = await this.ready;
    // 1. A list made in this browser goes to the server first.
    const entry = this.lists.get(id);
    if (entry === undefined) {
      return ok;
    }
    if (entry.needsCreate) {
      const created = await this.ensureCreated(db, id);
      if (!created.ok) {
        return waitsForHousehold(created) ? ok : created;
      }
    }

    // 2. Send the outbox in order. An op is confirmed once the server answered for it.
    // A list opened from a link the server does not know yet is created by its first op.
    const { confirmed, results, malformed, failure } = await sendOutbox({
      pending: () => this.outbox.filter((r) => r.listId === id),
      post: (ops: readonly Op[]) => this.api.postOps(id, ops),
      onUnknown: () => this.ensureCreated(db, id),
      log: this.log,
    });
    for (const result of results) {
      if (result.status === 'rejected') {
        this.log(`server rejected op ${result.opId}`, result.reason);
      }
    }
    this.noteRefused(id, results, malformed);
    if (failure !== null && failure.status === 0) {
      return failure; // offline: nothing to fetch either
    }

    // 3. Catch up with the server, then drop the confirmed ops in the same transaction.
    const fetched = await this.fetchServerState(id);
    if (!fetched.ok) {
      return fetched;
    }
    if (fetched.closed === 'refused') {
      await this.forget(id);
      return ok;
    }
    const current = this.lists.get(id);
    if (current === undefined) {
      return ok; // forgotten meanwhile
    }
    const next: Entry = { ...current, ...fetched.state, closed: fetched.closed, missing: fetched.missing };
    this.lists.set(id, next);
    this.outbox = this.outbox.filter((r) => !confirmed.has(r.opId));
    await db.commit(toRecord(next), [...confirmed]);
    if (id === this.currentId) {
      this.refreshView();
    }
    return failure === null || fetched.closed !== undefined || waitsForHousehold(failure) ? ok : failure;
  }

  /** An `add` with a reason was not carried out, now or, for a duplicate, the first time (rule 2). */
  private noteRefused(id: string, results: readonly OpResultDto[], malformed: readonly string[]): void {
    const opIds = new Set([...malformed, ...results.filter((x) => x.reason !== undefined).map((x) => x.opId)]);
    if (opIds.size === 0) {
      return;
    }
    const isLost = ({ opId, op }: OutboxRecord): boolean => opIds.has(opId) && (op.type === 'add' || malformed.includes(opId));
    const items = this.outbox.filter(isLost).map(({ op }) => op.itemId);
    this.refused.set(id, new Set([...this.refusedItems(id), ...items]));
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

  private async fetchServerState(id: string): Promise<Fetched | ApiFailure> {
    const entry = this.lists.get(id);
    const state: ServerState = entry ?? unknownServerState;
    if (state.version !== null) {
      const changes = await this.api.getChanges(id, state.version);
      if (changes.ok) {
        return { ok: true, state: applyChanges(state, changes.value) };
      }
      const closed = this.closedBy(changes);
      if (closed !== undefined) {
        return { ok: true, state, closed };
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
    const closed = this.closedBy(list);
    if (closed !== undefined) {
      return { ok: true, state, closed };
    }
    // 404: nobody has written to this list yet; it stays empty until the first op creates it.
    return list.status === 404 ? { ok: true, state, missing: true } : list;
  }

  private closedBy(refusal: ApiFailure): ClosedReason | undefined {
    return isRefusedByGateway(refusal) ? 'refused' : refusal.status === 401 && this.signedOut ? 'membersOnly' : undefined;
  }

  /** True when the server reported a newer version of the open list than this browser holds. */
  private behind(): boolean {
    const id = this.currentId;
    const reported = id === null ? undefined : this.reported.get(id);
    const entry = id === null ? undefined : this.lists.get(id);
    return reported !== undefined && entry !== undefined && reported > (entry.version ?? -1);
  }
}
