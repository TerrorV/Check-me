// A list of a household feeds its inventory unless somebody says no (CM-149), in the whole app with a fake gateway: a new
// list, one from before, the line that says once where ticked items are, and a list that is on this device only.
import { beforeAll, describe, expect, it } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey } from '../i18n/languages';
import type { IntakeEntry } from '../inventory/client';
import { button, choose, freshBrowserPerTest, gateway, goTo, item, openPage, signInAs, user } from '../test/accountPages';
import { FakeInventoryApi } from '../test/fakeInventory';
import type { HouseholdDocument } from './api';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';
const feeds = 'Ticked items go to the inventory';

freshBrowserPerTest();
beforeAll(() => import('../inventory/InventorySection'));

const go = (hash: string) => act(() => void (window.location.hash = hash));
const entry = (id: number, name: string, from: string): IntakeEntry => ({
  ...{ id, listId: from, name, quantity: null, unit: null, barcode: null, createdAt: '2027-01-01T08:00:00Z', suggestedItemId: null },
});
/** It looks a second after a tick for the first time. */
const inTime = { timeout: 3_000 };
const looked = (api: FakeInventoryApi, times: number) => waitFor(() => expect(api.calls.filter((x) => x === 'getPendingIntake').length).toBeGreaterThanOrEqual(times), inTime);
const pause = (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const waiting = () => screen.queryByText(/waiting in the inventory$/);

/** Ana in Home, with a list that has this on it. */
async function openList(names: readonly string[], part: Partial<HouseholdDocument> = { feedsInventory: true }) {
  const home = gateway.household('Home', ['Ana']);
  const api = new FakeInventoryApi();
  gateway.counters.set(home, api);
  gateway.list(listId, home, names, part);
  const page = await signInAs('Ana');
  go(`#/l/${listId}`);
  await item(names[0]);
  return { home, api, page };
}

describe('a new list', () => {
  it('feeds the inventory from the start, and this can be switched off where it always was', async () => {
    const home = gateway.household('Home', ['Ana']);
    gateway.counters.set(home, new FakeInventoryApi());
    await signInAs('Ana');
    await screen.findByRole('heading', { name: 'Home' });
    await user.click((await screen.findAllByRole('button', { name: 'New list' })).at(-1) as HTMLElement);
    await user.type(await screen.findByLabelText('Name'), 'Weekend{Enter}');
    await screen.findByRole('heading', { name: 'Weekend' });
    expect(screen.getByText(`Members only · ${feeds}`)).toBeInTheDocument();
    const [{ id }] = gateway.documentsOf(home);
    expect(gateway.document(id)).toMatchObject({ name: 'Weekend', access: 'members', feedsInventory: true });

    go('#/lists');
    await user.click(await button('Options for Weekend'));
    await user.click(await screen.findByRole('menuitem', { name: 'Inventory' }));
    const toggle = await screen.findByRole('switch', { name: feeds });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    await user.click(await button('Save'));
    await waitFor(() => expect(gateway.document(id)?.feedsInventory).toBe(false));
  });
});

describe('a list from before', () => {
  it('stays as it is: nothing is sent or looked for, and "Put away" offers to connect it', async () => {
    const { api } = await openList(['milk'], { feedsInventory: false });
    api.entries = [entry(1, 'milk', listId)];
    await user.click(await item('milk'));
    await pause(1_300);
    expect(api.calls).not.toContain('getPendingIntake');
    expect(waiting()).not.toBeInTheDocument();
    expect(gateway.document(listId)?.feedsInventory).toBe(false);
    expect(gateway.calls.filter(({ method, path }) => method === 'PUT' && path.includes('/documents/'))).toEqual([]);
    go('#/inventory');
    expect(await button('Connect “Groceries”')).toBeInTheDocument();
  });
});

describe('what was ticked off and has arrived', () => {
  it('is said once, with the way there', async () => {
    const { api, page } = await openList(['milk', 'bread']);
    api.entries = [entry(1, 'nails', otherListId)]; // of another list
    await pause(1_200);
    expect(api.calls).not.toContain('getPendingIntake'); // nothing is ticked off
    await user.click(await item('milk'));
    await looked(api, 1);
    expect(waiting()).not.toBeInTheDocument();
    api.entries = [...api.entries, entry(2, 'milk', listId)];
    await user.click(await item('bread'));
    expect(await screen.findByText('1 item is waiting in the inventory', undefined, inTime)).toBeInTheDocument();
    const line = within(screen.getByText('1 item is waiting in the inventory').closest('[role="status"]') as HTMLElement);
    await user.click(line.getByRole('link', { name: 'Put away' }));
    expect(window.location.hash).toBe('#/inventory');
    expect(await screen.findByRole('region', { name: 'milk' })).toBeInTheDocument();

    api.entries = [...api.entries, entry(3, 'bread', listId)];
    const before = api.calls.length;
    go(`#/l/${listId}`);
    await user.click(await item('bread'));
    await user.click(await item('bread'));
    await pause(1_300);
    expect(waiting()).not.toBeInTheDocument();
    page.close();
    openPage(`#/l/${listId}`);
    await item('milk');
    await pause(1_300);
    expect(waiting()).not.toBeInTheDocument();
    expect(api.calls.slice(before)).not.toContain('getPendingIntake');
  }, 15_000);

  it('is counted while the line is there, and a tap closes it', async () => {
    const { api } = await openList(['milk', 'bread']);
    api.entries = [entry(1, 'milk', listId)];
    await user.click(await item('milk'));
    await screen.findByText('1 item is waiting in the inventory', undefined, inTime);
    api.entries = [...api.entries, entry(2, 'bread', listId)];
    await user.click(await item('bread'));
    await screen.findByText('2 items are waiting in the inventory', undefined, inTime);
    await user.click(await button('Close'));
    expect(waiting()).not.toBeInTheDocument();
  }, 15_000);

  it('is looked for again when the user comes back, also after a look that failed', async () => {
    const { api } = await openList(['milk']);
    api.failNext.set('getPendingIntake', { ok: false, status: 503 });
    await user.click(await item('milk'));
    await looked(api, 1);
    api.entries = [entry(1, 'milk', listId)];
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByText('1 item is waiting in the inventory', undefined, inTime)).toBeInTheDocument();
  }, 15_000);

  it('is not asked for again where there is no inventory', async () => {
    const { api } = await openList(['milk']);
    api.failNext.set('getPendingIntake', { ok: false, status: 404 });
    await user.click(await item('milk'));
    await looked(api, 1);
    await pause(3_500);
    expect(api.calls.filter((x) => x === 'getPendingIntake')).toHaveLength(1);
  }, 15_000);

  it('leads to the inventory of the household of the list, though another one was chosen', async () => {
    const { api } = await openList(['milk']);
    const cabin = gateway.household('Cabin', ['Ana']);
    gateway.counters.set(cabin, new FakeInventoryApi());
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await choose('Cabin');
    go(`#/l/${listId}`);
    api.entries = [entry(1, 'milk', listId)];
    await user.click(await item('milk'));
    await user.click(await screen.findByRole('link', { name: 'Put away' }, inTime));
    expect(await screen.findByRole('region', { name: 'milk' })).toBeInTheDocument();
    expect(screen.getByText('Home')).toBeInTheDocument();
  }, 15_000);

  it.each([
    ['bg', 'Прибиране', '1 продукт чака в наличностите', '2 продукта чакат в наличностите'],
    ['es', 'Colocar', '1 producto espera en el inventario', '2 productos esperan en el inventario'],
  ])('is worded in %s', async (language, putAway, one, two) => {
    localStorage.setItem(languageKey, language);
    const { api } = await openList(['milk', 'bread']);
    api.entries = [entry(1, 'milk', listId)];
    await user.click(await item('milk'));
    expect(await screen.findByText(one, undefined, inTime)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: putAway })).toBeInTheDocument();
    api.entries = [...api.entries, entry(2, 'bread', listId)];
    await user.click(await item('bread'));
    expect(await screen.findByText(two, undefined, inTime)).toBeInTheDocument();
  }, 15_000);
});

