import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import type { IntakeEntry, InventoryResult, StockItem } from './client';
import type { InventoryConnection } from './client';
import { inventorySettingsKey, type InventorySettings } from './settings';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const saved: InventorySettings = { baseUrl: 'http://inventory.test:5190', apiKey: 'household-key' };

const milk: StockItem = stockItem(1, 'Milk', { baseUnit: 'l' });
const flour: StockItem = stockItem(2, 'Flour', { baseUnit: 'g', locations: [{ id: 11, name: 'Pantry' }] });
const eggs: StockItem = stockItem(3, 'Eggs');
const locations = [
  { id: 10, name: 'Fridge' },
  { id: 11, name: 'Pantry' },
];

function entry(id: number, name: string, extra: Partial<IntakeEntry> = {}): IntakeEntry {
  return { id, name, quantity: null, unit: null, barcode: null, createdAt: '2026-12-14T08:00:00Z', suggestedItemId: null, ...extra };
}

function renderInventory(
  api: FakeInventoryApi,
  { hash = '#/inventory', settings = saved as InventorySettings | null } = {},
) {
  if (settings !== null) {
    localStorage.setItem(inventorySettingsKey, JSON.stringify(settings));
  }
  window.history.replaceState(null, '', `/${hash}`);
  const store = new MemoryListStore({ lists: [{ id: listId, items: [] }] });
  const usedSettings: InventoryConnection[] = [];
  const user = userEvent.setup();
  render(
    <App
      store={store}
      inventoryApi={(s) => {
        usedSettings.push(s);
        return api;
      }}
    />,
  );
  return { user, store, usedSettings };
}

const card = (name: string) => screen.getByRole('region', { name });
const unitGroup = (region: HTMLElement) => within(region).getByRole('group', { name: 'Unit' });
const unitButtons = (region: HTMLElement) => within(unitGroup(region)).getAllByRole('button').map((b) => b.textContent);
const pressedUnit = (region: HTMLElement) =>
  within(unitGroup(region))
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.textContent);

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => import('./InventorySection'));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('inventory settings', () => {
  it('asks for the address and key before anything else and opens no list', async () => {
    const api = new FakeInventoryApi();
    const { store, usedSettings } = renderInventory(api, { settings: null });

    expect(await screen.findByText('Set the InventoryService address and API key first.')).toBeInTheDocument();
    expect(screen.getByLabelText('InventoryService address')).toHaveValue('');
    expect(usedSettings).toEqual([]);
    expect(api.calls).toEqual([]);
    expect(store.getList()).toBeNull();
    expect(window.location.hash).toBe('#/inventory');
  });

  it('keeps the address and key in this browser only and checks the connection', async () => {
    const api = new FakeInventoryApi({ locations });
    const { user, usedSettings } = renderInventory(api, { hash: '#/inventory/settings', settings: null });

    await user.type(screen.getByLabelText('InventoryService address'), ' http://inventory.test:5190/ ');
    await user.type(screen.getByLabelText('API key'), ' household-key ');
    expect(screen.getByLabelText('API key')).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved. Connected to InventoryService.')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(inventorySettingsKey) ?? 'null')).toEqual(saved);
    expect(Object.keys(localStorage)).toEqual([inventorySettingsKey]);
    expect(usedSettings.at(-1)).toEqual(saved);
    expect(api.calls).toEqual(['getLocations']);
  });

  it('refuses an address with a path or no scheme, and an empty key', async () => {
    const api = new FakeInventoryApi();
    const { user } = renderInventory(api, { hash: '#/inventory/settings', settings: null });

    await user.type(screen.getByLabelText('InventoryService address'), 'inventory.test:5190/api');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Use an address such as http://server:5190, without a path.')).toBeInTheDocument();
    expect(screen.getByText('Enter the API key.')).toBeInTheDocument();
    expect(localStorage.getItem(inventorySettingsKey)).toBeNull();
    expect(api.calls).toEqual([]);
  });

  it('says so when InventoryService refuses the key', async () => {
    const api = new FakeInventoryApi();
    api.failNext.set('getLocations', { ok: false, status: 401 });
    const { user } = renderInventory(api, { hash: '#/inventory/settings' });

    expect(screen.getByLabelText('InventoryService address')).toHaveValue(saved.baseUrl);
    expect(screen.getByLabelText('API key')).toHaveValue(saved.apiKey);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('InventoryService refused the API key. Check the settings.')).toBeInTheDocument();
  });

  it('forgets the address and key', async () => {
    const { user } = renderInventory(new FakeInventoryApi(), { hash: '#/inventory/settings' });

    await user.click(screen.getByRole('button', { name: 'Forget' }));

    expect(localStorage.getItem(inventorySettingsKey)).toBeNull();
    expect(screen.getByLabelText('API key')).toHaveValue('');
  });
});

