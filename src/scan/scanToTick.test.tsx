// The scanner of a build without photo recognition. With it the camera for photos reads the barcodes, and everything here holds
// for that too, as both use `useTicking`; what is different there: src/photo/scanCamera.test.tsx.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { createCheckmeApi } from '../api/client';
import { inventorySettingsKey } from '../inventory/settings';
import { MemoryListStore } from '../store/MemoryListStore';
import { MemoryLocalDb } from '../store/localDb';
import { SyncedListStore } from '../store/SyncedListStore';
import type { Item, ListStore } from '../store/types';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import { FakeCheckmeServer } from '../test/fakeServer';
import type { DetectedCode } from './detector';
import { knownBarcodesKey, recallBarcode, rememberBarcode } from './knownBarcodes';
import { lookupTimeoutMs } from './resolveBarcode';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const milkCode = '4006381333931';
const eggsCode = '96385074';

let seq = 0;
function item(name: string, extra: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    name,
    state: 'outstanding',
    updatedAt: '2026-12-21T00:00:00.000Z',
    ...extra,
  };
}

const items = (store: ListStore): readonly Item[] => store.getList()?.items ?? [];
const find = (store: ListStore, name: string): Item | undefined => items(store).find((x) => x.name === name);
const summary = (store: ListStore) =>
  items(store).map((x) => [x.name, x.state, x.barcode].filter((part) => part !== undefined).join(' '));

async function openScanner(store: ListStore, inventory?: FakeInventoryApi) {
  if (inventory !== undefined) {
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  }
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const user = userEvent.setup();
  const inventoryApi = vi.fn(() => inventory as FakeInventoryApi);
  render(<App store={store} inventoryApi={inventoryApi} />);
  await user.click(await screen.findByRole('button', { name: 'Scan' }));
  return { user, inventoryApi };
}

async function openWith(listItems: Item[], inventory?: FakeInventoryApi) {
  const store = new MemoryListStore({ lists: [{ id: listId, items: listItems }] });
  return { store, ...(await openScanner(store, inventory)) };
}

type User = ReturnType<typeof userEvent.setup>;

/** Enters the number by hand, which takes the same way as a scanned one. */
async function enter(user: User, barcode: string) {
  await user.type(screen.getByRole('textbox', { name: 'Barcode number' }), `${barcode}{Enter}`);
}

const ticked = (name: string) => screen.findByText(`Ticked off ${name}`);
const question = () => screen.findByRole('dialog', { name: 'Which item is this?' });
const noQuestion = () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'Which item is this?' })).not.toBeInTheDocument());
const undo = (user: User, name: string) => user.click(screen.getByRole('button', { name: `Undo ${name}` }));

