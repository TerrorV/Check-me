import { waitsForHousehold } from '../api/client';
import { brand } from '../brand';
import { newId } from '../store/newId';
import { ok, sendOutbox, SyncLoop, untilStored, type Log, type Outcome, type RetryOptions, type SetTimer } from '../store/sync';
import type { StoreDto, StoreOpResultDto, StoresApi } from './api';
import { applyStoreChange } from './applyStoreChange';
import type { StoreOutboxRecord, StoreRecord, StoresDb } from './storesDb';
import type { RefusedChange, Section, StoreChange, StoreChangeResult, StoreContent, StoreOp, StoreView } from './types';

export interface SyncedStoresOptions {
  readonly api: StoresApi;
  readonly db: StoresDb | Promise<StoresDb>;
  readonly newId?: () => string;
  readonly retry?: RetryOptions;
  /** Timer used for retries (tests record the delays). */
  readonly setTimer?: SetTimer;
  /** Where `online` events come from; null to ignore them. Defaults to `window`. */
  readonly connectivity?: EventTarget | null;
  readonly log?: Log;
  /** Nobody is signed in: `401` then means that the store is for members only. Otherwise it means that the session has ended. */
  readonly signedOut?: boolean;
}

interface Entry extends StoreRecord {
  /** Why the last read brought nothing; not kept. */
  readonly problem: 'unreachable' | 'unknown' | 'membersOnly' | null;
}

/** Refused changes kept per store; the oldest go first. */
const maxRefused = 20;

function toRecord(entry: Entry): StoreRecord {
  const { id, version, needsCreate, refused } = entry;
  return { id, version, ...contentOf(entry), needsCreate, refused };
}

function contentOf({ name, sections, placements, map }: StoreContent | StoreDto): StoreContent {
  return { name, sections, placements, ...(map !== undefined && { map }) };
}

/** What the user has to hear about an op the server answered; null when what they wanted is so anyway. */
function refusedChange(op: StoreOp, reason: string | undefined, sections: readonly Section[]): RefusedChange | null {
  if (
    (op.type === 'addSection' && reason === 'name_taken') ||
    (op.type === 'removeSection' && reason === 'not_found') ||
    (op.type === 'setBox' && op.box === undefined && reason === 'not_found') ||
    (op.type === 'setAisle' && op.aisle === undefined && reason === 'not_found')
  ) {
    return null;
  }
  const name =
    op.type === 'setBox' || op.type === 'setAisle' ? sections.find((x) => x.id === op.sectionId)?.name : 'name' in op ? op.name : undefined;
  return { opId: op.opId, type: op.type, ...(name !== undefined && { name }), ...(reason !== undefined && { reason }) };
}

/** Whether `later` says anew what `op` said about the map or an aisle, so that `op` no longer matters. */
function replaces(later: StoreOp, op: StoreOp): boolean {
  return (
    (op.type === 'setMap' && later.type === 'setMap') ||
    (op.type === 'setBox' && later.type === 'setBox' && later.sectionId === op.sectionId) ||
    (op.type === 'setAisle' && later.type === 'setAisle' && later.sectionId === op.sectionId)
  );
}

/** The newest ones, each said once: a box moved cell by cell is many ops, refused for the same reason. */
function mergeRefused(all: readonly RefusedChange[]): readonly RefusedChange[] {
  const same = (a: RefusedChange, b: RefusedChange): boolean => a.type === b.type && a.name === b.name && a.reason === b.reason;
  return all.filter((change, i) => !all.slice(i + 1).some((later) => same(change, later))).slice(-maxRefused);
}

/**
 * The stores this device knows (PLAN.md D16). They work like lists (SyncedListStore): a change is kept in the
 * IndexedDB outbox, then shown, then sent in order, and the screen shows the server state plus the unsent ops. There is
 * no change feed: a store is read whole, with `If-None-Match`, when it is on screen (`show`), on `refresh`, on
 * `online`, and after its ops were sent.
 */
