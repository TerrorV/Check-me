import { newId } from './newId';
import { isRefusedByGateway, waitsForHousehold, type ApiFailure, type CheckmeApi, type OpResultDto } from '../api/client';
import { brand } from '../brand';
import { amountFields, applyOp, nameKey, type ListState } from './applyOp';
import type { ListRecord, LocalDb, OutboxRecord } from './localDb';
import { earlierId, earlierKey, MemoryPicturesDb, type PictureRecord, type PicturesDb } from './picturesDb';
import { applyChanges, fromList, unknownServerState, type ServerState } from './serverState';
import { ok, sendOutbox, SyncLoop, untilStored, type Log, type Outcome, type RetryOptions, type Sent, type SetTimer } from './sync';
import type {
  Amount,
  ClosedReason,
  Item,
  ItemState,
  ListStore,
  ListView,
  LoadedPicture,
  Op,
  OpResult,
  RefusedPicture,
} from './types';

/** The pictures of removed items a list keeps here, the newest ones. */
const maxEarlierPictures = 20;

export interface SyncedListStoreOptions {
  readonly api: CheckmeApi;
  readonly db: LocalDb | Promise<LocalDb>;
  /** Defaults to memory only. */
  readonly pictures?: PicturesDb | Promise<PicturesDb>;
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
    a.picture === b.picture &&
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
    a.refusedPictures === b.refusedPictures &&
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
 * The real store (PLAN.md D4). Every action is an op: written to the IndexedDB outbox, then shown,
 * then sent in order. In that order, because what is on screen has to be there after a reload. The
 * screen shows the server state plus the ops still in the outbox, so a change from the server never
 * loses a queued op. An op leaves the outbox only once the server state that includes it has been
 * fetched; resending is harmless because the server applies an `opId` once (api-v2.md rule 2).
 *
 * A sync pass, per list: create it on the server if this browser made it, send the outbox, then
 * fetch changes since the stored version (`410` or never fetched: the whole list), then the pictures. Failures retry
 * with exponential backoff, and at once when the browser comes back online.
 *
 * Pictures come last, one at a time: each is uploaded right before the op that gives it to its item. So an upload that
 * fails holds back neither other changes nor what the server has to say. Nothing else about an item depends on its
 * picture, so the order does not matter.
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
  private readonly pictures: Promise<PicturesDb>;
  private readonly ready: Promise<LocalDb>;
  private outbox: OutboxRecord[] = [];
  /** Ops on their way to the IndexedDB outbox: not shown or sent yet, but later ops build on them. */
  private storing: readonly OutboxRecord[] = [];
  private seq = 0;
  private currentId: string | null = null;
  private view: ListView | null = null;
  /** Highest version the server reported per list (live updates, CM-033); only the open list's counts. */
  private readonly reported = new Map<string, number>();
  /** Items, per list, with a change that the server did not take and never will. */
  private readonly refused = new Map<string, Set<string>>();
  /** Pictures, per list, that were not saved and of which the user does not know yet. */
  private readonly refusedPictures = new Map<string, readonly RefusedPicture[]>();
  /** Ops with a picture for which the list had no room. */
  private readonly noRoomFor = new Set<string>();
  private readonly loading = new Map<string, Promise<LoadedPicture>>();

