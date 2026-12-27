// In-memory Checkme v2 API (docs/api-v2.md and stores-v2.md in Checkme.API) behind a fetch function, for store tests.
// Op rules come from applyOp, the same copy the client uses; the server adds opId dedupe, the
// change log with `410`, switches to go offline, fail calls or lose responses, and a fake event
// stream (`connectStream`) that sends `version` on connect and after every change.
import type { ChangeDto, ListDto, OpDto, OpResultDto } from '../api/client';
import type { EventStream } from '../store/LiveUpdates';
import { applyOp, emptyListState, type ListState } from '../store/applyOp';
import type { Item, Op } from '../store/types';
import type { StoreOpResultDto } from '../stores/api';
import { applyStoreChange } from '../stores/applyStoreChange';
import type { Placement, StoreChange, StoreContent, StoreOp } from '../stores/types';

interface ServerList {
  state: ListState;
  changes: ChangeDto[];
  /** Changes up to this version were trimmed from the log. */
  trimmedThrough: number;
  results: Map<string, OpResultDto>;
  readonly pictures: Map<string, Uint8Array>;
}

interface ServerStore {
  version: number;
  content: StoreContent;
  readonly results: Map<string, StoreOpResultDto>;
}

interface Fault {
  readonly method: string;
  readonly path: RegExp;
  readonly status: number;
  readonly retryAfter?: string;
  readonly code?: string;
  remaining: number;
}

export interface RecordedCall {
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
  /** The `If-None-Match` header, when there was one. */
  readonly ifNoneMatch?: string;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  const contentType = status >= 400 ? 'application/problem+json' : 'application/json';
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': contentType, ...headers } });
}

function problem(status: number, title: string, headers?: Record<string, string>): Response {
  return json(status, { status, title }, headers);
}

/** Stands in for EventSource. Events are delivered in a later microtask, like a network would. */
export class FakeEventStream implements EventStream {
  /** 0 connecting, 1 open, 2 closed (EventSource.readyState). */
  readyState = 0;
  private readonly listeners = new Map<string, Set<(event: Event) => void>>();

  constructor(
    readonly url: string,
    private readonly onClose: (stream: FakeEventStream) => void,
  ) {}

