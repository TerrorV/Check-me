import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import type { InventoryResult, RecognizedItem } from '../inventory/client';
import { inventorySettingsKey } from '../inventory/settings';
import { recallBarcode, rememberBarcode } from '../scan/knownBarcodes';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeInventoryApi, recognized } from '../test/fakeInventory';
import { preparePhoto } from './preparePhoto';

vi.mock('./preparePhoto', () => ({ preparePhoto: vi.fn() }));

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const milkCode = '4006381333931';
const eggsCode = '96385074';
const original = new File(['a large photo'], 'photo.jpg', { type: 'image/jpeg' });
const smaller = new Blob(['small'], { type: 'image/jpeg' });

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

/** An InventoryService with an engine that sees these products in every photo. */
const seeing = (...inPhoto: RecognizedItem[]) => new FakeInventoryApi({ capabilities: { recognition: true }, inPhoto });

/** Every write to the list, in order. */
function recordWrites(store: MemoryListStore): string[] {
  const writes: string[] = [];
  for (const method of ['add', 'rename', 'setState', 'setQuantity', 'setBarcode', 'remove'] as const) {
    const real = (store[method] as (...args: unknown[]) => Promise<unknown>).bind(store);
    vi.spyOn(store, method).mockImplementation(((...args: unknown[]) => {
      writes.push(method);
      return real(...args);
    }) as never);
  }
  return writes;
}

const entryButton = () => screen.findByRole('button', { name: 'Tick off from a photo' });

function openApp(listItems: Item[], api: FakeInventoryApi | null) {
  if (api !== null) {
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  }
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const store = new MemoryListStore({ lists: [{ id: listId, items: listItems }] });
  const writes = recordWrites(store);
  const inventoryApi = () => api as FakeInventoryApi;
  // As in main.tsx: effects run twice.
  render(
    <StrictMode>
      <App store={store} inventoryApi={inventoryApi} />
    </StrictMode>,
  );
  return { store, writes, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

async function openDialog(listItems: Item[], api: FakeInventoryApi) {
  const opened = openApp(listItems, api);
  await opened.user.click(await entryButton());
  await screen.findByRole('dialog', { name: 'Tick off from a photo' });
  return opened;
}

const choose = (user: User, input = 'Photo from this device') => user.upload(screen.getByLabelText(input), original);
const sheet = () => screen.findByRole('dialog', { name: 'Is this right?' });
const group = (dialog: HTMLElement, name: string) => within(dialog).queryByRole('list', { name });
/** The lines of a group as "x" (ticked) or "-" and their text. */
const lines = (dialog: HTMLElement, name: string) =>
  within(group(dialog, name) as HTMLElement)
    .getAllByRole('checkbox')
    .map((line) => `${line.getAttribute('aria-checked') === 'true' ? 'x' : '-'} ${line.getAttribute('aria-label')}`);
const line = (dialog: HTMLElement, name: string) => within(dialog).getByRole('checkbox', { name });
const edit = async (user: User, dialog: HTMLElement, name: string) => {
  await user.click(within(dialog).getByRole('button', { name: `Edit ${name}` }));
  return within(dialog).getByRole('group', { name: `Change ${name}` });
};
const confirm = (user: User) => user.click(screen.getByRole('button', { name: /^Confirm/ }));
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

const summary = (store: MemoryListStore) =>
  (store.getList()?.items ?? []).map((x) => [x.name, x.state, x.quantity, x.unit, x.barcode].filter((part) => part !== undefined).join(' '));

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => import('./PhotoDialog'));

beforeEach(() => {
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(smaller);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the photo button', () => {
  it('shows when InventoryService reports recognition', async () => {
    openApp([], seeing());
    expect(await entryButton()).toBeInTheDocument();
  });

  it.each([
    ['InventoryService has no engine', () => new FakeInventoryApi()],
    [
      'InventoryService does not answer',
      () => {
        const api = seeing();
        // Twice: the effect runs twice in StrictMode.
        vi.spyOn(api, 'getCapabilities').mockResolvedValue({ ok: false, status: 0 });
        return api;
      },
    ],
    ['the inventory section is not configured', () => null],
  ])('is absent when %s', async (_, make) => {
    openApp([item('milk')], make());
    await screen.findByRole('button', { name: 'Scan to tick off' });
    await act(async () => undefined);
    expect(screen.queryByRole('button', { name: 'Tick off from a photo' })).not.toBeInTheDocument();
  });

  it('appears once the connection is back', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const api = seeing();
    openApp([item('milk')], api);
    await screen.findByRole('button', { name: 'Scan to tick off' });
    expect(api.calls).toEqual([]);
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await entryButton()).toBeInTheDocument();
  });
});

