// How something gets into the inventory of a household (CM-146), in the whole app with a fake gateway: an owner and a member
// add an item by hand, connect a list on "Put away" or make one there, and start a photo.
import { beforeAll, describe, expect, it } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey } from '../i18n/languages';
import { button, freshBrowserPerTest, gateway, openPage, signInAs, user } from '../test/accountPages';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';
const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';

freshBrowserPerTest();
beforeAll(() => import('../inventory/InventorySection'));

const go = (hash: string) => act(() => void (window.location.hash = hash));

/** Ana owns Home, and Boris is a member of it. */
async function openHome(as: 'Ana' | 'Boris', hash: string, api = new FakeInventoryApi()) {
  const home = gateway.household('Home', ['Ana', 'Boris']);
  gateway.counters.set(home, api);
  const page = await signInAs(as);
  go(hash);
  return { home, api, page };
}

describe.each(['Ana', 'Boris'] as const)('%s', (who) => {
  it('adds an item by hand, which is then in stock', async () => {
    const { api, home } = await openHome(who, '#/inventory/stock');
    expect(await screen.findByText('Nothing is in stock yet. Tap “Add item” and enter what you have.')).toBeInTheDocument();
    expect(gateway.members(home)[who]).toBe(who === 'Ana' ? 'owner' : 'member');
    await user.click(await button('Add item'));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add item' }));
    await user.type(dialog.getByLabelText('Name'), 'Rice');
    await user.type(dialog.getByLabelText('Quantity'), '2');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/^In stock now: Rice, 2.pcs\.$/)).toBeInTheDocument();
    expect(api.items).toEqual([expect.objectContaining({ name: 'Rice', amount: 2 })]);
  });

  it('connects a list on “Put away” with one button, and then the notice is gone', async () => {
    const home = gateway.household('Home', ['Ana', 'Boris']);
    gateway.counters.set(home, new FakeInventoryApi());
    gateway.list(listId, home, [], { access: 'link' });
    gateway.list(otherListId, home, [], { name: 'Garden' });
    gateway.store(storeId, home, 'Corner shop');
    await signInAs(who);
    go('#/inventory');
    const section = within(await screen.findByRole('region', { name: 'Connect a list' }));
    expect(section.getAllByRole('button').map((x) => x.getAttribute('aria-label'))).toEqual(expect.arrayContaining(['Connect “Groceries”', 'Connect “Garden”']));
    expect(section.getAllByRole('button')).toHaveLength(2); // no store
    expect(section.getAllByText(/link/)).toHaveLength(1); // whoever opens the list with its link puts something in
    expect(screen.getByText('Nothing to put away.')).toBeInTheDocument();
    gateway.changeDocument(listId, { name: 'Food' }); // another member, meanwhile
    await user.click(await button('Connect “Groceries”'));
    expect(await screen.findByText(/^“(Groceries|Food)” is connected\./)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Connect a list' })).not.toBeInTheDocument();
    expect(gateway.document(listId)).toMatchObject({ name: 'Food', access: 'link', feedsInventory: true });
    expect(gateway.document(otherListId)?.feedsInventory).toBe(false);
  });
});

it('makes a connected list where there is none, also when its answer is lost', async () => {
  const { home } = await openHome('Ana', '#/inventory');
  gateway.loseAnswerTo = /^PUT .*\/documents\//;
  await user.click(await button('Make the list “Shopping”'));
  await waitFor(() => expect(gateway.documentsOf(home)).toHaveLength(1));
  const again = screen.queryByRole('button', { name: 'Make the list “Shopping”' });
  if (again !== null) {
    await waitFor(() => expect(again).toBeEnabled());
    await user.click(again);
  }
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Connect a list' })).not.toBeInTheDocument());
  expect(gateway.documentsOf(home)).toEqual([expect.objectContaining({ kind: 'list', name: 'Shopping', access: 'members', feedsInventory: true })]);
});

it('says why a list was not connected', async () => {
  const home = gateway.household('Home', ['Ana']);
  gateway.counters.set(home, new FakeInventoryApi());
  gateway.list(listId, home);
  await signInAs('Ana');
  go('#/inventory');
  const connect = await button('Connect “Groceries”');
  gateway.checkme.online = false;
  await user.click(connect);
  expect(await screen.findByText('The server cannot be reached. Check the connection and try again.')).toBeInTheDocument();
  expect(connect).toBeEnabled();
  expect(gateway.document(listId)?.feedsInventory).toBe(false);
});

describe('a photo', () => {
  const reads = { recognition: true, modes: ['auto', 'shelf'] as const };

  it('is one tap away with a connected list: it opens the camera there', async () => {
    const home = gateway.household('Home', ['Ana']);
    gateway.counters.set(home, new FakeInventoryApi({ items: [stockItem(1, 'Milk')], capabilities: reads }));
    gateway.list(listId, home, [], { feedsInventory: true });
    await signInAs('Ana');
    go('#/inventory/stock');
    const photo = await button('Photo or receipt');
    expect(screen.getByText('What a photo or a receipt shows is ticked off on “Groceries”, and then waits under “Put away”.')).toBeInTheDocument();
    await user.click(photo);
    await waitFor(() => expect(window.location.hash).toBe(`#/l/${listId}`));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it.each([
    ['without a connected list', false, reads],
    ['without photo recognition', true, { recognition: false }],
  ])('is not offered %s', async (_, feedsInventory, capabilities) => {
    const home = gateway.household('Home', ['Ana']);
    gateway.counters.set(home, new FakeInventoryApi({ items: [stockItem(1, 'Milk')], capabilities }));
    gateway.list(listId, home, [], { feedsInventory });
    await signInAs('Ana');
    go('#/inventory/stock');
    expect(await button('Scan a barcode')).toBeInTheDocument();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(screen.queryByRole('button', { name: 'Photo or receipt' })).not.toBeInTheDocument();
  });
});

it.each([
  ['bg', 'Свържи „Groceries“', /^Списъкът „Groceries“ е свързан\./, 'Отметнатото в свързан списък идва тук. За да въведеш нещо на ръка, натисни „Добави продукт“ в „Запаси“.'],
  ['es', 'Conectar «Groceries»', /^La lista «Groceries» está conectada\./, 'Lo que se tacha en una lista conectada llega aquí. Para añadir algo a mano, toca «Añadir producto» en «Existencias».'],
] as const)('connecting a list is worded in %s', async (language, connect, done, how) => {
  localStorage.setItem(languageKey, language);
  const home = gateway.household('Home', ['Ana']);
  gateway.counters.set(home, new FakeInventoryApi());
  gateway.list(listId, home);
  await signInAs('Ana');
  go('#/inventory');
  await user.click(await button(connect));
  expect(await screen.findByText(done)).toBeInTheDocument();
  expect(screen.getByText(how)).toBeInTheDocument();
});

it('without accounts there is no list to connect', async () => {
  gateway.accounts = 'missing';
  await openPage('#/inventory').started;
  expect(screen.queryByRole('region', { name: 'Connect a list' })).not.toBeInTheDocument();
});
