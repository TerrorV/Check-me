// A store with aisles while shopping (CM-148), with the real SyncedStores against the fake server.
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
import type { Placement } from './types';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';

let server: FakeCheckmeServer;
let phone: ReturnType<typeof device>;

/** Bakery and Dairy share aisle 1, Drinks is in aisle 2 and Frozen in none. */
function seed({ aisles = true, layout = false } = {}): void {
  const places = { bread: 1, milk: 2, butter: 2, tea: 3, peas: 4 };
  server.seedStore(
    storeId,
    'Lidl',
    ['Bakery', 'Dairy', 'Drinks', 'Frozen'],
    Object.entries(places).map(([name, section]): Placement => ({ name, sectionId: sectionId(section) })),
  );
  if (aisles) {
    [1, 1, 2].forEach((aisle, i) => server.changeStore(storeId, { type: 'setAisle', sectionId: sectionId(i + 1), aisle }));
  }
  if (layout) {
    server.changeStore(storeId, { type: 'setMap', map: { columns: 10, rows: 12 } });
  }
}

async function startApp(names: readonly string[], language: Language = 'en') {
  const once = phone.start();
  await once.show({ id: storeId });
  await once.close();
  localStorage.setItem(languageKey, language);
  localStorage.setItem(listStoresKey, JSON.stringify([[listId, storeId]]));
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const items = names.map((name, i): Item => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    name,
    state: 'outstanding',
    updatedAt: '2027-01-01T00:00:00.000Z',
  }));
  const { unmount } = render(<App store={new MemoryListStore({ lists: [{ id: listId, items }] })} stores={phone.start()} />);
  return { unmount, user: userEvent.setup() };
}

const openMap = async (user: ReturnType<typeof userEvent.setup>, name = 'Map') => user.click(await screen.findByRole('button', { name }));
const aisles = () => screen.getByRole('group', { name: 'Map of the aisles' });
/** What is said and drawn for each section, aisle by aisle; `~`: the way goes past it. */
const shelves = () =>
  within(aisles())
    .getAllByRole('list')
    .map((list) =>
      within(list)
        .getAllByRole('listitem')
        .map((x) => {
          const shelf = within(x).getByRole('button');
          return `${x.querySelector('[data-way]') === null ? '' : '~ '}${shelf.getAttribute('aria-label')} [${shelf.dataset.state}]`;
        }),
    );
/** The headings of the grouped list, and what is under each. */
const outline = () =>
  [...screen.getByRole('region', { name: 'Outstanding' }).querySelectorAll('h2, h3, [role="checkbox"]')].map((x) => {
    const sign = x.querySelector('[role="img"]')?.getAttribute('aria-label');
    return `${{ H2: '# ', H3: '## ' }[x.tagName] ?? ''}${sign === undefined ? x.textContent : `${x.firstChild?.textContent} (${sign})`}`;
  });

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

describe('the list by section', () => {
  it('puts the sections of one aisle under one heading and names the aisle beside each', async () => {
    seed();
    await startApp(['tea', 'nails', 'milk', 'peas', 'bread']);
    await waitFor(() =>
      expect(outline()).toEqual([
        '# Aisle 1',
        '## Bakery (Aisle 1)',
        'bread',
        '## Dairy (Aisle 1)',
        'milk',
        '# Aisle 2',
        '## Drinks (Aisle 2)',
        'tea',
        '# Frozen',
        'peas',
        '# Unsorted',
        'nails',
      ]),
    );
    expect(screen.getByRole('list', { name: 'Dairy Aisle 1' })).toBeInTheDocument();
  });

  it('is as before in a store without aisles, which has no map either', async () => {
    seed({ aisles: false });
    await startApp(['tea', 'milk', 'nails']);
    await waitFor(() => expect(outline()).toEqual(['# Dairy', 'milk', '# Drinks', 'tea', '# Unsorted', 'nails']));
    expect(screen.queryByRole('button', { name: 'Map' })).not.toBeInTheDocument();
  });
});

