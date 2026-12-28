// What the synced documents (lists, stores) share: when a sync pass runs, and how an outbox is sent.
import { isRefusedByGateway, type ApiFailure, type ApiResult } from '../api/client';

export interface RetryOptions {
  /** First retry delay; doubles per failed pass. */
  readonly baseMs: number;
  readonly maxMs: number;
}

/** Starts a timer and returns a cancel function. */
export type SetTimer = (run: () => void, ms: number) => () => void;

export type Log = (message: string, detail?: unknown) => void;

export type Outcome = { readonly ok: true } | ApiFailure;
export const ok: Outcome = { ok: true };

export interface SyncLoopOptions {
  /** The IDs of the documents this pass has to sync. */
  readonly targets: () => Promise<Iterable<string>>;
  /** Syncs one document. A failure (or an exception) is retried with the whole pass; the other documents still get their turn. */
  readonly syncOne: (id: string) => Promise<Outcome>;
  /** Called after a pass when no other one waits and nothing failed. */
  readonly afterPass?: () => void;
  readonly log: Log;
  readonly retry?: RetryOptions;
  /** Timer used for retries (tests record the delays). */
  readonly setTimer?: SetTimer;
  /** Where `online` events come from; null to ignore them. Defaults to `window`. */
  readonly connectivity?: EventTarget | null;
}

/**
 * Runs sync passes one at a time. Failures retry with exponential backoff (or after the server's
 * `Retry-After`, when that is longer), and at once when the browser comes back online.
 */
export class SyncLoop {
  private readonly options: SyncLoopOptions;
  private readonly retry: RetryOptions;
  private readonly setTimer: SetTimer;
  private readonly connectivity: EventTarget | null;
  private running: Promise<void> | null = null;
  private queued: Promise<void> | null = null;
  private cancelRetry: (() => void) | null = null;
  private isClosed = false;
  private failedPasses = 0;
  private retryDelay: number | null = null;