  constructor(options: SyncedListStoreOptions) {
    this.api = options.api;
    this.newId = options.newId ?? newId;
    this.now = options.now ?? (() => new Date().toISOString());
    this.log = options.log ?? ((message, detail) => console.warn(`${brand.name}: ${message}`, detail ?? ''));
    this.signedOut = options.signedOut ?? false;
    this.pictures = Promise.resolve(options.pictures ?? new MemoryPicturesDb());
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
    void this.dropLostPictures();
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
    await this.ready;
    const isHere = this.lists.get(listId)?.needsCreate === true;
    const fetched = isHere ? null : await this.fetchServerState(listId);
    if (fetched?.ok === true && fetched.closed !== undefined) {
      return [];
    }
    // A sync pass may have been faster: then what is held is the newer one, and the outbox belongs to it.
    const held = this.lists.get(listId);
    const state = fetched?.ok === true && (fetched.state.version ?? -1) >= (held?.version ?? -1) ? fetched.state : held;
    return state === undefined ? [] : withOutbox({ ...state, id: listId }, this.outbox).items;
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
    await untilStored(() => db.putList(toRecord(entry)), this.loop, this.log);
    this.lists.set(entry.id, entry);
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

  async setPicture(itemId: string, picture: Blob | null, listId = this.currentId): Promise<OpResult> {
    if (listId === null) {
      throw new Error('No list is open');
    }
    this.forgetRefusal(listId, itemId);
    if (picture === null) {
      const removed = await this.apply({ opId: this.newId(), type: 'setPicture', itemId }, listId);
      await this.dropEarlier(listId, itemId);
      return removed;
    }
    // The picture first: an op without its picture could not be sent.
    const pictures = await this.pictures;
    const id = this.newId();
    await pictures.put({ id, listId, type: picture.type, bytes: await picture.arrayBuffer() });
    const result = await this.apply({ opId: this.newId(), type: 'setPicture', itemId, picture: id }, listId);
    if (result.status === 'applied') {
      await this.dropEarlier(listId, itemId);
    } else {
      await pictures.drop([id]);
    }
    return result;
  }

  /** From this device, or from the server, which is asked once: an ID always names the same picture (api-v2.md). */
  loadPicture(pictureId: string): Promise<LoadedPicture> {
    const running = this.loading.get(pictureId);
    if (running !== undefined) {
      return running;
    }
    const load = this.findPicture(pictureId).finally(() => this.loading.delete(pictureId));
    this.loading.set(pictureId, load);
    return load;
  }

  async findEarlierPicture(name: string): Promise<Blob | null> {
    const listId = this.currentId;
    if (listId === null) {
      return null;
    }
    try {
      const pictures = await this.pictures;
      const id = (await this.earlierIds(listId)).filter((x) => earlierKey(x) === nameKey(name)).at(-1);
      const held = id === undefined ? undefined : await pictures.get(id);
      return held === undefined ? null : new Blob([held.bytes], { type: held.type });
    } catch (error) {
      this.log('an earlier picture could not be read', error);
      return null;
    }
  }

  dismissRefusedPictures(): void {
    if (this.currentId !== null && this.refusedPictures.delete(this.currentId)) {
      this.refreshView();
    }
  }

  remove(itemId: string): Promise<OpResult> {
    return this.apply({ opId: this.newId(), type: 'remove', itemId });
  }

  status(): SyncStatus {
    return { pendingOps: this.outbox.length + this.storing.length, failures: this.loop.failures, retryInMs: this.loop.retryInMs };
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
      ![...this.outbox, ...this.storing].some((record) => record.listId === listId)
    );
  }

  /** Items the server did not add, or has without their picture or a change it called malformed; as far as sent since this page was opened. */
  refusedItems(listId: string): ReadonlySet<string> {
    return this.refused.get(listId) ?? new Set();
  }

