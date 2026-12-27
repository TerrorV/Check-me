import { afterEach, describe, expect, it } from 'vitest';
import { createCheckmeApi } from '../api/client';
import { FakeCheckmeServer } from '../test/fakeServer';
import { LiveUpdates } from './LiveUpdates';
import { openLocalDb } from './localDb';
import { SyncedListStore } from './SyncedListStore';
import type { Op } from './types';

const listId = '6f1c2a9e-5b3d-4c7a-9e21-0d8b7f4a3c10';
const otherListId = '0b5e8d2c-7a14-4f3e-b9c6-2e1d4a7f8b03';
let dbCount = 0;
const running: { stop: () => void | Promise<void> }[] = [];

interface Timer {
  readonly ms: number;
  readonly run: () => void;
  cancelled: boolean;
}

function recorder(timers: Timer[]) {
  return (run: () => void, ms: number) => {
    const timer: Timer = { ms, run, cancelled: false };
    timers.push(timer);
    return () => {
      timer.cancelled = true;
    };
  };
}

/** A fake server and stream, the real store on a fresh IndexedDB, and live updates on top. */
function setup(options: { eventSource?: boolean } = {}) {
  const server = new FakeCheckmeServer();
  const connectivity = new EventTarget();
  const storeTimers: Timer[] = [];
  const liveTimers: Timer[] = [];
  const logged: string[] = [];
  let ids = 0;
  const store = new SyncedListStore({
    api: createCheckmeApi(server.baseUrl, server.fetch),
    db: openLocalDb(`checkme-live-test-${++dbCount}`),
    newId: () => `00000000-0000-4000-8000-${String(++ids + dbCount * 10_000).padStart(12, '0')}`,
    retry: { baseMs: 100, maxMs: 1_000 },
    setTimer: recorder(storeTimers),
    connectivity,
    log: (message) => logged.push(message),
  });
  const live = new LiveUpdates({
    target: store,
    baseUrl: server.baseUrl,
    connect: options.eventSource === false ? null : server.connectStream,
    reconnect: { baseMs: 100, maxMs: 1_000 },
    setTimer: recorder(liveTimers),
    connectivity,
    log: (message) => logged.push(message),
  });
  running.push(live, { stop: () => store.close() });

  /** Lets queued stream events, requests and IndexedDB work finish. */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 3; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await store.idle();
    }
  };

  const pending = (kind: 'poll' | 'reconnect') =>
    liveTimers.filter((t) => !t.cancelled && (kind === 'poll' ? t.ms === 30_000 : t.ms !== 30_000));

  const fire = async (kind: 'poll' | 'reconnect'): Promise<void> => {
    const timer = pending(kind).at(-1);
    if (timer === undefined) {
      throw new Error(`No ${kind} timer scheduled`);
    }
    timer.cancelled = true;
    timer.run();
    await settle();
  };

  /** Another browser writes to the list. */
  let otherIds = 0;
  const otherClientAdds = (name: string, id = listId): void => {
    const n = String(++otherIds).padStart(12, '0');
    const op: Op = { opId: `11111111-0000-4000-8000-${n}`, type: 'add', itemId: `22222222-0000-4000-8000-${n}`, name };
    server.apply(id, [op]);
  };

  const names = () => store.getList()?.items.map((x) => x.name);
  const changeCalls = () => server.requests.filter((r) => r.method === 'GET' && r.path.includes('/changes'));
  const streamUrl = (id = listId) => `${server.baseUrl}/api/v2/lists/${id}/events`;

  return { server, store, live, connectivity, logged, settle, pending, fire, otherClientAdds, names, changeCalls, streamUrl };
}

afterEach(async () => {
  for (const item of running.splice(0)) {
    await item.stop();
  }
});

