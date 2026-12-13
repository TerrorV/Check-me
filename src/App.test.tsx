import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { lastListKey } from './routing/lastList';
import { listIdFromHash } from './routing/shareLink';
import { createCheckmeApi } from './api/client';
import { MemoryListStore } from './store/MemoryListStore';
import { MemoryLocalDb } from './store/localDb';
import { SyncedListStore } from './store/SyncedListStore';
import { FakeCheckmeServer } from './test/fakeServer';
import type { Item, ItemState } from './store/types';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';

let seq = 0;
function item(name: string, state: ItemState = 'outstanding'): Item {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    name,
    state,
    updatedAt: `2026-12-01T00:00:${String(seq % 60).padStart(2, '0')}.000Z`,
  };
}

function renderApp(lists: { id: string; items: Item[] }[] = [], hash: string | null = `#/l/${listId}`) {
  window.history.replaceState(null, '', hash === null ? '/' : `/${hash}`);
  const store = new MemoryListStore({ lists });
  const user = userEvent.setup();
  render(<App store={store} />);
  return { store, user };
}

const outstanding = () => screen.getByRole('list', { name: 'Outstanding' });
const doneList = () => screen.getByRole('list', { name: 'Done' });

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('list screen', () => {
  it('shows the outstanding items of the list in the link', async () => {
    renderApp([{ id: listId, items: [item('milk'), item('bread'), item('eggs', 'done')] }]);

    const list = await screen.findByRole('list', { name: 'Outstanding' });
    expect(within(list).getAllByRole('checkbox').map((x) => x.textContent)).toEqual(['milk', 'bread']);
    expect(within(list).queryByText('eggs')).not.toBeInTheDocument();
  });

  it('collapses and expands the done section', async () => {
    const { user } = renderApp([{ id: listId, items: [item('milk', 'done'), item('tea', 'done')] }]);

    const toggle = await screen.findByRole('button', { name: 'Done (2)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(doneList()).getByText('milk')).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Done' })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(within(doneList()).getByText('tea')).toBeInTheDocument();
  });

  it('adds an item from the add field', async () => {
    const { user, store } = renderApp([{ id: listId, items: [item('milk')] }]);

    const field = await screen.findByLabelText('Add or search');
    await user.type(field, '  eggs {Enter}');

    expect(within(outstanding()).getByRole('checkbox', { name: 'eggs' })).toBeInTheDocument();
    expect(field).toHaveValue('');
    expect(store.getList()?.items.map((x) => x.name)).toEqual(['milk', 'eggs']);
  });

  it('searches done items as you type and puts a match back on the list', async () => {
    const { user } = renderApp([
      { id: listId, items: [item('milk', 'done'), item('oat milk', 'done'), item('bread', 'done')] },
    ]);

    await user.type(await screen.findByLabelText('Add or search'), 'MIL');

    const matches = screen.getByRole('list', { name: 'Matching done items' });
    expect(within(matches).getByText('milk')).toBeInTheDocument();
    expect(within(matches).getByText('oat milk')).toBeInTheDocument();
    expect(within(matches).queryByText('bread')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Done' })).not.toBeInTheDocument();

    await user.click(within(matches).getByText('oat milk'));

    expect(within(outstanding()).getByRole('checkbox', { name: 'oat milk' })).toBeInTheDocument();
    expect(screen.getByLabelText('Add or search')).toHaveValue('');
    expect(within(doneList()).queryByText('oat milk')).not.toBeInTheDocument();
  });

  it('adding the name of a done item puts that item back instead of duplicating it', async () => {
    const { user, store } = renderApp([{ id: listId, items: [item('Milk', 'done')] }]);

    await user.type(await screen.findByLabelText('Add or search'), 'milk{Enter}');

    expect(within(outstanding()).getByRole('checkbox', { name: 'Milk' })).toBeInTheDocument();
    expect(store.getList()?.items).toHaveLength(1);
  });

  it('ticks an item off', async () => {
    const { user } = renderApp([{ id: listId, items: [item('milk'), item('bread')] }]);

    await user.click(await screen.findByRole('checkbox', { name: 'milk' }));

    expect(within(outstanding()).queryByText('milk')).not.toBeInTheDocument();
    expect(within(doneList()).getByRole('checkbox', { name: 'milk' })).toHaveAttribute('aria-checked', 'true');
  });

  it('unticks a done item', async () => {
    const { user } = renderApp([{ id: listId, items: [item('milk', 'done')] }]);

    await user.click(within(await screen.findByRole('list', { name: 'Done' })).getByRole('checkbox', { name: 'milk' }));

    expect(within(outstanding()).getByRole('checkbox', { name: 'milk' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('button', { name: /^Done/ })).not.toBeInTheDocument();
  });

  it('renames an item', async () => {
    const { user } = renderApp([{ id: listId, items: [item('milk')] }]);

    await user.click(await screen.findByRole('button', { name: 'Edit milk' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit item' });
    const name = within(dialog).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'whole milk');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(outstanding()).getByRole('checkbox', { name: 'whole milk' })).toBeInTheDocument();
  });

  it('keeps the edit open and explains when the new name is already on the list', async () => {
    const { user, store } = renderApp([{ id: listId, items: [item('milk'), item('bread', 'done')] }]);

    await user.click(await screen.findByRole('button', { name: 'Edit milk' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit item' });
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'Bread{Enter}');

    expect(await within(dialog).findByText('"Bread" is already on this list.')).toBeInTheDocument();
    expect(store.getList()?.items.map((x) => x.name)).toEqual(['milk', 'bread']);
  });

  it('removes an item', async () => {
    const { user, store } = renderApp([{ id: listId, items: [item('milk'), item('bread')] }]);

    await user.click(await screen.findByRole('button', { name: 'Edit milk' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(outstanding()).queryByText('milk')).not.toBeInTheDocument();
    expect(store.getList()?.items.map((x) => x.name)).toEqual(['bread']);
  });
});

describe('quantity and unit', () => {
  const amountToggle = () => screen.getByRole('button', { name: 'Amount' });
  const unitButton = (unit: string) => within(screen.getByRole('group', { name: 'Unit' })).getByRole('button', { name: unit });

  it('keeps quick-add one field: the amount is collapsed until asked for', async () => {
    const { user, store } = renderApp([{ id: listId, items: [] }]);

    const field = await screen.findByLabelText('Add or search');
    expect(amountToggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Unit' })).not.toBeInTheDocument();

    await user.type(field, 'milk{Enter}');

    const added = store.getList()?.items[0];
    expect(added?.name).toBe('milk');
    expect(added).not.toHaveProperty('quantity');
    expect(within(outstanding()).getByRole('checkbox', { name: 'milk' })).toBeInTheDocument();
  });

  it('offers the units pcs, g, kg, ml and l with pcs picked', async () => {
    const { user } = renderApp([{ id: listId, items: [] }]);

    await user.click(await screen.findByRole('button', { name: 'Amount' }));

    expect(amountToggle()).toHaveAttribute('aria-expanded', 'true');
    const picker = screen.getByRole('group', { name: 'Unit' });
    expect(within(picker).getAllByRole('button').map((b) => b.textContent)).toEqual(['pcs', 'g', 'kg', 'ml', 'l']);
    expect(unitButton('pcs')).toHaveAttribute('aria-pressed', 'true');
    expect(unitButton('kg')).toHaveAttribute('aria-pressed', 'false');
  });

  it('adds an item with a quantity and unit, shows it next to the name and collapses again', async () => {
    const { user, store } = renderApp([{ id: listId, items: [] }]);

    await user.type(await screen.findByLabelText('Add or search'), 'flour');
    await user.click(amountToggle());
    await user.type(screen.getByLabelText('Quantity'), '1,5');
    await user.click(unitButton('kg'));
    expect(unitButton('kg')).toHaveAttribute('aria-pressed', 'true');
    expect(unitButton('pcs')).toHaveAttribute('aria-pressed', 'false');
    await user.type(screen.getByLabelText('Quantity'), '{Enter}');

    expect(store.getList()?.items[0]).toMatchObject({ name: 'flour', quantity: 1.5, unit: 'kg' });
    expect(within(outstanding()).getByRole('checkbox', { name: 'flour 1.5 kg' })).toBeInTheDocument();
    expect(screen.getByLabelText('Add or search')).toHaveValue('');
    expect(amountToggle()).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument());
  });

  it('adds a bare number when the picked unit is pressed again', async () => {
    const { user, store } = renderApp([{ id: listId, items: [] }]);

    await user.type(await screen.findByLabelText('Add or search'), 'lemons');
    await user.click(amountToggle());
    await user.type(screen.getByLabelText('Quantity'), '3');
    await user.click(unitButton('pcs'));
    expect(unitButton('pcs')).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    const added = store.getList()?.items[0];
    expect(added).toMatchObject({ name: 'lemons', quantity: 3 });
    expect(added).not.toHaveProperty('unit');
    expect(within(outstanding()).getByRole('checkbox', { name: 'lemons 3' })).toBeInTheDocument();
  });

  it('adds without an amount when the quantity is left empty', async () => {
    const { user, store } = renderApp([{ id: listId, items: [] }]);

    await user.click(await screen.findByRole('button', { name: 'Amount' }));
    await user.click(unitButton('kg'));
    await user.type(screen.getByLabelText('Add or search'), 'salt{Enter}');

    expect(store.getList()?.items[0]).not.toHaveProperty('quantity');
    expect(store.getList()?.items[0]).not.toHaveProperty('unit');
  });

  it('refuses a quantity the API would refuse and adds nothing', async () => {
    const { user, store } = renderApp([{ id: listId, items: [] }]);

    await user.type(await screen.findByLabelText('Add or search'), 'rice');
    await user.click(amountToggle());
    await user.type(screen.getByLabelText('Quantity'), '1.2345{Enter}');

    expect(screen.getByText('Use a number with up to 3 decimals.')).toBeInTheDocument();
    expect(store.getList()?.items).toEqual([]);
    expect(screen.getByLabelText('Add or search')).toHaveValue('rice');

    await user.clear(screen.getByLabelText('Quantity'));
    await user.type(screen.getByLabelText('Quantity'), '0{Enter}');
    expect(screen.getByText('Use a number above 0.')).toBeInTheDocument();
    expect(store.getList()?.items).toEqual([]);
  });

  it('shows the amount next to the name of outstanding and done items', async () => {
    renderApp([
      {
        id: listId,
        items: [{ ...item('milk'), quantity: 2, unit: 'l' }, item('bread'), { ...item('eggs', 'done'), quantity: 12, unit: 'pcs' }],
      },
    ]);

    const list = await screen.findByRole('list', { name: 'Outstanding' });
    expect(within(list).getAllByRole('checkbox').map((x) => x.textContent)).toEqual(['milk 2 l', 'bread']);
    expect(within(doneList()).getByRole('checkbox', { name: 'eggs 12 pcs' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit milk' })).toBeInTheDocument();
  });

  it('puts a done item back with the amount entered', async () => {
    const { user, store } = renderApp([{ id: listId, items: [{ ...item('eggs', 'done'), quantity: 12, unit: 'pcs' }] }]);

    await user.type(await screen.findByLabelText('Add or search'), 'eg');
    await user.click(amountToggle());
    await user.type(screen.getByLabelText('Quantity'), '6');
    await user.click(within(screen.getByRole('list', { name: 'Matching done items' })).getByText('eggs'));

    expect(store.getList()?.items).toHaveLength(1);
    expect(store.getList()?.items[0]).toMatchObject({ name: 'eggs', state: 'outstanding', quantity: 6, unit: 'pcs' });
    expect(within(outstanding()).getByRole('checkbox', { name: 'eggs 6 pcs' })).toBeInTheDocument();
  });

  it('changes the amount in the edit dialog', async () => {
    const { user, store } = renderApp([{ id: listId, items: [{ ...item('milk'), quantity: 1, unit: 'l' }] }]);

    await user.click(await screen.findByRole('button', { name: 'Edit milk' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit item' });
    const quantity = within(dialog).getByLabelText('Quantity');
    expect(quantity).toHaveValue('1');
    expect(within(within(dialog).getByRole('group', { name: 'Unit' })).getByRole('button', { name: 'l' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.clear(quantity);
    await user.type(quantity, '500');
    await user.click(within(within(dialog).getByRole('group', { name: 'Unit' })).getByRole('button', { name: 'ml' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(store.getList()?.items[0]).toMatchObject({ name: 'milk', quantity: 500, unit: 'ml' });
    expect(within(outstanding()).getByRole('checkbox', { name: 'milk 500 ml' })).toBeInTheDocument();
  });

  it('gives an item an amount, and clears it, in the edit dialog', async () => {
    const { user, store } = renderApp([{ id: listId, items: [item('bread')] }]);

    await user.click(await screen.findByRole('button', { name: 'Edit bread' }));
    let dialog = screen.getByRole('dialog', { name: 'Edit item' });
    expect(within(dialog).getByLabelText('Quantity')).toHaveValue('');
    await user.type(within(dialog).getByLabelText('Quantity'), '2{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(store.getList()?.items[0]).toMatchObject({ quantity: 2, unit: 'pcs' });

    await user.click(screen.getByRole('button', { name: 'Edit bread' }));
    dialog = screen.getByRole('dialog', { name: 'Edit item' });
    await user.clear(within(dialog).getByLabelText('Quantity'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(store.getList()?.items[0]).not.toHaveProperty('quantity');
    expect(within(outstanding()).getByRole('checkbox', { name: 'bread' })).toBeInTheDocument();
  });

  it('keeps the edit open on a bad quantity and changes nothing', async () => {
    const { user, store } = renderApp([{ id: listId, items: [item('milk')] }]);

    await user.click(await screen.findByRole('button', { name: 'Edit milk' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit item' });
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'oat milk');
    await user.type(within(dialog).getByLabelText('Quantity'), 'two{Enter}');

    expect(within(dialog).getByText('Use a number with up to 3 decimals.')).toBeInTheDocument();
    expect(store.getList()?.items[0].name).toBe('milk');
  });
});

describe('opening and creating lists', () => {
  it('opens a list by ID', async () => {
    const { user } = renderApp([
      { id: listId, items: [item('milk')] },
      { id: otherListId, items: [item('nails')] },
    ]);
    await screen.findByRole('checkbox', { name: 'milk' });

    await user.click(screen.getByRole('button', { name: 'Open list' }));
    const dialog = screen.getByRole('dialog', { name: 'Open a list' });
    expect(within(dialog).getByTestId('share-link')).toHaveTextContent(`/#/l/${listId}`);
    await user.type(within(dialog).getByLabelText('List ID or share link'), otherListId.toUpperCase());
    await user.click(within(dialog).getByRole('button', { name: 'Open' }));

    expect(await screen.findByRole('checkbox', { name: 'nails' })).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/l/${otherListId}`);
  });

  it('opens a list from a pasted share link and rejects anything else', async () => {
    const { user } = renderApp([
      { id: listId, items: [item('milk')] },
      { id: otherListId, items: [item('nails')] },
    ]);
    await user.click(await screen.findByRole('button', { name: 'Open list' }));
    const dialog = screen.getByRole('dialog', { name: 'Open a list' });
    const field = within(dialog).getByLabelText('List ID or share link');

    await user.type(field, 'not a list{Enter}');
    expect(within(dialog).getByText('That is not a list ID or share link.')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, `https://checkme.example/#/l/${otherListId}{Enter}`);

    expect(await screen.findByRole('checkbox', { name: 'nails' })).toBeInTheDocument();
  });

  it('follows a share link when the location changes', async () => {
    renderApp([
      { id: listId, items: [item('milk')] },
      { id: otherListId, items: [item('nails')] },
    ]);
    await screen.findByRole('checkbox', { name: 'milk' });

    act(() => {
      window.location.hash = `#/l/${otherListId}`;
    });

    expect(await screen.findByRole('checkbox', { name: 'nails' })).toBeInTheDocument();
  });

  it('creates a new list and puts its share link in the address', async () => {
    const { user, store } = renderApp([{ id: listId, items: [item('milk')] }]);
    await screen.findByRole('checkbox', { name: 'milk' });

    await user.click(screen.getByRole('button', { name: 'New list' }));

    expect(await screen.findByText('Nothing left to get.')).toBeInTheDocument();
    const newId = listIdFromHash(window.location.hash);
    expect(newId).not.toBeNull();
    expect(newId).not.toBe(listId);
    expect(store.getList()?.id).toBe(newId);
    expect(localStorage.getItem(lastListKey)).toBe(newId);
  });

  it('creates a list on first start without a link', async () => {
    const { store } = renderApp([], null);

    expect(await screen.findByText('Nothing left to get.')).toBeInTheDocument();
    await waitFor(() => expect(listIdFromHash(window.location.hash)).toBe(store.getList()?.id));
  });

  it('reopens the last list on a start without a link', async () => {
    localStorage.setItem(lastListKey, otherListId);
    renderApp([{ id: otherListId, items: [item('nails')] }], null);

    expect(await screen.findByRole('checkbox', { name: 'nails' })).toBeInTheDocument();
    await waitFor(() => expect(window.location.hash).toBe(`#/l/${otherListId}`));
  });
});

describe('with the synced store', () => {
  it('shows the list from the server and sends what the user adds and ticks', async () => {
    const server = new FakeCheckmeServer();
    server.seed(listId, ['milk']);
    const store = new SyncedListStore({
      api: createCheckmeApi(server.baseUrl, server.fetch),
      db: new MemoryLocalDb(),
      connectivity: null,
      log: () => {},
    });
    window.history.replaceState(null, '', `/#/l/${listId}`);
    const user = userEvent.setup();
    render(<App store={store} />);

    await user.click(await screen.findByRole('checkbox', { name: 'milk' }));
    await user.type(screen.getByLabelText('Add or search'), 'eggs{Enter}');

    expect(within(outstanding()).getByRole('checkbox', { name: 'eggs' })).toBeInTheDocument();
    await waitFor(() =>
      expect(server.items(listId).map((x) => `${x.name}:${x.state}`)).toEqual(['milk:done', 'eggs:outstanding']),
    );
    await store.close();
  });

  it('sends a new item with its amount and an amount change to the server', async () => {
    const server = new FakeCheckmeServer();
    server.seed(listId, ['milk']);
    const store = new SyncedListStore({
      api: createCheckmeApi(server.baseUrl, server.fetch),
      db: new MemoryLocalDb(),
      connectivity: null,
      log: () => {},
    });
    window.history.replaceState(null, '', `/#/l/${listId}`);
    const user = userEvent.setup();
    render(<App store={store} />);

    await user.type(await screen.findByLabelText('Add or search'), 'flour');
    await user.click(screen.getByRole('button', { name: 'Amount' }));
    await user.type(screen.getByLabelText('Quantity'), '1');
    await user.click(within(screen.getByRole('group', { name: 'Unit' })).getByRole('button', { name: 'kg' }));
    await user.type(screen.getByLabelText('Quantity'), '{Enter}');
    await user.click(screen.getByRole('button', { name: 'Edit milk' }));
    await user.type(within(screen.getByRole('dialog')).getByLabelText('Quantity'), '2{Enter}');

    await waitFor(() =>
      expect(server.items(listId).map((x) => [x.name, x.quantity, x.unit])).toEqual([
        ['milk', 2, 'pcs'],
        ['flour', 1, 'kg'],
      ]),
    );
    expect(within(outstanding()).getByRole('checkbox', { name: 'milk 2 pcs' })).toBeInTheDocument();
    await store.close();
  });
});