describe('each mode', () => {
  it('single item: sends the smaller photo with the outstanding names and ticks the item', async () => {
    const api = seeing(recognized('Milk', { quantity: 1, unit: 'l' }));
    const { store, user, writes } = await openDialog([item('milk'), item('bread'), item('eggs', { state: 'done' })], api);
    await choose(user, 'Photo from the camera');
    const dialog = await sheet();
    expect(preparePhoto).toHaveBeenCalledWith(original);
    expect(api.recognitions).toHaveLength(1);
    expect(api.recognitions[0]).toMatchObject({ mode: 'item', candidates: ['milk', 'bread'] });
    expect(api.recognitions[0].photo).toBe(smaller);

    expect(lines(dialog, 'Tick these')).toEqual(['x milk · 1 l']);
    expect(group(dialog, 'Add as bought')).toBeNull();
    expect(writes).toEqual([]);

    await confirm(user);
    await closed();
    expect(summary(store)).toEqual(['milk done 1 l', 'bread outstanding', 'eggs done']);
    expect(writes).toEqual(['setQuantity', 'setState']);
  });

  it('receipt: two groups, and exactly the selected lines are applied, once', async () => {
    const api = seeing(
      recognized('milk', { quantity: 2, unit: 'l' }),
      recognized('Bread'),
      recognized('Kefir', { quantity: 500, unit: 'ml', barcode: milkCode }),
      recognized('Chewing gum'),
    );
    const { store, user, writes } = await openDialog([item('milk'), item('bread'), item('eggs')], api);
    await user.click(screen.getByRole('button', { name: 'Receipt' }));
    await choose(user);
    const dialog = await sheet();
    expect(api.recognitions[0].mode).toBe('receipt');
    expect(lines(dialog, 'Tick these')).toEqual(['x milk · 2 l', 'x bread']);
    expect(lines(dialog, 'Add as bought')).toEqual(['x Kefir · 500 ml', 'x Chewing gum']);

    await user.click(line(dialog, 'bread'));
    await user.click(line(dialog, 'Chewing gum'));
    expect(lines(dialog, 'Tick these')).toEqual(['x milk · 2 l', '- bread']);
    expect(writes).toEqual([]);

    await user.dblClick(within(dialog).getByRole('button', { name: 'Confirm (2)' }));
    await closed();
    expect(summary(store)).toEqual(['milk done 2 l', 'bread outstanding', 'eggs outstanding', `Kefir done 500 ml ${milkCode}`]);
    expect(writes).toEqual(['setQuantity', 'setState', 'add', 'setState']);
    expect(api.recognitions).toHaveLength(1);
  });

  it('cart: the same product seen twice is one line', async () => {
    const api = seeing(
      recognized('Tomatoes', { quantity: 3, unit: 'pcs' }),
      recognized('tomatoes ', { quantity: 2, unit: 'pcs' }),
      recognized('Milk', { quantity: 1, unit: 'l' }),
      recognized('Oat drink', { quantity: 500, unit: 'ml', barcode: milkCode }),
    );
    const { store, user } = await openDialog([item('milk', { barcode: milkCode })], api);
    await user.click(screen.getByRole('button', { name: 'Cart' }));
    await choose(user);
    const dialog = await sheet();
    expect(api.recognitions[0].mode).toBe('cart');
    // l and ml do not add up here: the total is left to the user.
    expect(lines(dialog, 'Tick these')).toEqual(['x milk']);
    expect(lines(dialog, 'Add as bought')).toEqual(['x Tomatoes · 5 pcs']);
    await confirm(user);
    await closed();
    expect(summary(store)).toEqual([`milk done ${milkCode}`, 'Tomatoes done 5 pcs']);
  });
});