describe('the map of the aisles', () => {
  it('is there without a drawn layout, and shows what is left, what is next and the way to it', async () => {
    seed();
    const { user } = await startApp(['tea', 'milk', 'butter', 'peas', 'nails']);
    await openMap(user);
    expect(screen.queryByRole('group', { name: 'Kind of map' })).not.toBeInTheDocument();
    expect(shelves()).toEqual([
      ['~ Bakery: nothing to get, aisle 1 [finished]', '~ Dairy: 2 items, next, aisle 1 [next]'],
      ['Drinks: 1 item, aisle 2 [left]'],
    ]);
    // Not by colour alone: the count is written there, and the next one has a mark.
    const shelf = (name: RegExp) => within(aisles()).getByRole('button', { name });
    expect(shelf(/^Dairy/)).toHaveTextContent(/^Dairy2$/);
    expect(shelf(/^Dairy/).querySelector('svg')).not.toBeNull();
    expect(shelf(/^Drinks/)).toHaveTextContent(/^Drinks1$/);
    expect(shelf(/^Drinks/).querySelector('svg')).toBeNull();
    expect(shelf(/^Bakery/)).toHaveTextContent(/^Bakery$/);
    expect(screen.getByText('Next: Dairy (aisle 1)')).toBeInTheDocument();
    const listed = within(screen.getByRole('list', { name: 'Sections with items to get' })).getAllByRole('listitem');
    expect(listed.map((x) => x.textContent)).toEqual([
      'Dairy2 items, next, aisle 1',
      'Drinks1 item, aisle 2',
      'Frozen1 item, in no aisle',
      'Unsorted1 item',
    ]);
    expect(screen.getByText('Nothing to get in: Bakery.')).toBeInTheDocument();
  });

  it('opens a section by a tap, and goes on to the next aisle after the last item of one', async () => {
    seed();
    const { user } = await startApp(['bread', 'milk', 'tea', 'peas']);
    phone.goOffline(); // as in many a shop
    await openMap(user);
    const tick = async (section: string, item: string) => {
      await user.click(within(aisles()).getByRole('button', { name: new RegExp(`^${section}:`) }));
      await user.click(within(await screen.findByRole('dialog', { name: section })).getByRole('checkbox', { name: item }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    };
    await tick('Bakery', 'bread');
    expect(shelves()[0]).toEqual(['~ Bakery: nothing to get, aisle 1 [finished]', '~ Dairy: 1 item, next, aisle 1 [next]']);
    await tick('Dairy', 'milk');
    // On from Dairy, at the end of aisle 1, back up aisle 2.
    expect(shelves()).toEqual([
      ['Bakery: nothing to get, aisle 1 [finished]', '~ Dairy: nothing to get, aisle 1 [finished]'],
      ['~ Drinks: 1 item, next, aisle 2 [next]'],
    ]);
    await tick('Drinks', 'tea');
    expect(screen.getByText('Next: Frozen (in no aisle)')).toBeInTheDocument();
    expect(aisles().querySelector('[data-way]')).toBeNull();
  });

  it('comes before a drawn layout, with a switch that this device remembers', async () => {
    seed({ layout: true });
    const first = await startApp(['bread']);
    await openMap(first.user);
    const choice = () => screen.getByRole('group', { name: 'Kind of map' });
    expect(within(choice()).getAllByRole('button').map((x) => `${x.textContent}: ${x.getAttribute('aria-pressed')}`)).toEqual(['Aisles: true', 'Layout: false']);
    expect(aisles()).toBeInTheDocument();
    await first.user.click(within(choice()).getByRole('button', { name: 'Layout' }));
    expect(screen.getByTestId('shopping-map')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Map of the aisles' })).not.toBeInTheDocument();
    first.unmount();

    const second = await startApp(['bread']);
    await openMap(second.user);
    expect(screen.getByTestId('shopping-map')).toBeInTheDocument();
    await second.user.click(within(choice()).getByRole('button', { name: 'Aisles' }));
    expect(aisles()).toBeInTheDocument();

    // Without the layout there is nothing to choose.
    server.changeStore(storeId, { type: 'setMap' });
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Kind of map' })).not.toBeInTheDocument());
    expect(aisles()).toBeInTheDocument();
  });

  it.each<[Language, string, string, string]>([
    ['bg', 'Карта', 'Карта на пътеките', 'Bakery: 1 продукт, следваща, пътека 1'],
    ['es', 'Plano', 'Plano de los pasillos', 'Bakery: 1 producto, siguiente, pasillo 1'],
  ])('is there in %s', async (language, button, label, shelf) => {
    seed();
    const { user } = await startApp(['bread'], language);
    await openMap(user, button);
    expect(within(screen.getByRole('group', { name: label })).getByRole('button', { name: shelf })).toBeInTheDocument();
  });
});
