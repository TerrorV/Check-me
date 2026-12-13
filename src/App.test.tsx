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
});
