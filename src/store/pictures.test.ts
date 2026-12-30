// Pictures of items in the synced store (CM-104, PLAN.md D24), against the fake server and IndexedDB.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCheckmeApi } from '../api/client';
import { FakeCheckmeServer } from '../test/fakeServer';
import { jpegBytes } from '../test/fakePictures';
import { openLocalDb } from './localDb';
import { earlierKey, openPicturesDb } from './picturesDb';
import { SyncedListStore } from './SyncedListStore';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
let server: FakeCheckmeServer;
let devices = 0;
let open: SyncedListStore[] = [];
let retries: (() => void)[] = [];

beforeEach(() => {
  server = new FakeCheckmeServer();
  retries = [];
});
afterEach(async () => {
  await Promise.all(open.splice(0).map((store) => store.close()));
  open = [];
});

const newDevice = (): string => `pictures-test-${++devices}`;

/** The app on a device; the same device again is a reload or another tab. */
async function start(device: string, id: string | null = listId, now?: () => string): Promise<SyncedListStore> {
  const store = new SyncedListStore({
    api: createCheckmeApi(server.baseUrl, server.fetch),
    db: openLocalDb(device),
    pictures: openPicturesDb(`${device}-pictures`),
    connectivity: null,
    now,
    setTimer: (run) => {
      retries.push(run);
      return () => {};
    },
    log: () => {},
  });
  open.push(store);
  if (id !== null) {
    await store.open(id);
    await store.idle();
  }
  return store;
}

const picture = (n: number): Blob => new Blob([jpegBytes(n)], { type: 'image/jpeg' });
const item = (store: SyncedListStore, name: string) => store.getList()?.items.find((x) => x.name === name);
const idOf = (store: SyncedListStore, name: string): string => item(store, name)?.id as string;
/** The last byte tells the pictures apart. */
async function shown(store: SyncedListStore, name: string): Promise<number | string | undefined> {
  const id = item(store, name)?.picture;
  if (id === undefined) {
    return undefined;
  }
  const loaded = await store.loadPicture(id);
  return loaded.state === 'ready' ? new Uint8Array(await loaded.picture.arrayBuffer()).at(-1) : loaded.state;
}
const calls = (method: string, part: string) => server.requests.filter((x) => x.method === method && x.path.includes(part));
async function idsOn(device: string, id: string): Promise<readonly string[]> {
  const db = await openPicturesDb(`${device}-pictures`);
  const ids = await db.idsOf(id);
  db.close();
  return ids;
}
/** The pictures of items the device has, without those of removed ones. */
const kept = async (device: string, id = listId) => (await idsOn(device, id)).filter((x) => earlierKey(x) === null);
/** The names of removed items the device has a picture of. */
const keptEarlier = async (device: string, id = listId) => (await idsOn(device, id)).flatMap((x) => earlierKey(x) ?? []).sort();
async function earlier(store: SyncedListStore, name: string): Promise<number | undefined | null> {
  const found = await store.findEarlierPicture(name);
  return found === null ? null : new Uint8Array(await found.arrayBuffer()).at(-1);
}
async function goOnline(store: SyncedListStore): Promise<void> {
  await store.idle();
  server.online = true;
  await store.sync();
}

