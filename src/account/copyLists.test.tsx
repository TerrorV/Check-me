// Copying the lists of the device to a household after signing in (CM-102, PLAN.md D24), in the whole app with the real
// stores on IndexedDB and a fake gateway. A copy that breaks off is followed by a new page load, as after closing the app.
import { describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey } from '../i18n/languages';
import { lastListKey, readLastListId } from '../routing/lastList';
import type { Item } from '../store/types';
import { button, choose, confirm, freshBrowserPerTest, gateway, goTo, item, openPage, signInAs, signInButton, user } from '../test/accountPages';
import { openPicturesDb } from '../store/picturesDb';
import { jpegBytes } from '../test/fakePictures';
import { openDeviceData } from './deviceData';
import { readDeviceLists } from './deviceStorage';

const title = 'Copy the lists of this device?';
const offline = 'The server cannot be reached. Check the connection and try again.';

freshBrowserPerTest();

type Page = ReturnType<typeof openPage>;

const dialog = (name = title) => screen.findByRole('dialog', { name });
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
/** What has to be the same before and after; the server has its own times. */
const plain = (items: readonly Item[]) => items.map(({ id, name, state, quantity, unit, barcode, picture }) => ({ id, name, state, quantity, unit, barcode, picture }));
const deviceIds = async () => (await readDeviceLists()).filter((list) => list.items.length > 0).map((list) => list.id);
const check = (page: Page) => act(() => page.account.check());

/** A list made with nobody signed in, with everything a list can have; `more` items for more changes than one call takes. */
async function makeList(more = 0): Promise<{ readonly id: string; readonly items: ReturnType<typeof plain> }> {
  // Without a page, which would draw every change.
  const data = openDeviceData(gateway.checkme.baseUrl, null, () => Promise.reject(new Error('No request is made for it')));
  const { store } = data;
  const { id } = await store.create();
  await store.add('milk', { quantity: 2, unit: 'l' }, '4006381333931');
  const bread = await store.add('bread');
  const tea = await store.add('tea', { quantity: 0.125, unit: 'kg' });
  const salt = await store.add('salt');
  await store.setState(bread.itemId, 'done');
  await store.rename(tea.itemId, 'green tea');
  await store.setBarcode(tea.itemId, '01234567');
  await store.remove(salt.itemId);
  await store.add('salt', { quantity: 1 });
  await store.setQuantity(tea.itemId, null);
  for (let i = 0; i < more; i += 1) {
    const { itemId } = await store.add(`item ${i}`, { quantity: i + 1, unit: 'pcs' });
    await store.setState(itemId, 'done');
  }
  data.close();
  const list = (await readDeviceLists()).find((x) => x.id === id);
  return { id, items: plain(list?.items ?? []) };
}

/** Ana, in a household, signs in on a device with one list. */
async function signInWithList(more = 0) {
  const home = gateway.household('Home', ['Ana']);
  const list = await makeList(more);
  const page = await signInAs('Ana');
  await dialog();
  return { home, list, page };
}

async function isCopied(home: string, list: Awaited<ReturnType<typeof makeList>>): Promise<void> {
  await waitFor(async () => expect(await deviceIds()).toEqual([]), { timeout: 5000 });
  expect(plain(gateway.checkme.items(list.id))).toEqual(list.items);
  expect(gateway.documentsOf(home).map((x) => x.id)).toEqual([list.id]);
}

