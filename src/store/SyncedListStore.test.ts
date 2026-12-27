import { afterEach, describe, expect, it } from 'vitest';
import { createCheckmeApi } from '../api/client';
import { FakeCheckmeServer } from '../test/fakeServer';
import { openLocalDb } from './localDb';
import { SyncedListStore } from './SyncedListStore';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
let dbCount = 0;
const open: SyncedListStore[] = [];

interface Timer {
  readonly ms: number;
  readonly run: () => void;
  cancelled: boolean;
}

/** A fake server and a factory for stores on one IndexedDB database; a new store is a page reload. */
function setup() {
  const server = new FakeCheckmeServer();
  const dbName = `checkme-test-${++dbCount}`;
  const connectivity = new EventTarget();
  const timers: Timer[] = [];
  const logged: string[] = [];
  let ids = 0;

  const start = (options: { readonly signedOut?: boolean } = {}): SyncedListStore => {
    const store = new SyncedListStore({
      api: createCheckmeApi(server.baseUrl, server.fetch),
      db: openLocalDb(dbName),
      newId: () => `00000000-0000-4000-8000-${String(++ids + dbCount * 10_000).padStart(12, '0')}`,
      retry: { baseMs: 100, maxMs: 1_000 },
      setTimer: (run, ms) => {
        const timer: Timer = { ms, run, cancelled: false };
        timers.push(timer);
        return () => {
          timer.cancelled = true;
        };
      },
      connectivity,
      log: (message) => logged.push(message),
      ...options,
    });
    open.push(store);
    return store;
  };

  /** Fires the scheduled retry and waits for the pass it starts. */
  const fireRetry = async (store: SyncedListStore): Promise<void> => {
    const timer = timers.filter((t) => !t.cancelled).at(-1);
    if (timer === undefined) {
      throw new Error('No retry scheduled');
    }
    timer.cancelled = true;
    timer.run();
    await store.idle();
  };

  const goOnline = async (store: SyncedListStore): Promise<void> => {
    server.online = true;
    connectivity.dispatchEvent(new Event('online'));
    await store.idle();
  };

  const opsCalls = () => server.requests.filter((r) => r.method === 'POST' && r.path.endsWith('/ops'));

  return { server, start, timers, logged, fireRetry, goOnline, opsCalls };
}

const names = (store: SyncedListStore) => store.getList()?.items.map((x) => `${x.name}${x.state === 'done' ? ' (done)' : ''}`);
const serverNames = (server: FakeCheckmeServer, id = listId) =>
  server.items(id).map((x) => `${x.name}${x.state === 'done' ? ' (done)' : ''}`);

afterEach(async () => {
  await Promise.all(open.splice(0).map((store) => store.close()));
});