it('stays open until the confirmed lines are saved', async () => {
  const { store, user } = await openDialog([item('milk')], seeing(recognized('milk')));
  await choose(user);
  await sheet();
  const real = vi.mocked(store.setState).getMockImplementation() as MemoryListStore['setState'];
  let save: () => void = () => undefined;
  vi.mocked(store.setState).mockImplementation(async (...args) => {
    await new Promise<void>((resolve) => (save = resolve));
    return real(...args);
  });
  await confirm(user);
  expect(await screen.findByText('Updating the list…')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  await act(async () => save());
  await closed();
  expect(summary(store)).toEqual(['milk done']);
});

describe('matching', () => {
  it('goes by barcode before name, also one this browser remembers', async () => {
    rememberBarcode(eggsCode, 'eggs');
    const api = seeing(recognized('bread', { barcode: milkCode }), recognized('Free range large', { barcode: eggsCode }));
    const { store, user } = await openDialog([item('bread'), item('rye', { barcode: milkCode }), item('eggs')], api);
    await choose(user);
    expect(lines(await sheet(), 'Tick these')).toEqual(['x rye', 'x eggs']);
    await confirm(user);
    await closed();
    expect(summary(store)).toEqual(['bread outstanding', `rye done ${milkCode}`, `eggs done ${eggsCode}`]);
  });

  it('keeps the amount and barcode the item has, and says what the photo shows', async () => {
    const api = seeing(recognized('milk', { quantity: 1, unit: 'l', barcode: milkCode }));
    const { store, user, writes } = await openDialog([item('milk', { quantity: 2, unit: 'l', barcode: eggsCode })], api);
    await choose(user);
    const dialog = await sheet();
    expect(line(dialog, 'milk · 2 l')).toHaveTextContent('In the photo: milk · 1 l');
    expect(line(dialog, 'milk · 2 l')).toHaveTextContent(`Barcode ${milkCode}`);
    await confirm(user);
    await closed();
    expect(summary(store)).toEqual([`milk done 2 l ${eggsCode}`]);
    expect(writes).toEqual(['setState']);
    expect(recallBarcode(milkCode)).toBeNull();
  });

  it('leaves a guess and a product that is ticked off already for the user to tick', async () => {
    const api = seeing(recognized('milk', { confidence: 0.3 }), recognized('Bread'), recognized('jam'));
    const { store, user, writes } = await openDialog([item('milk'), item('bread', { state: 'done' })], api);
    await choose(user);
    const dialog = await sheet();
    expect(lines(dialog, 'Tick these')).toEqual(['- milk']);
    expect(line(dialog, 'milk')).toHaveTextContent('Not sure about this one.');
    expect(lines(dialog, 'Add as bought')).toEqual(['- Bread', 'x jam']);
    expect(line(dialog, 'Bread')).toHaveTextContent('Already ticked off.');
    await confirm(user);
    await closed();
    expect(summary(store)).toEqual(['milk outstanding', 'bread done', 'jam done']);
    expect(writes).toEqual(['add', 'setState']);
  });
});

describe('correcting a line', () => {
  it('changes name, amount and barcode of a product to add', async () => {
    const api = seeing(recognized('Kefr', { quantity: 5, unit: 'l', barcode: milkCode }));
    const { store, user } = await openDialog([], api);
    await choose(user);
    const dialog = await sheet();
    const form = await edit(user, dialog, 'Kefr');
    const name = within(form).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'Kefir');
    const quantity = within(dialog).getByRole('textbox', { name: 'Quantity' });
    await user.clear(quantity);
    await user.type(quantity, '0,5');
    await user.click(within(dialog).getByRole('button', { name: `Barcode ${milkCode}` }));
    await user.keyboard('{Delete}');
    expect(lines(dialog, 'Add as bought')).toEqual(['x Kefir · 0.5 l']);
    await confirm(user);
    await closed();
    expect(summary(store)).toEqual(['Kefir done 0.5 l']);
  });

  it('moves a line to another item, or out of the list', async () => {
    const api = seeing(recognized('milk', { quantity: 1, unit: 'l' }), recognized('Soured cream'));
    const { store, user } = await openDialog([item('milk'), item('smetana', { quantity: 2 })], api);
    await choose(user);
    const dialog = await sheet();
    await user.selectOptions(within(await edit(user, dialog, 'milk')).getByRole('combobox', { name: 'Item' }), 'Add as bought');
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.type(name, ' for the cat');
    await user.click(within(dialog).getByRole('button', { name: 'Edit milk for the cat' }));
    await user.selectOptions(within(await edit(user, dialog, 'Soured cream')).getByRole('combobox', { name: 'Item' }), 'smetana');
    expect(lines(dialog, 'Tick these')).toEqual(['x smetana · 2']);
    expect(lines(dialog, 'Add as bought')).toEqual(['x milk for the cat · 1 l']);
    await confirm(user);
    await closed();
    expect(summary(store)).toEqual(['milk outstanding', 'smetana done 2', 'milk for the cat done 1 l']);
  });

  it('points out a missing name, a wrong amount and an item that is ticked twice, and applies nothing', async () => {
    const api = seeing(recognized('milk'), recognized('jam'), recognized('tea'));
    const { user, writes } = await openDialog([item('milk')], api);
    await choose(user);
    const dialog = await sheet();
    const jam = await edit(user, dialog, 'jam');
    await user.type(within(jam).getByRole('textbox', { name: 'Quantity' }), 'x');
    await user.clear(within(jam).getByRole('textbox', { name: 'Name' }));
    const tea = await edit(user, dialog, 'tea');
    await user.clear(within(tea).getByRole('textbox', { name: 'Name' }));
    await user.type(within(dialog).getAllByRole('textbox', { name: 'Name' })[1], 'Milk');
    await confirm(user);
    expect(within(dialog).getByText('Enter a name.')).toBeInTheDocument();
    expect(within(dialog).getByText('Use a number with up to 3 decimals.')).toBeInTheDocument();
    expect(within(dialog).getByText('“Milk” is ticked twice here.')).toBeInTheDocument();
    expect(writes).toEqual([]);
  });
});