  /**
   * Takes over ops that were made elsewhere on this device and not sent, all or none. An op the server has already does
   * no harm (rule 2). The pictures those ops name come first; one that is taken over in vain does no harm either.
   * The first op makes the list at the server; one that never had any is made without.
   */
  async adopt(listId: string, records: readonly OutboxRecord[], pictures: AsyncIterable<PictureRecord> | Iterable<PictureRecord>): Promise<void> {
    const db = await this.ready;
    // Known first, so that its pictures are not taken for lost ones.
    const entry = this.lists.get(listId);
    if (entry === undefined || (entry.version === null && records.length === 0)) {
      this.lists.set(listId, { id: listId, ...unknownServerState, needsCreate: records.length === 0 });
    }
    for await (const picture of pictures) {
      await (await this.pictures).put(picture);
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
    const opIds = [...this.outbox, ...this.storing].filter((record) => record.listId === listId).map((record) => record.opId);
    this.outbox = this.outbox.filter((record) => record.listId !== listId);
    this.storing = this.storing.filter((record) => record.listId !== listId);
    if (listId === this.currentId) {
      this.lists.set(listId, { id: listId, ...unknownServerState, needsCreate: false, closed: 'refused' });
      this.refreshView();
    } else {
      this.lists.delete(listId);
    }
    this.refusedPictures.delete(listId);
    await (await this.pictures).dropList(listId); // first: a list that is still known when the page closes is forgotten again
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
    (await this.pictures).close();
  }

  /** Stops at once: a call in progress is not waited for, and its answer is not kept. */
  async abandon(): Promise<void> {
    void this.loop.close();
    (await this.ready).close();
    (await this.pictures).close();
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

  private async apply(op: Op, forList?: string): Promise<OpResult> {
    const db = await this.ready;
    const listId = forList ?? this.currentId;
    const entry = listId === null ? undefined : this.lists.get(listId);
    if (listId === null || entry === undefined) {
      throw new Error('No list is open');
    }
    const state = withOutbox(entry, [...this.outbox, ...this.storing]);
    const at = this.now();
    const { list, result } = applyOp(state, op, at);
    if (list === state) {
      // Rejected, noop, duplicate or a merge that changes nothing: the server would do nothing either.
      return result;
    }
    this.seq += 1;
    const record: OutboxRecord = { opId: op.opId, listId, seq: this.seq, at, op };
    this.storing = [...this.storing, record];
    await untilStored(() => db.putOps([record]), this.loop, this.log);
    if (!this.storing.includes(record)) {
      return result; // the list was forgotten meanwhile
    }
    this.storing = this.storing.filter((other) => other !== record);
    this.outbox = [...this.outbox, record].sort((a, b) => a.seq - b.seq);
    this.refreshView();
    void this.sync();
    if (op.type === 'setPicture' || op.type === 'remove') {
      const before = state.items.filter((item) => item.id === op.itemId);
      if (op.type === 'remove') {
        await this.keepEarlier(listId, before);
      }
      await this.dropUnused(listId, before.map((item) => item.picture));
    }
    return result;
  }

  /** The item gets another picture, or none: that the server did not take an earlier one is no news any more. */
  private forgetRefusal(listId: string, itemId: string): void {
    const refused = this.refusedPictures.get(listId);
    if (refused?.some((x) => x.itemId === itemId) !== true) {
      return;
    }
    const others = refused.filter((x) => x.itemId !== itemId);
    if (others.length === 0) {
      this.refusedPictures.delete(listId);
    } else {
      this.refusedPictures.set(listId, others);
    }
    this.refreshView();
  }

  /** Drops the pictures of lists this device does not have: a page that was closed at the wrong moment left them. */
  private async dropLostPictures(): Promise<void> {
    try {
      const [db, pictures] = [await this.ready, await this.pictures];
      const isLost = (listId: string): boolean => !this.lists.has(listId);
      const lost = [...(await pictures.listIds())].filter(isLost);
      if (lost.length === 0) {
        return;
      }
      // Read anew: another tab may have made the list since.
      const { lists, outbox } = await db.load();
      const known = new Set([...lists.map((x) => x.id), ...outbox.map((x) => x.listId)]);
      for (const listId of lost.filter((id) => isLost(id) && !known.has(id))) {
        await pictures.dropList(listId);
      }
    } catch (error) {
      if (!this.loop.closed) {
        this.log('pictures could not be removed', error);
      }
    }
  }

  /** The IDs of the pictures of removed items, the newest last. */
  private async earlierIds(listId: string): Promise<readonly string[]> {
    return (await (await this.pictures).idsOf(listId)).filter((id) => earlierKey(id) !== null).sort();
  }

  /**
   * Keeps the pictures of items that were removed, as far as they are on this device: the server has them no more. One for a
   * name, and only so many. It is of use where photos are recognised, and a list that no server has is left as it was.
   */
  private async keepEarlier(listId: string, removed: readonly Item[]): Promise<void> {
    if (!__FEATURE_RECOGNITION__ || this.isOnlyHere(listId)) {
      return;
    }
    try {
      const pictures = await this.pictures;
      for (const { name, picture } of removed) {
        const held = picture === undefined ? undefined : await pictures.get(picture);
        if (held === undefined) {
          continue;
        }
        const key = nameKey(name);
        // The removal and the sync pass it starts can both be here, in the same millisecond: then it is one and the same record.
        const id = earlierId(listId, key, this.now());
        const ids = (await this.earlierIds(listId)).filter((x) => x !== id);
        const others = ids.filter((x) => earlierKey(x) !== key);
        const outdated = ids.filter((x) => earlierKey(x) === key);
        await pictures.put({ ...held, id });
        await pictures.drop([...outdated, ...others.slice(0, Math.max(0, others.length + 1 - maxEarlierPictures))]);
      }
    } catch (error) {
      this.log('an earlier picture could not be kept', error);
    }
  }

  /** The item has got a picture, or its picture was removed on purpose: what an earlier one of its name had is of no use. */
  private async dropEarlier(listId: string, itemId: string): Promise<void> {
    const entry = this.lists.get(listId);
    const item = entry === undefined ? undefined : withOutbox(entry, this.outbox).items.find((x) => x.id === itemId);
    if (item === undefined) {
      return;
    }
    try {
      const outdated = (await this.earlierIds(listId)).filter((id) => earlierKey(id) === nameKey(item.name));
      if (outdated.length > 0) {
        await (await this.pictures).drop(outdated);
      }
    } catch (error) {
      this.log('an earlier picture could not be removed', error);
    }
  }

  /** Drops those of the pictures from this device that no item of the list has any more. */
  private async dropUnused(listId: string, pictureIds: readonly (string | undefined)[]): Promise<void> {
    const candidates = pictureIds.filter((id) => id !== undefined);
    const entry = this.lists.get(listId);
    if (candidates.length === 0 || entry === undefined) {
      return;
    }
    const used = new Set(withOutbox(entry, this.outbox).items.map((item) => item.picture));
    const unused = candidates.filter((id) => !used.has(id));
    if (unused.length === 0) {
      return;
    }
    try {
      await (await this.pictures).drop(unused);
    } catch (error) {
      this.log('pictures could not be removed', error); // they go with the list
    }
  }

  private async findPicture(pictureId: string): Promise<LoadedPicture> {
    const listId = this.currentId;
    const pictures = await this.pictures;
    try {
      const held = await pictures.get(pictureId);
      if (held !== undefined) {
        return { state: 'ready', picture: new Blob([held.bytes], { type: held.type }) };
      }
    } catch (error) {
      this.log('a picture could not be read', error);
    }
    if (listId === null || this.isOnlyHere(listId)) {
      return { state: 'missing' };
    }
    const answer = await this.api.getPicture(listId, pictureId);
    if (!answer.ok) {
      return { state: answer.status === 404 ? 'missing' : 'unavailable' };
    }
    const { type, bytes } = answer.value;
    if (this.lists.get(listId)?.items.some((item) => item.picture === pictureId)) {
      await pictures
        .put({ id: pictureId, listId, type, bytes })
        .catch((error: unknown) => this.log('a picture could not be kept for offline', error));
    }
    return { state: 'ready', picture: new Blob([bytes], { type }) };
  }

  /** Recomputes the open list: server state plus queued ops. Publishes only when it differs. */
  private refreshView(force = false): ListView {
    const entry = this.currentId === null ? undefined : this.lists.get(this.currentId);
    if (entry === undefined) {
      throw new Error('No list is open');
    }
    const state = withOutbox(entry, this.outbox);
    const view: ListView = {
      id: entry.id,
      version: entry.version ?? 0,
      items: state.items,
      ...(entry.needsCreate && { onlyHere: true }),
      ...(entry.closed !== undefined && { closed: entry.closed }),
      ...(entry.missing === true && { missing: true }),
      ...(this.refusedPictures.has(entry.id) && { refusedPictures: this.refusedPictures.get(entry.id) }),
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
    const isPicture = ({ op }: OutboxRecord): boolean => op.type === 'setPicture';
    const pending = (): readonly OutboxRecord[] => this.outbox.filter((r) => r.listId === id);
    const changes = await sendOutbox({
      pending: () => pending().filter((r) => !isPicture(r)),
      post: (ops: readonly Op[]) => this.api.postOps(id, ops),
      onUnknown: () => this.ensureCreated(db, id),
      log: this.log,
    });
    this.noteResults(id, changes);
    if (changes.failure !== null && changes.failure.status === 0) {
      return changes.failure; // offline: nothing to fetch either
    }

    // 3. Catch up with the server, then drop the confirmed ops in the same transaction.
    const caughtUp = await this.catchUp(db, id, changes);
    if (!caughtUp.ok || caughtUp.closed || !pending().some(isPicture)) {
      return caughtUp.ok ? ok : caughtUp;
    }

    // 4. The pictures. Changes made meanwhile go first: they have asked for the next pass, which also goes on with the rest.
    const pictures = await this.sendPictures(db, id, () => (pending().every(isPicture) ? pending() : []));
    this.noteResults(id, pictures);
    if (pictures.confirmed.size === 0) {
      return pictures.failure === null || waitsForHousehold(pictures.failure) ? ok : pictures.failure;
    }
    const withPictures = await this.catchUp(db, id, pictures);
    return withPictures.ok ? ok : withPictures;
  }

  /** Takes over what the server has now, and drops the ops it answered for. Then the failure of sending, if any, counts. */
  private async catchUp(
    db: LocalDb,
    id: string,
    { confirmed, failure }: Pick<Sent<unknown>, 'confirmed' | 'failure'>,
  ): Promise<{ readonly ok: true; readonly closed: boolean } | ApiFailure> {
    const fetched = await this.fetchServerState(id);
    if (!fetched.ok) {
      return fetched;
    }
    if (fetched.closed === 'refused') {
      await this.forget(id);
      return { ok: true, closed: true };
    }
    const current = this.lists.get(id);
    if (current === undefined) {
      return { ok: true, closed: true }; // forgotten meanwhile
    }
    const next: Entry = { ...current, ...fetched.state, closed: fetched.closed, missing: fetched.missing };
    this.lists.set(id, next);
    const sent = this.outbox.filter((r) => confirmed.has(r.opId)).map(({ op }) => (op.type === 'setPicture' ? op.picture : undefined));
    this.outbox = this.outbox.filter((r) => !confirmed.has(r.opId));
    await db.commit(toRecord(next), [...confirmed]);
    if (id === this.currentId) {
      this.refreshView();
    }
    const live = new Set(next.items.map((item) => item.id));
    await this.keepEarlier(id, current.items.filter((item) => !live.has(item.id)));
    // Only pictures this list was seen to have: another tab may just be giving it one.
    await this.dropUnused(id, [...current.items.map((item) => item.picture), ...sent]);
    const isClosed = fetched.closed !== undefined;
    return failure === null || isClosed || waitsForHousehold(failure) ? { ok: true, closed: isClosed || failure !== null } : failure;
  }

  /** Sends the ops that give an item a picture or remove it, each with its picture. */
  private sendPictures(db: LocalDb, id: string, pending: () => readonly OutboxRecord[]): Promise<Sent<OpResultDto>> {
    let isCreated = false;
    return sendOutbox({
      pending,
      post: async (ops: readonly Op[]) => (await this.upload(id, ops[0], isCreated)) ?? this.api.postOps(id, ops),
      onUnknown: async () => {
        const created = await this.ensureCreated(db, id);
        isCreated = created.ok;
        return created;
      },
      batchSize: 1,
      log: this.log,
    });
  }

  /**
   * Uploads the picture of an op, if it has one that is still wanted. Always again, also when an earlier pass has done it:
   * the server keeps a picture without an item for a day only. Null: the op can be sent. After a refusal for good too; the
   * server then rejects the op, and the item keeps the picture it had.
   * @param isCreated The server is known to have the list, so that `404` means it knows no pictures.
   */
  private async upload(listId: string, op: Op, isCreated: boolean): Promise<ApiFailure | null> {
    if (op.type !== 'setPicture' || op.picture === undefined || this.isOvertaken(listId, op)) {
      return null;
    }
    const picture = await (await this.pictures).get(op.picture);
    if (picture === undefined) {
      return null;
    }
    const uploaded = await this.api.putPicture(listId, op.picture, picture);
    if (uploaded.ok) {
      return null;
    }
    const isForGood = [400, 409, 413, 415].includes(uploaded.status) || (uploaded.status === 404 && isCreated && !isRefusedByGateway(uploaded));
    if (!isForGood) {
      return uploaded;
    }
    this.log(`server refused picture ${op.picture} (${uploaded.status})`, uploaded.reason);
    if (uploaded.reason === 'pictures_full') {
      this.noRoomFor.add(op.opId);
    }
    return null;
  }

  /** A later op in the outbox gives the item another picture, or none, or removes the item. */
  private isOvertaken(listId: string, { opId, itemId }: Op): boolean {
    const records = this.outbox.filter((r) => r.listId === listId && r.op.itemId === itemId);
    const own = records.findIndex((r) => r.opId === opId);
    return records.slice(own + 1).some(({ op }) => op.type === 'setPicture' || op.type === 'remove');
  }

  /**
   * An `add` with a reason was not carried out, now or, for a duplicate, the first time (rule 2). Nor was a picture the
   * server says it does not have: it refused that one.
   */
  private noteResults(id: string, { results, malformed }: Sent<OpResultDto>): void {
    for (const result of results) {
      if (result.status === 'rejected') {
        this.log(`server rejected op ${result.opId}`, result.reason);
      }
    }
    const opIds = new Set([...malformed, ...results.filter((x) => x.reason !== undefined).map((x) => x.opId)]);
    if (opIds.size === 0) {
      return;
    }
    const isLost = ({ opId, op }: OutboxRecord): boolean => opIds.has(opId) && (op.type === 'add' || malformed.includes(opId));
    const noPicture = new Set(results.filter((x) => x.reason === 'picture_not_found').map((x) => x.opId));
    const pictures = this.outbox
      .filter(({ opId, op }) => (noPicture.has(opId) || malformed.includes(opId)) && op.type === 'setPicture' && !this.isOvertaken(id, op))
      .map(({ opId, op }): RefusedPicture => ({ itemId: op.itemId, reason: this.noRoomFor.has(opId) ? 'full' : 'other' }));
    if (pictures.length > 0) {
      const others = (this.refusedPictures.get(id) ?? []).filter((x) => !pictures.some(({ itemId }) => itemId === x.itemId));
      this.refusedPictures.set(id, [...others, ...pictures]);
    }
    const items = [...this.outbox.filter(isLost).map(({ op }) => op.itemId), ...pictures.map((x) => x.itemId)];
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