describe('a picture given to an item', () => {
  it('offline is there after a reload, and is sent once with the connection back', async () => {
    server.seed(listId, ['milk']);
    const device = newDevice();
    const store = await start(device);
    server.online = false;
    expect((await store.setPicture(idOf(store, 'milk'), picture(1))).status).toBe('applied');
    expect(await shown(store, 'milk')).toBe(1);
    await store.close();

    const again = await start(device);
    expect(await shown(again, 'milk')).toBe(1);
    await goOnline(again);
    expect(server.pictureOf(listId, 'milk')).toEqual(jpegBytes(1));
    expect(again.status().pendingOps).toBe(0);
    expect(calls('PUT', '/pictures/')).toHaveLength(1);

    // Another device loads it once, and then has it offline too.
    const elsewhere = newDevice();
    const other = await start(elsewhere);
    expect(await Promise.all([shown(other, 'milk'), shown(other, 'milk')])).toEqual([1, 1]);
    await other.close();
    server.online = false;
    expect(await shown(await start(elsewhere), 'milk')).toBe(1);
    expect(calls('GET', '/pictures/')).toHaveLength(1);
  });

  it('is replaced and removed, here and at the server, and no item\'s stays on the device longer than the item', async () => {
    server.seed(listId, ['milk', 'bread']);
    const [device, elsewhere] = [newDevice(), newDevice()];
    const store = await start(device);
    const other = await start(elsewhere);
    await store.setPicture(idOf(store, 'milk'), picture(1));
    await store.setPicture(idOf(store, 'bread'), picture(2));
    await store.idle();
    await other.sync();
    expect([await shown(other, 'milk'), await shown(other, 'bread')]).toEqual([1, 2]);

    await store.setPicture(idOf(store, 'milk'), picture(3));
    await store.remove(idOf(store, 'bread'));
    await store.idle();
    await other.sync();
    expect(await shown(other, 'milk')).toBe(3);
    expect(server.pictureIds(listId)).toEqual([item(store, 'milk')?.picture]);
    expect(await kept(device)).toEqual(server.pictureIds(listId));
    expect(await kept(elsewhere)).toEqual(server.pictureIds(listId));

    expect((await store.setPicture(idOf(store, 'milk'), null)).status).toBe('applied');
    expect((await store.setPicture(idOf(store, 'milk'), null)).status).toBe('noop');
    await store.idle();
    await other.sync();
    expect(item(other, 'milk')).not.toHaveProperty('picture');
    expect([await kept(device), await kept(elsewhere), server.pictureIds(listId)]).toEqual([[], [], []]);
  });

  it('and replaced before it was sent is not uploaded', async () => {
    server.seed(listId, ['milk', 'bread', 'tea']);
    const device = newDevice();
    const store = await start(device);
    server.online = false;
    for (const name of ['milk', 'bread', 'tea']) {
      await store.setPicture(idOf(store, name), picture(1));
    }
    await store.setPicture(idOf(store, 'milk'), picture(2));
    await store.setPicture(idOf(store, 'bread'), null);
    await store.remove(idOf(store, 'tea'));
    expect(await kept(device)).toHaveLength(1);
    await goOnline(store);
    expect(calls('PUT', '/pictures/')).toHaveLength(1);
    expect(server.pictureOf(listId, 'milk')).toEqual(jpegBytes(2));
    expect(server.items(listId).map((x) => x.picture !== undefined)).toEqual([true, false]);
    expect(store.getList()?.refusedPictures).toBeUndefined();
    expect(store.status().pendingOps).toBe(0);
  });

  it('is not kept when the item is gone', async () => {
    server.seed(listId, ['milk']);
    const device = newDevice();
    const store = await start(device);
    const id = idOf(store, 'milk');
    await store.remove(id);
    expect((await store.setPicture(id, picture(1))).status).toBe('rejected');
    expect(await kept(device)).toEqual([]);
  });

  it('goes with a list that was made here offline', async () => {
    server.online = false;
    const device = newDevice();
    const store = await start(device, null);
    const { id } = await store.create();
    await store.add('milk');
    await store.setPicture(idOf(store, 'milk'), picture(1));
    await goOnline(store);
    expect(server.pictureOf(id, 'milk')).toEqual(jpegBytes(1));
  });
});