describe('nothing is applied', () => {
  it('without a product in the photo', async () => {
    const api = seeing(recognized('  '));
    const { user, writes } = await openDialog([item('milk')], api);
    await choose(user);
    expect(await screen.findByText(/No products were found in this photo/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Confirm/ })).not.toBeInTheDocument();

    api.inPhoto = [recognized('milk')];
    await choose(user); // the same file again
    await sheet();
    expect(writes).toEqual([]);
  });

  it('when the user cancels the sheet, or unticks every line', async () => {
    const { user, writes } = await openDialog([item('milk')], seeing(recognized('milk')));
    await choose(user);
    const dialog = await sheet();
    await user.click(line(dialog, 'milk'));
    expect(within(dialog).getByRole('button', { name: 'Confirm (0)' })).toBeDisabled();
    await user.click(line(dialog, 'milk'));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await closed();
    expect(writes).toEqual([]);
  });

  it('to an item that was ticked off elsewhere while the sheet was open', async () => {
    const milk = item('milk');
    const { store, user, writes } = await openDialog([milk, item('bread')], seeing(recognized('milk', { quantity: 9 }), recognized('bread')));
    await choose(user);
    const dialog = await sheet();
    await act(async () => void (await store.setState(milk.id, 'done')));
    writes.length = 0;
    expect(line(dialog, 'milk · 9')).toHaveTextContent('Ticked off meanwhile.');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm (1)' }));
    await closed();
    expect(summary(store)).toEqual(['milk done', 'bread done']);
    expect(writes).toEqual(['setState']);
  });

  it('when the dialog is closed during the recognition, which is aborted', async () => {
    const api = seeing();
    let answer: (result: InventoryResult<RecognizedItem[]>) => void = () => undefined;
    const recognize = vi.spyOn(api, 'recognize').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { user, writes } = await openDialog([item('milk')], api);
    await choose(user);
    expect(await screen.findByText(/Looking at the photo…/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await closed();
    expect(recognize.mock.calls[0][3]?.aborted).toBe(true);
    await act(async () => answer({ ok: true, value: [recognized('milk')] }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes).toEqual([]);
  });
});

describe('errors', () => {
  it.each([
    [413, /too large for InventoryService/, false],
    [415, /cannot read this photo/, false],
    [429, /Too many photos in a short time/, true],
    [501, /switched off in InventoryService/, false],
    [502, /gave no usable answer/, true],
    [504, /took too long/, true],
    [0, /Could not reach InventoryService/, true],
    [401, /refused the API key/, false],
  ])('%i is shown in plain words', async (status, text, again) => {
    const api = seeing(recognized('milk'));
    api.failNext.set('recognize', { ok: false, status, title: 'Bad Gateway', detail: 'Upstream said no.' });
    const { user, writes } = await openDialog([item('milk')], api);
    await choose(user);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert).not.toHaveTextContent(/Bad Gateway|Upstream|\d{3}/);
    expect(screen.queryAllByRole('button', { name: 'Try again' })).toHaveLength(again ? 1 : 0);
    expect(writes).toEqual([]);
  });

  it.each([
    [429, 'limit_reached', /monthly limit for photo recognition is reached/, false],
    [502, 'key_refused', /does not accept the API key/, false],
    [502, 'no_credit', /no credit left or has reached its spending limit/, false],
    [502, 'refused', /refused this photo/, false],
    [502, 'unreachable', /cannot be reached, or is too busy/, true],
    [501, 'no_key', /has no API key/, false],
  ])('%i %s has its own sentence', async (status, code, text, again) => {
    const api = seeing(recognized('milk'));
    api.failNext.set('recognize', { ok: false, status, code });
    const { user } = await openDialog([item('milk')], api);
    await choose(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryAllByRole('button', { name: 'Try again' })).toHaveLength(again ? 1 : 0);
  });

  it('sends the same photo once more on "Try again", with the mode chosen now', async () => {
    const api = seeing(recognized('milk'));
    api.failNext.set('recognize', { ok: false, status: 504 });
    const { user } = await openDialog([item('milk')], api);
    await choose(user);
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Cart' }));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await sheet();
    expect(preparePhoto).toHaveBeenCalledTimes(1);
    expect(api.recognitions.map((x) => x.mode)).toEqual(['item', 'cart']);
    expect(api.recognitions[1].photo).toBe(smaller);
  });

  it('says so when the file is no photo, and sends nothing', async () => {
    vi.mocked(preparePhoto).mockResolvedValue(null);
    const api = seeing();
    const { user } = await openDialog([item('milk')], api);
    await choose(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('This file cannot be read as a photo.');
    expect(api.recognitions).toEqual([]);
  });
});