describe('after signing in', () => {
  it('offers to copy the lists of the device, and moves them with all that is on them', async () => {
    const home = gateway.household('Home', ['Ana']);
    const first = await makeList();
    const second = await makeList(1);
    localStorage.setItem(lastListKey, first.id);
    const device = openPage('');
    await item('milk 2 l');
    await user.click(await button('New list')); // stays empty and is not offered
    await waitFor(() => expect(readLastListId()).not.toBe(first.id));
    localStorage.setItem(lastListKey, first.id);
    expect(first.items.map((x) => [x.name, x.state, x.quantity, x.unit, x.barcode])).toEqual([
      ['milk', 'outstanding', 2, 'l', '4006381333931'],
      ['bread', 'done', undefined, undefined, undefined],
      ['green tea', 'outstanding', undefined, undefined, '01234567'],
      ['salt', 'outstanding', 1, undefined, undefined],
    ]);
    const page = await signInAs('Ana', device);

    const asked = await dialog();
    expect(within(asked).getByText('Only this device has these lists. Copied to Home, all its members can see and change them.')).toBeInTheDocument();
    expect(within(asked).getByText('After that, this device shows them only while you are signed in.')).toBeInTheDocument();
    expect(within(asked).getAllByRole('checkbox')).toHaveLength(2);
    expect(gateway.writes()).toEqual([]);
    const names = within(asked).getAllByRole('textbox');
    expect(names[0]).toHaveValue(names[0].getAttribute('aria-label')?.replace('Name for: ', ''));
    const field = within(asked).getByLabelText('Name for: milk, green tea, salt and 1 more');
    await user.clear(field);
    await user.type(field, ' Groceries ');
    await user.click(await button('Copy'));

    await noDialog();
    expect(await screen.findByRole('link', { name: /^Groceries/ })).toBeInTheDocument();
    expect(plain(gateway.checkme.items(first.id))).toEqual(first.items);
    expect(plain(gateway.checkme.items(second.id))).toEqual(second.items);
    expect(gateway.documentsOf(home)).toEqual(
      expect.arrayContaining([
        { id: first.id, kind: 'list', name: 'Groceries', access: 'members', feedsInventory: false, ended: false },
        { id: second.id, kind: 'list', name: 'milk, green tea, salt and 2 more', access: 'members', feedsInventory: false, ended: false },
      ]),
    );
    expect(await deviceIds()).toEqual([]);
    expect(page.account.getState().toCopy).toEqual([]);
    page.close();

    // Once: a new page does not ask again, and signing out leaves nothing that is a copy.
    const next = openPage('');
    await next.started;
    await check(next);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await choose('Sign out');
    await confirm('Sign out');
    await signInButton();
    await goTo('Lists');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/only for members/)).not.toBeInTheDocument();
    expect([first.id, second.id]).not.toContain(readLastListId(null));
    const calls = gateway.writes().length;
    await signInAs('Ana', next);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(gateway.writes()).toHaveLength(calls);
  });

  it('opens the list when it was only one', async () => {
    const { home, list } = await signInWithList();
    await user.click(await button('Copy'));
    await item('milk 2 l');
    expect(window.location.hash).toBe(`#/l/${list.id}`);
    expect(await item('bread')).toBeChecked();
    await isCopied(home, list);
  });

  it('lets one choose the household and leave lists out', async () => {
    gateway.household('Home', ['Ana']);
    const cabin = gateway.household('Cabin', ['Ana']);
    const first = await makeList();
    const second = await makeList(1);
    await signInAs('Ana');
    const asked = await dialog();
    expect(within(asked).getByRole('radio', { name: 'Home' })).toBeChecked();
    await user.click(within(asked).getByRole('radio', { name: 'Cabin' }));
    const boxes = within(asked).getAllByRole('checkbox');
    await user.click(boxes[0]);
    await user.click(boxes[1]);
    await user.click(await button('Copy'));
    expect(await screen.findByText('Choose at least one list.')).toBeInTheDocument();
    expect(gateway.writes()).toEqual([]);
    await user.click(within(asked).getByRole('checkbox', { name: 'milk, green tea, salt and 1 more' }));
    await user.click(await button('Copy'));
    await noDialog();
    await item('milk 2 l');
    expect(gateway.documentsOf(cabin).map((x) => x.id)).toEqual([first.id]);
    expect(await deviceIds()).toEqual([second.id]);
  });

  it('makes a household for someone who has none, one also when an answer gets lost', async () => {
    const list = await makeList();
    const page = await signInAs('Ana');
    expect(within(await dialog()).getByText(/^Only this device has these lists\. To copy them you need a household\./)).toBeInTheDocument();
    await user.click(await button('Copy'));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name of the household'), 'Home');
    gateway.loseAnswerTo = 'POST /parties';
    await user.click(await button('Copy'));
    expect(await screen.findByText(offline)).toBeInTheDocument();
    await user.click(await button('Copy'));
    await noDialog();
    const parties = page.account.getState().me?.parties ?? [];
    expect(parties.map((x) => x.name)).toEqual(['Home']);
    await isCopied(parties[0].id, list);
  });

  it('does not ask again after “Not now”, but the page of the lists still offers it', async () => {
    const { home, list, page } = await signInWithList();
    await user.click(await button('Not now'));
    await noDialog();
    page.close();
    const next = openPage('#/lists');
    await next.started;
    expect(await screen.findByText('1 list made here before you signed in is not in a household.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(gateway.writes()).toEqual([]);
    expect(await deviceIds()).toEqual([list.id]);
    await user.click(await button('Copy to a household'));
    await user.click(await button('Copy'));
    await noDialog();
    await isCopied(home, list);
  });

  it('asks about an invitation first', async () => {
    const token = gateway.invite(gateway.household('Home', ['Boris']));
    await makeList();
    const device = openPage(`#/join/${token}`);
    await signInAs('Ana', device);
    await dialog('Invitation to a household');
    expect(screen.queryByText(title)).not.toBeInTheDocument();
    await user.click(await button('Join'));
    expect(within(await dialog()).getByText(/^Only this device has these lists\. Copied to Home,/)).toBeInTheDocument();
  });

  it('asks nothing without such lists, nor without accounts', async () => {
    const page = await signInAs('Ana');
    await check(page);
    expect(page.account.getState().offersCopy).toBe(false);
    expect(gateway.calls.filter(({ path }) => path.includes('/documents'))).toEqual([]);
    gateway.accounts = 'page';
    page.close();
    await makeList();
    const without = openPage('');
    await without.started;
    await check(without);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['bg', 'Да се копират ли списъците от това устройство?', 'Копирай', 'Избери поне един списък.'],
    ['es', '¿Copiar las listas de este dispositivo?', 'Copiar', 'Elige al menos una lista.'],
  ])('is worded in %s', async (language, asked, copy, none) => {
    localStorage.setItem(languageKey, language);
    gateway.household('Home', ['Ana']);
    await makeList();
    await signInAs('Ana');
    await user.click(within(await dialog(asked)).getByRole('checkbox'));
    await user.click(await button(copy));
    expect(await screen.findByText(none)).toBeInTheDocument();
  });
});