export class SyncedStores {
  private readonly api: StoresApi;
  private readonly newId: () => string;
  private readonly log: Log;
  private readonly signedOut: boolean;
  private readonly loop: SyncLoop;
  private readonly listeners = new Set<() => void>();
  private readonly entries = new Map<string, Entry>();
  private readonly ready: Promise<StoresDb>;
  private outbox: StoreOutboxRecord[] = [];
  /** Ops on their way to the IndexedDB outbox: not shown or sent yet, but later ops build on them. */
  private storing: readonly StoreOutboxRecord[] = [];
  private seq = 0;
  /** On screen: one store, all of them, or none. */
  private shown: { readonly id: string } | 'all' | null = null;
  private views: readonly StoreView[] | null = null;

  constructor(options: SyncedStoresOptions) {
    this.api = options.api;
    this.newId = options.newId ?? newId;
    this.log = options.log ?? ((message, detail) => console.warn(`${brand.name}: stores: ${message}`, detail ?? ''));
    this.signedOut = options.signedOut ?? false;
    this.ready = this.load(options.db);
    this.loop = new SyncLoop({
      targets: () => this.targets(),
      syncOne: (id) => this.syncStore(id),
      log: this.log,
      retry: options.retry,
      setTimer: options.setTimer,
      connectivity: options.connectivity,
    });
    // On start: send what is left from last time.
    void this.ready.then(() => {
      if (this.outbox.length > 0 || [...this.entries.values()].some((entry) => entry.needsCreate)) {
        void this.loop.sync();
      }
    });
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Every store, also one that is only being opened; null until IndexedDB was read. Same array until something changes. */
  getStores(): readonly StoreView[] | null {
    return this.views;
  }

  /** Says what is on screen, and reads that again. A store this device does not know yet is opened. */
  async show(shown: { readonly id: string } | 'all' | null): Promise<void> {
    this.shown = shown;
    await this.ready;
    if (shown !== null && shown !== 'all' && this.shown === shown && !this.entries.has(shown.id)) {
      this.entries.set(shown.id, {
        id: shown.id,
        version: null,
        name: '',
        sections: [],
        placements: [],
        needsCreate: false,
        refused: [],
        problem: null,
      });
      this.publish();
    }
    if (shown !== null) {
      await this.loop.sync();
    }
  }

  /** Reads what is on screen again: the page got the focus back, or the user asks. */
  refresh(): Promise<void> {
    return this.loop.sync();
  }

  /** Makes a store; works offline. `storeId` when its ID is given already. Resolves with its ID. */
  async create(name: string, storeId = this.newId()): Promise<string> {
    const db = await this.ready;
    const entry: Entry = {
      id: storeId,
      version: null,
      name: name.trim(),
      sections: [],
      placements: [],
      needsCreate: true,
      refused: [],
      problem: null,
    };
    await untilStored(() => db.putStore(toRecord(entry)), this.loop, this.log);
    this.entries.set(entry.id, entry);
    this.publish();
    void this.loop.sync();
    return entry.id;
  }

  /**
   * Applies a change here and queues it for the server. Nothing is queued when it changes nothing or cannot be done.
   * A change that depends on how the store is, such as one step further, is given as a function: the store may already
   * have changes that are still being stored and not on screen yet.
   */
  async change(storeId: string, change: StoreChange | ((now: StoreContent) => StoreChange)): Promise<StoreChangeResult> {
    const [result] = await this.changeAll(storeId, [change]);
    return result;
  }

  async addSection(storeId: string, name: string): Promise<StoreChangeResult> {
    const [result] = await this.addSections(storeId, [name]);
    return result;
  }

  /** Adds sections at the end, in one go; a name that cannot be used is left out. */
  addSections(storeId: string, names: readonly string[]): Promise<readonly StoreChangeResult[]> {
    return this.changeAll(
      storeId,
      names.map((name) => ({ type: 'addSection', sectionId: this.newId(), name })),
    );
  }

  /** The user has read about the changes the server did not accept. */
  async dismissRefused(storeId: string): Promise<void> {
    const db = await this.ready;
    const entry = this.entries.get(storeId);
    if (entry !== undefined) {
      const next: Entry = { ...entry, refused: [] };
      this.entries.set(storeId, next);
      this.publish();
      await db.putStore(toRecord(next));
    }
  }

  /** Drops the store from this device, unsent changes included. It stays on the server. */
  async forget(storeId: string): Promise<void> {
    const db = await this.ready;
    const opIds = [...this.outbox, ...this.storing].filter((r) => r.storeId === storeId).map((r) => r.opId);
    this.entries.delete(storeId);
    this.outbox = this.outbox.filter((r) => r.storeId !== storeId);
    this.storing = this.storing.filter((r) => r.storeId !== storeId);
    this.publish();
    await db.forget(storeId, opIds);
  }

  /** Nobody here may open it any more: like `forget`, but if it is on screen the server is asked, so that the user is told. */
  async drop(storeId: string): Promise<void> {
    await this.forget(storeId);
    const { shown } = this;
    if (shown !== null && shown !== 'all' && shown.id === storeId) {
      await this.show(shown);
    }
  }

  /** Changes the server does not have yet, new stores included. */
  unsent(): number {
    return this.outbox.length + this.storing.length + [...this.entries.values()].filter((entry) => entry.needsCreate).length;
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

  private async load(db: StoresDb | Promise<StoresDb>): Promise<StoresDb> {
    const local = await db;
    const { stores, outbox } = await local.load();
    for (const record of stores) {
      this.entries.set(record.id, { ...record, problem: null });
    }
    this.outbox = outbox;
    this.seq = outbox.reduce((max, record) => Math.max(max, record.seq), 0);
    this.publish();
    return local;
  }

  /** Like `change`, for several changes that are kept and sent together; as a function they all follow from how the store is now. */
  async changeAll(
    storeId: string,
    given: readonly (StoreChange | ((now: StoreContent) => StoreChange))[] | ((now: StoreContent) => readonly StoreChange[]),
  ): Promise<readonly StoreChangeResult[]> {
    const db = await this.ready;
    const entry = this.entries.get(storeId);
    if (entry === undefined) {
      return typeof given === 'function' ? [] : given.map(() => ({ status: 'rejected', reason: 'not_found' }));
    }
    const records: StoreOutboxRecord[] = [];
    let content = this.current(entry, [...this.outbox, ...this.storing]);
    const changes = typeof given === 'function' ? given(content) : given;
    const results = changes.map((next) => {
      const change = typeof next === 'function' ? next(content) : next;
      const { store, result } = applyStoreChange(content, change);
      content = store;
      if (result.status === 'applied') {
        const opId = this.newId();
        this.seq += 1;
        records.push({ opId, storeId, seq: this.seq, op: { opId, ...change } });
      }
      return result;
    });
    if (records.length > 0) {
      this.storing = [...this.storing, ...records];
      await untilStored(() => db.putOps(records), this.loop, this.log);
      if (!this.storing.includes(records[0])) {
        return results; // the store was forgotten meanwhile
      }
      this.storing = this.storing.filter((record) => !records.includes(record));
      this.outbox = [...this.outbox, ...records].sort((a, b) => a.seq - b.seq);
      this.publish();
      void this.loop.sync();
    }
    return results;
  }

  /** The server state with the unsent ops on top. */
  private current(entry: Entry, outbox: readonly StoreOutboxRecord[] = this.outbox): StoreContent {
    return outbox
      .filter((record) => record.storeId === entry.id)
      .reduce((content, record) => applyStoreChange(content, record.op).store, contentOf(entry));
  }

  private publish(): void {
    this.views = [...this.entries.values()].map((entry): StoreView => {
      const hasContent = entry.version !== null || entry.needsCreate;
      return {
        ...this.current(entry),
        id: entry.id,
        state: hasContent ? 'ready' : (entry.problem ?? 'loading'),
        gone: hasContent && (entry.problem === 'unknown' || entry.problem === 'membersOnly'),
        onlyHere: entry.needsCreate,
        unsent: this.outbox.filter((record) => record.storeId === entry.id).length,
        refused: entry.refused,
      };
    });
    for (const listener of this.listeners) {
      listener();
    }
  }

  /** What is on screen, stores with unsent changes, and stores the server does not have yet. */
  private async targets(): Promise<Iterable<string>> {
    await this.ready;
    const ids = new Set(this.outbox.map((record) => record.storeId));
    for (const entry of this.entries.values()) {
      if (entry.needsCreate || this.shown === 'all' || this.shown?.id === entry.id) {
        ids.add(entry.id);
      }
    }
    return ids;
  }

  private async syncStore(id: string): Promise<Outcome> {
    const db = await this.ready;

    // 1. A store made here goes to the server first; `409`: an earlier try got there after all. Either way what
    // this device has is version 0.
    const entry = this.entries.get(id);
    if (entry?.needsCreate === true) {
      const created = await this.api.createStore(id, entry.name);
      if (!created.ok && created.status !== 409) {
        return waitsForHousehold(created) ? ok : created;
      }
      if (!(await this.update(db, id, { needsCreate: false, version: 0 }))) {
        return ok;
      }
    }

    // 2. Send the outbox in order. An op is confirmed once the server answered for it.
    const sent = await sendOutbox<StoreOp, StoreOpResultDto>({
      pending: () => this.outbox.filter((record) => record.storeId === id),
      post: (ops) => this.api.postOps(id, ops),
      log: this.log,
    });
    const isMembersOnly = (failure: Outcome): boolean => !failure.ok && failure.status === 401 && this.signedOut;
    if (sent.failure !== null && isMembersOnly(sent.failure)) {
      await this.update(db, id, { problem: 'membersOnly' });
      return ok;
    }
    if (sent.failure !== null && sent.failure.status !== 404) {
      return this.failed(db, id, sent.failure);
    }
    const reasons = new Map<string, string | undefined>(sent.malformed.map((opId) => [opId, undefined]));
    for (const { opId, reason } of sent.results) {
      // Not by `rejected`: the answer to an op sent twice is `duplicate`, with the reason of the first time.
      if (reason !== undefined) {
        reasons.set(opId, reason);
      }
    }

    // 3. Read the store, then drop the confirmed ops in the same transaction.
    const read = await this.api.getStore(id, this.entries.get(id)?.version ?? null);
    if (!read.ok && isMembersOnly(read)) {
      await this.update(db, id, { problem: 'membersOnly' });
      return ok;
    }
    if (!read.ok && read.status !== 404) {
      return this.failed(db, id, read);
    }
    const before = this.entries.get(id);
    const sections = before === undefined ? [] : this.current(before).sections;
    const answered = this.outbox.filter((record) => sent.confirmed.has(record.opId));
    const refused = answered
      .filter(({ opId }) => reasons.has(opId))
      .filter(({ op, seq }) => !answered.some((later) => later.seq > seq && !reasons.has(later.opId) && replaces(later.op, op)))
      .map(({ op }) => refusedChange(op, reasons.get(op.opId), sections))
      .filter((change) => change !== null);
    await this.update(
      db,
      id,
      {
        ...(read.ok && read.value !== null && { map: undefined, ...contentOf(read.value), version: read.value.version }),
        // The server not knowing the store is an answer, not a failure: there is nothing to retry.
        problem: read.ok ? null : 'unknown',
      },
      sent.confirmed,
      refused,
    );
    return ok;
  }

  private async failed(db: StoresDb, id: string, failure: Outcome): Promise<Outcome> {
    await this.update(db, id, { problem: 'unreachable' });
    return failure;
  }

  /** Changes what is known about a store and keeps it. False when it has been forgotten meanwhile. */
  private async update(
    db: StoresDb,
    id: string,
    part: Partial<Entry>,
    confirmed: ReadonlySet<string> = new Set(),
    refused: readonly RefusedChange[] = [],
  ): Promise<boolean> {
    const entry = this.entries.get(id);
    if (entry === undefined) {
      return false;
    }
    const keys = Object.keys(part) as (keyof Entry)[];
    if (confirmed.size === 0 && keys.every((key) => part[key] === entry[key])) {
      return true; // nothing new: most reads
    }
    const next: Entry = { ...entry, ...part, refused: mergeRefused([...entry.refused, ...refused]) };
    this.entries.set(id, next);
    this.outbox = this.outbox.filter((record) => !confirmed.has(record.opId));
    this.publish();
    // A store that was only looked for is not kept: a wrong link would stay on the device.
    if (next.version !== null || next.needsCreate) {
      await db.commit(toRecord(next), [...confirmed]);
    }
    return true;
  }
}
