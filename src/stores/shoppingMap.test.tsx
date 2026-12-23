// The map while shopping (CM-085), with the real SyncedStores against the fake server.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
import type { MapBox, StoreMap } from './storeMap';
import type { Placement } from './types';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
const map: StoreMap = { columns: 10, rows: 12, entrance: { x: 5, y: 11 } };
const box = (x: number, y: number): MapBox => ({ x, y, width: 3, height: 2 });

let server: FakeCheckmeServer;
let phone: ReturnType<typeof device>;

const items = (...names: string[]): Item[] =>
  names.map((name, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    name,
    state: 'outstanding',
    updatedAt: '2026-12-22T00:00:00.000Z',
  }));

/** Bakery (1), Dairy (2) and Drinks (3) are on the map, Frozen (4) is not. */
function seed(placements: Readonly<Record<string, number>>, seededMap: StoreMap | null = map): void {
  const places = Object.entries(placements).map(([name, section]): Placement => ({ name, sectionId: sectionId(section) }));
  server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks', 'Frozen'], places);
  if (seededMap !== null) {
    server.changeStore(storeId, { type: 'setMap', map: seededMap });
    [box(0, 0), box(4, 0), box(0, 4)].forEach((place, i) =>
      server.changeStore(storeId, { type: 'setBox', sectionId: sectionId(i + 1), box: place }),
    );
  }
}

