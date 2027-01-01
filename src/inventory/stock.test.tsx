import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import type { StockMovement } from './client';
import { inventorySettingsKey, type InventorySettings } from './settings';

const saved: InventorySettings = { baseUrl: 'http://inventory.test:5190', apiKey: 'household-key' };
const fridge = { id: 10, name: 'Fridge' };
const pantry = { id: 11, name: 'Pantry' };

const milk = stockItem(1, 'Milk', { baseUnit: 'l', amount: 2, defaultConsumptionUnit: 'ml', locations: [fridge] });
const flour = stockItem(2, 'Flour', { baseUnit: 'g', amount: 750, locations: [pantry] });
const oatMilk = stockItem(3, 'Oat milk', { baseUnit: 'l', amount: 1 });
const eggs = stockItem(4, 'Eggs', { amount: 6, locations: [fridge] });

function movement(id: number, extra: Partial<StockMovement>): StockMovement {
  return {
    id,
    itemId: 1,
    delta: 0,
    enteredQuantity: 0,
    enteredUnit: 'l',
    reason: 'intake',
    sourceRef: null,
    memberId: null,
    note: null,
    createdAt: '2026-12-14T08:00:00Z',
    amountAfter: 0,
    ...extra,
  };
}

function renderStock(api: FakeInventoryApi, hash = '#/inventory/stock') {
  localStorage.setItem(inventorySettingsKey, JSON.stringify(saved));
  window.history.replaceState(null, '', `/${hash}`);
  const user = userEvent.setup();
  render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
  return { user };
}

const itemList = () => screen.getByRole('list', { name: 'Items' });
const rows = () =>
  within(itemList())
    .getAllByRole('button')
    .map((row) => row.textContent);
const view = (name: string) => screen.getByRole('region', { name });
const group = (region: HTMLElement, name: string) => within(region).getByRole('group', { name });
const buttons = (region: HTMLElement, name: string) =>
  within(group(region, name))
    .getAllByRole('button')
    .map((b) => b.textContent);