  constructor(options: SyncLoopOptions) {
    this.options = options;
    this.retry = options.retry ?? { baseMs: 1_000, maxMs: 60_000 };
    this.setTimer =
      options.setTimer ??
      ((run, ms) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      });
    this.connectivity = options.connectivity === undefined ? window : options.connectivity;
    this.connectivity?.addEventListener('online', this.onOnline);
  }

  get closed(): boolean {
    return this.isClosed;
  }

  /** A pass is running or queued. */
  get busy(): boolean {
    return this.running !== null || this.queued !== null;
  }

  /** Failed passes since the last good one. */
  get failures(): number {
    return this.failedPasses;
  }

  /** Delay of the scheduled retry, or null when none is scheduled. */
  get retryInMs(): number | null {
    return this.retryDelay;
  }

  /** Runs a pass after the one in progress, if any, and resolves when it ends. */
  sync(): Promise<void> {
    if (this.isClosed) {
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

  /** Resolves when no pass is running or queued. */
  async idle(): Promise<void> {
    while (this.busy) {
      await (this.queued ?? this.running);
    }
  }

  /** Starts nothing any more; resolves when the pass in progress has ended. */
  async close(): Promise<void> {
    this.isClosed = true;
    this.connectivity?.removeEventListener('online', this.onOnline);
    this.clearRetry();
    await this.queued;
    await this.running;
  }

  private readonly onOnline = (): void => {
    this.clearRetry();
    void this.sync();
  };

  private startPass(): Promise<void> {
    const pass = this.pass()
      .catch((error: unknown) => this.options.log('sync pass failed', error))
      .finally(() => {
        if (this.running === pass) {
          this.running = null;
        }
        if (!this.busy && this.failedPasses === 0) {
          this.options.afterPass?.();
        }
      });
    this.running = pass;
    return pass;
  }

  private async pass(): Promise<void> {
    const ids = await this.options.targets();
    if (this.isClosed) {
      return;
    }
    this.clearRetry();

    let failed = false;
    let retryAfterMs = 0;
    for (const id of ids) {
      let outcome: Outcome;
      try {
        outcome = await this.options.syncOne(id);
      } catch (error) {
        this.options.log('sync failed', error);
        outcome = { ok: false, status: 0 };
      }
      if (!outcome.ok) {
        failed = true;
        retryAfterMs = Math.max(retryAfterMs, outcome.retryAfterMs ?? 0);
      }
      if (this.isClosed) {
        return;
      }
    }

    if (!failed) {
      this.failedPasses = 0;
    } else {
      this.failedPasses += 1;
      const backoff = Math.min(this.retry.maxMs, this.retry.baseMs * 2 ** (this.failedPasses - 1));
      this.scheduleRetry(Math.max(backoff, retryAfterMs));
    }
  }

  private scheduleRetry(ms: number): void {
    this.clearRetry();
    this.retryDelay = ms;
    this.cancelRetry = this.setTimer(() => {
      this.cancelRetry = null;
      this.retryDelay = null;
      void this.sync();
    }, ms);
  }

  private clearRetry(): void {
    this.cancelRetry?.();
    this.cancelRetry = null;
    this.retryDelay = null;
  }
}

/**
 * Waits until a change is stored on the device, which is before it is shown. When the device refuses (it is full, say),
 * that is logged and the change goes on in memory: it can still reach the server.
 */
export async function untilStored(write: () => Promise<void>, loop: SyncLoop, log: Log): Promise<void> {
  try {
    await write();
  } catch (error) {
    if (loop.closed) {
      throw error;
    }
    log('a change could not be stored on this device; it lasts until the page is closed', error);
  }
}

/** Most ops in one `POST …/ops` (api-v2.md, stores-v2.md). */
const maxBatch = 100;

export interface Sent<Result> {
  /** Ops the server answered for, or will never accept: they leave the outbox. */
  readonly confirmed: ReadonlySet<string>;
  readonly results: readonly Result[];
  /** Ops the server called malformed. */
  readonly malformed: readonly string[];
  /** Why the rest was not sent; null when everything was. */
  readonly failure: ApiFailure | null;
}

/**
 * Sends one document's queued ops in order. Resending is harmless: the server applies an `opId` once.
 * @param pending The document's queued ops, oldest first; asked again before each batch, as ops can be added meanwhile.
 * @param onUnknown What to do when the server does not know the document, once; success sends the batch again.
 */
export async function sendOutbox<Op, Result>(options: {
  readonly pending: () => readonly { readonly opId: string; readonly op: Op }[];
  readonly post: (ops: readonly Op[]) => Promise<ApiResult<{ readonly results: readonly Result[] }>>;
  readonly onUnknown?: () => Promise<Outcome>;
  /** Fewer ops in one call than the server takes. */
  readonly batchSize?: number;
  readonly log: Log;
}): Promise<Sent<Result>> {
  const confirmed = new Set<string>();
  const results: Result[] = [];
  const malformed: string[] = [];
  let limit = options.batchSize ?? maxBatch;
  let onUnknown = options.onUnknown;
  for (;;) {
    const batch = options.pending().filter((record) => !confirmed.has(record.opId)).slice(0, limit);
    if (batch.length === 0) {
      return { confirmed, results, malformed, failure: null };
    }
    const sent = await options.post(batch.map((record) => record.op));
    if (sent.ok) {
      for (const record of batch) {
        confirmed.add(record.opId);
      }
      results.push(...sent.value.results);
      continue;
    }
    if (sent.status === 404 && !isRefusedByGateway(sent) && onUnknown !== undefined) {
      const solved = await onUnknown();
      onUnknown = undefined;
      if (solved.ok) {
        continue;
      }
      return { confirmed, results, malformed, failure: solved };
    }
    if (sent.status === 400 || sent.status === 413) {
      if (batch.length > 1) {
        limit = 1; // find the op the server refuses
        continue;
      }
      options.log(`server refused op ${batch[0].opId} (${sent.status}); dropping it`, batch[0].op);
      confirmed.add(batch[0].opId);
      malformed.push(batch[0].opId);
      continue;
    }
    return { confirmed, results, malformed, failure: sent };
  }
}