describe('SyncedListStore with a fake server', () => {
  it('offline add -> reload -> still shown -> online -> the server has it once', async () => {
    const { server, start, goOnline, opsCalls } = setup();
    server.seed(listId, ['milk']);
    let store = start();
    await store.open(listId);
    await store.idle();
    expect(names(store)).toEqual(['milk']);

    server.online = false;
    await store.add('eggs');
    await store.idle();
    expect(names(store)).toEqual(['milk', 'eggs']);
    expect(store.status().pendingOps).toBe(1);

    await store.close();
    store = start(); // reload, still offline
    await store.open(listId);
    await store.idle();
    expect(names(store)).toEqual(['milk', 'eggs']);
    expect(store.status().pendingOps).toBe(1);

    await goOnline(store);
    expect(serverNames(server)).toEqual(['milk', 'eggs']);
    expect(names(store)).toEqual(['milk', 'eggs']);
    expect(store.status()).toEqual({ pendingOps: 0, failures: 0, retryInMs: null });

    await store.close();
    store = start(); // another reload: nothing is sent again
    await store.open(listId);
    await store.idle();
    expect(opsCalls()).toHaveLength(1);
    expect(serverNames(server)).toEqual(['milk', 'eggs']);
    expect(names(store)).toEqual(['milk', 'eggs']);
  });

  it('resends an op whose response was lost and the server still applies it once', async () => {
    const { server, start, fireRetry, opsCalls } = setup();
    server.seed(listId);
    const store = start();
    await store.open(listId);
    await store.idle();

    server.loseResponse('POST', /\/ops$/);
    await store.add('eggs');
    await store.idle();
    expect(store.status().pendingOps).toBe(1);

    await fireRetry(store);
    const [first, second] = opsCalls();
    expect(second.body).toEqual(first.body);
    expect(serverNames(server)).toEqual(['eggs']);
    expect(names(store)).toEqual(['eggs']);
    expect(store.status().pendingOps).toBe(0);
  });

  it('a server-side change arrives without losing a queued op', async () => {
    const { server, start, fireRetry } = setup();
    server.seed(listId, ['milk']);
    const store = start();
    await store.open(listId);
    await store.idle();
    const milk = store.getList()?.items[0].id as string;

    server.fail('POST', /\/ops$/, 503, { times: 100 });
    await store.add('eggs'); // queued: the server refuses ops for now
    server.apply(listId, [
      { opId: crypto.randomUUID(), type: 'add', itemId: crypto.randomUUID(), name: 'bread' },
      { opId: crypto.randomUUID(), type: 'setState', itemId: milk, state: 'done' },
    ]);
    await store.sync(); // fetches the other client's changes
    expect(names(store)).toEqual(['milk (done)', 'bread', 'eggs']);
    expect(store.status().pendingOps).toBe(1);
    expect(serverNames(server)).toEqual(['milk (done)', 'bread']);

    server.clearFaults();
    await fireRetry(store);
    expect(serverNames(server)).toEqual(['milk (done)', 'bread', 'eggs']);
    expect(names(store)).toEqual(['milk (done)', 'bread', 'eggs']);
    expect(store.status().pendingOps).toBe(0);
  });

  it('sends amounts and takes the amount another client sets, keeping a queued amount on top', async () => {
    const { server, start, fireRetry } = setup();
    server.seed(listId, ['milk', 'flour']);
    const store = start();
    await store.open(listId);
    await store.idle();
    const [milk, flour] = (store.getList()?.items ?? []).map((x) => x.id);
    const amounts = (items: readonly { name: string; quantity?: number; unit?: string }[] = []) =>
      items.map((x) => `${x.name}${x.quantity === undefined ? '' : ` ${x.quantity}${x.unit === undefined ? '' : ` ${x.unit}`}`}`);

    await store.add('eggs', { quantity: 6, unit: 'pcs' });
    await store.idle();
    expect(amounts(server.items(listId))).toEqual(['milk', 'flour', 'eggs 6 pcs']);

    server.fail('POST', /\/ops$/, 503, { times: 100 });
    await store.setQuantity(flour, { quantity: 500, unit: 'g' }); // queued
    server.apply(listId, [
      { opId: crypto.randomUUID(), type: 'setQuantity', itemId: milk, quantity: 2, unit: 'l' },
      { opId: crypto.randomUUID(), type: 'setQuantity', itemId: flour, quantity: 1, unit: 'kg' },
    ]);
    await store.sync();
    expect(amounts(store.getList()?.items)).toEqual(['milk 2 l', 'flour 500 g', 'eggs 6 pcs']);

    server.clearFaults();
    await fireRetry(store);
    expect(amounts(server.items(listId))).toEqual(['milk 2 l', 'flour 500 g', 'eggs 6 pcs']);
    expect(amounts(store.getList()?.items)).toEqual(['milk 2 l', 'flour 500 g', 'eggs 6 pcs']);

    await store.setQuantity(milk, null);
    await store.idle();
    expect(amounts(server.items(listId))).toEqual(['milk', 'flour 500 g', 'eggs 6 pcs']);
    expect(store.status().pendingOps).toBe(0);
  });

  it('sends barcodes and shows the one another client sets', async () => {
    const { server, start, goOnline, opsCalls } = setup();
    server.seed(listId, ['milk']);
    const store = start();
    await store.open(listId);
    await store.idle();
    const milkId = server.items(listId)[0].id;

    server.online = false;
    await store.setBarcode(milkId, '4006381333931');
    await store.add('eggs', undefined, '96385074');
    await goOnline(store);
    expect(server.items(listId).map((x) => x.barcode)).toEqual(['4006381333931', '96385074']);
    expect(opsCalls().at(-1)?.body).toMatchObject({
      ops: [
        { type: 'setBarcode', itemId: milkId, barcode: '4006381333931' },
        { type: 'add', name: 'eggs', barcode: '96385074' },
      ],
    });

    server.apply(listId, [{ opId: crypto.randomUUID(), type: 'setBarcode', itemId: milkId }]);
    await store.sync();
    expect(store.getList()?.items[0]).not.toHaveProperty('barcode');
  });

  it('on 410 refetches the list and re-applies the outbox', async () => {
    const { server, start, fireRetry } = setup();
    server.seed(listId, ['milk']);
    const store = start();
    await store.open(listId);
    await store.idle();

    server.fail('POST', /\/ops$/, 503, { times: 100 });
    await store.add('eggs');
    await store.idle();
    server.apply(listId, [{ opId: crypto.randomUUID(), type: 'add', itemId: crypto.randomUUID(), name: 'bread' }]);
    server.trimLog(listId);
    server.requests.length = 0;

    await store.sync();
    expect(server.requests.map((r) => `${r.method} ${r.path.replace(listId, 'L')}`)).toEqual([
      'POST /api/v2/lists/L/ops',
      'GET /api/v2/lists/L/changes?since=1',
      'GET /api/v2/lists/L',
    ]);
    expect(names(store)).toEqual(['milk', 'bread', 'eggs']);
    expect(store.status().pendingOps).toBe(1);

    server.clearFaults();
    await fireRetry(store);
    expect(serverNames(server)).toEqual(['milk', 'bread', 'eggs']);
    expect(store.getList()?.version).toBe(server.version(listId));
  });

  it('replays the queue in order, at most 100 ops per call', async () => {
    const { server, start, goOnline, opsCalls } = setup();
    server.seed(listId, ['milk']);
    const store = start();
    await store.open(listId);
    await store.idle();
    const milk = store.getList()?.items[0].id as string;

    server.online = false;
    await store.setState(milk, 'done');
    await store.rename(milk, 'oat milk');
    await store.setState(milk, 'outstanding');
    for (let i = 0; i < 147; i += 1) {
      await store.add(`item ${i}`);
    }
    await store.remove(milk);
    await store.idle();

    await goOnline(store);
    expect(opsCalls().map((c) => (c.body as { ops: unknown[] }).ops.length)).toEqual([100, 51]);
    const sent = opsCalls().flatMap((c) => (c.body as { ops: { type: string }[] }).ops.map((op) => op.type));
    expect(sent.slice(0, 3)).toEqual(['setState', 'rename', 'setState']);
    expect(sent.at(-1)).toBe('remove');
    expect(server.items(listId)).toHaveLength(147);
    expect(server.items(listId).some((x) => x.id === milk)).toBe(false);
    expect(store.getList()?.items).toEqual(server.items(listId));
  });

  it('on 400 sends ops one by one and drops only the op the server refuses', async () => {
    const { server, start, goOnline, opsCalls, logged } = setup();
    server.seed(listId);
    const store = start();
    await store.open(listId);
    await store.idle();

    server.online = false;
    await store.add('bad');
    await store.add('good');
    await store.idle();
    server.fail('POST', /\/ops$/, 400, { times: 2 }); // the batch, then the first op alone
    await goOnline(store);

    expect(opsCalls().map((c) => (c.body as { ops: { name: string }[] }).ops.map((op) => op.name))).toEqual([
      ['bad', 'good'],
      ['bad'],
      ['good'],
    ]);
    expect(serverNames(server)).toEqual(['good']);
    expect(names(store)).toEqual(['good']);
    expect(store.status().pendingOps).toBe(0);
    expect(logged.some((m) => m.includes('dropping it'))).toBe(true);
  });

  it('retries with exponential backoff and honours Retry-After', async () => {
    const { server, start, timers, fireRetry } = setup();
    server.seed(listId);
    const store = start();
    await store.open(listId);
    await store.idle();

    server.online = false;
    await store.add('eggs');
    await store.idle();
    await fireRetry(store);
    await fireRetry(store);
    await fireRetry(store);
    await fireRetry(store);
    await fireRetry(store);
    expect(timers.map((t) => t.ms)).toEqual([100, 200, 400, 800, 1_000, 1_000]);

    server.online = true;
    server.fail('POST', /\/ops$/, 429, { retryAfter: '5' });
    await fireRetry(store);
    expect(store.status()).toEqual({ pendingOps: 1, failures: 7, retryInMs: 5_000 });

    await fireRetry(store);
    expect(store.status()).toEqual({ pendingOps: 0, failures: 0, retryInMs: null });
    expect(serverNames(server)).toEqual(['eggs']);
  });

  it('creates a new list on the server once it can, even if made offline', async () => {
    const { server, start, goOnline } = setup();
    server.online = false;
    let store = start();
    const created = await store.create();
    await store.add('milk');
    await store.idle();
    await store.close();

    store = start();
    await store.open(created.id);
    expect(names(store)).toEqual(['milk']);
    await goOnline(store);
    expect(server.has(created.id)).toBe(true);
    expect(serverNames(server, created.id)).toEqual(['milk']);
  });

  it('a list from a link the server does not know stays empty until its first op creates it', async () => {
    const { server, start } = setup();
    const store = start();
    await store.open(listId);
    await store.idle();
    expect(names(store)).toEqual([]);
    expect(server.has(listId)).toBe(false);

    await store.add('milk');
    await store.idle();
    expect(server.has(listId)).toBe(true);
    expect(serverNames(server)).toEqual(['milk']);
    expect(names(store)).toEqual(['milk']);
  });

  it('shows the server outcome when it rejects a queued op', async () => {
    const { server, start, goOnline, logged } = setup();
    server.seed(listId, ['milk']);
    const store = start();
    await store.open(listId);
    await store.idle();
    const milk = store.getList()?.items[0].id as string;

    server.online = false;
    await store.rename(milk, 'tea');
    expect(names(store)).toEqual(['tea']);
    server.online = true;
    server.apply(listId, [{ opId: crypto.randomUUID(), type: 'add', itemId: crypto.randomUUID(), name: 'Tea' }]);
    server.online = false;

    await goOnline(store);
    expect(names(store)).toEqual(['milk', 'Tea']);
    expect(store.status().pendingOps).toBe(0);
    expect(logged.some((m) => m.startsWith('server rejected op'))).toBe(true);
  });

  it('keeps ops of another list in the outbox and sends them on start', async () => {
    const { server, start, goOnline } = setup();
    const otherId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
    server.seed(listId);
    server.seed(otherId);
    server.online = false;
    let store = start();
    await store.open(otherId);
    await store.add('nails');
    await store.open(listId);
    await store.idle();
    await store.close();

    store = start();
    await store.open(listId);
    await goOnline(store);
    expect(serverNames(server, otherId)).toEqual(['nails']);
    expect(store.status().pendingOps).toBe(0);
  });
});