describe('sending pictures', () => {
  it('holds back neither other changes nor those of others when an upload fails', async () => {
    server.seed(listId, ['milk', 'bread']);
    const store = await start(newDevice());
    server.online = false;
    await store.setPicture(idOf(store, 'milk'), picture(1));
    await store.setState(idOf(store, 'bread'), 'done');
    server.apply(listId, [{ opId: crypto.randomUUID(), type: 'add', itemId: crypto.randomUUID(), name: 'eggs' }]);
    server.fail('PUT', /pictures/, 503);
    await goOnline(store);
    expect(server.items(listId).map((x) => `${x.name} ${x.state}`)).toEqual(['milk outstanding', 'bread done', 'eggs outstanding']);
    expect(item(store, 'eggs')).toBeDefined();
    expect(await shown(store, 'milk')).toBe(1);
    expect(store.status().pendingOps).toBe(1);
    expect(store.status().failures).toBeGreaterThan(0); // tried again later
    retries.at(-1)?.();
    await store.idle();
    expect(server.pictureOf(listId, 'milk')).toEqual(jpegBytes(1));
    expect(store.status().pendingOps).toBe(0);
  });

  it('lets a change made during an upload go before the next picture', async () => {
    server.seed(listId, ['milk', 'bread']);
    const store = await start(newDevice());
    server.online = false;
    await store.setPicture(idOf(store, 'milk'), picture(1));
    await store.setPicture(idOf(store, 'bread'), picture(2));
    await store.idle();
    server.online = true;
    server.requests.length = 0;
    const { fetch } = server;
    let ticked = false;
    const api = createCheckmeApi(server.baseUrl, async (request) => {
      if (!ticked && request.method === 'PUT') {
        ticked = true;
        await store.setState(idOf(store, 'bread'), 'done');
      }
      return fetch(request);
    });
    (store as unknown as { api: typeof api }).api = api;
    await store.sync();
    await store.idle();
    const sent = server.requests
      .filter((x) => x.method !== 'GET')
      .map((x) => (x.method === 'PUT' ? 'upload' : (x.body as { ops: { type: string }[] }).ops.map((op) => op.type).join()));
    expect(sent).toEqual(['upload', 'setPicture', 'setState', 'upload', 'setPicture']);
  });

  it.each(['PUT', 'POST'])('again after the answer to a %s got lost leaves one picture', async (method) => {
    server.seed(listId, ['milk']);
    const store = await start(newDevice());
    server.loseResponse(method, method === 'PUT' ? /pictures/ : /ops$/);
    await store.setPicture(idOf(store, 'milk'), picture(1));
    await store.idle();
    expect(store.status().pendingOps).toBe(1);
    retries.at(-1)?.();
    await store.idle();
    expect(store.status().pendingOps).toBe(0);
    expect(server.pictureIds(listId)).toHaveLength(1);
    expect(server.version(listId)).toBe(2);
    expect(await shown(store, 'milk')).toBe(1);
    expect(store.getList()?.refusedPictures).toBeUndefined();
  });

  it('says so when the list has no room, and the item keeps the picture it had', async () => {
    server.seed(listId, ['milk', 'bread']);
    server.givePicture(listId, 'milk', jpegBytes(1));
    server.maxPictureBytes = 9;
    const device = newDevice();
    const store = await start(device);
    expect(await shown(store, 'milk')).toBe(1);
    await store.setPicture(idOf(store, 'milk'), picture(2));
    await store.idle();
    expect(store.getList()?.refusedPictures).toEqual([{ itemId: idOf(store, 'milk'), reason: 'full' }]);
    expect(store.refusedItems(listId)).toEqual(new Set([idOf(store, 'milk')]));
    expect(await shown(store, 'milk')).toBe(1); // loaded again
    expect(await kept(device)).toEqual(server.pictureIds(listId));
    expect(store.status()).toMatchObject({ pendingOps: 0, failures: 0 });
    store.dismissRefusedPictures();
    expect(store.getList()).not.toHaveProperty('refusedPictures');
  });

  it('says no more that the server did not take one once the item gets another or none', async () => {
    server.seed(listId, ['milk', 'bread']);
    server.maxPictureBytes = 0;
    const store = await start(newDevice());
    for (const name of ['milk', 'bread']) {
      await store.setPicture(idOf(store, name), picture(1));
      await store.idle();
    }
    expect(store.getList()?.refusedPictures).toHaveLength(2);
    await store.setPicture(idOf(store, 'milk'), null);
    expect(store.getList()?.refusedPictures).toEqual([{ itemId: idOf(store, 'bread'), reason: 'full' }]);
    server.maxPictureBytes = 1000;
    await store.setPicture(idOf(store, 'bread'), picture(2));
    await store.idle();
    expect(store.getList()).not.toHaveProperty('refusedPictures');
    expect(server.pictureOf(listId, 'bread')).toEqual(jpegBytes(2));
  });

  it('is for the list it was taken for, also when another one is open by then', async () => {
    const otherId = '354aff23-20dd-4438-a07c-1569d28eb70e';
    server.seed(listId, ['milk']);
    server.seed(otherId, ['nails']);
    const store = await start(newDevice());
    const milkId = idOf(store, 'milk');
    await store.open(otherId);
    await store.idle();
    expect((await store.setPicture(milkId, picture(1), listId)).status).toBe('applied');
    await store.idle();
    expect(server.pictureOf(listId, 'milk')).toEqual(jpegBytes(1));
    expect(store.getList()?.id).toBe(otherId);
  });

  it('does not block the list where the server refuses the picture, or knows no pictures yet', async () => {
    server.seed(listId, ['milk']);
    const store = await start(newDevice());
    await store.setPicture(idOf(store, 'milk'), new Blob(['<!doctype html>'], { type: 'image/jpeg' }));
    await store.idle();
    expect(store.getList()?.refusedPictures).toEqual([{ itemId: idOf(store, 'milk'), reason: 'other' }]);

    server.fail('PUT', /pictures/, 404, { times: 100 });
    server.fail('POST', /ops$/, 400);
    await store.setPicture(idOf(store, 'milk'), picture(1));
    await store.idle();
    expect(store.status()).toMatchObject({ pendingOps: 0, failures: 0 });
    expect(item(store, 'milk')).not.toHaveProperty('picture');
    expect(store.getList()?.refusedPictures).toHaveLength(1);
    await store.add('eggs');
    await store.idle();
    expect(server.items(listId).map((x) => x.name)).toEqual(['milk', 'eggs']);
  });
});