  addEventListener(type: string, listener: (event: Event) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  close(): void {
    this.readyState = 2;
    this.onClose(this);
  }

  /** Sends one event as the server would; a closed stream gets nothing. */
  emit(type: string, data?: string): void {
    if (this.readyState === 2) {
      return;
    }
    const event = data === undefined ? new Event(type) : new MessageEvent(type, { data });
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

/** Kind of the one change an op records (api-v2.md rules 1 and 4). */
function changeKind(op: Op, before: Item | undefined, after: Item): ChangeDto['kind'] {
  switch (op.type) {
    case 'add':
      if (before === undefined) {
        return 'added';
      }
      return before.state !== after.state ? 'stateChanged' : 'quantityChanged';
    case 'rename':
      return 'renamed';
    case 'setState':
      return 'stateChanged';
    case 'setQuantity':
    case 'setBarcode': // no kind of its own (api-v2.md)
    case 'setPicture':
      return 'quantityChanged';
    case 'remove':
      return 'removed';
  }
}

export function sectionId(n: number): string {
  return `5ec70000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

export class FakeCheckmeServer {
  readonly baseUrl = 'http://checkme.test';
  /** False: every call fails like a dropped connection. */
  online = true;
  readonly requests: RecordedCall[] = [];
  private readonly lists = new Map<string, ServerList>();
  private readonly stores = new Map<string, ServerStore>();
  private readonly faults: Fault[] = [];
  private readonly lost: { method: string; path: RegExp; remaining: number }[] = [];
  private clock = Date.parse('2026-12-13T12:00:00.000Z');
  /** False: new event streams fail at once (like a `404`, a `429` or a proxy that refuses them). */
  streamsUp = true;
  /** Bytes the pictures of a list may take together. */
  maxPictureBytes = 50 * 1024 * 1024;
  /** Every stream URL a client asked for, in order. */
  readonly streamUrls: string[] = [];
  private readonly streams = new Set<FakeEventStream>();

  /** Stands in for `new EventSource(url)`. */
  readonly connectStream = (url: string): FakeEventStream => {
    this.streamUrls.push(url);
    const stream = new FakeEventStream(url, (s) => this.streams.delete(s));
    queueMicrotask(() => {
      const listId = /\/api\/v2\/lists\/([^/]+)\/events$/.exec(new URL(url).pathname)?.[1];
      const list = listId === undefined ? undefined : this.lists.get(decodeURIComponent(listId));
      if (stream.readyState === 2) {
        return;
      }
      if (!this.online || !this.streamsUp || list === undefined) {
        stream.emit('error'); // as EventSource does after a non-200 answer: error, then closed
        stream.readyState = 2;
        return;
      }
      stream.readyState = 1;
      this.streams.add(stream);
      stream.emit('open');
      stream.emit('version', JSON.stringify({ version: list.state.version }));
    });
    return stream;
  };

  /** Open streams (all lists). */
  openStreams(): readonly FakeEventStream[] {
    return [...this.streams];
  }

  /** The connection breaks: every open stream gets `error` (EventSource would then be reconnecting). */
  dropStreams(): void {
    for (const stream of this.streams) {
      this.streams.delete(stream);
      stream.readyState = 0;
      stream.emit('error');
    }
  }

  /** A list that exists on the server, e.g. made by another browser. */
  seed(listId: string, names: readonly string[] = []): void {
    this.lists.set(listId, { state: emptyListState(listId), changes: [], trimmedThrough: 0, results: new Map(), pictures: new Map() });
    this.apply(
      listId,
      names.map((name) => ({ opId: crypto.randomUUID(), type: 'add', itemId: crypto.randomUUID(), name })),
    );
  }

  /** Another client changes the list. */
  apply(listId: string, ops: readonly Op[]): OpResultDto[] {
    const list = this.lists.get(listId);
    if (list === undefined) {
      throw new Error(`No list ${listId}`);
    }
    const before = list.state.version;
    const results = ops.map((op) => this.applyOne(list, op));
    if (list.state.version !== before) {
      this.notify(listId);
    }
    return results;
  }

  items(listId: string): readonly Item[] {
    return this.lists.get(listId)?.state.items ?? [];
  }

  /** The picture of the item with this name, as its bytes. */
  pictureOf(listId: string, name: string): Uint8Array | undefined {
    const id = this.items(listId).find((item) => item.name === name)?.picture;
    return id === undefined ? undefined : this.lists.get(listId)?.pictures.get(id);
  }

  /** The IDs of all pictures it keeps of a list. */
  pictureIds(listId: string): readonly string[] {
    return [...(this.lists.get(listId)?.pictures.keys() ?? [])];
  }

  /** Another client gives an item a picture. */
  givePicture(listId: string, name: string, bytes: Uint8Array): string {
    const picture = crypto.randomUUID();
    this.lists.get(listId)?.pictures.set(picture, bytes);
    const itemId = this.items(listId).find((item) => item.name === name)?.id as string;
    this.apply(listId, [{ opId: crypto.randomUUID(), type: 'setPicture', itemId, picture }]);
    return picture;
  }

  has(listId: string): boolean {
    return this.lists.has(listId);
  }

  version(listId: string): number {
    return this.lists.get(listId)?.state.version ?? -1;
  }

  /** A store (shop) on the server, e.g. made by another device; its sections get the IDs `sectionId(1)`, `sectionId(2)`, … */
  seedStore(storeId: string, name: string, sections: readonly string[] = [], placements: readonly Placement[] = []): void {
    const content: StoreContent = { name, sections: sections.map((x, i) => ({ id: sectionId(i + 1), name: x })), placements };
    this.stores.set(storeId, { version: sections.length + placements.length, content, results: new Map() });
  }

  /** Another device changes a store. */
  changeStore(storeId: string, change: StoreChange): StoreOpResultDto {
    return this.applyToStore(this.stores.get(storeId) as ServerStore, { opId: crypto.randomUUID(), ...change });
  }

  deleteStore(storeId: string): void {
    this.stores.delete(storeId);
  }

  storeContent(storeId: string): StoreContent | undefined {
    return this.stores.get(storeId)?.content;
  }

  /** Drops the whole change log, so older `since` values get `410`. */
  trimLog(listId: string): void {
    const list = this.lists.get(listId);
    if (list !== undefined) {
      list.changes = [];
      list.trimmedThrough = list.state.version;
    }
  }

  /** The next `times` matching calls answer `status`; with a `code` like the gateway with accounts. */
  fail(method: string, path: RegExp, status: number, options: { times?: number; retryAfter?: string; code?: string } = {}): void {
    this.faults.push({ method, path, status, retryAfter: options.retryAfter, code: options.code, remaining: options.times ?? 1 });
  }

  clearFaults(): void {
    this.faults.length = 0;
  }

  /** The next matching call is carried out, but its response never reaches the client. */
  loseResponse(method: string, path: RegExp, times = 1): void {
    this.lost.push({ method, path, remaining: times });
  }

  readonly fetch = async (input: Request): Promise<Response> => {
    const url = new URL(input.url);
    const isPicture = url.pathname.includes('/pictures/');
    const bytes = new Uint8Array(await input.arrayBuffer());
    const body: unknown = isPicture || bytes.length === 0 ? undefined : JSON.parse(new TextDecoder().decode(bytes));
    const ifNoneMatch = input.headers.get('If-None-Match');
    const call: RecordedCall = {
      method: input.method,
      path: `${url.pathname}${url.search}`,
      body,
      ...(ifNoneMatch !== null && { ifNoneMatch }),
    };
    if (!this.online) {
      throw new TypeError('Failed to fetch');
    }
    this.requests.push(call);
    const fault = this.faults.find((f) => f.remaining > 0 && f.method === call.method && f.path.test(call.path));
    if (fault !== undefined) {
      fault.remaining -= 1;
      const headers: Record<string, string> = fault.retryAfter === undefined ? {} : { 'Retry-After': fault.retryAfter };
      return json(fault.status, { status: fault.status, title: 'injected', ...(fault.code !== undefined && { code: fault.code }) }, headers);
    }
    const response = url.pathname.startsWith('/api/v2/stores') ? this.handleStore(call) : isPicture ? this.handlePicture(call, bytes) : this.handle(call.method, url, body);
    const lost = this.lost.find((l) => l.remaining > 0 && l.method === call.method && l.path.test(call.path));
    if (lost !== undefined) {
      lost.remaining -= 1;
      throw new TypeError('Failed to fetch');
    }
    return response;
  };

  private handle(method: string, url: URL, body: unknown): Response {
    const parts = url.pathname.split('/').filter(Boolean); // api, v2, lists, {id}, ...
    if (parts[0] !== 'api' || parts[1] !== 'v2' || parts[2] !== 'lists') {
      return problem(404, 'Not Found');
    }
    if (parts.length === 3 && method === 'POST') {
      const id = (body as { id?: string } | undefined)?.id ?? crypto.randomUUID();
      if (this.lists.has(id)) {
        return problem(409, 'Conflict');
      }
      this.seed(id);
      return json(201, this.listDto(id), { Location: `/api/v2/lists/${id}` });
    }
    const list = this.lists.get(parts[3]);
    if (list === undefined) {
      return problem(404, 'Not Found');
    }
    if (parts.length === 4 && method === 'GET') {
      return json(200, this.listDto(parts[3]));
    }
    if (parts[4] === 'ops' && method === 'POST') {
      const ops = (body as { ops?: OpDto[] } | undefined)?.ops;
      if (!Array.isArray(ops) || ops.length < 1 || ops.length > 100) {
        return problem(400, 'Bad Request');
      }
      const before = list.state.version;
      const results = ops.map((op) => this.applyOne(list, op as Op));
      if (list.state.version !== before) {
        this.notify(parts[3]);
      }
      return json(200, { version: list.state.version, results });
    }
    if (parts[4] === 'changes' && method === 'GET') {
      const since = Number(url.searchParams.get('since'));
      if (!url.searchParams.has('since') || !Number.isInteger(since) || since < 0) {
        return problem(400, 'Bad Request');
      }
      if (since < list.trimmedThrough) {
        return problem(410, 'Gone');
      }
      return json(200, { version: list.state.version, changes: list.changes.filter((c) => c.version > since) });
    }
    return problem(405, 'Method Not Allowed');
  }

  private handlePicture({ method, path }: RecordedCall, bytes: Uint8Array): Response {
    const [listId, , id] = path.split('/').slice(4); // '', api, v2, lists, {id}, pictures, {id}
    const pictures = this.lists.get(listId)?.pictures;
    const known = pictures?.get(id);
    if (pictures === undefined || (method === 'GET' && known === undefined)) {
      return problem(404, 'Not Found');
    }
    if (method === 'GET') {
      return new Response(Uint8Array.from(known as Uint8Array), { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
    }
    if (known !== undefined) {
      return new Response(null, { status: 200 });
    }
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      return problem(415, 'Unsupported Media Type');
    }
    const used = [...pictures.values()].reduce((sum, x) => sum + x.length, 0);
    if (used + bytes.length > this.maxPictureBytes) {
      return json(409, { status: 409, title: 'Conflict', reason: 'pictures_full' });
    }
    pictures.set(id, bytes);
    return new Response(null, { status: 201 });
  }

  private handleStore({ method, path, body, ifNoneMatch }: RecordedCall): Response {
    const [id, action] = path.split('/').slice(4); // '', api, v2, stores, {id}, ops
    if (id === undefined && method === 'POST') {
      const { id: newStoreId, name } = body as { id: string; name: string };
      if (this.stores.has(newStoreId)) {
        return problem(409, 'Conflict');
      }
      this.seedStore(newStoreId, name);
      return json(201, { id: newStoreId, version: 0, name, sections: [], placements: [] });
    }
    const store = this.stores.get(id);
    if (store === undefined) {
      return problem(404, 'Not Found');
    }
    if (action === 'ops' && method === 'POST') {
      const { ops } = body as { ops: StoreOp[] };
      const results = ops.map((op) => this.applyToStore(store, op));
      return json(200, { version: store.version, results });
    }
    const etag = `"${store.version}"`;
    return ifNoneMatch === etag
      ? new Response(null, { status: 304, headers: { ETag: etag } })
      : json(200, { id, version: store.version, ...store.content }, { ETag: etag });
  }

  private applyToStore(store: ServerStore, op: StoreOp): StoreOpResultDto {
    const seen = store.results.get(op.opId);
    if (seen !== undefined) {
      return { ...seen, status: 'duplicate' };
    }
    const { store: content, result } = applyStoreChange(store.content, op);
    store.version += content === store.content ? 0 : 1;
    store.content = content;
    const dto: StoreOpResultDto = { opId: op.opId, ...result };
    store.results.set(op.opId, dto);
    return dto;
  }

  /** After a write that changed the list, like the real server: `version` to its open streams. */
  private notify(listId: string): void {
    const version = this.version(listId);
    queueMicrotask(() => {
      for (const stream of this.streams) {
        if (stream.url.endsWith(`/lists/${listId}/events`)) {
          stream.emit('version', JSON.stringify({ version }));
        }
      }
    });
  }

  private listDto(listId: string): ListDto {
    const { state } = this.lists.get(listId) as ServerList;
    return { id: listId, version: state.version, items: [...state.items] };
  }

  private applyOne(list: ServerList, op: Op): OpResultDto {
    const seen = list.results.get(op.opId);
    if (seen !== undefined) {
      return { ...seen, status: 'duplicate' };
    }
    this.clock += 1000;
    const at = new Date(this.clock).toISOString();
    const before = list.state;
    const isUnknownPicture = op.type === 'setPicture' && op.picture !== undefined && !list.pictures.has(op.picture);
    const { list: after, result } =
      isUnknownPicture && before.items.some((x) => x.id === op.itemId)
        ? { list: before, result: { opId: op.opId, status: 'rejected', itemId: op.itemId, reason: 'picture_not_found' } as const }
        : applyOp(before, op, at);
    if (op.type === 'setPicture' || op.type === 'remove') {
      const old = before.items.find((x) => x.id === op.itemId)?.picture;
      if (old !== undefined && !after.items.some((x) => x.picture === old)) {
        list.pictures.delete(old);
      }
    }
    list.results.set(op.opId, result);
    list.state = after;
    if (after !== before) {
      const item =
        after.items.find((x) => x.id === result.itemId) ?? ({ ...before.items.find((x) => x.id === result.itemId), picture: undefined } as Item);
      const kind = changeKind(op, before.items.find((x) => x.id === result.itemId), item);
      list.changes.push({ changeId: `${before.id}:${after.version}`, version: after.version, kind, item, at });
    }
    return result;
  }
}
