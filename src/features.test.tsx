// The brand's feature switches (CM-071). The build leaves the code of a switched-off feature out
// (scripts/check-brand.mjs checks that); here the switches are changed at run time.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryListStore } from './store/MemoryListStore';
import { FakeInventoryApi, stockItem } from './test/fakeInventory';
import { FakeCheckmeServer } from './test/fakeServer';
import { device } from './test/storesSetup';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';

interface Switches {
  readonly inventory?: boolean;
  readonly scan?: boolean;
  readonly recognition?: boolean;
  readonly stores?: boolean;
}

/** The app as a build with these switches has it, with InventoryService configured in this browser. */
async function renderApp({ inventory = true, scan = true, recognition = true, stores = true }: Switches, hash = `#/l/${listId}`) {
  vi.stubGlobal('__FEATURE_INVENTORY__', inventory);
  vi.stubGlobal('__FEATURE_SCAN__', scan);
  vi.stubGlobal('__FEATURE_RECOGNITION__', recognition);
  vi.stubGlobal('__FEATURE_STORES__', stores);
  vi.resetModules();
  const { default: App } = await import('./App');
  localStorage.setItem('checkme.inventory.settings', JSON.stringify({ baseUrl: 'https://inventory.example', apiKey: 'k' }));
  localStorage.setItem('checkme.lastListId', listId);
  window.history.replaceState(null, '', `/${hash}`);
  const fake = new FakeInventoryApi({ items: [stockItem(1, 'Milk')], capabilities: { recognition: true } });
  const inventoryApi = vi.fn(() => fake);
  const store = new MemoryListStore({ lists: [{ id: listId, items: [] }] });
  render(<App store={store} inventoryApi={inventoryApi} stores={device(new FakeCheckmeServer()).start()} />);
  await screen.findByLabelText('Add or search');
  return { inventoryApi };
}

const button = (name: string) => screen.queryByRole('button', { name });
const places = () => screen.queryAllByRole('link').map((x) => x.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('feature switches', () => {
  it('with everything on, shows the inventory, stores, scan and photo buttons', async () => {
    await renderApp({});
    expect(await screen.findByRole('button', { name: 'Scan a receipt or cart' })).toBeInTheDocument();
    expect(button('Find on the shelf')).toBeInTheDocument();
    expect(places()).toEqual(['Lists', 'Inventory', 'Stores']);
    expect(button('Barcode')).toBeInTheDocument();
  });

  it('with everything off, is a plain checklist that never calls InventoryService', async () => {
    const { inventoryApi } = await renderApp({ inventory: false, scan: false, recognition: false, stores: false });
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument(); // one place needs no bar
    expect(places()).toEqual([]);
    expect(button('Barcode')).not.toBeInTheDocument();
    expect(button('Scan a receipt or cart')).not.toBeInTheDocument();
    expect(button('Find on the shelf')).not.toBeInTheDocument();
    expect(button('Open list')).toBeInTheDocument();
    expect(inventoryApi).not.toHaveBeenCalled();
  });

  it.each([true, false])('has "Scan a code" in the open-list dialog only with scanning (%s)', async (scan) => {
    await renderApp({ scan });
    await userEvent.click(screen.getByRole('button', { name: 'Open list' }));
    expect(screen.getByRole('dialog', { name: 'Open a list' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Scan a code' })).toHaveLength(scan ? 1 : 0);
  });

  it.each([true, false])('has "Scan a code" in the open-store dialog only with scanning (%s)', async (scan) => {
    await renderApp({ scan });
    await userEvent.click(screen.getByRole('link', { name: 'Stores' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open by link' }));
    expect(screen.getByRole('dialog', { name: 'Open a store' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Scan a code' })).toHaveLength(scan ? 1 : 0);
  });

  it.each(['#/inventory', '#/inventory/stock', '#/inventory/settings'])(
    'without the inventory section, %s opens the last list',
    async (hash) => {
      await renderApp({ inventory: false, recognition: false }, hash);
      expect(window.location.hash).toBe(`#/l/${listId}`);
    },
  );

  it.each(['#/stores', `#/s/${listId}`])('without the stores, %s opens the last list', async (hash) => {
    await renderApp({ stores: false }, hash);
    expect(window.location.hash).toBe(`#/l/${listId}`);
  });

  it('without photo recognition, its settings open the last list and the inventory settings have no button for them', async () => {
    await renderApp({ recognition: false }, '#/inventory/recognition');
    expect(window.location.hash).toBe(`#/l/${listId}`);
    window.location.hash = '#/inventory/settings';
    expect(await screen.findByLabelText('InventoryService address')).toBeInTheDocument();
    expect(button('Photo recognition settings')).not.toBeInTheDocument();
  });

  it('switches recognition off without asking InventoryService', async () => {
    const { inventoryApi } = await renderApp({ recognition: false });
    expect(button('Scan a receipt or cart')).not.toBeInTheDocument();
    expect(button('Find on the shelf')).not.toBeInTheDocument();
    expect(button('Barcode')).toBeInTheDocument();
    expect(inventoryApi).not.toHaveBeenCalled();
  });
});