describe('loading a picture', () => {
  it('that is gone at the server says so, and one that cannot be loaded now is asked for again', async () => {
    server.seed(listId, ['milk']);
    server.givePicture(listId, 'milk', jpegBytes(1));
    const store = await start(newDevice());
    server.fail('GET', /pictures/, 429);
    expect(await shown(store, 'milk')).toBe('unavailable');
    server.online = false;
    expect(await shown(store, 'milk')).toBe('unavailable');
    server.online = true;
    expect(await shown(store, 'milk')).toBe(1);
    expect(await store.loadPicture(crypto.randomUUID())).toEqual({ state: 'missing' });
  });
});

describe('the pictures on the device', () => {
  it('stay when another tab, which does not know of one yet, catches up', async () => {
    server.seed(listId, ['milk']);
    const device = newDevice();
    const [tab, other] = [await start(device), await start(device)];
    server.online = false;
    await tab.setPicture(idOf(tab, 'milk'), picture(1));
    server.online = true;
    await other.sync();
    expect(await kept(device)).toHaveLength(1);
    await tab.sync();
    expect(server.pictureOf(listId, 'milk')).toEqual(jpegBytes(1));
  });

  it('go with a list nobody here may open any more, also when a closed page left them', async () => {
    server.seed(listId, ['milk']);
    server.givePicture(listId, 'milk', jpegBytes(1));
    const device = newDevice();
    const store = await start(device);
    await shown(store, 'milk');
    expect(await kept(device)).toHaveLength(1);
    server.fail('GET', /changes/, 404, { code: 'not_found' });
    await store.sync();
    expect(await kept(device)).toEqual([]);

    const lost = crypto.randomUUID();
    const db = await openPicturesDb(`${device}-pictures`);
    await db.put({ id: crypto.randomUUID(), listId: lost, type: 'image/jpeg', bytes: jpegBytes(1).buffer });
    db.close();
    await start(device);
    await expect.poll(() => kept(device, lost)).toEqual([]);
  });
});