/**
 * Puts the connection under control, before the page is loaded. The function it gives counts calls from then on and cuts
 * the line at the n-th: the call does not arrive, or it is carried out and its answer gets lost.
 */
function cuttableLine(): (n: number, loses: 'call' | 'answer') => void {
  const { fetch } = gateway;
  let left = Number.POSITIVE_INFINITY;
  let losing: 'call' | 'answer' = 'call';
  (gateway as { fetch: typeof fetch }).fetch = async (request) => {
    left -= 1;
    if (left !== 0) {
      return fetch(request);
    }
    if (losing === 'answer') {
      await fetch(request);
    }
    gateway.checkme.online = false;
    throw new TypeError('Failed to fetch');
  };
  return (n, loses) => {
    left = n;
    losing = loses;
  };
}

const copy = (page: Page, home: string, id: string) => act(() => page.account.copyList(home, id, 'Groceries'));

/** The app is opened again, with a connection. A copy that was begun goes on by itself; else the user is asked again. */
async function tryAgain(home: string, id: string): Promise<Page> {
  gateway.checkme.online = true;
  const page = openPage('');
  await page.started;
  await waitFor(async () => expect(page.account.getState().offersCopy || (await deviceIds()).length === 0).toBe(true), { timeout: 5000 });
  if (page.account.getState().offersCopy) {
    expect(await copy(page, home, id)).toBeNull();
  }
  return page;
}

/** More than one call takes (100): the list's own 10 changes and two for each of 60 items. */
const changes = 130;
const askWho = 'GET /accounts/v1/me';
const steps = [
  'PUT /accounts/v1/parties/*/documents/*',
  ...[askWho, 'POST /api/v2/lists/*/ops'], // the server does not know the list yet
  ...[askWho, 'POST /api/v2/lists'],
  ...[askWho, 'POST /api/v2/lists/*/ops'],
  ...[askWho, 'POST /api/v2/lists/*/ops'],
  'GET /api/v2/lists/*',
];