beforeEach(() => {
  vi.stubGlobal('__FEATURE_RECOGNITION__', false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('an item that carries the barcode', () => {
  it('is ticked off, remembered on the device, and put back by Undo', async () => {
    const { store, user } = await openWith([item('milk', { barcode: milkCode }), item('bread')]);
    await enter(user, milkCode);
    await ticked('milk');
    expect(summary(store)).toEqual([`milk done ${milkCode}`, 'bread outstanding']);
    expect(recallBarcode(milkCode)).toBe('milk');

    await undo(user, 'milk');
    await waitFor(() => expect(summary(store)).toEqual([`milk outstanding ${milkCode}`, 'bread outstanding']));
    expect(screen.queryByText('Ticked off milk')).not.toBeInTheDocument();
    expect(recallBarcode(milkCode)).toBeNull();
  });

  it('wins over what the device remembers and over InventoryService', async () => {
    rememberBarcode(milkCode, 'bread');
    const inventory = new FakeInventoryApi({ items: [stockItem(1, 'Bread')], barcodes: { [milkCode]: 1 } });
    const { store, user } = await openWith([item('bread'), item('milk', { barcode: milkCode })], inventory);
    await enter(user, milkCode);
    await ticked('milk');
    expect(find(store, 'bread')?.state).toBe('outstanding');
    expect(inventory.calls).toEqual([]);
  });

  it('is found when another client stored the UPC-A without its leading 0', async () => {
    const { store, user } = await openWith([item('soap', { barcode: '036000291452' })]);
    await enter(user, '0036000291452');
    await ticked('soap');
    expect(summary(store)).toEqual(['soap done 036000291452']);
  });

  it('asks when two outstanding items carry it, those two first', async () => {
    const { store, user } = await openWith([
      item('bread'),
      item('milk', { barcode: milkCode }),
      item('milk for grandma', { barcode: milkCode }),
    ]);
    await enter(user, milkCode);
    const dialog = await question();
    expect(dialog).toHaveTextContent('More than one item has this barcode.');
    const choices = within(within(dialog).getByRole('list', { name: 'Items to get' })).getAllByRole('button');
    expect(choices.map((x) => x.textContent)).toEqual(['milk', 'milk for grandma', 'bread']);
    await user.click(choices[1]);
    await ticked('milk for grandma');
    expect(find(store, 'milk')?.state).toBe('outstanding');
  });
});

describe('a barcode remembered on this device', () => {
  it('ticks the outstanding item of that name without asking InventoryService, and puts the barcode on it', async () => {
    rememberBarcode(milkCode, 'Milk');
    const inventory = new FakeInventoryApi();
    const { store, user } = await openWith([item('milk')], inventory);
    await enter(user, milkCode);
    await ticked('milk');
    expect(summary(store)).toEqual([`milk done ${milkCode}`]);
    expect(inventory.calls).toEqual([]);

    await undo(user, 'milk');
    await waitFor(() => expect(summary(store)).toEqual(['milk outstanding']));
    expect(recallBarcode(milkCode)).toBe('Milk');
  });

  it('leaves another barcode of the item alone', async () => {
    rememberBarcode(milkCode, 'milk');
    const { store, user } = await openWith([item('milk', { barcode: eggsCode })]);
    await enter(user, milkCode);
    await ticked('milk');
    expect(summary(store)).toEqual([`milk done ${eggsCode}`]);
  });

  it('survives damaged storage', async () => {
    localStorage.setItem(knownBarcodesKey, '{"no":');
    const { user } = await openWith([item('milk')]);
    await enter(user, milkCode);
    await question();
    localStorage.setItem(knownBarcodesKey, JSON.stringify([[milkCode, 'milk'], 'x', [1, 2]]));
    expect(recallBarcode(milkCode)).toBe('milk');
    expect(recallBarcode('1')).toBeNull();
  });
});

describe('a barcode InventoryService knows', () => {
  const inventory = () => new FakeInventoryApi({ items: [stockItem(1, 'Milk ')], barcodes: { [milkCode]: 1 } });

  it('ticks the outstanding item with the same name, and is known on the device from then on', async () => {
    const api = inventory();
    const { store, user, inventoryApi } = await openWith([item('milk'), item('bread')], api);
    expect(inventoryApi).toHaveBeenCalledWith({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' });
    await enter(user, milkCode);
    await ticked('milk');
    expect(api.calls).toEqual(['getItemByBarcode']);
    expect(summary(store)).toEqual([`milk done ${milkCode}`, 'bread outstanding']);
    expect(recallBarcode(milkCode)).toBe('milk');
  });

  it('asks when that item is not on the list, with its name filled in', async () => {
    const { user } = await openWith([item('bread')], inventory());
    await enter(user, milkCode);
    const dialog = await question();
    expect(dialog).toHaveTextContent('“Milk” is not on the list.');
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('Milk');
  });

  it('is not asked when the inventory section is not configured', async () => {
    const { user, inventoryApi } = await openWith([item('milk')]);
    await enter(user, milkCode);
    await question();
    expect(inventoryApi).not.toHaveBeenCalled();
  });

  it('asks the user when InventoryService fails', async () => {
    const api = inventory();
    api.failNext.set('getItemByBarcode', { ok: false, status: 0 });
    const { user } = await openWith([item('milk')], api);
    await enter(user, milkCode);
    expect(await question()).toHaveTextContent('This product is new here.');
  });

  it('asks the user when InventoryService does not answer in time', async () => {
    const api = inventory();
    vi.spyOn(api, 'getItemByBarcode').mockReturnValue(new Promise(() => undefined));
    const { user } = await openWith([item('milk')], api);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await enter(user, milkCode);
    expect(await screen.findByText('Looking the product up…')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(lookupTimeoutMs));
    await question();
    expect(screen.queryByText('Looking the product up…')).not.toBeInTheDocument();
  });

  it('changes nothing when the scanner is closed during the lookup', async () => {
    const api = inventory();
    const real = api.getItemByBarcode.bind(api);
    let answer: () => void = () => undefined;
    vi.spyOn(api, 'getItemByBarcode').mockImplementation(async (code) => {
      await new Promise<void>((resolve) => (answer = resolve));
      return real(code);
    });
    const { store, user } = await openWith([item('milk')], api);
    await enter(user, milkCode);
    await screen.findByText('Looking the product up…');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await act(async () => answer());
    await waitFor(() => expect(api.calls).toEqual(['getItemByBarcode']));
    expect(summary(store)).toEqual(['milk outstanding']);
  });
});

describe('an unknown barcode', () => {
  it('is linked to the item the user picks; the next scan ticks it at once', async () => {
    const { store, user } = await openWith([item('milk', { quantity: 2, unit: 'l' }), item('bread', { barcode: eggsCode })]);
    await enter(user, milkCode);
    const dialog = await question();
    expect(within(dialog).getByRole('button', { name: /^milk/ })).toHaveTextContent('2 l');
    await user.click(within(dialog).getByRole('button', { name: 'bread' }));
    await ticked('bread');
    await noQuestion();
    expect(summary(store)).toEqual(['milk outstanding', `bread done ${milkCode}`]);
    expect(recallBarcode(milkCode)).toBe('bread');

    const bread = find(store, 'bread') as Item;
    await act(async () => void (await store.setState(bread.id, 'outstanding')));
    await enter(user, milkCode);
    await waitFor(() => expect(find(store, 'bread')?.state).toBe('done'));
    expect(screen.getAllByText('Ticked off bread')).toHaveLength(2);
  });

  it('is unlinked again by Undo, with the barcode the item had before', async () => {
    const { store, user } = await openWith([item('bread', { barcode: eggsCode })]);
    await enter(user, milkCode);
    await user.click(within(await question()).getByRole('button', { name: 'bread' }));
    await ticked('bread');
    await noQuestion();
    await undo(user, 'bread');
    await waitFor(() => expect(summary(store)).toEqual([`bread outstanding ${eggsCode}`]));
    expect(recallBarcode(milkCode)).toBeNull();
  });

  it('can become a new item that is already bought; Undo removes it', async () => {
    const { store, user } = await openWith([item('bread')]);
    await enter(user, milkCode);
    const dialog = await question();
    await user.click(within(dialog).getByRole('button', { name: 'Add as bought' }));
    expect(within(dialog).getByText('Enter a name.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), ' oat milk ');
    await user.type(within(dialog).getByRole('textbox', { name: 'Quantity' }), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Add as bought' }));
    expect(within(dialog).getByText('Use a number with up to 3 decimals.')).toBeInTheDocument();
    await user.clear(within(dialog).getByRole('textbox', { name: 'Quantity' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Quantity' }), '1,5');
    await user.click(within(dialog).getByRole('button', { name: 'l' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add as bought' }));

    await ticked('oat milk');
    await noQuestion();
    expect(find(store, 'oat milk')).toMatchObject({ state: 'done', barcode: milkCode, quantity: 1.5, unit: 'l' });
    expect(recallBarcode(milkCode)).toBe('oat milk');

    await undo(user, 'oat milk');
    await waitFor(() => expect(summary(store)).toEqual(['bread outstanding']));
    expect(recallBarcode(milkCode)).toBeNull();
  });

  it('added under the name of an item on the list goes into that item; Undo restores it', async () => {
    const { store, user } = await openWith([item('milk', { quantity: 1, unit: 'l', barcode: eggsCode })]);
    await enter(user, milkCode);
    const dialog = await question();
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Milk');
    await user.type(within(dialog).getByRole('textbox', { name: 'Quantity' }), '3{Enter}');
    await ticked('milk');
    await noQuestion();
    expect(items(store)).toHaveLength(1);
    expect(find(store, 'milk')).toMatchObject({ state: 'done', barcode: milkCode, quantity: 3, unit: 'pcs' });

    await undo(user, 'milk');
    await waitFor(() =>
      expect(find(store, 'milk')).toMatchObject({ state: 'outstanding', barcode: eggsCode, quantity: 1, unit: 'l' }),
    );
  });

  it('is left alone by Skip, and scanning goes on', async () => {
    const { store, user } = await openWith([item('milk'), item('eggs', { barcode: eggsCode })]);
    await enter(user, milkCode);
    await user.click(within(await question()).getByRole('button', { name: 'Skip' }));
    await noQuestion();
    expect(summary(store)).toEqual(['milk outstanding', `eggs outstanding ${eggsCode}`]);
    expect(localStorage.getItem(knownBarcodesKey)).toBeNull();
    await enter(user, eggsCode);
    await ticked('eggs');
  });

  it('says so when the product is ticked off already', async () => {
    const { user } = await openWith([item('milk', { state: 'done', barcode: milkCode })]);
    await enter(user, milkCode);
    expect(await question()).toHaveTextContent('“milk” is already ticked off.');
  });
});

describe('the product lookup', () => {
  const nutella = { name: 'Nutella', packQuantity: 400, packUnit: 'g', source: 'openfoodfacts' } as const;
  const withLookup = (extra: ConstructorParameters<typeof FakeInventoryApi>[0] = {}) =>
    new FakeInventoryApi({ capabilities: { productLookup: true }, products: { [milkCode]: nutella }, ...extra });
  const field = (dialog: HTMLElement, name: string) => within(dialog).getByRole('textbox', { name });
  const attribution = (dialog: HTMLElement) => within(dialog).queryByRole('link', { name: 'Open Food Facts' });

  const expectEmptyForm = (dialog: HTMLElement) => {
    expect(dialog).toHaveTextContent('This product is new here.');
    expect(field(dialog, 'Name')).toHaveValue('');
    expect(field(dialog, 'Quantity')).toHaveValue('');
    expect(within(dialog).getByRole('button', { name: 'pcs' })).toHaveAttribute('aria-pressed', 'true');
    expect(attribution(dialog)).not.toBeInTheDocument();
  };

  it('fills in name, pack size and unit of a found product, with the Open Food Facts credit', async () => {
    const api = withLookup();
    const { store, user } = await openWith([item('bread')], api);
    await enter(user, milkCode);
    const dialog = await question();
    expect(api.calls).toEqual(['getItemByBarcode', 'getCapabilities', 'getProduct']);
    expect(field(dialog, 'Name')).toHaveValue('Nutella');
    expect(field(dialog, 'Quantity')).toHaveValue('400');
    expect(within(dialog).getByRole('button', { name: 'g' })).toHaveAttribute('aria-pressed', 'true');
    expect(attribution(dialog)).toHaveAttribute('href', `https://world.openfoodfacts.org/product/${milkCode}`);
    expect(within(dialog).getByRole('link', { name: 'ODbL' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Add as bought' }));
    await ticked('Nutella');
    expect(find(store, 'Nutella')).toMatchObject({ state: 'done', barcode: milkCode, quantity: 400, unit: 'g' });
  });

  it('leaves every field to the user to change', async () => {
    const { store, user } = await openWith([], withLookup());
    await enter(user, milkCode);
    const dialog = await question();
    await user.clear(field(dialog, 'Name'));
    await user.type(field(dialog, 'Name'), 'spread');
    await user.clear(field(dialog, 'Quantity'));
    await user.type(field(dialog, 'Quantity'), '2');
    await user.click(within(dialog).getByRole('button', { name: 'pcs' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add as bought' }));
    await ticked('spread');
    expect(find(store, 'spread')).toMatchObject({ quantity: 2, unit: 'pcs' });
  });

  it('shows no credit for another source, and no amount when the pack size is unknown', async () => {
    const api = withLookup({ products: { [milkCode]: { name: 'Jam', packQuantity: null, packUnit: null, source: 'inventory' } } });
    const { user } = await openWith([], api);
    await enter(user, milkCode);
    const dialog = await question();
    expect(field(dialog, 'Name')).toHaveValue('Jam');
    expect(field(dialog, 'Quantity')).toHaveValue('');
    expect(attribution(dialog)).not.toBeInTheDocument();
  });

  it('asks as before when nothing is found', async () => {
    const api = withLookup({ products: {} });
    const { user } = await openWith([item('milk')], api);
    await enter(user, milkCode);
    expectEmptyForm(await question());
    expect(api.calls).toContain('getProduct');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['the product database is down', 'getProduct', 503],
    ['the capabilities cannot be read', 'getCapabilities', 404],
    ['InventoryService stops answering', 'getProduct', 0],
  ] as const)('asks as before when %s', async (_, method, status) => {
    const api = withLookup();
    const { user } = await openWith([item('milk')], api);
    api.failNext.set(method, { ok: false, status });
    await enter(user, milkCode);
    expectEmptyForm(await question());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('waits only once when InventoryService cannot be reached', async () => {
    const api = withLookup();
    api.failNext.set('getItemByBarcode', { ok: false, status: 0 });
    const { user } = await openWith([item('milk')], api);
    await enter(user, milkCode);
    expectEmptyForm(await question());
    expect(api.calls).toEqual(['getItemByBarcode']);
  });

  it('asks as before when the lookup takes too long', async () => {
    const api = withLookup();
    vi.spyOn(api, 'getProduct').mockReturnValue(new Promise(() => undefined));
    const { user } = await openWith([item('milk')], api);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await enter(user, milkCode);
    expect(await screen.findByText('Looking the product up…')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(lookupTimeoutMs));
    expectEmptyForm(await question());
  });

  it('is not used without the capability, which is asked once while the scanner is open', async () => {
    const api = withLookup({ capabilities: { productLookup: false } });
    const { user } = await openWith([item('milk')], api);
    await enter(user, milkCode);
    const dialog = await question();
    expectEmptyForm(dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Skip' }));
    await noQuestion();
    await enter(user, eggsCode);
    await question();
    expect(api.calls).toEqual(['getItemByBarcode', 'getCapabilities', 'getItemByBarcode']);
  });

  it('is not used for a barcode that is known already', async () => {
    const api = withLookup();
    const { user } = await openWith([item('milk', { state: 'done', barcode: milkCode })], api);
    await enter(user, milkCode);
    expect(await question()).toHaveTextContent('“milk” is already ticked off.');
    expect(api.calls).toEqual(['getItemByBarcode']);
  });
});

describe('a barcode on the wrong item', () => {
  it('asks after Undo instead of ticking it again, and moves to the item the user picks', async () => {
    const { store, user } = await openWith([item('milk', { barcode: milkCode }), item('oat milk')]);
    await enter(user, milkCode);
    await ticked('milk');
    await undo(user, 'milk');
    await waitFor(() => expect(find(store, 'milk')?.state).toBe('outstanding'));

    await enter(user, milkCode);
    const dialog = await question();
    expect(dialog).toHaveTextContent('The tick of “milk” was undone.');
    await user.click(within(dialog).getByRole('button', { name: 'oat milk' }));
    await ticked('oat milk');
    expect(summary(store)).toEqual(['milk outstanding', `oat milk done ${milkCode}`]);
    expect(recallBarcode(milkCode)).toBe('oat milk');
  });
});

describe('offline', () => {
  it('ticks known products without a connection and sends each tick once afterwards', async () => {
    const server = new FakeCheckmeServer();
    server.seed(listId, ['milk', 'eggs', 'bread']);
    const [milk] = server.items(listId);
    server.apply(listId, [{ opId: crypto.randomUUID(), type: 'setBarcode', itemId: milk.id, barcode: milkCode }]);
    rememberBarcode(eggsCode, 'eggs');
    const connectivity = new EventTarget();
    const store = new SyncedListStore({
      api: createCheckmeApi(server.baseUrl, server.fetch),
      db: new MemoryLocalDb(),
      connectivity,
      setTimer: () => () => undefined,
      log: () => undefined,
    });
    const inventory = new FakeInventoryApi();
    const { user } = await openScanner(store, inventory);
    await waitFor(() => expect(items(store)).toHaveLength(3));
    await store.idle();

    server.online = false;
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await enter(user, milkCode); // carried by the item
    await ticked('milk');
    await enter(user, eggsCode); // remembered on the device
    await ticked('eggs');
    await enter(user, '0036000291452'); // unknown: linked by hand, InventoryService is not waited for
    await user.click(within(await question()).getByRole('button', { name: 'bread' }));
    await ticked('bread');
    expect(inventory.calls).toEqual([]);
    expect(server.items(listId).map((x) => x.state)).toEqual(['outstanding', 'outstanding', 'outstanding']);

    server.online = true;
    await act(async () => {
      connectivity.dispatchEvent(new Event('online'));
      await store.idle();
    });
    expect(server.items(listId).map((x) => `${x.name} ${x.state} ${x.barcode}`)).toEqual([
      `milk done ${milkCode}`,
      `eggs done ${eggsCode}`,
      'bread done 0036000291452',
    ]);
    // Seeded with 3 adds and a barcode; then one tick, and twice a barcode and a tick.
    expect(server.version(listId)).toBe(9);
    await store.close();
  });
});

describe('with the camera', () => {
  let inView: DetectedCode[] = [];
  const stop = vi.fn();

  beforeEach(() => {
    inView = [];
    stop.mockReset();
    const track = Object.assign(new EventTarget(), { stop, getCapabilities: () => ({}) });
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        static getSupportedFormats = async () => ['ean_13', 'ean_8'];
        detect = async () => inView;
      },
    );
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => stream } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { configurable: true, writable: true, value: null });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
    Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject');
  });

  it('goes on scanning after a tick and after a question, until it is closed', async () => {
    const { store, user } = await openWith([item('milk', { barcode: milkCode }), item('eggs'), item('soap', { barcode: '0036000291452' })]);
    await screen.findByText('Point the camera at a barcode.');
    inView = [{ rawValue: milkCode, format: 'ean_13' }];
    await ticked('milk');
    inView = [{ rawValue: eggsCode, format: 'ean_8' }];
    const dialog = await question();
    inView = [{ rawValue: '036000291452', format: 'upc_a' }]; // held up while the question is open
    await user.click(within(dialog).getByRole('button', { name: 'eggs' }));
    await ticked('eggs');
    await ticked('soap');
    expect(items(store).every((x) => x.state === 'done')).toBe(true);
    expect(stop).not.toHaveBeenCalled();

    await noQuestion();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });
});