describe('a list on this device only', () => {
  const why = /^What is ticked off on this list cannot go to an inventory: an inventory belongs to a household/;
  const addItem = async (name: string) => user.type(await screen.findByLabelText('Add or search'), `${name}{Enter}`);

  it('says why it cannot feed an inventory, signed in or not', async () => {
    const page = openPage('');
    await screen.findByRole('link', { name: 'Household' });
    await user.click(await button('Open list'));
    expect(await screen.findByText(why)).toBeInTheDocument();
    await user.click(await button('Cancel'));
    await signInAs('Ana', page);
    await addItem('milk');
    await user.click(await button('Open list'));
    expect(await screen.findByText(why)).toBeInTheDocument();
  });

  it('is not said of a list of a household', async () => {
    await openList(['milk'], { feedsInventory: false });
    await user.click(await button('Open list'));
    await screen.findByTestId('share-link');
    expect(screen.queryByText(why)).not.toBeInTheDocument();
  });

  it('is not said where there are no accounts, and so no households', async () => {
    gateway.accounts = 'missing';
    await openPage('').started;
    await addItem('milk');
    await goTo('Lists');
    await user.click(await button('Open list'));
    await screen.findByTestId('share-link');
    expect(screen.queryByText(why)).not.toBeInTheDocument();
  });

  it.each([
    ['bg', 'Отвори списък', /^Отметнатото в този списък не може да отива в наличности/],
    ['es', 'Abrir lista', /^Lo que se tacha en esta lista no puede ir a un inventario/],
  ])('is worded in %s', async (language, open, text) => {
    localStorage.setItem(languageKey, language);
    await openPage('').started;
    await user.click(await button(open));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});