/** Starts the app on a list that is shopped in the store. */
async function startApp(shopping: readonly Item[], language: Language = 'en') {
  const once = phone.start();
  await once.show({ id: storeId });
  await once.close();
  localStorage.setItem(languageKey, language);
  localStorage.setItem(listStoresKey, JSON.stringify([[listId, storeId]]));
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const stores = phone.start();
  const store = new MemoryListStore({ lists: [{ id: listId, items: shopping }] });
  render(<App store={store} stores={stores} />);
  return { store, stores, user: userEvent.setup() };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const openMap = async (user: ReturnType<typeof userEvent.setup>, name = 'Map') => user.click(await screen.findByRole('button', { name }));
const grid = () => screen.getByTestId('shopping-map');
/** The boxes on the map: what a screen reader says and how they are drawn. */
const boxes = () =>
  within(grid())
    .getAllByRole('button')
    .map((x) => `${x.getAttribute('aria-label')} [${x.dataset.state}]`);
/** The same as a list. */
const listed = (label = 'Sections with items to get') =>
  within(screen.getByRole('list', { name: label }))
    .getAllByRole('listitem')
    .map((x) => [...x.querySelectorAll('span, p')].filter((y) => y.children.length === 0 && y.textContent !== '').map((y) => y.textContent).join(' | '));
const status = () => within(screen.getByRole('main', { hidden: true })).getAllByRole('status', { hidden: true })[0];
const dialogGone = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(async () => {
  await Promise.all([loadLanguage('bg'), loadLanguage('es')]);
});

beforeEach(() => {
  server = new FakeCheckmeServer();
  phone = device(server);
});

afterEach(async () => {
  await phone.closeAll();
  window.history.replaceState(null, '', '/');
});

describe('the Map button', () => {
  it('is there only when the store has a map, and switches between the map and the list', async () => {
    seed({ bread: 1 }, null);
    const { user } = await startApp(items('bread'));
    await screen.findByRole('list', { name: 'Bakery' });
    expect(screen.queryByRole('button', { name: 'Map' })).not.toBeInTheDocument();

    server.changeStore(storeId, { type: 'setMap', map });
    act(() => void window.dispatchEvent(new Event('focus')));
    await openMap(user);
    expect(grid()).toHaveAccessibleName('Map with 10 columns and 12 rows');
    expect(within(grid()).getByRole('img', { name: 'Entrance' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Outstanding' })).not.toBeInTheDocument();
    expect(button('List')).toHaveFocus();

    await user.click(button('List'));
    expect(screen.queryByTestId('shopping-map')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Bakery' })).toBeInTheDocument();
  });

  it('gives way to the list when another device removes the map', async () => {
    seed({ bread: 1 });
    const { user } = await startApp(items('bread'));
    await openMap(user);
    server.changeStore(storeId, { type: 'setMap' });
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(await screen.findByRole('list', { name: 'Bakery' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'List' })).not.toBeInTheDocument();
  });
});

describe('the map', () => {
  it('shows what is left in each section and which one is next, and says the same as a list', async () => {
    seed({ milk: 2, butter: 2, tea: 3, peas: 4 });
    const { user } = await startApp(items('nails', 'tea', 'milk', 'peas', 'butter'));
    await openMap(user);
    expect(boxes()).toEqual(['1 Bakery: nothing to get [finished]', '2 Dairy: 2 items, next [next]', '3 Drinks: 1 item [left]']);
    // Not by colour alone: the count is written in the box, and the next one has a mark. Without a layout, as in jsdom, a
    // box has no room for more; the numbers and names on the boxes are checked in e2e/stores.e2e.ts.
    expect(button(/^2 Dairy:/)).toHaveTextContent(/^2$/);
    expect(button(/^3 Drinks:/)).toHaveTextContent(/^1$/);
    expect(button(/^2 Dairy:/).querySelector('svg')).not.toBeNull();
    expect(button(/^3 Drinks:/).querySelector('svg')).toBeNull();
    expect(button(/^1 Bakery:/)).toHaveTextContent(/^1$/);
    expect(status()).toHaveTextContent('Next: Dairy');

    expect(listed()).toEqual(['2 | Dairy | 2 items, next', '3 | Drinks | 1 item', '4 | Frozen | 1 item, not on the map', 'Unsorted | 1 item']);
    expect(screen.getByText('Nothing to get in: 1 Bakery.')).toBeInTheDocument();
  });

  it('changes when the last item of a section is ticked off, and when it is put back', async () => {
    seed({ bread: 1, milk: 2, butter: 2 });
    const { user } = await startApp(items('bread', 'milk', 'butter', 'nails'));
    await openMap(user);
    expect(boxes()[0]).toBe('1 Bakery: 1 item, next [next]');

    await user.click(button(/^1 Bakery:/));
    await user.click(within(await screen.findByRole('dialog', { name: 'Bakery' })).getByRole('checkbox', { name: 'bread' }));
    await dialogGone();
    expect(boxes()).toEqual(['1 Bakery: nothing to get [finished]', '2 Dairy: 2 items, next [next]', '3 Drinks: nothing to get [finished]']);
    expect(button(/^1 Bakery:/)).toHaveFocus();
    expect(status()).toHaveTextContent('Next: Dairy');
    expect(screen.getByText('Nothing to get in: 1 Bakery, 3 Drinks, and 4 Frozen.')).toBeInTheDocument();

    // With items left, the section stays open.
    await user.click(button(/^2 Dairy:/));
    const dairy = await screen.findByRole('dialog', { name: 'Dairy' });
    await user.click(within(dairy).getByRole('checkbox', { name: 'milk' }));
    await waitFor(() => expect(within(dairy).getAllByRole('checkbox').map((x) => x.textContent)).toEqual(['butter']));
    await user.click(within(dairy).getByRole('checkbox', { name: 'butter' }));
    await dialogGone();
    expect(status()).toHaveTextContent('Only unsorted items are left.');
    expect(listed()).toEqual(['Unsorted | 1 item']);

    await user.click(within(screen.getByRole('list', { name: 'Done' })).getByRole('checkbox', { name: 'bread' }));
    await waitFor(() => expect(boxes()[0]).toBe('1 Bakery: 1 item, next [next]'));
  });

  it('is back when something is put back after the last item of all', async () => {
    seed({ bread: 1 });
    const { user } = await startApp(items('bread'));
    await openMap(user);
    await user.click(button(/^1 Bakery:/));
    await user.click(await screen.findByRole('checkbox', { name: 'bread' }));
    expect(await screen.findByText('Nothing left to get.')).toBeInTheDocument();
    await dialogGone();
    await user.click(screen.getByRole('checkbox', { name: 'bread' }));
    await waitFor(() => expect(boxes()[0]).toBe('1 Bakery: 1 item, next [next]'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens sections from the list too, and the keyboard goes on from there', async () => {
    seed({ peas: 4, milk: 2 });
    const { user } = await startApp(items('peas', 'milk'));
    await openMap(user);
    await user.click(button(/^4\s*Frozen/));
    await user.click(within(await screen.findByRole('dialog', { name: 'Frozen' })).getByRole('button', { name: 'Close' }));
    await dialogGone();
    expect(button(/^4\s*Frozen/)).toHaveFocus();
    await user.click(button(/^4\s*Frozen/));
    await user.click(await screen.findByRole('checkbox', { name: 'peas' }));
    await dialogGone();
    // Its row is gone.
    await waitFor(() => expect(button(/^2\s*Dairy\s*1 item, next/)).toHaveFocus());
  });

  it('says so when a section without items is tapped', async () => {
    seed({ bread: 1 });
    const { user } = await startApp(items('bread'));
    await openMap(user);
    await user.click(button(/^3 Drinks:/));
    expect(await screen.findByRole('dialog', { name: 'Drinks' })).toHaveTextContent('Nothing to get here.');
  });

  it('closes a section that another device finishes or removes', async () => {
    seed({ bread: 1, milk: 2 });
    const [bread, milk, nails] = items('bread', 'milk', 'nails');
    const { user, store } = await startApp([bread, milk, nails]);
    await openMap(user);
    await user.click(button(/^1 Bakery:/));
    await screen.findByRole('dialog', { name: 'Bakery' });
    await act(() => store.setState(bread.id, 'done'));
    await dialogGone();

    await user.click(button(/^2 Dairy:/));
    await screen.findByRole('dialog', { name: 'Dairy' });
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(2) });
    act(() => void window.dispatchEvent(new Event('focus')));
    await dialogGone();
    expect(boxes()).toEqual(['1 Bakery: nothing to get [finished]', '2 Drinks: nothing to get [finished]']);
    expect(listed()).toEqual(['Unsorted | 2 items']);
  });

  it('gives an unsorted item its place, and says so when the store has no room for it', async () => {
    seed({ bread: 1 });
    const { user } = await startApp(items('bread', 'nails', 'soap'));
    await openMap(user);
    const placeInDrinks = async (name: string) => {
      await user.click(within(await screen.findByRole('dialog', { name: 'Unsorted' })).getByRole('button', { name: `Choose a section for ${name}` }));
      await user.click(within(await screen.findByRole('dialog', { name: `Where is “${name}”?` })).getByRole('button', { name: 'Drinks' }));
    };
    await user.click(button(/^Unsorted/));
    await placeInDrinks('nails');
    await waitFor(() => expect(within(screen.getByRole('dialog', { name: 'Unsorted' })).getAllByRole('checkbox')).toHaveLength(1));
    await waitFor(() => expect(server.storeContent(storeId)?.placements).toHaveLength(2));

    for (let i = 0; i < 1998; i++) {
      server.changeStore(storeId, { type: 'place', name: `item ${i}`, sectionId: sectionId(1) });
    }
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(async () => {
      await placeInDrinks('soap');
      expect(within(screen.getByRole('dialog', { name: 'Unsorted' })).getByRole('alert')).toHaveTextContent('The place of “soap” was not saved');
    });
    await user.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement);
    await dialogGone();
    expect(boxes()[2]).toBe('3 Drinks: 1 item [left]');
  });

  it('works offline', async () => {
    seed({ bread: 1, milk: 2 });
    const { user } = await startApp(items('bread', 'milk'));
    phone.goOffline();
    await openMap(user);
    await user.click(button(/^1 Bakery:/));
    await user.click(await screen.findByRole('checkbox', { name: 'bread' }));
    await dialogGone();
    expect(status()).toHaveTextContent('Next: Dairy');
  });
});

describe('in the other languages', () => {
  it.each<{ language: Language; labels: Record<'map' | 'next' | 'first' | 'second' | 'list' | 'row' | 'finished' | 'empty', string> }>([
    {
      language: 'bg',
      labels: {
        map: 'Карта',
        next: 'Следваща: Bakery',
        first: '1 Bakery: 2 продукта, следваща [next]',
        second: '2 Dairy: без продукти [finished]',
        list: 'Секции с продукти за купуване',
        row: '4 | Frozen | 1 продукт, не е на картата',
        finished: 'Нищо за купуване в: 2 Dairy и 3 Drinks.',
        empty: 'Тук няма нищо за купуване.',
      },
    },
    {
      language: 'es',
      labels: {
        map: 'Plano',
        next: 'Siguiente: Bakery',
        first: '1 Bakery: 2 productos, siguiente [next]',
        second: '2 Dairy: sin productos [finished]',
        list: 'Secciones con productos por comprar',
        row: '4 | Frozen | 1 producto, no está en el plano',
        finished: 'Nada por comprar en: 2 Dairy y 3 Drinks.',
        empty: 'Aquí no hay nada por comprar.',
      },
    },
  ])('shows the map in $language', async ({ language, labels }) => {
    seed({ bread: 1, rolls: 1, peas: 4 });
    const { user } = await startApp(items('bread', 'rolls', 'peas'), language);
    await openMap(user, labels.map);
    expect(status()).toHaveTextContent(labels.next);
    expect(boxes().slice(0, 2)).toEqual([labels.first, labels.second]);
    expect(listed(labels.list)[1]).toBe(labels.row);
    expect(screen.getByText(labels.finished)).toBeInTheDocument();
    await user.click(button(/^2 Dairy:/));
    expect(await screen.findByRole('dialog', { name: 'Dairy' })).toHaveTextContent(labels.empty);
  });
});
