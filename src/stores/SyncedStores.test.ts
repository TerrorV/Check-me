import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeCheckmeServer, sectionId } from '../test/fakeServer';
import { holdDatabase } from '../test/holdDatabase';
import { device } from '../test/storesSetup';
import type { SyncedStores } from './SyncedStores';

const storeId = '254aff23-20dd-4438-a07c-1569d28eb70e';

let server: FakeCheckmeServer;
let devices: ReturnType<typeof device>[];
const newDevice = () => {
  const one = device(server);
  devices.push(one);
  return one;
};

const view = (stores: SyncedStores, id = storeId) => stores.getStores()?.find((x) => x.id === id);
const sections = (stores: SyncedStores, id = storeId) => view(stores, id)?.sections.map((x) => x.name);
const onServer = (id = storeId) => server.storeContent(id)?.sections.map((x) => x.name);
const reads = () => server.requests.filter((x) => x.method === 'GET');

beforeEach(() => {
  server = new FakeCheckmeServer();
  devices = [];
});

afterEach(async () => {
  await Promise.all(devices.map((x) => x.closeAll()));
});

describe('SyncedStores', () => {
  it('keeps a store made and edited offline over a reload, and sends it in order once online', async () => {
    const phone = newDevice();
    phone.goOffline();
    let stores = phone.start();
    const id = await stores.create(' Lidl ');
    await stores.addSection(id, 'Bakery');
    await stores.addSection(id, 'Dairy');
    const dairy = view(stores, id)?.sections[1].id as string;
    await stores.change(id, { type: 'moveSection', sectionId: dairy, beforeSectionId: view(stores, id)?.sections[0].id });
    await stores.change(id, { type: 'renameStore', name: 'Lidl Mladost' });
    await stores.idle();
    expect(sections(stores, id)).toEqual(['Dairy', 'Bakery']);
    await stores.close();

    stores = phone.start(); // reload, still offline
    await stores.show({ id });
    expect(view(stores, id)).toMatchObject({ name: 'Lidl Mladost', state: 'ready', onlyHere: true, unsent: 4 });
    expect(sections(stores, id)).toEqual(['Dairy', 'Bakery']);
    expect(server.requests).toEqual([]);

    await phone.goOnline();
    expect(server.storeContent(id)?.name).toBe('Lidl Mladost');
    expect(onServer(id)).toEqual(['Dairy', 'Bakery']);
    expect(server.requests.map((x) => `${x.method} ${x.path.replace(id, 'ID')}`)).toEqual([
      'POST /api/v2/stores',
      'POST /api/v2/stores/ID/ops',
      'GET /api/v2/stores/ID',
    ]);
    expect(server.requests[0].body).toEqual({ id, name: 'Lidl' });
    expect(view(stores, id)).toMatchObject({ onlyHere: false, unsent: 0, refused: [] });
    await stores.close();

    stores = phone.start(); // another reload: nothing is sent again
    await stores.show({ id });
    expect(server.requests.filter((x) => x.method === 'POST')).toHaveLength(2);
    expect(sections(stores, id)).toEqual(['Dairy', 'Bakery']);
  });

  it('shows a new store and a change once they are stored on the device, and not before', async () => {
    /** Time enough for everything that does not wait for the device. */
    const aWhile = () => new Promise((resolve) => setTimeout(resolve, 50));
    const phone = newDevice();
    phone.goOffline();
    let stores = phone.start();
    await stores.show('all'); // the database is there
    let letGo = await holdDatabase(phone.dbName);
    const created = stores.create('Lidl', storeId);
    await aWhile();
    expect(stores.getStores()).toEqual([]);
    await letGo();
    await created;
    expect(view(stores)).toMatchObject({ name: 'Lidl', onlyHere: true });

    letGo = await holdDatabase(phone.dbName);
    const changes = [stores.addSection(storeId, 'Bakery'), stores.addSection(storeId, 'Bakery'), stores.addSection(storeId, 'Dairy')];
    await aWhile();
    expect(sections(stores)).toEqual([]);
    expect(stores.unsent()).toBe(3); // the store and two sections
    await letGo();
    expect((await Promise.all(changes)).map((x) => x.status)).toEqual(['applied', 'rejected', 'applied']);
    expect(sections(stores)).toEqual(['Bakery', 'Dairy']);
    await stores.close();

    stores = phone.start();
    await stores.show('all');
    expect(sections(stores)).toEqual(['Bakery', 'Dairy']);
  });

  it('forgets a change that is still being stored together with its store', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const phone = newDevice();
    let stores = phone.start();
    await stores.show({ id: storeId });
    await stores.show(null);
    const letGo = await holdDatabase(phone.dbName);
    const added = stores.addSection(storeId, 'Dairy');
    const forgotten = stores.forget(storeId);
    await letGo();
    await Promise.all([added, forgotten]);
    expect(stores.getStores()).toEqual([]);
    expect(stores.unsent()).toBe(0);
    await stores.close();
    stores = phone.start();
    await stores.show('all');
    expect(stores.getStores()).toEqual([]);
    expect(stores.unsent()).toBe(0);
    expect(onServer()).toEqual(['Bakery']);
  });

  it('sends what is left from last time on every start, without opening the store', async () => {
    server.seedStore(storeId, 'Lidl');
    const phone = newDevice();
    const stores = phone.start();
    await stores.show({ id: storeId });
    phone.goOffline();
    await stores.addSection(storeId, 'Bakery');
    await stores.close();
    await phone.goOnline();

    phone.start();
    await expect.poll(() => onServer()).toEqual(['Bakery']);
  });

  it('reads with If-None-Match when shown, on refresh and on `online`, and only what is on screen', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const phone = newDevice();
    const stores = phone.start();
    await stores.show({ id: storeId });
    expect(reads().map((x) => x.ifNoneMatch)).toEqual([undefined]);
    const before = stores.getStores();

    await stores.refresh();
    await phone.goOnline();
    expect(reads().map((x) => x.ifNoneMatch)).toEqual([undefined, '"1"', '"1"']);
    expect(stores.getStores()).toBe(before); // 304: nothing to draw again

    server.changeStore(storeId, { type: 'addSection', sectionId: sectionId(9), name: 'Drinks' });
    await stores.refresh();
    expect(sections(stores)).toEqual(['Bakery', 'Drinks']);
    await stores.refresh();
    expect(reads().at(-1)?.ifNoneMatch).toBe('"2"');

    await stores.show(null);
    const count = reads().length;
    await stores.refresh();
    expect(reads()).toHaveLength(count);
    await stores.show('all');
    expect(reads()).toHaveLength(count + 1);
  });

  it('two devices edit at the same time and end up with the same store', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks']);
    const phone = newDevice();
    const tablet = newDevice();
    const a = phone.start();
    const b = tablet.start();
    await a.show({ id: storeId });
    await b.show({ id: storeId });

    phone.goOffline();
    tablet.goOffline();
    await a.change(storeId, { type: 'moveSection', sectionId: sectionId(3), beforeSectionId: sectionId(1) });
    await a.addSection(storeId, 'Frozen');
    await b.change(storeId, { type: 'renameSection', sectionId: sectionId(3), name: 'Beer' });
    await b.change(storeId, { type: 'removeSection', sectionId: sectionId(2) });
    await b.addSection(storeId, 'frozen'); // the same as on the other device: nothing is lost, nothing is said
    expect(sections(a)).toEqual(['Drinks', 'Bakery', 'Dairy', 'Frozen']);
    expect(sections(b)).toEqual(['Bakery', 'Beer', 'frozen']);

    await phone.goOnline();
    await tablet.goOnline();
    await a.refresh();
    expect(onServer()).toEqual(['Beer', 'Bakery', 'Frozen']);
    for (const stores of [a, b]) {
      expect(sections(stores)).toEqual(onServer());
      expect(view(stores)).toMatchObject({ unsent: 0, refused: [] });
    }
  });

  it('drops an op the server rejects, says so until it is dismissed, also after a reload', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks']);
    const phone = newDevice();
    let stores = phone.start();
    await stores.show({ id: storeId });
    phone.goOffline();
    await stores.change(storeId, { type: 'renameSection', sectionId: sectionId(1), name: 'Bread' });
    await stores.change(storeId, { type: 'moveSection', sectionId: sectionId(1), beforeSectionId: sectionId(3) });
    await stores.change(storeId, { type: 'removeSection', sectionId: sectionId(2) });
    await stores.addSection(storeId, 'Frozen');
    server.changeStore(storeId, { type: 'renameSection', sectionId: sectionId(3), name: 'bread' });
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(2) });

    await phone.goOnline();
    // The other ops went through.
    expect(onServer()).toEqual(['Bakery', 'bread', 'Frozen']);
    expect(sections(stores)).toEqual(['Bakery', 'bread', 'Frozen']);
    const refused = [{ type: 'renameSection', name: 'Bread', reason: 'name_taken' }];
    expect(view(stores)).toMatchObject({ unsent: 0, refused });

    await stores.close();
    stores = phone.start();
    await stores.show({ id: storeId });
    expect(view(stores)).toMatchObject({ refused });
    await stores.dismissRefused(storeId);
    await stores.close();
    stores = phone.start();
    await stores.show({ id: storeId });
    expect(view(stores)?.refused).toEqual([]);
  });

  it('still reports a rejected op whose first answer was lost', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const phone = newDevice();
    const stores = phone.start();
    await stores.show({ id: storeId });
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(1) });
    server.loseResponse('POST', /\/ops$/);
    await stores.change(storeId, { type: 'renameSection', sectionId: sectionId(1), name: 'Bread' });
    await stores.idle();
    expect(view(stores)).toMatchObject({ unsent: 1, refused: [] });

    await phone.goOnline(); // sent again: the server says `duplicate`, with the reason of the first time
    expect(view(stores)).toMatchObject({ unsent: 0, sections: [], refused: [{ name: 'Bread', reason: 'not_found' }] });
  });

  it('names the section whose aisle the server did not take, unless it was to have none', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks']);
    server.changeStore(storeId, { type: 'setAisle', sectionId: sectionId(2), aisle: 1 });
    const phone = newDevice();
    const stores = phone.start();
    await stores.show({ id: storeId });
    phone.goOffline();
    await stores.change(storeId, { type: 'setAisle', sectionId: sectionId(1), aisle: 2 });
    await stores.change(storeId, { type: 'setAisle', sectionId: sectionId(2) });
    await stores.change(storeId, { type: 'setAisle', sectionId: sectionId(3), aisle: 3 });
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(1) });
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(2) });
    await phone.goOnline();
    expect(view(stores)).toMatchObject({ unsent: 0, refused: [{ type: 'setAisle', name: 'Bakery', reason: 'not_found' }] });
    expect(view(stores)?.sections).toEqual([{ id: sectionId(3), name: 'Drinks', aisle: 3 }]);
  });

  it('drops only the op the server calls malformed', async () => {
    server.seedStore(storeId, 'Lidl');
    const phone = newDevice();
    const stores = phone.start();
    await stores.show({ id: storeId });
    phone.goOffline();
    await stores.addSection(storeId, 'Bakery');
    await stores.addSection(storeId, 'Dairy');
    server.fail('POST', /\/ops$/, 400, { times: 2 }); // the batch, then its first op
    await phone.goOnline();
    expect(sections(stores)).toEqual(['Dairy']);
    expect(view(stores)?.refused).toMatchObject([{ type: 'addSection', name: 'Bakery' }]);
  });

  it('adds several sections in one go, without the names that are there', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const stores = newDevice().start();
    await stores.show({ id: storeId });
    const results = await stores.addSections(storeId, ['Dairy', 'bakery', 'DAIRY', 'Drinks']);
    expect(results.map((x) => x.status)).toEqual(['applied', 'rejected', 'rejected', 'applied']);
    await stores.idle();
    expect(onServer()).toEqual(['Bakery', 'Dairy', 'Drinks']);
    expect(server.requests.filter((x) => x.method === 'POST')).toHaveLength(1);
  });

  it('queues nothing for a change that cannot be done or changes nothing', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const phone = newDevice();
    const stores = phone.start();
    await stores.show({ id: storeId });
    expect(await stores.addSection(storeId, 'bakery')).toEqual({ status: 'rejected', reason: 'name_taken' });
    expect(await stores.change(storeId, { type: 'renameStore', name: 'Lidl' })).toEqual({ status: 'noop' });
    await stores.idle();
    expect(server.requests.filter((x) => x.method === 'POST')).toEqual([]);
  });

  it('creates a store once when the answer to the first try was lost', async () => {
    const phone = newDevice();
    const stores = phone.start();
    server.loseResponse('POST', /\/stores$/);
    const id = await stores.create('Lidl');
    await stores.idle();
    expect(view(stores, id)).toMatchObject({ onlyHere: true });
    await stores.addSection(id, 'Bakery'); // now the server says 409: it is there already
    await stores.idle();
    expect(view(stores, id)).toMatchObject({ state: 'ready', onlyHere: false, unsent: 0 });
    expect(onServer(id)).toEqual(['Bakery']);
  });

  it('retries a failure with backoff, or when the server says', async () => {
    server.seedStore(storeId, 'Lidl');
    const phone = newDevice();
    const stores = phone.start();
    server.fail('GET', /\/stores\//, 500);
    await stores.show({ id: storeId });
    expect(view(stores)?.state).toBe('unreachable');
    expect(phone.timers.at(-1)?.ms).toBe(100);
    server.fail('GET', /\/stores\//, 429, { retryAfter: '7' });
    phone.timers.at(-1)?.run();
    await stores.idle();
    expect(phone.timers.at(-1)?.ms).toBe(7_000);
    phone.timers.at(-1)?.run();
    await stores.idle();
    expect(view(stores)).toMatchObject({ state: 'ready', name: 'Lidl' });
  });

  it('does not keep a store the server does not know, and does not retry it', async () => {
    const phone = newDevice();
    let stores = phone.start();
    await stores.show({ id: storeId });
    expect(view(stores)?.state).toBe('unknown');
    expect(phone.timers).toEqual([]);
    server.seedStore(storeId, 'Lidl'); // the device that made it is online now
    await stores.refresh();
    expect(view(stores)?.state).toBe('ready');

    server.deleteStore(storeId);
    await stores.addSection(storeId, 'Bakery');
    await stores.idle();
    expect(view(stores)).toMatchObject({ state: 'ready', gone: true, unsent: 1 });

    const other = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
    await stores.show({ id: other });
    await stores.close();
    stores = phone.start();
    await stores.refresh();
    expect(stores.getStores()?.map((x) => x.id)).toEqual([storeId]);
  });

  it('forgets a store with its unsent changes; it stays on the server', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const phone = newDevice();
    let stores = phone.start();
    await stores.show({ id: storeId });
    phone.goOffline();
    await stores.addSection(storeId, 'Dairy');
    await stores.forget(storeId);
    expect(stores.getStores()).toEqual([]);
    await phone.goOnline();
    await stores.close();
    stores = phone.start();
    await stores.refresh();
    expect(stores.getStores()).toEqual([]);
    expect(onServer()).toEqual(['Bakery']);
  });

  it('does not bring a store back that is forgotten while it is being read', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const phone = newDevice();
    let stores = phone.start();
    await stores.show({ id: storeId });
    server.changeStore(storeId, { type: 'renameStore', name: 'Aldi' });
    const reading = stores.refresh();
    await stores.forget(storeId);
    await reading;
    await stores.close();
    stores = phone.start();
    await stores.refresh();
    expect(stores.getStores()).toEqual([]);
  });

  it('says that a store is for members only to someone who is not signed in, and does not try again', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const phone = newDevice();
    const stores = phone.start({ signedOut: true });
    server.fail('GET', /stores/, 401, { code: 'signed_out' });
    await stores.show({ id: storeId });
    expect(view(stores)).toMatchObject({ state: 'membersOnly', gone: false });
    await stores.refresh(); // open again
    expect(view(stores)).toMatchObject({ state: 'ready', gone: false });
    server.fail('POST', /ops/, 401, { code: 'signed_out' });
    await stores.addSection(storeId, 'Dairy');
    await stores.idle();
    expect(view(stores)).toMatchObject({ state: 'ready', gone: true, unsent: 1 });
    expect(phone.timers).toEqual([]);
  });

  it('waits without trying again while a new store is in no household', async () => {
    const phone = newDevice();
    const stores = phone.start();
    server.fail('POST', /stores$/, 403, { code: 'not_registered' });
    expect(await stores.create('Lidl', storeId)).toBe(storeId);
    await stores.idle();
    expect(view(stores)?.onlyHere).toBe(true);
    expect(phone.timers).toEqual([]);
    await stores.refresh();
    expect(view(stores)?.onlyHere).toBe(false);
    expect(server.storeContent(storeId)?.name).toBe('Lidl');
  });

  it('asks the server about a store on screen that nobody here may open any more', async () => {
    server.seedStore(storeId, 'Lidl');
    const stores = newDevice().start();
    await stores.show({ id: storeId });
    server.fail('GET', /stores/, 404, { code: 'not_found' });
    await stores.drop(storeId);
    expect(view(stores)).toMatchObject({ state: 'unknown', name: '' });
  });

  it('works without IndexedDB, until the page is reloaded', async () => {
    const { openStoresDb } = await import('./storesDb');
    const db = await openStoresDb('unused', {
      open: () => {
        throw new DOMException('no', 'SecurityError');
      },
    } as unknown as IDBFactory);
    expect(await db.load()).toEqual({ stores: [], outbox: [] });
  });
});