describe('the picture of a removed item', () => {
  it('stays on each device that has it for an item of the same name, also after a reload, and not on the server', async () => {
    server.seed(listId, ['Muesli']);
    server.givePicture(listId, 'Muesli', jpegBytes(1));
    const [device, elsewhere, without] = [newDevice(), newDevice(), newDevice()];
    const store = await start(device);
    const other = await start(elsewhere);
    const never = await start(without);
    await shown(store, 'Muesli');
    await shown(other, 'Muesli');
    await store.remove(idOf(store, 'Muesli'));
    await store.idle();
    await other.sync();
    await never.sync();
    expect(server.pictureIds(listId)).toEqual([]);
    await store.close();

    const again = await start(device);
    expect([await earlier(again, ' muesli '), await earlier(other, 'Muesli'), await earlier(again, 'milk')]).toEqual([1, 1, null]);
    expect(await earlier(never, 'Muesli')).toBeNull(); // it was never shown there
    expect(await keptEarlier(device)).toEqual(['muesli']);
  });

  it('is not lost when the removal and the sync pass after it keep it at the same moment', async () => {
    server.seed(listId, Array.from({ length: 10 }, (_, i) => `item ${i}`));
    const store = await start(newDevice(), listId, () => '2026-12-30T12:00:00.000Z');
    for (let i = 0; i < 10; i += 1) {
      await store.setPicture(idOf(store, `item ${i}`), picture(i));
      await store.idle();
      await store.remove(idOf(store, `item ${i}`));
      await store.idle();
      expect(await earlier(store, `item ${i}`)).toBe(i);
    }
  });

  it('is forgotten once an item of the name has one, or had it removed on purpose', async () => {
    server.seed(listId, ['milk']);
    const device = newDevice();
    const store = await start(device);
    await store.setPicture(idOf(store, 'milk'), picture(1));
    await store.remove(idOf(store, 'milk'));
    await store.idle();
    expect(await earlier(store, 'milk')).toBe(1);
    await store.add('milk');
    await store.setPicture(idOf(store, 'milk'), (await store.findEarlierPicture('milk')) as Blob);
    await store.idle();
    expect(server.pictureOf(listId, 'milk')).toEqual(jpegBytes(1));
    expect(await keptEarlier(device)).toEqual([]);
    await store.setPicture(idOf(store, 'milk'), null);
    await store.remove(idOf(store, 'milk'));
    await store.idle();
    expect(await idsOn(device, listId)).toEqual([]);
  });

  it('is the last one of its name, and only the newest twenty names have one', async () => {
    const names = Array.from({ length: 22 }, (_, i) => `item ${i}`);
    server.seed(listId, names);
    const device = newDevice();
    const store = await start(device);
    server.online = false;
    for (const [i, name] of names.entries()) {
      await store.setPicture(idOf(store, name), picture(i));
      await store.remove(idOf(store, name));
      await new Promise((resolve) => setTimeout(resolve, 2)); // they are told apart by the time
    }
    expect(await keptEarlier(device)).toHaveLength(20);
    expect([await earlier(store, 'item 1'), await earlier(store, 'item 2'), await earlier(store, 'item 21')]).toEqual([null, 2, 21]);
    await store.add('item 21');
    const id = idOf(store, 'item 21');
    await store.setPicture(id, picture(50));
    await store.remove(id);
    expect(await earlier(store, 'item 21')).toBe(50);
    expect(await keptEarlier(device)).toHaveLength(20);
  });

  it('goes at once on a list no server has, and with its list on any other', async () => {
    server.online = false;
    const device = newDevice();
    const store = await start(device, null);
    const { id } = await store.create();
    await store.add('milk');
    await store.setPicture(idOf(store, 'milk'), picture(1));
    await store.remove(idOf(store, 'milk'));
    expect(await earlier(store, 'milk')).toBeNull();
    expect(await idsOn(device, id)).toEqual([]);

    server.seed(listId, ['bread']);
    server.online = true;
    await store.open(listId);
    await store.idle();
    await store.setPicture(idOf(store, 'bread'), picture(2));
    await store.remove(idOf(store, 'bread'));
    await store.idle();
    expect(await keptEarlier(device)).toEqual(['bread']);
    await store.forget(listId);
    expect(await idsOn(device, listId)).toEqual([]);
  });
});