describe('SyncedListStore behind a gateway with accounts', () => {
  const any = /lists/;
  const always = { times: 1000 };

  it('closes a list that is refused, and removes it with its unsent changes for good', async () => {
    const { server, start, timers, opsCalls } = setup();
    server.seed(listId, ['milk']);
    let store = start();
    await store.open(listId);
    await store.idle();
    server.fail('GET', any, 404, { ...always, code: 'not_found' });
    server.fail('POST', any, 404, { ...always, code: 'not_found' });
    await store.add('eggs');
    await store.idle();
    expect(store.getList()).toMatchObject({ items: [], closed: 'refused' });
    expect(store.status()).toEqual({ pendingOps: 0, failures: 0, retryInMs: null });
    expect(timers).toEqual([]);
    expect(await store.known()).toEqual([]);
    expect(opsCalls()).toHaveLength(1);
    expect(server.requests.some((x) => x.method === 'POST' && x.path === '/api/v2/lists')).toBe(false); // it is not made anew

    await store.close();
    server.clearFaults(); // open to this browser again: what is there comes from the server
    store = start();
    expect(await store.known()).toEqual([]);
    await store.open(listId);
    await store.idle();
    expect(store.getList()?.closed).toBeUndefined();
    expect(names(store)).toEqual(['milk']);
    expect(serverNames(server)).toEqual(['milk']);
  });

  it('keeps changes to a list that became members only, for when it is open again', async () => {
    const { server, start, timers } = setup();
    server.seed(listId, ['milk']);
    const store = start({ signedOut: true });
    await store.open(listId);
    await store.idle();
    server.fail('GET', any, 401, { ...always, code: 'signed_out' });
    server.fail('POST', any, 401, { ...always, code: 'signed_out' });
    await store.add('eggs');
    await store.idle();
    expect(store.getList()?.closed).toBe('membersOnly');
    expect(timers).toEqual([]);
    server.clearFaults();
    await store.sync();
    expect(store.getList()?.closed).toBeUndefined();
    expect(serverNames(server)).toEqual(['milk', 'eggs']);
  });

  it('takes the same answer for an ended session when someone is signed in: nothing closes, and it tries again', async () => {
    const { server, start, timers } = setup();
    server.seed(listId, ['milk']);
    const store = start();
    await store.open(listId);
    await store.idle();
    server.fail('GET', any, 401, { ...always, code: 'signed_out' });
    await store.sync();
    expect(store.getList()?.closed).toBeUndefined();
    expect(names(store)).toEqual(['milk']);
    expect(timers).toHaveLength(1);
  });

  it('waits without trying again while a new list is in no household, and sends it after that', async () => {
    const { server, start, timers } = setup();
    server.fail('POST', /lists$/, 403, { ...always, code: 'not_registered' });
    const store = start();
    const { id } = await store.create(listId);
    expect(id).toBe(listId);
    await store.add('milk');
    await store.idle();
    expect(store.getList()?.onlyHere).toBe(true);
    expect(timers).toEqual([]);
    expect(store.status().pendingOps).toBe(1);
    server.clearFaults();
    await store.sync();
    expect(store.getList()?.onlyHere).toBeUndefined();
    expect(serverNames(server)).toEqual(['milk']);
  });

  it('says that the server has no such list, until someone makes it', async () => {
    const { server, start } = setup();
    const store = start();
    await store.open(listId);
    await store.idle();
    expect(store.getList()?.missing).toBe(true);
    server.seed(listId, ['milk']);
    await store.sync();
    expect(store.getList()?.missing).toBeUndefined();
    expect(names(store)).toEqual(['milk']);
  });

  it('takes over changes that were made elsewhere on the device, once', async () => {
    const { server, start } = setup();
    server.seed(listId, ['milk']);
    const at = '2026-12-01T00:00:00.000Z';
    const op = { opId: crypto.randomUUID(), type: 'add', itemId: crypto.randomUUID(), name: 'eggs' } as const;
    const store = start();
    server.online = false;
    await store.adopt(listId, [{ opId: op.opId, listId, seq: 9, at, op }], []);
    await store.adopt(listId, [{ opId: op.opId, listId, seq: 9, at, op }], []);
    expect(store.status().pendingOps).toBe(1);
    server.online = true;
    await store.sync();
    expect(serverNames(server)).toEqual(['milk', 'eggs']);
    await store.adopt(listId, [{ opId: op.opId, listId, seq: 9, at, op }], []);
    await store.idle();
    expect(serverNames(server)).toEqual(['milk', 'eggs']);
  });
});
