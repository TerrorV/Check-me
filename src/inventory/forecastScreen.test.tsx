// "Probably running out" (CM-132) without accounts: there is one list, and the switch is in the settings of the inventory.
// With accounts, and in every language: src/account/runningOut.test.tsx.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { MemoryListStore } from '../store/MemoryListStore';
import { estimate, FakeInventoryApi } from '../test/fakeInventory';
import { inventorySettingsKey } from './settings';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) });
});

afterEach(() => {
  vi.useRealTimers();
});

it('knows what is on the open list, adds to it, and asks unless that is switched off', async () => {
  const user = userEvent.setup();
  const item = (id: string, name: string, state: 'outstanding' | 'done') => ({ id, name, state, updatedAt: '2026-12-29T10:00:00Z' });
  const store = new MemoryListStore({ lists: [{ id: listId, items: [item('1', 'milk', 'outstanding'), item('2', 'Eggs', 'done')] }] });
  await store.open(listId);
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  const api = new FakeInventoryApi({});
  api.forecast = { items: [estimate('Milk', '2026-12-31'), estimate('Eggs', '2027-01-01')], ask: { itemId: 3, name: 'Rice' } };
  window.history.replaceState(null, '', '/#/inventory/forecast');
  render(<App store={store} inventoryApi={() => api} />);
  const soon = await screen.findByRole('region', { name: 'In the next seven days' });
  expect(within(soon).getByRole('button', { name: 'On the list: Milk' })).toBeDisabled();
  await user.click(within(soon).getByRole('button', { name: 'Add to the list: Eggs' })); // it was bought, and is needed again
  expect(await screen.findByText('Added to the list: Eggs.')).toBeInTheDocument();
  await waitFor(() => expect(store.getList()?.items.map(({ name, state }) => [name, state])).toEqual([['milk', 'outstanding'], ['Eggs', 'outstanding']]));
  expect(screen.getByRole('group', { name: 'Do you still have Rice?' })).toBeInTheDocument();

  act(() => void (window.location.hash = '#/inventory/settings'));
  await user.click(await screen.findByRole('switch', { name: 'No questions' }));
  act(() => void (window.location.hash = '#/inventory/forecast'));
  await screen.findByRole('region', { name: 'In the next seven days' });
  expect(screen.queryByText('Do you still have Rice?')).not.toBeInTheDocument();
});
