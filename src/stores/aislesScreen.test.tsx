// Laying out a store by its aisles (CM-148), with the real SyncedStores against the fake server.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeCheckmeServer, sectionId } from '../test/fakeServer';
import { device } from '../test/storesSetup';

const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';

let server: FakeCheckmeServer;
let phone: ReturnType<typeof device>;

/** A store on the server with these sections, in walking order, each in its aisle or in none. */
function seed(sections: Readonly<Record<string, number | null>>): void {
  server.seedStore(storeId, 'Lidl', Object.keys(sections));
  Object.values(sections).forEach((aisle, i) => {
    if (aisle !== null) {
      server.changeStore(storeId, { type: 'setAisle', sectionId: sectionId(i + 1), aisle });
    }
  });
}

function startApp(language: Language = 'en', hash = `#/s/${storeId}/aisles`) {
  localStorage.setItem(languageKey, language);
  window.history.replaceState(null, '', `/${hash}`);
  const stores = phone.start();
  const { unmount } = render(<App store={new MemoryListStore({ lists: [] })} stores={stores} />);
  return { stores, unmount, user: userEvent.setup() };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const map = (name = 'Map of the aisles') => screen.getByRole('group', { name });
/** What a screen reader gets of the map: each aisle as a list in the order one meets its sections. */
const drawn = () =>
  within(map())
    .getAllByRole('button')
    .map((head) => {
      const list = within(map()).queryByRole('list', { name: head.getAttribute('aria-label') ?? within(head).getByRole('img').getAttribute('aria-label') ?? '' });
      return list === null ? '-' : within(list).getAllByRole('listitem').map((x) => x.textContent).join(', ');
    });
const box = (name: string | RegExp) => screen.getByRole('checkbox', { name });
const onServer = () => server.storeContent(storeId)?.sections.map(({ name, aisle }) => `${name}${aisle ?? ''}`).join(' ');
const posts = () => server.requests.filter((x) => x.method === 'POST');

beforeAll(async () => {
  await Promise.all([import('./StoresSection'), loadLanguage('bg'), loadLanguage('es')]);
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

describe('the number of aisles', () => {
  it('is asked first, on the way from the store, and comes before the layout', async () => {
    seed({ Bakery: null, Dairy: null });
    const { user, unmount, stores } = startApp('en', `#/s/${storeId}`);
    await screen.findByRole('link', { name: 'Aisles' });
    const links = screen.getAllByRole('link').filter((x) => x.getAttribute('href')?.startsWith(`#/s/${storeId}/`));
    expect(links.map((x) => [x.textContent, x.getAttribute('href')])).toEqual([
      ['Aisles', `#/s/${storeId}/aisles`],
      ['Layout', `#/s/${storeId}/map`],
    ]);
    act(() => void (window.location.hash = `#/s/${storeId}/aisles`));
    expect(await screen.findByRole('heading', { name: 'Aisles: Lidl' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Map of the aisles' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Number of aisles'), '3');
    expect(drawn()).toEqual(['-', '-', '-']);
    expect(screen.getByText('In no aisle: Bakery and Dairy.')).toBeInTheDocument();
    await user.click(button('One aisle more'));
    expect(screen.getByLabelText('Number of aisles')).toHaveValue('4');
    await user.click(button('One aisle less'));
    await user.click(button('One aisle less'));
    expect(drawn()).toEqual(['-', '-']);
    // It is this device's own business.
    expect(posts()).toEqual([]);
    unmount();
    await stores.close();
    startApp();
    expect(await screen.findByLabelText('Number of aisles')).toHaveValue('2');

    await user.click(button('Back to the store'));
    expect(await screen.findByRole('list', { name: 'Sections' })).toBeInTheDocument();
  });

  it('is from 1 to 99, and not less than there are sections for', async () => {
    seed({ Bakery: 3 });
    const { user } = startApp();
    const field = await screen.findByLabelText('Number of aisles');
    expect(field).toHaveValue('3');
    await user.click(button('One aisle less'));
    expect(screen.getByRole('alert')).toHaveTextContent('There is something in aisle 3. Take that out first.');
    await user.click(button('One aisle more'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    for (const [typed, problem] of [
      ['2', 'There is something in aisle 3. Take that out first.'],
      ['0', 'Use whole numbers from 1 to 99.'],
      ['x', 'Use whole numbers from 1 to 99.'],
    ]) {
      await user.clear(field);
      await user.type(field, typed);
      expect(screen.getByRole('alert')).toHaveTextContent(problem);
    }
    await user.tab(); // what cannot be is not kept
    expect(field).toHaveValue('4');
    // Still said, so that nothing below it moves while it is being tapped.
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.clear(field);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.type(field, '99');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button('One aisle more')).toHaveAttribute('aria-disabled', 'true');
    await user.click(button('One aisle more'));
    expect(field).toHaveValue('99');
  });

  it('sends someone with a store without sections to add them', async () => {
    seed({});
    startApp();
    expect(await screen.findByRole('link', { name: 'Add sections' })).toHaveAttribute('href', `#/s/${storeId}`);
  });
});

describe('what is in an aisle', () => {
  it('is put in and taken out by one tap, also from another aisle', async () => {
    seed({ Bakery: null, Dairy: null, Drinks: 2 });
    const { user } = startApp();
    await screen.findByRole('heading', { name: 'What is in aisle 1?' });
    expect(box('Drinks Aisle 2')).not.toBeChecked();
    await user.click(box('Dairy'));
    await waitFor(() => expect(box('Dairy')).toBeChecked());
    await user.click(box('Bakery'));
    // Two sections share the aisle, in the order one meets them.
    await waitFor(() => expect(drawn()).toEqual(['1 Bakery, 2 Dairy', '1 Drinks']));
    await waitFor(() => expect(onServer()).toBe('Bakery1 Dairy1 Drinks2'));
    expect(screen.queryByText(/^In no aisle/)).not.toBeInTheDocument();

    await user.click(within(map()).getByRole('button', { name: 'Aisle 2' }));
    expect(screen.getByRole('heading', { name: 'What is in aisle 2?' })).toBeInTheDocument();
    expect(within(map()).getByRole('button', { name: 'Aisle 2' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(box('Dairy Aisle 1'));
    await user.click(box('Drinks'));
    await waitFor(() => expect(onServer()).toBe('Bakery1 Dairy2 Drinks'));
    await waitFor(() => expect(drawn()).toEqual(['1 Bakery', '1 Dairy']));
    expect(screen.getByText('In no aisle: Drinks.')).toBeInTheDocument();
  });

  it('works with the keyboard, and offline, over a reload', async () => {
    seed({ Bakery: null, Dairy: null });
    const first = startApp();
    await first.user.type(await screen.findByLabelText('Number of aisles'), '2');
    phone.goOffline();
    act(() => box('Bakery').focus());
    await first.user.keyboard(' ');
    await waitFor(() => expect(box('Bakery')).toBeChecked());
    expect(box('Bakery')).toHaveFocus();
    expect(onServer()).toBe('Bakery Dairy');
    first.unmount();
    await first.stores.close();

    startApp();
    await waitFor(() => expect(drawn()).toEqual(['1 Bakery', '-']));
    await act(() => phone.goOnline());
    expect(onServer()).toBe('Bakery1 Dairy');
  });

  it('keeps the row that was tapped where it is when the page above it grows', async () => {
    seed({ Bakery: 1, Dairy: null });
    const { user } = startApp();
    const row = await screen.findByRole('checkbox', { name: 'Dairy' });
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    vi.spyOn(row, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, row.getAttribute('aria-checked') === 'true' ? 456 : 400, 300, 48));
    await user.click(row);
    await waitFor(() => expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 56));
  });

  it('says so when the server does not take it', async () => {
    seed({ Bakery: null, Dairy: null });
    const { user } = startApp();
    await user.type(await screen.findByLabelText('Number of aisles'), '2');
    phone.goOffline();
    await user.click(box('Dairy'));
    await waitFor(() => expect(box('Dairy')).toBeChecked());
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(2) });
    await act(() => phone.goOnline());
    expect(await screen.findByText('The aisle of “Dairy” was not saved: that section was removed on another device.')).toBeInTheDocument();
    expect(drawn()).toEqual(['-', '-']);
    await user.click(button('Close'));
    await waitFor(() => expect(screen.queryByText(/^The aisle of/)).not.toBeInTheDocument());
  });
});

describe('the order in an aisle', () => {
  const order = (aisle: number) =>
    within(screen.getByRole('list', { name: `Order in aisle ${aisle}` }))
      .getAllByRole('listitem')
      .map((x) => x.textContent);

  it('is changed with the buttons, and nothing else moves', async () => {
    seed({ Bakery: 2, Cheese: 1, Dairy: 2, Drinks: 2, Frozen: null });
    const { user } = startApp();
    await user.click(await screen.findByRole('button', { name: 'Aisle 2' }));
    expect(order(2)).toEqual(['Bakery', 'Dairy', 'Drinks']);
    expect(screen.getByText(/back up this aisle, so the first one is at the bottom/)).toBeInTheDocument();
    await user.click(button('Move Bakery down'));
    await waitFor(() => expect(order(2)).toEqual(['Dairy', 'Bakery', 'Drinks']));
    expect(button('Move Bakery down')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Bakery: place 2 of 3.');
    await user.click(button('Move Bakery down'));
    await waitFor(() => expect(order(2)).toEqual(['Dairy', 'Drinks', 'Bakery']));
    expect(button('Move Bakery down')).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(onServer()).toBe('Cheese1 Dairy2 Drinks2 Bakery2 Frozen'));
    await user.click(button('Move Drinks up'));
    await waitFor(() => expect(onServer()).toBe('Cheese1 Drinks2 Dairy2 Bakery2 Frozen'));
    expect(drawn()).toEqual(['1 Cheese', '1 Drinks, 2 Dairy, 3 Bakery']);
  });

  it('is changed by dragging', async () => {
    seed({ Bakery: 1, Dairy: 1, Drinks: 1 });
    startApp();
    const list = await screen.findByRole('list', { name: 'Order in aisle 1' });
    [...list.children].forEach((row, i) => vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 200 + i * 50, 300, 50)));
    const handle = screen.getByTestId('drag-Bakery');
    handle.setPointerCapture = () => {};
    fireEvent.pointerDown(handle, { button: 0, isPrimary: true, pointerId: 1, clientY: 225 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 290 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 290 });
    await waitFor(() => expect(onServer()).toBe('Dairy1 Bakery1 Drinks1'));
    await waitFor(() => expect(order(1)).toEqual(['Dairy', 'Bakery', 'Drinks']));
  });
});

describe('walking the aisles', () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Walk the aisles' }));
    return screen.findByRole('dialog', { name: 'Walk the aisles' });
  };

  it.each<[string, Record<string, number | null>, string[], string]>([
    ['one aisle', { Frozen: null, Dairy: 1, Bakery: 1 }, ['Aisle 1Dairy and Bakery', 'At the end, in no aisleFrozen'], 'Dairy1 Bakery1 Frozen'],
    ['two aisles', { Drinks: 2, Bakery: 1, Snacks: 2, Dairy: 1 }, ['Aisle 1Bakery and Dairy', 'Aisle 2Drinks and Snacks'], 'Bakery1 Dairy1 Drinks2 Snacks2'],
    [
      'five aisles',
      { Care: 5, Frozen: null, Drinks: 4, Snacks: 4, Bakery: 1, Dairy: 2, Till: null, Pasta: 3 },
      ['Aisle 1Bakery', 'Aisle 2Dairy', 'Aisle 3Pasta', 'Aisle 4Drinks and Snacks', 'Aisle 5Care', 'At the end, in no aisleFrozen and Till'],
      'Bakery1 Dairy2 Pasta3 Drinks4 Snacks4 Care5 Frozen Till',
    ],
  ])('says the new order of %s first, then sets it', async (_, sections, said, after) => {
    seed(sections);
    const before = onServer();
    const { user } = startApp();
    const dialog = await openDialog(user);
    expect(dialog).toHaveTextContent('The whole store gets a new walking order, in place of the one it has: down one aisle and back up the next.');
    expect(within(dialog).getAllByRole('listitem').map((x) => x.textContent)).toEqual(said);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onServer()).toBe(before);

    await user.click(within(await openDialog(user)).getByRole('button', { name: 'Use this order' }));
    await waitFor(() => expect(onServer()).toBe(after));
    expect(await screen.findByText('The walking order follows the aisles.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Walk the aisles' })).not.toBeInTheDocument();
  });

  it('says so when a section was removed meanwhile', async () => {
    seed({ Drinks: 2, Bakery: 1, Dairy: 1 });
    const { user } = startApp();
    const dialog = await openDialog(user);
    phone.goOffline();
    await user.click(within(dialog).getByRole('button', { name: 'Use this order' }));
    await screen.findByText('The walking order follows the aisles.');
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(1) });
    await act(() => phone.goOnline());
    expect(await screen.findByText('A section was not moved: the sections were changed on another device.')).toBeInTheDocument();
    expect(onServer()).toBe('Bakery1 Dairy1');
  });
});

describe('in the other languages', () => {
  it.each<[Language, string[]]>([
    ['bg', ['Пътеки: Lidl', 'Брой пътеки', 'Карта на пътеките', 'Не са в пътека: Frozen.', 'Обиколи пътеките', 'Какво има в пътека 1?', 'Ред в пътека 1']],
    ['es', ['Pasillos: Lidl', 'Número de pasillos', 'Plano de los pasillos', 'En ningún pasillo: Frozen.', 'Recorrer los pasillos', '¿Qué hay en el pasillo 1?', 'Orden en el pasillo 1']],
  ])('lays out the aisles in %s', async (language, [title, count, mapName, outside, walk, which, order]) => {
    seed({ Frozen: null, Bakery: 1 });
    startApp(language);
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByLabelText(count)).toHaveValue('1');
    expect(map(mapName)).toBeInTheDocument();
    expect(screen.getByText(outside)).toBeInTheDocument();
    expect(button(walk)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: which })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: order })).toBeInTheDocument();
  });
});
