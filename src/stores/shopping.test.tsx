// Shopping by section on the list screen (CM-083), with the real SyncedStores against the fake server.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeCheckmeServer, sectionId } from '../test/fakeServer';
import { device } from '../test/storesSetup';
import { listStoresKey } from './listStores';
import type { Placement } from './types';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '7c0de5b4-3f7e-4c53-9d53-0b8f6d3c2a11';
const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
const otherStoreId = '3d1f8a52-90ab-4cde-8f01-23456789abcd';
const milkCode = '4006381333931';

let server: FakeCheckmeServer;
let phone: ReturnType<typeof device>;

let seq = 0;
const item = (name: string, extra: Partial<Item> = {}): Item => {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    name,
    state: 'outstanding',
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...extra,
  };
};

/** Starts the app on this device; a second time, after `leave`, is a reload. */
function startApp(items: readonly Item[], { language = 'en', list = listId }: { language?: Language; list?: string } = {}) {
  localStorage.setItem(languageKey, language);
  window.history.replaceState(null, '', `/#/l/${list}`);
  const stores = phone.start();
  const store = new MemoryListStore({ lists: [{ id: list, items }] });
  const { unmount } = render(<App store={store} stores={stores} />);
  const leave = async (): Promise<void> => {
    unmount();
    await stores.close();
  };
  return { store, stores, leave, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

/** Makes this device know a store of the server, as opening its link does. */
async function openOnce(id = storeId): Promise<void> {
  const stores = phone.start();
  await stores.show({ id });
  await stores.close();
}

const picker = (label = 'Store you are in') => screen.findByRole('combobox', { name: label });
async function pick(user: User, option: string, label?: string): Promise<void> {
  await user.click(await picker(label));
  await user.click(await screen.findByRole('option', { name: option }));
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
}

/** What the outstanding items look like: "Section: item, item" from top to bottom. */
const groups = (label = 'Outstanding') =>
  within(screen.getByRole('region', { name: label }))
    .getAllByRole('list')
    .map((list) => {
      const heading = document.getElementById(list.getAttribute('aria-labelledby') ?? '');
      return `${heading?.textContent}: ${within(list)
        .getAllByRole('checkbox')
        .map((x) => x.textContent)
        .join(', ')}`;
    });
const button = (name: string) => screen.getByRole('button', { name });
const place = async (user: User, itemName: string, section: string, how: 'choose' | 'move' = 'choose') => {
  await user.click(button(how === 'choose' ? `Choose a section for ${itemName}` : `Move ${itemName} to another section`));
  const dialog = await screen.findByRole('dialog', { name: `Where is “${itemName}”?` });
  await user.click(within(dialog).getByRole('button', { name: section }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
};
const placementsOnServer = () => server.storeContent(storeId)?.placements;

function seed(placements: readonly Placement[] = []): void {
  server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks', 'Frozen'], placements);
}

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(async () => {
  await Promise.all([loadLanguage('bg'), loadLanguage('es')]);
});

beforeEach(() => {
  server = new FakeCheckmeServer();
  phone = device(server);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await phone.closeAll();
  window.history.replaceState(null, '', '/');
});

describe('without a store', () => {
  it('is the plain list, with no question about a store while this device knows none', async () => {
    startApp([item('milk'), item('bread')]);
    const list = await screen.findByRole('list', { name: 'Outstanding' });
    expect(within(list).getAllByRole('checkbox').map((x) => x.textContent)).toEqual(['milk', 'bread']);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('is the plain list until a store is picked, and nothing is asked from the server', async () => {
    seed([{ name: 'milk', sectionId: sectionId(2) }]);
    await openOnce();
    const before = server.requests.length;
    startApp([item('milk'), item('bread')]);
    expect(await picker()).toHaveTextContent('No store');
    const list = screen.getByRole('list', { name: 'Outstanding' });
    expect(within(list).getAllByRole('checkbox').map((x) => x.textContent)).toEqual(['milk', 'bread']);
    expect(within(list).getAllByRole('button').map((x) => x.getAttribute('aria-label'))).toEqual(['Edit milk', 'Edit bread']);
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(server.requests).toHaveLength(before);
  });
});

describe('in a store', () => {
  const placements = [
    { name: 'Frozen peas', sectionId: sectionId(4) },
    { name: 'milk', sectionId: sectionId(2) },
    { name: 'butter', sectionId: sectionId(2) },
    { name: 'bread', sectionId: sectionId(1) },
  ];
  const shopping = () => [item('nails'), item('frozen peas'), item('Milk'), item('bread'), item('butter'), item('tea', { state: 'done' })];

  it('groups by section in walking order, without empty sections and with the unsorted last', async () => {
    seed(placements);
    await openOnce();
    const { user } = startApp(shopping());
    await pick(user, 'Lidl');
    expect(groups()).toEqual(['Bakery: bread', 'Dairy: Milk, butter', 'Frozen: frozen peas', 'Unsorted: nails']);
    expect(within(screen.getByRole('list', { name: 'Done' })).getByText('tea')).toBeInTheDocument();

    await pick(user, 'No store');
    const list = screen.getByRole('list', { name: 'Outstanding' });
    expect(within(list).getAllByRole('checkbox').map((x) => x.textContent)).toEqual(['nails', 'frozen peas', 'Milk', 'bread', 'butter']);
  });

  it('remembers the store per list on this device, also offline', async () => {
    seed(placements);
    server.seedStore(otherStoreId, 'Aldi', ['Tools'], [{ name: 'nails', sectionId: sectionId(1) }]);
    await openOnce();
    await openOnce(otherStoreId);
    const first = startApp(shopping());
    await pick(first.user, 'Lidl');
    await first.leave();
    const other = startApp([item('nails')], { list: otherListId });
    expect(await picker()).toHaveTextContent('No store');
    await pick(other.user, 'Aldi');
    expect(groups()).toEqual(['Tools: nails']);
    await other.leave();

    phone.goOffline();
    const again = startApp(shopping());
    await waitFor(async () => expect(await picker()).toHaveTextContent('Lidl'));
    expect(groups()).toEqual(['Bakery: bread', 'Dairy: Milk, butter', 'Frozen: frozen peas', 'Unsorted: nails']);
    await pick(again.user, 'No store');
    await again.leave();
    startApp(shopping());
    expect(await picker()).toHaveTextContent('No store');
  });

  it('does not open a store again that this device has forgotten', async () => {
    seed(placements);
    localStorage.setItem(listStoresKey, JSON.stringify([[listId, storeId]]));
    const { stores } = startApp([item('milk')]);
    await screen.findByRole('list', { name: 'Outstanding' });
    await act(() => stores.idle());
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(server.requests).toEqual([]);
  });

  it('ignores a broken memory of the stores', async () => {
    seed(placements);
    await openOnce();
    localStorage.setItem(listStoresKey, '{"a":');
    startApp([item('milk')]);
    expect(await picker()).toHaveTextContent('No store');
  });

  it('shows what another device placed when the page gets the focus back', async () => {
    seed(placements);
    await openOnce();
    const { user } = startApp([item('nails'), item('bread')]);
    await pick(user, 'Lidl');
    server.changeStore(storeId, { type: 'place', name: 'nails', sectionId: sectionId(3) });
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(groups()).toEqual(['Bakery: bread', 'Drinks: nails']));
  });

  it('ticks off, adds, edits and puts back as without a store', async () => {
    seed(placements);
    await openOnce();
    const { user, store } = startApp([item('bread'), item('milk')]);
    await pick(user, 'Lidl');
    await user.click(screen.getByRole('checkbox', { name: 'bread' }));
    await waitFor(() => expect(groups()).toEqual(['Dairy: milk']));
    await user.type(screen.getByLabelText('Add or search'), 'Butter{Enter}');
    await waitFor(() => expect(groups()).toEqual(['Dairy: milk, Butter']));
    await user.click(within(screen.getByRole('list', { name: 'Done' })).getByRole('checkbox', { name: 'bread' }));
    await waitFor(() => expect(groups()).toEqual(['Bakery: bread', 'Dairy: milk, Butter']));

    await user.click(button('Edit milk'));
    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'soap{Enter}');
    await waitFor(() => expect(groups()).toEqual(['Bakery: bread', 'Dairy: Butter', 'Unsorted: soap']));

    for (const { id } of store.getList()?.items ?? []) {
      await act(() => store.setState(id, 'done'));
    }
    expect(screen.getByText('Nothing left to get.')).toBeInTheDocument();
    expect(await picker()).toHaveTextContent('Lidl');
  });

  it('ticks off by scanning, and Undo brings the item back to its section', async () => {
    seed(placements);
    await openOnce();
    const { user } = startApp([item('bread'), item('milk', { barcode: milkCode })]);
    await pick(user, 'Lidl');
    await user.click(button('Scan to tick off'));
    await user.type(await screen.findByRole('textbox', { name: 'Barcode number' }), `${milkCode}{Enter}`);
    await screen.findByText('Ticked off milk');
    await user.click(button('Undo milk'));
    await waitFor(() => expect(screen.queryByText('Ticked off milk')).not.toBeInTheDocument());
    await user.click(button('Close'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(groups()).toEqual(['Bakery: bread', 'Dairy: milk']);
  });
});

describe('giving an item its place', () => {
  it('takes one tap and the section, is sent, and is remembered for the next time', async () => {
    seed();
    await openOnce();
    const { user, store } = startApp([item('tea'), item('milk', { barcode: milkCode })]);
    await pick(user, 'Lidl');
    expect(groups()).toEqual(['Unsorted: tea, milk']);

    await user.click(button('Choose a section for milk'));
    const dialog = await screen.findByRole('dialog', { name: 'Where is “milk”?' });
    expect(within(dialog).getAllByRole('listitem').map((x) => x.textContent)).toEqual(['Bakery', 'Dairy', 'Drinks', 'Frozen']);
    await user.click(within(dialog).getByRole('button', { name: 'Dairy' }));
    await waitFor(() => expect(groups()).toEqual(['Dairy: milk', 'Unsorted: tea']));
    await waitFor(() => expect(placementsOnServer()).toEqual([{ name: 'milk', barcode: milkCode, sectionId: sectionId(2) }]));
    // The row is a new one in another list; the keyboard goes on from there.
    expect(button('Move milk to another section')).toHaveFocus();

    // Bought, removed, and on the list again some other day.
    await act(() => store.remove(store.getList()?.items.find((x) => x.name === 'milk')?.id as string));
    expect(groups()).toEqual(['Unsorted: tea']);
    await user.type(screen.getByLabelText('Add or search'), 'Milk{Enter}');
    await waitFor(() => expect(groups()).toEqual(['Dairy: Milk', 'Unsorted: tea']));
  });

  it('moves an item to another section the same way', async () => {
    seed([{ name: 'milk', sectionId: sectionId(2) }]);
    await openOnce();
    const { user, stores } = startApp([item('milk')]);
    await pick(user, 'Lidl');
    await user.click(button('Move milk to another section'));
    const current = await screen.findByRole('button', { name: 'Dairy' });
    expect(current).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Drinks' })).not.toHaveAttribute('aria-current');
    // Where it is already: nothing to send.
    await user.click(current);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await act(() => stores.idle());
    expect(server.requests.filter((x) => x.method === 'POST')).toEqual([]);

    await place(user, 'milk', 'Drinks', 'move');
    await waitFor(() => expect(groups()).toEqual(['Drinks: milk']));
    await waitFor(() => expect(placementsOnServer()).toEqual([{ name: 'milk', sectionId: sectionId(3) }]));
  });

  it('goes by the barcode before the name, also when the item is moved', async () => {
    seed([
      { name: 'milk', sectionId: sectionId(3) },
      { name: 'whole milk', barcode: milkCode, sectionId: sectionId(2) },
    ]);
    await openOnce();
    const { user } = startApp([item('milk', { barcode: milkCode })]);
    await pick(user, 'Lidl');
    expect(groups()).toEqual(['Dairy: milk']);
    await place(user, 'milk', 'Frozen', 'move');
    await waitFor(() => expect(groups()).toEqual(['Frozen: milk']));
    await waitFor(() =>
      expect(placementsOnServer()).toEqual([
        { name: 'whole milk', sectionId: sectionId(2) },
        { name: 'milk', barcode: milkCode, sectionId: sectionId(4) },
      ]),
    );
  });

  it('works offline, over a reload, and is sent later', async () => {
    seed();
    await openOnce();
    phone.goOffline();
    const first = startApp([item('milk'), item('tea')]);
    await pick(first.user, 'Lidl');
    await place(first.user, 'milk', 'Dairy');
    await waitFor(() => expect(groups()).toEqual(['Dairy: milk', 'Unsorted: tea']));
    await first.leave();
    startApp([item('milk'), item('tea')]);
    await screen.findByRole('region', { name: 'Outstanding' });
    expect(groups()).toEqual(['Dairy: milk', 'Unsorted: tea']);
    expect(placementsOnServer()).toEqual([]);
    await act(() => phone.goOnline());
    expect(placementsOnServer()).toEqual([{ name: 'milk', sectionId: sectionId(2) }]);
  });

  it('says so when the section was removed on another device meanwhile', async () => {
    seed();
    await openOnce();
    const { user } = startApp([item('milk')]);
    await pick(user, 'Lidl');
    phone.goOffline();
    await place(user, 'milk', 'Dairy');
    await waitFor(() => expect(groups()).toEqual(['Dairy: milk']));
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(2) });
    await act(() => phone.goOnline());
    expect(groups()).toEqual(['Unsorted: milk']);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The place of “milk” was not saved: that section was removed on another device.');
    await user.click(within(alert).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('says so when the store has no room for another place', async () => {
    seed(Array.from({ length: 2000 }, (_, i) => ({ name: `item ${i}`, sectionId: sectionId(1) })));
    await openOnce();
    const { user } = startApp([item('milk')]);
    await pick(user, 'Lidl');
    await place(user, 'milk', 'Dairy');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The place of “milk” was not saved: a store can remember the places of 2,000 items at most.',
    );
    expect(groups()).toEqual(['Unsorted: milk']);
  });

  it('leads to the store when that has no sections yet', async () => {
    server.seedStore(storeId, 'Lidl');
    await openOnce();
    const { user } = startApp([item('milk')]);
    await pick(user, 'Lidl');
    await user.click(button('Choose a section for milk'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('This store has no sections yet.');
    expect(within(dialog).getByRole('link', { name: 'Add sections' })).toHaveAttribute('href', `#/s/${storeId}`);
  });

  it('closes the question when the item is ticked off elsewhere', async () => {
    seed();
    await openOnce();
    const milk = item('milk');
    const { user, store } = startApp([milk, item('tea')]);
    await pick(user, 'Lidl');
    await user.click(button('Choose a section for milk'));
    await screen.findByRole('dialog');
    await act(() => store.setState(milk.id, 'done'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('in the other languages', () => {
  it.each<{ language: Language; labels: Record<'store' | 'none' | 'outstanding' | 'unsorted' | 'choose' | 'move' | 'title', string> }>([
    {
      language: 'bg',
      labels: {
        store: 'Магазинът, в който си',
        none: 'Без магазин',
        outstanding: 'За купуване',
        unsorted: 'Без секция',
        choose: 'Избери секция: Мляко',
        move: 'Премести в друга секция: Мляко',
        title: 'Къде е „Мляко“?',
      },
    },
    {
      language: 'es',
      labels: {
        store: 'Tienda en la que estás',
        none: 'Sin tienda',
        outstanding: 'Por comprar',
        unsorted: 'Sin sección',
        choose: 'Elegir sección: Мляко',
        move: 'Cambiar de sección: Мляко',
        title: '¿Dónde está «Мляко»?',
      },
    },
  ])('places an item in $language', async ({ language, labels }) => {
    seed();
    await openOnce();
    const { user } = startApp([item('Мляко')], { language });
    expect(await picker(labels.store)).toHaveTextContent(labels.none);
    await pick(user, 'Lidl', labels.store);
    expect(groups(labels.outstanding)).toEqual([`${labels.unsorted}: Мляко`]);
    await user.click(button(labels.choose));
    await user.click(within(await screen.findByRole('dialog', { name: labels.title })).getByRole('button', { name: 'Dairy' }));
    expect(await screen.findByRole('button', { name: labels.move })).toBeInTheDocument();
    expect(groups(labels.outstanding)).toEqual(['Dairy: Мляко']);
  });
});