describe('a copy that breaks off', () => {
  it('has these steps', async () => {
    const { home, list, page } = await signInWithList(60);
    const before = gateway.calls.length;
    expect(await copy(page, home, list.id)).toBeNull();
    const calls = gateway.calls.slice(before).map(({ method, path }) => `${method} ${path.replace(/[0-9a-z]{8}-[0-9a-f-]{27}/g, '*')}`);
    expect(calls.slice(0, steps.length)).toEqual(steps);
    expect(calls.slice(steps.length).filter((x) => !x.startsWith('GET '))).toEqual([]);
    await isCopied(home, list);
    expect(gateway.checkme.version(list.id)).toBe(changes);
  });

  it.each(steps.flatMap((step, i) => [[i + 1, step, 'call'] as const, [i + 1, step, 'answer'] as const]))(
    'at step %i (%s), its %s lost, is finished by the next try without doubles',
    async (n, _, loses) => {
      const cut = cuttableLine();
      const { home, list, page } = await signInWithList(60);
      cut(n, loses);
      expect(await copy(page, home, list.id)).not.toBeNull();
      expect(await deviceIds()).toEqual([list.id]);
      page.close();
      await tryAgain(home, list.id);
      await isCopied(home, list);
      expect(gateway.checkme.version(list.id)).toBe(changes); // no change was made twice
    },
  );

  it('while the account takes over the changes, takes over none of them', async () => {
    const { home, list, page } = await signInWithList();
    const { put } = IDBObjectStore.prototype;
    let puts = 0;
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      puts += this.name === 'outbox' ? 1 : 0;
      if (puts === 5) {
        this.transaction.abort();
      }
      return put.apply(this, args);
    });
    expect(await copy(page, home, list.id)).toMatchObject({ code: 'copy_unfinished' });
    expect(puts).toBe(5);
    expect(await page.account.unsent()).toBe(0);
    spy.mockRestore();
    page.close();
    await tryAgain(home, list.id);
    await isCopied(home, list);
    expect(gateway.checkme.version(list.id)).toBe(10);
  });

  it('before the device drops its own, is finished as well', async () => {
    const { home, list, page } = await signInWithList();
    const remove = IDBObjectStore.prototype.delete;
    const deleting = vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (this: IDBObjectStore, key) {
      if (this.name === 'lists') {
        throw new Error('The page was closed');
      }
      return remove.call(this, key);
    });
    expect(await copy(page, home, list.id)).toMatchObject({ code: 'copy_unfinished' });
    expect(plain(gateway.checkme.items(list.id))).toEqual(list.items);
    deleting.mockRestore();
    expect(await deviceIds()).toEqual([list.id]);
    page.close();
    await tryAgain(home, list.id);
    await isCopied(home, list);
    expect(gateway.checkme.version(list.id)).toBe(10);
  });

  it('says so, and goes on when the connection is back, without a new page', async () => {
    const cut = cuttableLine();
    const { home, list, page } = await signInWithList();
    cut(3, 'call');
    await user.click(await button('Copy'));
    expect(await screen.findByText(/^The list is in the household, but not everything on it has been sent yet\./)).toBeInTheDocument();
    await user.click(await button('Not now'));
    await noDialog();
    gateway.checkme.online = true;
    act(() => void window.dispatchEvent(new Event('online')));
    await isCopied(home, list);
    expect(page.account.getState()).toMatchObject({ toCopy: [], offersCopy: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps what was changed in between, on the device and in the household', async () => {
    const cut = cuttableLine();
    const { home, list, page } = await signInWithList();
    cut(steps.length - 2, 'answer'); // one call takes these changes: the server has everything, which nobody here knows
    expect(await copy(page, home, list.id)).not.toBeNull();
    expect(plain(gateway.checkme.items(list.id))).toEqual(list.items);
    gateway.checkme.online = true;
    const milk = list.items[0].id;
    gateway.checkme.apply(list.id, [{ opId: crypto.randomUUID(), type: 'rename', itemId: milk, name: 'oat milk' }]);
    page.close();
    gateway.cookie = null;
    localStorage.removeItem('checkme.account');
    const device = openPage(`#/l/${list.id}`);
    await item('milk 2 l');
    await user.type(await screen.findByLabelText('Add or search'), 'eggs{Enter}');
    await item('eggs');
    await signInAs('Ana', device);
    await waitFor(async () => expect(await deviceIds()).toEqual([]), { timeout: 5000 });
    expect(gateway.checkme.items(list.id).map((x) => x.name)).toEqual(['oat milk', 'bread', 'green tea', 'salt', 'eggs']);
    expect(gateway.documentsOf(home)).toHaveLength(1);
  });
});