describe('put away with barcodes', () => {
  const code = '4006381333931';
  const scanName = { name: 'Scan to pick the item' };
  const itemBox = (region: HTMLElement) => within(region).getByRole('combobox', { name: 'Item' });

  /** Opens the card's scanner and enters the number by hand, which takes the same way as a scanned one. */
  async function scan(user: ReturnType<typeof userEvent.setup>, name: string, barcode: string) {
    await user.click(within(await screen.findByRole('region', { name })).getByRole('button', scanName));
    await user.type(screen.getByRole('textbox', { name: 'Barcode number' }), `${barcode}{Enter}`);
  }

  const scannerClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  it("shows a scanned entry's barcode and the item InventoryService pre-selected by it", async () => {
    const api = new FakeInventoryApi({
      entries: [entry(1, 'Oat drink', { barcode: code, suggestedItemId: 1 })],
      items: [milk, flour],
      locations,
    });
    renderInventory(api);

    const region = await screen.findByRole('region', { name: 'Oat drink' });
    expect(within(region).getByText(`Barcode ${code}`)).toBeInTheDocument();
    expect(itemBox(region)).toHaveValue('Milk');
    expect(within(region).getByText('Suggested: same barcode')).toBeInTheDocument();
    expect(within(region).queryByRole('button', scanName)).not.toBeInTheDocument();
  });

  it('picks the item of a scanned barcode and puts nothing away by itself', async () => {
    const api = new FakeInventoryApi({ entries: [entry(1, 'Plain')], items: [flour], locations });
    const { user } = renderInventory(api);
    const region = await screen.findByRole('region', { name: 'Plain' });
    expect(within(region).queryByText(/^Barcode /)).not.toBeInTheDocument();
    expect(itemBox(region)).toHaveValue('New item');
    await user.type(within(region).getByLabelText('Quantity'), '500');
    // Linked after the screen was loaded, so the screen does not know the item yet.
    api.items = [flour, milk];
    api.barcodes = { [code]: milk.id };

    await scan(user, 'Plain', code);

    await scannerClosed();
    expect(itemBox(region)).toHaveValue('Milk');
    expect(within(region).getByText('Picked by barcode')).toBeInTheDocument();
    expect(pressedUnit(region)).toEqual(['l']);
    expect(api.assigned).toEqual([]);
    await user.click(within(region).getByRole('button', { name: 'Put away' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Put away Milk: 500 l.');
    expect(api.assigned.map((a) => a.request.itemId)).toEqual([milk.id]);
  });

  it('offers scanning for a barcode that no item has, and keeps the scanner open when it finds nothing', async () => {
    const api = new FakeInventoryApi({ entries: [entry(1, 'Plain', { barcode: code })], items: [flour], locations });
    const { user } = renderInventory(api);

    await scan(user, 'Plain', code);

    expect(await screen.findByText(new RegExp(`^No item has the barcode ${code} yet`))).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Scan a barcode' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await scannerClosed();
    expect(itemBox(card('Plain'))).toHaveValue('New item');
    expect(api.assigned).toEqual([]);
  });

  it('says why a lookup failed and takes another scan', async () => {
    const api = new FakeInventoryApi({
      entries: [entry(1, 'Plain')],
      items: [milk],
      barcodes: { [code]: milk.id },
      locations,
    });
    api.failNext.set('getItemByBarcode', { ok: false, status: 0 });
    const { user } = renderInventory(api);

    await scan(user, 'Plain', code);
    expect(await screen.findByText(/^Could not reach InventoryService/)).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Barcode number' }), `${code}{Enter}`);
    await scannerClosed();
    expect(itemBox(card('Plain'))).toHaveValue('Milk');
  });

  it('ignores an answer that arrives after the scanner was closed', async () => {
    const api = new FakeInventoryApi({ entries: [entry(1, 'Plain')], items: [milk], locations });
    let answer: (result: InventoryResult<StockItem>) => void = () => {};
    api.getItemByBarcode = () => new Promise((resolve) => (answer = resolve));
    const { user } = renderInventory(api);

    await scan(user, 'Plain', code);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await scannerClosed();
    await act(async () => answer({ ok: true, value: milk }));

    expect(itemBox(card('Plain'))).toHaveValue('New item');
  });
});

describe('put away', () => {
  it('lists pending purchases with the suggested item, quantity and that item\'s units', async () => {
    const api = new FakeInventoryApi({
      entries: [
        entry(1, 'milk', { quantity: 2, unit: 'l', suggestedItemId: 1 }),
        entry(2, 'Basil', { quantity: 1, unit: 'pcs' }),
      ],
      items: [milk, flour, eggs],
      locations,
    });
    renderInventory(api);

    const milkCard = await screen.findByRole('region', { name: 'milk' });
    expect(within(milkCard).getByText('Bought 2 l')).toBeInTheDocument();
    expect(within(milkCard).getByRole('combobox', { name: 'Item' })).toHaveValue('Milk');
    expect(within(milkCard).getByText('Suggested: same name')).toBeInTheDocument();
    expect(within(milkCard).getByLabelText('Quantity')).toHaveValue('2');
    expect(unitButtons(milkCard)).toEqual(['ml', 'l']);
    expect(pressedUnit(milkCard)).toEqual(['l']);
    expect(within(within(milkCard).getByRole('group', { name: 'Put in' })).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Fridge',
      'Pantry',
    ]);

    const basil = card('Basil');
    expect(within(basil).getByRole('combobox', { name: 'Item' })).toHaveValue('New item');
    expect(within(basil).getByLabelText('New item name')).toHaveValue('Basil');
    expect(unitButtons(basil)).toEqual(['pcs', 'g', 'kg', 'ml', 'l']);
  });

  it('assigns a purchase to the suggested item with the picked locations', async () => {
    const api = new FakeInventoryApi({
      entries: [entry(1, 'milk', { quantity: 2, unit: 'l', suggestedItemId: 1 })],
      items: [milk, flour],
      locations,
    });
    const { user } = renderInventory(api);

    const milkCard = await screen.findByRole('region', { name: 'milk' });
    await user.clear(within(milkCard).getByLabelText('Quantity'));
    await user.type(within(milkCard).getByLabelText('Quantity'), '1,5');
    await user.click(within(milkCard).getByRole('button', { name: 'Fridge' }));
    await user.click(within(milkCard).getByRole('button', { name: 'Put away' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Put away Milk: 1.5 l.');
    expect(api.assigned).toEqual([{ entryId: 1, request: { itemId: 1, quantity: 1.5, unit: 'l', locationIds: [10] } }]);
    expect(screen.queryByRole('region', { name: 'milk' })).not.toBeInTheDocument();
    expect(screen.getByText('Nothing to put away.')).toBeInTheDocument();
  });

  it('creates a new item for a purchase with no match, counted in the picked unit', async () => {
    const api = new FakeInventoryApi({ entries: [entry(4, 'basil ')], items: [milk], locations });
    const { user } = renderInventory(api);

    const basil = await screen.findByRole('region', { name: 'basil' });
    expect(within(basil).getByText('Bought, no amount given')).toBeInTheDocument();
    await user.clear(within(basil).getByLabelText('New item name'));
    await user.type(within(basil).getByLabelText('New item name'), 'Fresh basil');
    await user.type(within(basil).getByLabelText('Quantity'), '30');
    await user.click(within(unitGroup(basil)).getByRole('button', { name: 'g' }));
    expect(within(basil).getByText('Counted in g')).toBeInTheDocument();
    await user.click(within(basil).getByRole('button', { name: 'Put away' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Put away Fresh basil: 30 g.');
    expect(api.assigned[0].request).toEqual({
      newItem: { name: 'Fresh basil', baseUnit: 'g' },
      quantity: 30,
      unit: 'g',
      locationIds: [],
    });
    await waitFor(() => expect(api.calls.filter((c) => c === 'getItems')).toHaveLength(2));
  });

  it('puts a purchase into another item, offering only the units that item takes', async () => {
    const api = new FakeInventoryApi({
      entries: [entry(5, 'plain flour', { quantity: 1, unit: 'kg' })],
      items: [milk, flour, eggs],
      locations,
    });
    const { user } = renderInventory(api);

    const region = await screen.findByRole('region', { name: 'plain flour' });
    const picker = within(region).getByRole('combobox', { name: 'Item' });
    await user.clear(picker);
    await user.type(picker, 'flo');
    await user.click(await screen.findByRole('option', { name: 'Flour' }));

    expect(picker).toHaveValue('Flour');
    expect(within(region).queryByLabelText('New item name')).not.toBeInTheDocument();
    expect(within(region).getByText('Kept in Pantry')).toBeInTheDocument();
    expect(unitButtons(region)).toEqual(['g', 'kg']);
    expect(pressedUnit(region)).toEqual(['kg']);

    await user.clear(picker);
    await user.type(picker, 'egg');
    await user.click(await screen.findByRole('option', { name: 'Eggs' }));
    expect(unitButtons(region)).toEqual(['pcs']);
    expect(pressedUnit(region)).toEqual(['pcs']);

    await user.clear(picker);
    await user.type(picker, 'flo');
    await user.click(await screen.findByRole('option', { name: 'Flour' }));
    await user.click(within(region).getByRole('button', { name: 'Put away' }));

    await screen.findByRole('status');
    expect(api.assigned[0].request).toEqual({ itemId: 2, quantity: 1, unit: 'kg', locationIds: [] });
  });

  it('dismisses a purchase', async () => {
    const api = new FakeInventoryApi({ entries: [entry(6, 'gift wrap'), entry(7, 'milk', { suggestedItemId: 1 })], items: [milk] });
    const { user } = renderInventory(api);

    await user.click(within(await screen.findByRole('region', { name: 'gift wrap' })).getByRole('button', { name: 'Dismiss' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Dismissed gift wrap.');
    expect(api.dismissed).toEqual([6]);
    expect(screen.queryByRole('region', { name: 'gift wrap' })).not.toBeInTheDocument();
    expect(card('milk')).toBeInTheDocument();
    expect(api.assigned).toEqual([]);
  });

  it('shows the units the item takes when InventoryService refuses the unit (422)', async () => {
    const api = new FakeInventoryApi({
      entries: [entry(8, 'milk', { quantity: 1, unit: 'l', suggestedItemId: 1 })],
      items: [{ ...milk, allowedUnits: ['pcs', 'ml', 'l'] }],
    });
    api.failNext.set('assignIntake', { ok: false, status: 422, allowedUnits: ['ml', 'l'] });
    const { user } = renderInventory(api);

    const region = await screen.findByRole('region', { name: 'milk' });
    await user.click(within(unitGroup(region)).getByRole('button', { name: 'pcs' }));
    await user.click(within(region).getByRole('button', { name: 'Put away' }));

    expect(await within(region).findByRole('alert')).toHaveTextContent('Milk cannot be measured in pcs. Use ml or l.');
    expect(unitButtons(region)).toEqual(['ml', 'l']);
    expect(pressedUnit(region)).toEqual(['l']);
    expect(api.assigned).toEqual([]);

    await user.click(within(region).getByRole('button', { name: 'Put away' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Put away Milk: 1 l.');
  });

  it('drops a purchase someone else already dealt with (409)', async () => {
    const api = new FakeInventoryApi({ entries: [entry(9, 'milk', { quantity: 1, unit: 'l', suggestedItemId: 1 })], items: [milk] });
    api.failNext.set('assignIntake', { ok: false, status: 409, entryStatus: 'dismissed' });
    const { user } = renderInventory(api);

    await user.click(within(await screen.findByRole('region', { name: 'milk' })).getByRole('button', { name: 'Put away' }));

    expect(await screen.findByRole('status')).toHaveTextContent('milk was already dismissed.');
    expect(screen.queryByRole('region', { name: 'milk' })).not.toBeInTheDocument();
  });

  it('keeps the purchase and explains a quantity the API would refuse', async () => {
    const api = new FakeInventoryApi({ entries: [entry(10, 'milk', { suggestedItemId: 1 })], items: [milk] });
    const { user } = renderInventory(api);

    const region = await screen.findByRole('region', { name: 'milk' });
    await user.click(within(region).getByRole('button', { name: 'Put away' }));
    expect(within(region).getByText('Enter the quantity.')).toBeInTheDocument();

    await user.type(within(region).getByLabelText('Quantity'), '0.0001');
    await user.click(within(region).getByRole('button', { name: 'Put away' }));
    expect(within(region).getByText('Use a number with up to 3 decimals.')).toBeInTheDocument();
    expect(api.calls).not.toContain('assignIntake');
  });

  it('shows a failed assignment in the card and keeps the form', async () => {
    const api = new FakeInventoryApi({ entries: [entry(11, 'milk', { quantity: 1, unit: 'l', suggestedItemId: 1 })], items: [milk] });
    api.failNext.set('assignIntake', { ok: false, status: 0 });
    const { user } = renderInventory(api);

    const region = await screen.findByRole('region', { name: 'milk' });
    await user.click(within(region).getByRole('button', { name: 'Put away' }));

    expect(await within(region).findByText(/Could not reach InventoryService/)).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Put away' })).toBeEnabled();
  });

  it('explains a failed load and tries again', async () => {
    const api = new FakeInventoryApi({ entries: [entry(12, 'milk')], items: [milk] });
    api.failNext.set('getPendingIntake', { ok: false, status: 401 });
    const { user } = renderInventory(api);

    expect(await screen.findByText('InventoryService refused the API key. Check the settings.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('region', { name: 'milk' })).toBeInTheDocument();
  });

  it('uses the saved address and key', async () => {
    const { usedSettings } = renderInventory(new FakeInventoryApi());

    expect(await screen.findByText('Nothing to put away.')).toBeInTheDocument();
    expect(usedSettings).toEqual([saved]);
  });
});

describe('inventory navigation', () => {
  it('goes from the shopping list to inventory and back', async () => {
    const api = new FakeInventoryApi({ entries: [entry(1, 'milk')] });
    const { user } = renderInventory(api, { hash: `#/l/${listId}` });

    await user.click(await screen.findByRole('button', { name: 'Inventory' }));
    expect(window.location.hash).toBe('#/inventory');
    expect(await screen.findByRole('tab', { name: 'Put away' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('region', { name: 'milk' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Inventory settings' }));
    expect(window.location.hash).toBe('#/inventory/settings');
    expect(await screen.findByLabelText('InventoryService address')).toHaveValue(saved.baseUrl);

    await user.click(screen.getByRole('button', { name: 'Back to inventory' }));
    expect(window.location.hash).toBe('#/inventory');
    expect(await screen.findByRole('region', { name: 'milk' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Shopping list' }));
    expect(window.location.hash).toBe(`#/l/${listId}`);
    expect(await screen.findByText('Nothing left to get.')).toBeInTheDocument();
  });

  it('opens the last list when leaving an inventory page the app started on', async () => {
    const { user, store } = renderInventory(new FakeInventoryApi());
    await screen.findByText('Nothing to put away.');
    expect(store.getList()).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Shopping list' }));

    expect(await screen.findByText('Nothing left to get.')).toBeInTheDocument();
    expect(store.getList()).not.toBeNull();
  });
});
