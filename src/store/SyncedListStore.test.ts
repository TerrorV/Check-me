import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCheckmeApi } from '../api/client';
import { FakeCheckmeServer } from '../test/fakeServer';
import { holdDatabase } from '../test/holdDatabase';
import { MemoryLocalDb, openLocalDb, type LocalDb } from './localDb';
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

  const start = (options: { readonly signedOut?: boolean; readonly db?: LocalDb } = {}): SyncedListStore => {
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

  return { server, dbName, start, timers, logged, fireRetry, goOnline, opsCalls };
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

/** Time enough for everything that does not wait for the device. */
const aWhile = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('reading a list without opening it', () => {
  const otherId = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';
  const read = async (store: SyncedListStore, id = listId) => (await store.readItems(id)).map(({ name, state }) => `${name}: ${state}`);

  it('has what the server has now, with what was not sent yet on top, and leaves the open one alone', async () => {
    const { server, start, goOnline } = setup();
    server.seed(listId, ['milk']);
    server.seed(otherId, ['bread']);
    const store = start();
    await store.open(listId);
    await store.idle();
    expect(await read(store, otherId)).toEqual(['bread: outstanding']); // never seen here before
    expect(store.getList()?.id).toBe(listId);
    server.online = false;
    await store.add('eggs');
    await store.open(otherId);
    await store.idle();
    // Offline it is as this device knows it; what it never had is empty.
    expect(await read(store)).toEqual(['milk: outstanding', 'eggs: outstanding']);
    expect(await read(store, '00000000-0000-4000-8000-000000000001')).toEqual([]);
    await goOnline(store);
    expect(await read(store)).toEqual(['milk: outstanding', 'eggs: outstanding']);
  });

  it('a list that is only here needs no answer', async () => {
    const { server, start } = setup();
    server.online = false;
    const store = start();
    const { id } = await store.create();
    await store.add('salt');
    const before = server.requests.length;
    expect(await read(store, id)).toEqual(['salt: outstanding']);
    expect(server.requests.length).toBe(before);
  });
});

describe('what is on screen is stored on the device', () => {
  it('shows and sends a change once it is stored, and not before', async () => {
    const { server, dbName, start, opsCalls } = setup();
    server.seed(listId, ['milk']);
    const store = start();
    await store.open(listId);
    await store.idle();

    const letGo = await holdDatabase(dbName);
    const added = store.add('eggs');
    await aWhile();
    expect(names(store)).toEqual(['milk']); // a reload now would lose the eggs
    expect(opsCalls()).toEqual([]);
    expect(store.status().pendingOps).toBe(1);
    expect(store.isSent(listId)).toBe(false);

    await letGo();
    expect(await added).toMatchObject({ status: 'applied' });
    expect(names(store)).toEqual(['milk', 'eggs']);
    await store.idle();
    expect(serverNames(server)).toEqual(['milk', 'eggs']);
    expect(store.isSent(listId)).toBe(true);
  });

  it('the same for a list that is only on the device, which itself is there before it is shown', async () => {
    const { server, dbName, start } = setup();
    server.online = false;
    let store = start();
    await store.known(); // the database is there
    let letGo = await holdDatabase(dbName);
    const created = store.create();
    await aWhile();
    expect(store.getList()).toBeNull();
    await letGo();
    const { id } = await created;

    letGo = await holdDatabase(dbName);
    const added = store.add('eggs');
    await aWhile();
    expect(names(store)).toEqual([]);
    await letGo();
    await added;
    expect(names(store)).toEqual(['eggs']);

    await store.close();
    store = start();
    expect(await store.known()).toMatchObject([{ id, onlyHere: true, items: [{ name: 'eggs' }] }]);
  });

  it('builds a change on those that are still being stored', async () => {
    const { server, dbName, start } = setup();
    server.seed(listId);
    const store = start();
    await store.open(listId);
    await store.idle();

    const letGo = await holdDatabase(dbName);
    const changes = [store.add('eggs'), store.add('Eggs'), store.add('Eggs', { quantity: 6 })];
    await aWhile();
    await letGo();
    const [first, same, amount] = await Promise.all(changes);
    expect([first.status, same.status, amount.status]).toEqual(['applied', 'merged', 'merged']);
    expect(same.itemId).toBe(first.itemId);
    expect(store.getList()?.items).toMatchObject([{ id: first.itemId, name: 'eggs', quantity: 6 }]);
    await store.idle();
    expect(server.items(listId)).toMatchObject([{ name: 'eggs', quantity: 6 }]);
  });

  it('forgets a change that is still being stored together with its list', async () => {
    const { server, dbName, start } = setup();
    server.seed(listId, ['milk']);
    let store = start();
    await store.open(listId);
    await store.idle();

    const letGo = await holdDatabase(dbName);
    const added = store.add('eggs');
    const forgotten = store.forget(listId);
    await aWhile();
    await letGo();
    await Promise.all([added, forgotten]);
    expect(names(store)).toEqual([]);
    expect(store.status().pendingOps).toBe(0);
    await store.close();
    store = start();
    expect(await store.known()).toEqual([]);
    expect(store.status().pendingOps).toBe(0);
  });

  it('still shows and sends a change the device has no room for', async () => {
    const { server, start, logged } = setup();
    server.seed(listId, ['milk']);
    const db = new MemoryLocalDb();
    db.putOps = () => Promise.reject(new DOMException('full', 'QuotaExceededError'));
    const store = start({ db });
    await store.open(listId);
    await store.idle();
    await store.add('eggs');
    expect(names(store)).toEqual(['milk', 'eggs']);
    expect(logged).toEqual(['a change could not be stored on this device; it lasts until the page is closed']);
    await store.idle();
    expect(serverNames(server)).toEqual(['milk', 'eggs']);
  });

  it('calls something stored when its transaction is complete, not when the request has succeeded', async () => {
    const { dbName } = setup();
    const db = await openLocalDb(dbName);
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction');
    const isComplete = async (write: () => Promise<void>): Promise<boolean> => {
      let complete = false;
      const written = write();
      (transaction.mock.results.at(-1)?.value as IDBTransaction).addEventListener('complete', () => {
        complete = true;
      });
      await written;
      return complete;
    };
    const list = { id: listId, version: null, items: [], removedIds: [], needsCreate: true };
    const op = { opId: 'o', type: 'add', itemId: 'i', name: 'eggs' } as const;
    expect(await isComplete(() => db.putList(list))).toBe(true);
    expect(await isComplete(() => db.putOps([{ opId: 'o', listId, seq: 1, at: '', op }]))).toBe(true);
    transaction.mockRestore();
    db.close();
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

  it.each([false, true])('takes over a list that never had an item, and makes it at the server (looked for before: %s)', async (isKnown) => {
    const { server, start } = setup();
    const store = start();
    if (isKnown) {
      await store.open(listId);
      await store.idle();
      expect(store.getList()?.missing).toBe(true);
    }
    await store.adopt(listId, [], []);
    await store.sync();
    expect(serverNames(server)).toEqual([]);
    expect(store.isOnlyHere(listId)).toBe(false);
  });
});
