// Live updates (PLAN.md D6): the open list's event stream `GET /api/v2/lists/{id}/events` sends only
// `event: version` / `data: {"version":N}` (api-v2.md); on a newer version the store fetches changes.
import { brand } from '../brand';

/** The part of `EventSource` this module uses, so tests can pass a fake stream. */
export interface EventStream {
  addEventListener(type: string, listener: (event: Event) => void): void;
  close(): void;
}

/** What live updates drive: SyncedListStore. */
export interface LiveTarget {
  subscribe(listener: () => void): () => void;
  /** `onlyHere`: the server does not have it yet, so there is nothing to follow. */
  getList(): { readonly id: string; readonly onlyHere?: boolean } | null;
  /** The server reports `version` for a list; the target fetches changes when it is behind. */
  onServerVersion(listId: string, version: number): void;
  sync(): Promise<void>;
}

export interface LiveUpdatesOptions {
  readonly target: LiveTarget;
  /** API origin without a trailing slash; empty means the page's own origin. */
  readonly baseUrl: string;
  /** Opens a stream; null when the browser has no EventSource (then only polling). */
  readonly connect?: ((url: string) => EventStream) | null;
  /** Reconnect delay: `baseMs` after the first failure, doubling up to `maxMs`. */
  readonly reconnect?: { readonly baseMs: number; readonly maxMs: number };
  /** Poll interval while the stream is down. */
  readonly pollMs?: number;
  /** Timer (tests record the delays). Returns a cancel function. */
  readonly setTimer?: (run: () => void, ms: number) => () => void;
  /** Where `online` events come from; null to ignore them. Defaults to `window`. */
  readonly connectivity?: EventTarget | null;
  readonly log?: (message: string, detail?: unknown) => void;
}

export interface LiveStatus {
  /** The open list's stream delivered a version since it was last (re)opened. */
  readonly connected: boolean;
  /** Stream failures since the last good connection. */
  readonly failures: number;
  /** Delay of the scheduled reconnect, or null. */
  readonly reconnectInMs: number | null;
  /** True while the fallback poll runs (stream down or unavailable). */
  readonly polling: boolean;
}

export const defaultPollMs = 30_000;

function browserEventSource(): ((url: string) => EventStream) | null {
  return typeof EventSource === 'undefined' ? null : (url) => new EventSource(url);
}

function parseVersion(data: unknown): number | null {
  if (typeof data !== 'string') {
    return null;
  }
  try {
    const version: unknown = (JSON.parse(data) as { version?: unknown } | null)?.version;
    return typeof version === 'number' && Number.isInteger(version) && version >= 0 ? version : null;
  } catch {
    return null;
  }
}

/**
 * Keeps one event stream open for the list the target shows. A `version` event goes to the target,
 * which fetches changes when it is behind (the server sends the current version on connect, so a
 * reconnect also catches up). When the stream fails it is reopened with exponential backoff, at once
 * when the browser comes back online, and until it delivers again the target syncs every 30 s. A list the server does not
 * have is not asked for; it gets its stream once it was sent.
 */
export class LiveUpdates {
  private readonly target: LiveTarget;
  private readonly baseUrl: string;
  private readonly connect: ((url: string) => EventStream) | null;
  private readonly reconnect: { readonly baseMs: number; readonly maxMs: number };
  private readonly pollMs: number;
  private readonly setTimer: (run: () => void, ms: number) => () => void;
  private readonly connectivity: EventTarget | null;
  private readonly log: (message: string, detail?: unknown) => void;
  private unsubscribe: (() => void) | null = null;
  private listId: string | null = null;
  private stream: EventStream | null = null;
  private connected = false;
  private failures = 0;
  private cancelReconnect: (() => void) | null = null;
  private reconnectInMs: number | null = null;
  private cancelPoll: (() => void) | null = null;