describe('the pictures of the items', () => {
  const pictures = async (name: string) => (await indexedDB.databases()).some((x) => x.name === name) && (await openPicturesDb(name)).listIds();

  /** A list with a picture of milk, and of bread one that was replaced. */
  async function signInWithPictures() {
    const home = gateway.household('Home', ['Ana']);
    const data = openDeviceData(gateway.checkme.baseUrl, null, () => Promise.reject(new Error('No request is made for it')));
    const { store } = data;
    const { id } = await store.create();
    const milk = await store.add('milk');
    const bread = await store.add('bread');
    for (const [n, { itemId }] of [milk, bread, bread].entries()) {
      await store.setPicture(itemId, new Blob([jpegBytes(n)], { type: 'image/jpeg' }));
    }
    data.close();
    const page = await signInAs('Ana');
    await dialog();
    return { home, id, page };
  }

  async function areCopied(id: string): Promise<void> {
    await waitFor(async () => expect(await deviceIds()).toEqual([]), { timeout: 5000 });
    expect(gateway.checkme.pictureOf(id, 'milk')).toEqual(jpegBytes(0));
    expect(gateway.checkme.pictureOf(id, 'bread')).toEqual(jpegBytes(2));
    expect(gateway.checkme.pictureIds(id)).toHaveLength(2);
    await waitFor(async () => expect(await pictures('checkme-pictures')).toEqual(new Set())); // the device's own
  }

  it('are copied with it', async () => {
    const { home, id, page } = await signInWithPictures();
    expect(await copy(page, home, id)).toBeNull();
    await areCopied(id);
    expect(gateway.calls.filter(({ method, path }) => method === 'PUT' && path.includes('/pictures/'))).toHaveLength(2);
  });

  it.each([
    ['answer', 7, 'POST ops with the items'],
    ['call', 10, 'PUT the first picture'],
    ['answer', 10, 'PUT the first picture'],
    ['answer', 12, 'POST ops that names it'],
    ['answer', 16, 'PUT the second picture'],
    ['call', 18, 'POST ops that names it'],
    ['answer', 18, 'POST ops that names it'],
  ] as const)('are all there after a copy broke off, the %s of request %i lost (%s)', async (loses, n, step) => {
    const cut = cuttableLine();
    const { home, id, page } = await signInWithPictures();
    cut(n, loses);
    const before = gateway.calls.length;
    expect(await copy(page, home, id)).not.toBeNull();
    expect(await deviceIds()).toEqual([id]);
    if (loses === 'answer') {
      const { method, path } = gateway.calls[before + n - 1];
      expect([method, path.includes('/pictures/')]).toEqual([step.split(' ')[0], step.includes('picture')]);
    }
    page.close();
    await tryAgain(home, id);
    await areCopied(id);
  });

  it('that found no room keep the whole list on the device', async () => {
    const { home, id, page } = await signInWithPictures();
    gateway.checkme.maxPictureBytes = 5;
    expect(await copy(page, home, id)).toMatchObject({ code: 'copy_incomplete' });
    expect(await deviceIds()).toEqual([id]);
    expect(await pictures('checkme-pictures')).toEqual(new Set([id]));
  });
});

describe('a list that cannot be copied', () => {
  it('because another household has it stays on the device, and the others are copied', async () => {
    const home = gateway.household('Home', ['Ana']);
    const taken = await makeList();
    const free = await makeList(1);
    gateway.list(taken.id, gateway.household('Theirs', ['Boris']));
    await signInAs('Ana');
    await dialog();
    await user.click(await button('Copy'));
    expect(await screen.findByText('It belongs to another household, so it cannot be added to yours.')).toBeInTheDocument();
    await waitFor(async () => expect(await deviceIds()).toEqual([taken.id]));
    expect(gateway.documentsOf(home).map((x) => x.id)).toEqual([free.id]);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });

  it('because its copy was ended is not offered again, and stays on the device', async () => {
    const cut = cuttableLine();
    const { home, list, page } = await signInWithList();
    cut(3, 'call');
    await copy(page, home, list.id);
    page.close();
    gateway.checkme.online = true;
    gateway.changeDocument(list.id, { ended: true });
    const next = openPage('');
    await next.started;
    await check(next);
    await waitFor(() => expect(next.account.getState().documents[home]).toHaveLength(1));
    expect(next.account.getState().toCopy).toEqual([]);
    expect(await deviceIds()).toEqual([list.id]);
  });

  it('in full stays on the device whole, and says so', async () => {
    const { home, list, page } = await signInWithList();
    gateway.checkme.fail('POST', /ops$/, 400, { times: 2 }); // the call with all of them, then the first one by itself
    await user.click(await button('Copy'));
    expect(await screen.findByText(/^The server did not take everything on this list\./)).toBeInTheDocument();
    expect(await deviceIds()).toEqual([list.id]);
    expect(plain((await readDeviceLists()).find((x) => x.id === list.id)?.items ?? [])).toEqual(list.items);
    expect(gateway.documentsOf(home)).toHaveLength(1);
    expect(page.account.getState().offersCopy).toBe(true);
  });
});