const pressed = (region: HTMLElement, name: string) =>
  within(group(region, name))
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.textContent);
const history = (region: HTMLElement) =>
  within(within(region).getByRole('list', { name: 'History' }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

async function openItem(user: ReturnType<typeof userEvent.setup>, name: string): Promise<HTMLElement> {
  await screen.findByRole('list', { name: 'Items' });
  await user.click(within(itemList()).getByRole('button', { name: new RegExp(`^${name}`) }));
  return view(name);
}

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => import('./InventorySection'));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('stock list', () => {
  it('shows every item by name with its amount, unit and locations', async () => {
    renderStock(new FakeInventoryApi({ items: [milk, flour, oatMilk, eggs] }));

    expect(await screen.findByRole('tab', { name: 'Stock' })).toHaveAttribute('aria-selected', 'true');
    await screen.findByRole('list', { name: 'Items' });
    expect(rows()).toEqual(['EggsFridge6 pcs', 'FlourPantry750 g', 'MilkFridge2 l', 'Oat milkNo location1 l']);
  });

  it('searches items by part of the name, in any case', async () => {
    const { user } = renderStock(new FakeInventoryApi({ items: [milk, flour, oatMilk, eggs] }));
    await screen.findByRole('list', { name: 'Items' });

    await user.type(screen.getByRole('searchbox', { name: 'Search items' }), ' MILK ');
    expect(rows()).toEqual(['MilkFridge2 l', 'Oat milkNo location1 l']);

    await user.clear(screen.getByRole('searchbox', { name: 'Search items' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search items' }), 'rice');
    expect(screen.getByText('No item matches “rice”.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Items' })).not.toBeInTheDocument();
  });

  it('says when there are no items yet', async () => {
    renderStock(new FakeInventoryApi());

    expect(await screen.findByText('Nothing is in stock yet. Tap “Add item” and enter what you have.')).toBeInTheDocument();
  });

  it('explains a failed load and tries again', async () => {
    const api = new FakeInventoryApi({ items: [milk] });
    api.failNext.set('getItems', { ok: false, status: 0 });
    const { user } = renderStock(api);

    expect(await screen.findByText(/Could not reach InventoryService/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('list', { name: 'Items' })).toBeInTheDocument();
  });

  it('opens from the Stock tab', async () => {
    const { user } = renderStock(new FakeInventoryApi({ items: [milk] }), '#/inventory');
    await screen.findByText('Nothing to put away.');

    await user.click(screen.getByRole('tab', { name: 'Stock' }));

    expect(window.location.hash).toBe('#/inventory/stock');
    expect(await screen.findByRole('list', { name: 'Items' })).toBeInTheDocument();
  });
});

describe('stock item', () => {
  it('shows the amount, locations and history, newest first', async () => {
    const api = new FakeInventoryApi({
      items: [milk],
      movements: [
        movement(1, { delta: 3, enteredQuantity: 3, enteredUnit: 'l', reason: 'intake', amountAfter: 3 }),
        movement(2, {
          delta: -0.5,
          enteredQuantity: -500,
          enteredUnit: 'ml',
          reason: 'consumption',
          amountAfter: 2.5,
          note: 'pancakes',
        }),
        movement(3, { delta: -0.5, enteredQuantity: -0.5, enteredUnit: 'l', reason: 'correction', amountAfter: 2 }),
      ],
    });
    const { user } = renderStock(api);

    const region = await openItem(user, 'Milk');

    expect(within(region).getByLabelText('In stock')).toHaveTextContent('2 l');
    expect(within(region).getByText('Kept in Fridge')).toBeInTheDocument();
    const shown = await within(region).findAllByRole('listitem');
    expect(shown).toHaveLength(3);
    const lines = history(region);
    expect(lines[0]).toMatch(/^Correction −0\.5 l.* · then 2 l$/);
    expect(lines[1]).toMatch(/^Used −500 ml.* · then 2\.5 l · pancakes$/);
    expect(lines[2]).toMatch(/^Added \+3 l.* · then 3 l$/);
    expect(api.calls).toContain('getMovements');
  });

  it('records consumption in the item\'s consumption unit and updates amount, history and list', async () => {
    const api = new FakeInventoryApi({ items: [milk] });
    const { user } = renderStock(api);
    const region = await openItem(user, 'Milk');
    expect(await within(region).findByText('No movements yet.')).toBeInTheDocument();

    expect(pressed(region, 'Reason')).toEqual(['Used']);
    expect(buttons(region, 'Unit')).toEqual(['ml', 'l']);
    expect(pressed(region, 'Unit')).toEqual(['ml']);
    await user.type(within(region).getByLabelText('Quantity'), '250');
    await user.type(within(region).getByLabelText('Note (optional)'), ' cereal ');
    await user.click(within(region).getByRole('button', { name: 'Record' }));

    expect(await within(region).findByRole('status')).toHaveTextContent('Used −250 ml of Milk. Now 1.75 l.');
    expect(api.recorded.map((r) => r.request)).toEqual([{ quantity: -250, unit: 'ml', reason: 'consumption', note: 'cereal' }]);
    expect(within(region).getByLabelText('In stock')).toHaveTextContent('1.75 l');
    expect(history(region)[0]).toMatch(/^Used −250 ml.* · then 1\.75 l · cereal$/);
    expect(within(region).getByLabelText('Quantity')).toHaveValue('');

    await user.click(within(region).getByRole('button', { name: 'All items' }));
    expect(rows()).toEqual(['MilkFridge1.75 l']);
  });

  it('records use, an intake and a correction either way with the right sign', async () => {
    const api = new FakeInventoryApi({ items: [flour] });
    const { user } = renderStock(api);
    const region = await openItem(user, 'Flour');
    await within(region).findByText('No movements yet.');
    const record = async (reason: string, quantity: string, unit: string, direction?: string) => {
      await user.click(within(group(region, 'Reason')).getByRole('button', { name: reason }));
      if (direction !== undefined) {
        await user.click(within(group(region, 'Correction')).getByRole('button', { name: direction }));
      }
      await user.click(within(group(region, 'Unit')).getByRole('button', { name: unit }));
      await user.type(within(region).getByLabelText('Quantity'), quantity);
      await user.click(within(region).getByRole('button', { name: 'Record' }));
      await waitFor(() => expect(within(region).getByRole('status')).toHaveTextContent(new RegExp(`^${reason} `)));
    };

    await record('Used', '100', 'g');
    await record('Added', '1,5', 'kg');
    await record('Correction', '50', 'g', 'Remove');
    await record('Correction', '0.2', 'kg', 'Add');

    expect(api.recorded.map((r) => r.request)).toEqual([
      { quantity: -100, unit: 'g', reason: 'consumption' },
      { quantity: 1.5, unit: 'kg', reason: 'intake' },
      { quantity: -50, unit: 'g', reason: 'correction' },
      { quantity: 0.2, unit: 'kg', reason: 'correction' },
    ]);
    expect(within(region).getByLabelText('In stock')).toHaveTextContent('2,300 g');
    expect(new Set(api.recorded.map((r) => r.idempotencyKey)).size).toBe(4);
  });

  it('shows the 422 unit error and offers only the units InventoryService accepts', async () => {
    const api = new FakeInventoryApi({ items: [{ ...milk, allowedUnits: ['pcs', 'ml', 'l'] }] });
    const { user } = renderStock(api);
    const region = await openItem(user, 'Milk');
    // The item's per-item conversion was removed on the server after the page loaded.
    api.items = [milk];

    await user.click(within(group(region, 'Unit')).getByRole('button', { name: 'pcs' }));
    await user.type(within(region).getByLabelText('Quantity'), '1');
    await user.click(within(region).getByRole('button', { name: 'Record' }));

    expect(await within(region).findByRole('alert')).toHaveTextContent('Milk cannot be measured in pcs. Use ml or l.');
    expect(buttons(region, 'Unit')).toEqual(['ml', 'l']);
    expect(pressed(region, 'Unit')).toEqual(['ml']);
    expect(within(region).getByLabelText('In stock')).toHaveTextContent('2 l');
    expect(api.movements).toEqual([]);

    await user.click(within(region).getByRole('button', { name: 'Record' }));
    expect(await within(region).findByRole('status')).toHaveTextContent('Used −1 ml of Milk. Now 1.999 l.');
    expect(within(region).queryByText(/cannot be measured/)).not.toBeInTheDocument();
  });

  it('shows the stock on hand when a movement would take more (409)', async () => {
    const api = new FakeInventoryApi({ items: [{ ...milk, amount: 0.5 }] });
    const { user } = renderStock(api);
    const region = await openItem(user, 'Milk');

    await user.click(within(group(region, 'Unit')).getByRole('button', { name: 'l' }));
    await user.type(within(region).getByLabelText('Quantity'), '1');
    await user.click(within(region).getByRole('button', { name: 'Record' }));

    expect(await within(region).findByText('Not enough Milk: 0.5 l in stock, this takes 1 l.')).toBeInTheDocument();
    expect(api.movements).toEqual([]);
    expect(within(region).getByLabelText('Quantity')).toHaveValue('1');
  });

  it('sends the same idempotency key when the same movement is retried after no answer', async () => {
    const api = new FakeInventoryApi({ items: [eggs] });
    api.failNext.set('recordMovement', { ok: false, status: 0 });
    const { user } = renderStock(api);
    const region = await openItem(user, 'Eggs');

    await user.type(within(region).getByLabelText('Quantity'), '2');
    await user.click(within(region).getByRole('button', { name: 'Record' }));
    expect(await within(region).findByText(/Could not reach InventoryService/)).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Record' }));
    await within(region).findByRole('status');
    await user.type(within(region).getByLabelText('Quantity'), '2');
    await user.click(within(region).getByRole('button', { name: 'Record' }));
    await waitFor(() => expect(within(region).getByRole('status')).toHaveTextContent('Now 2 pcs.'));

    const keys = api.recorded.map((r) => r.idempotencyKey);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(api.movements.map((m) => m.delta)).toEqual([-2, -2]);
  });

  it('asks for a quantity it can send', async () => {
    const api = new FakeInventoryApi({ items: [eggs] });
    const { user } = renderStock(api);
    const region = await openItem(user, 'Eggs');

    await user.click(within(region).getByRole('button', { name: 'Record' }));
    expect(within(region).getByText('Enter the quantity.')).toBeInTheDocument();
    await user.type(within(region).getByLabelText('Quantity'), '-1');
    await user.click(within(region).getByRole('button', { name: 'Record' }));
    expect(within(region).getByText('Use a number with up to 3 decimals.')).toBeInTheDocument();

    expect(api.recorded).toEqual([]);
  });

  it('explains a history that did not load and tries again', async () => {
    const api = new FakeInventoryApi({ items: [milk] });
    api.failNext.set('getMovements', { ok: false, status: 401 });
    const { user } = renderStock(api);
    const region = await openItem(user, 'Milk');

    expect(await within(region).findByText('InventoryService refused the API key. Check the settings.')).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Try again' }));

    expect(await within(region).findByText('No movements yet.')).toBeInTheDocument();
  });

  it('goes back to the list when the item is gone', async () => {
    const api = new FakeInventoryApi({ items: [milk, eggs] });
    const { user } = renderStock(api);
    await screen.findByRole('list', { name: 'Items' });
    api.items = [eggs];

    await user.click(within(itemList()).getByRole('button', { name: /^Milk/ }));

    expect(await screen.findByRole('status')).toHaveTextContent('Milk is no longer in InventoryService.');
    expect(await screen.findByRole('list', { name: 'Items' })).toBeInTheDocument();
    expect(rows()).toEqual(['EggsFridge6 pcs']);
  });
});