  constructor(options: LiveUpdatesOptions) {
    this.target = options.target;
    this.baseUrl = options.baseUrl;
    this.connect = options.connect === undefined ? browserEventSource() : options.connect;
    this.reconnect = options.reconnect ?? { baseMs: 1_000, maxMs: 60_000 };
    this.pollMs = options.pollMs ?? defaultPollMs;
    this.setTimer =
      options.setTimer ??
      ((run, ms) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      });
    this.connectivity = options.connectivity === undefined ? window : options.connectivity;
    this.log = options.log ?? ((message, detail) => console.warn(`${brand.name}: ${message}`, detail ?? ''));
  }

  /** Follows the target's open list from now on. */
  start(): void {
    if (this.unsubscribe !== null) {
      return;
    }
    this.unsubscribe = this.target.subscribe(this.onTargetChange);
    this.connectivity?.addEventListener('online', this.onOnline);
    this.onTargetChange();
  }

  /** Closes the stream and stops all timers. */
  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.connectivity?.removeEventListener('online', this.onOnline);
    this.watch(null);
  }

  status(): LiveStatus {
    return {
      connected: this.connected,
      failures: this.failures,
      reconnectInMs: this.reconnectInMs,
      polling: this.cancelPoll !== null,
    };
  }

  private readonly onTargetChange = (): void => {
    const list = this.target.getList();
    const id = list === null || list.onlyHere === true ? null : list.id;
    if (id !== this.listId) {
      this.watch(id);
    }
  };

  private readonly onOnline = (): void => {
    if (this.listId !== null && this.stream === null) {
      this.clearReconnect();
      this.open();
    }
  };

  private watch(listId: string | null): void {
    this.closeStream();
    this.clearReconnect();
    this.stopPoll();
    this.failures = 0;
    this.listId = listId;
    if (listId !== null) {
      this.open();
    }
  }

  private open(): void {
    const listId = this.listId;
    if (listId === null) {
      return;
    }
    if (this.connect === null) {
      this.startPoll(); // no EventSource in this browser
      return;
    }
    let stream: EventStream;
    try {
      stream = this.connect(`${this.baseUrl}/api/v2/lists/${encodeURIComponent(listId)}/events`);
    } catch (error) {
      this.log('event stream could not be opened', error);
      this.onFailure();
      return;
    }
    this.stream = stream;
    stream.addEventListener('version', (event) => {
      if (this.stream === stream) {
        this.onVersion(listId, (event as MessageEvent).data);
      }
    });
    stream.addEventListener('error', () => {
      if (this.stream === stream) {
        this.closeStream();
        this.onFailure();
      }
    });
  }

  private onVersion(listId: string, data: unknown): void {
    const version = parseVersion(data);
    if (version === null) {
      this.log('ignored a malformed version event', data);
      return;
    }
    if (!this.connected) {
      // The stream works (again): drop the backoff and the fallback poll.
      this.connected = true;
      this.failures = 0;
      this.stopPoll();
    }
    this.target.onServerVersion(listId, version);
  }

  /**
   * A stream that fails is closed and reopened by us, not by EventSource's own retry: that gives
   * the backoff, and it also covers `404`/`429`, after which EventSource would not retry at all.
   */
  private onFailure(): void {
    this.failures += 1;
    this.startPoll();
    const ms = Math.min(this.reconnect.maxMs, this.reconnect.baseMs * 2 ** (this.failures - 1));
    this.clearReconnect();
    this.reconnectInMs = ms;
    this.cancelReconnect = this.setTimer(() => {
      this.cancelReconnect = null;
      this.reconnectInMs = null;
      this.open();
    }, ms);
  }

  private closeStream(): void {
    this.stream?.close();
    this.stream = null;
    this.connected = false;
  }

  private clearReconnect(): void {
    this.cancelReconnect?.();
    this.cancelReconnect = null;
    this.reconnectInMs = null;
  }

  private startPoll(): void {
    if (this.cancelPoll !== null || this.listId === null || this.connected) {
      return;
    }
    this.cancelPoll = this.setTimer(() => {
      this.cancelPoll = null;
      void this.target.sync();
      this.startPoll();
    }, this.pollMs);
  }

  private stopPoll(): void {
    this.cancelPoll?.();
    this.cancelPoll = null;
  }
}