describe('LiveUpdates with a fake event stream', () => {
  it('shows a change by another client without a reload or a poll', async () => {
    const { server, store, live, settle, pending, otherClientAdds, names, changeCalls, streamUrl } = setup();
    server.seed(listId, ['milk']);
    await store.open(listId);
    live.start();
    await settle();
    expect(server.streamUrls).toEqual([streamUrl()]);
    expect(live.status()).toEqual({ connected: true, failures: 0, reconnectInMs: null, polling: false });
    expect(names()).toEqual(['milk']);

    otherClientAdds('bread');
    await settle();
    expect(names()).toEqual(['milk', 'bread']);
    expect(changeCalls().at(-1)?.path).toBe(`/api/v2/lists/${listId}/changes?since=1`);
    expect(pending('poll')).toHaveLength(0);
    expect(pending('reconnect')).toHaveLength(0);
  });

  it('opens the stream of a list made here only once the server has the list', async () => {
    const { server, store, live, connectivity, settle, pending } = setup();
    server.online = false;
    live.start();
    const { id } = await store.create();
    await settle();
    connectivity.dispatchEvent(new Event('online'));
    await settle();
    expect(server.streamUrls).toEqual([]);
    expect(pending('poll')).toHaveLength(0);

    server.online = true;
    await store.sync();
    await settle();
    expect(server.streamUrls).toEqual([`${server.baseUrl}/api/v2/lists/${id}/events`]);
  });

  it('fetches nothing for a version the store already has, including the one its own ops made', async () => {
    const { server, store, live, settle, names, changeCalls } = setup();
    server.seed(listId, ['milk']);
    await store.open(listId);
    live.start();
    await settle();
    const before = server.requests.length;

    server.openStreams()[0].emit('version', JSON.stringify({ version: server.version(listId) }));
    await settle();
    expect(server.requests).toHaveLength(before);

    const changesBefore = changeCalls().length;
    await store.add('eggs');
    await settle();
    expect(names()).toEqual(['milk', 'eggs']);
    // The pass that sent the op fetches changes once; the stream's version for it adds no request.
    expect(changeCalls()).toHaveLength(changesBefore + 1);
    expect(server.requests.slice(before).map((r) => r.method)).toEqual(['POST', 'GET']);
  });

  it('reconnects with exponential backoff after the stream fails and catches up on connect', async () => {
    const { server, store, live, settle, fire, pending, otherClientAdds, names, streamUrl } = setup();
    server.seed(listId, ['milk']);
    await store.open(listId);
    live.start();
    await settle();

    server.streamsUp = false;
    server.dropStreams();
    otherClientAdds('bread'); // nobody hears about it: the stream is down
    await settle();
    expect(live.status()).toEqual({ connected: false, failures: 1, reconnectInMs: 100, polling: true });
    expect(server.openStreams()).toHaveLength(0);

    const delays = [100];
    for (let i = 0; i < 5; i += 1) {
      await fire('reconnect'); // the server still refuses the stream
      delays.push(live.status().reconnectInMs as number);
    }
    expect(delays).toEqual([100, 200, 400, 800, 1_000, 1_000]);
    expect(names()).toEqual(['milk']);

    server.streamsUp = true;
    await fire('reconnect');
    expect(live.status()).toEqual({ connected: true, failures: 0, reconnectInMs: null, polling: false });
    expect(names()).toEqual(['milk', 'bread']); // the version sent on connect was newer
    expect(server.streamUrls).toEqual(Array(7).fill(streamUrl()));
    expect(server.openStreams()).toHaveLength(1);
    expect(pending('poll')).toHaveLength(0);

    server.dropStreams();
    await settle();
    expect(live.status().reconnectInMs).toBe(100); // backoff starts again after a good connection
    await fire('reconnect');
    expect(live.status().connected).toBe(true);
  });

  it('falls back to a 30 s poll while the stream is down and stops it once the stream is back', async () => {
    const { server, store, live, settle, fire, pending, otherClientAdds, names } = setup();
    server.seed(listId, ['milk']);
    await store.open(listId);
    live.start();
    await settle();

    server.streamsUp = false;
    server.dropStreams();
    await settle();
    expect(pending('poll').map((t) => t.ms)).toEqual([30_000]);

    otherClientAdds('bread');
    await fire('poll');
    expect(names()).toEqual(['milk', 'bread']);
    expect(pending('poll')).toHaveLength(1); // polls again in 30 s

    otherClientAdds('jam');
    await fire('poll');
    expect(names()).toEqual(['milk', 'bread', 'jam']);

    server.streamsUp = true;
    await fire('reconnect');
    expect(live.status()).toMatchObject({ connected: true, polling: false });
    expect(pending('poll')).toHaveLength(0);
  });

  it('only polls, every 30 s, in a browser without EventSource', async () => {
    const { server, store, live, settle, fire, pending, otherClientAdds, names } = setup({ eventSource: false });
    server.seed(listId, ['milk']);
    await store.open(listId);
    live.start();
    await settle();
    expect(live.status()).toEqual({ connected: false, failures: 0, reconnectInMs: null, polling: true });
    expect(pending('poll').map((t) => t.ms)).toEqual([30_000]);

    otherClientAdds('bread');
    await fire('poll');
    expect(names()).toEqual(['milk', 'bread']);
    expect(pending('poll')).toHaveLength(1);
    expect(server.streamUrls).toHaveLength(0);
  });

  it('reconnects at once when the browser comes back online', async () => {
    const { server, store, live, connectivity, settle, pending, otherClientAdds, names } = setup();
    server.seed(listId, ['milk']);
    await store.open(listId);
    live.start();
    await settle();

    server.online = false;
    server.dropStreams();
    await settle();
    expect(live.status().connected).toBe(false);
    otherClientAdds('bread');

    server.online = true;
    connectivity.dispatchEvent(new Event('online'));
    await settle();
    expect(live.status()).toMatchObject({ connected: true, reconnectInMs: null, polling: false });
    expect(pending('reconnect')).toHaveLength(0);
    expect(names()).toEqual(['milk', 'bread']);
  });

  it('follows the open list: switching lists closes the old stream and opens the new one', async () => {
    const { server, store, live, settle, otherClientAdds, names, changeCalls, streamUrl } = setup();
    server.seed(listId, ['milk']);
    server.seed(otherListId, ['nails']);
    await store.open(listId);
    live.start();
    await settle();
    const first = server.openStreams()[0];

    await store.open(otherListId);
    await settle();
    expect(first.readyState).toBe(2);
    expect(server.streamUrls).toEqual([streamUrl(), streamUrl(otherListId)]);
    expect(server.openStreams().map((s) => s.url)).toEqual([streamUrl(otherListId)]);

    const calls = changeCalls().length;
    otherClientAdds('bread'); // on the list no longer open
    await settle();
    expect(changeCalls()).toHaveLength(calls);

    otherClientAdds('screws', otherListId);
    await settle();
    expect(names()).toEqual(['nails', 'screws']);
  });

  it('retries a stream the server refuses (list not created yet) and connects once it exists', async () => {
    const { server, store, live, settle, fire } = setup();
    await store.open(listId); // a link to a list nobody has written to
    live.start();
    await settle();
    expect(live.status()).toMatchObject({ connected: false, failures: 1, polling: true });

    await store.add('milk'); // the first op creates it
    await settle();
    expect(server.has(listId)).toBe(true);
    await fire('reconnect');
    expect(live.status()).toMatchObject({ connected: true, failures: 0, polling: false });
  });

  it('ignores a malformed event and does not loop while the server fails', async () => {
    const { server, store, live, settle, logged, changeCalls } = setup();
    server.seed(listId, ['milk']);
    await store.open(listId);
    live.start();
    await settle();
    const stream = server.openStreams()[0];

    const before = server.requests.length;
    stream.emit('version', 'not json');
    stream.emit('version', JSON.stringify({ version: -1 }));
    await settle();
    expect(server.requests).toHaveLength(before);
    expect(logged.filter((m) => m === 'ignored a malformed version event')).toHaveLength(2);

    server.fail('GET', /\/changes/, 500, { times: 100 });
    stream.emit('version', JSON.stringify({ version: 99 }));
    await settle();
    // One pass, which fails; the store's own retry timer takes it from there.
    expect(changeCalls()).toHaveLength(2);
    expect(store.status().retryInMs).toBe(100);
  });

  it('stop closes the stream and cancels its timers', async () => {
    const { server, store, live, settle, pending } = setup();
    server.seed(listId);
    await store.open(listId);
    live.start();
    await settle();
    server.streamsUp = false;
    server.dropStreams();
    await settle();
    expect(pending('reconnect')).toHaveLength(1);

    live.stop();
    expect(pending('reconnect')).toHaveLength(0);
    expect(pending('poll')).toHaveLength(0);
    expect(server.openStreams()).toHaveLength(0);
  });
});
