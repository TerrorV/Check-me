// The map editor (CM-084), with the real SyncedStores against the fake server.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeCheckmeServer, sectionId } from '../test/fakeServer';
import { holdDatabase } from '../test/holdDatabase';
import { device } from '../test/storesSetup';
import type { MapBox, StoreMap } from './storeMap';

const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
const map: StoreMap = { columns: 10, rows: 12 };
const box = (x: number, y: number, width: number, height: number): MapBox => ({ x, y, width, height });

let server: FakeCheckmeServer;
let phone: ReturnType<typeof device>;

/** A store on the server with these sections, some of them drawn on its map. */
function seed(sections: Readonly<Record<string, MapBox | null>>, seededMap: StoreMap | null = map): void {
  server.seedStore(storeId, 'Lidl', Object.keys(sections));
  if (seededMap !== null) {
    server.changeStore(storeId, { type: 'setMap', map: seededMap });
  }
  Object.values(sections).forEach((place, i) => {
    if (place !== null) {
      server.changeStore(storeId, { type: 'setBox', sectionId: sectionId(i + 1), box: place });
    }
  });
}

/** Starts the app on this device; a second time, after `unmount` and `close`, is a reload. */
function startApp(language: Language = 'en', hash = `#/s/${storeId}/map`) {
  localStorage.setItem(languageKey, language);
  window.history.replaceState(null, '', `/${hash}`);
  const stores = phone.start();
  const { unmount } = render(<App store={new MemoryListStore({ lists: [] })} stores={stores} />);
  return { stores, unmount, user: userEvent.setup() };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const findButton = (name: string | RegExp) => screen.findByRole('button', { name });
const serverMap = () => server.storeContent(storeId)?.map;
const serverBoxes = () => server.storeContent(storeId)?.sections.map((x) => x.box ?? null);
const posts = () => server.requests.filter((x) => x.method === 'POST');
const status = () => screen.getByRole('status');

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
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

describe('the map itself', () => {
  it('is made from the store’s screen with a chosen size', async () => {
    seed({ Bakery: null }, null);
    const { user } = startApp('en', `#/s/${storeId}`);
    const link = await screen.findByRole('link', { name: 'Layout' });
    expect(link).toHaveAttribute('href', `#/s/${storeId}/map`);
    act(() => {
      window.location.hash = link.getAttribute('href') as string;
    });
    expect(await screen.findByRole('heading', { name: 'Layout: Lidl' })).toBeInTheDocument();
    expect(screen.getByText(/^This store has no layout yet/)).toBeInTheDocument();

    await user.click(button('Draw a map'));
    const columns = await screen.findByLabelText('Columns');
    expect(columns).toHaveFocus();
    for (const wrong of ['3', '41', '1.', '']) {
      await user.clear(columns);
      await user.type(columns, `${wrong}{Enter}`);
      expect(screen.getByText('Use whole numbers from 4 to 40.')).toBeInTheDocument();
    }
    await user.type(columns, '8');
    expect(screen.queryByText('Use whole numbers from 4 to 40.')).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Rows'));
    await user.type(screen.getByLabelText('Rows'), '6{Enter}');
    expect(await screen.findByRole('group', { name: 'Map with 8 columns and 6 rows' })).toBeInTheDocument();
    await waitFor(() => expect(serverMap()).toEqual({ columns: 8, rows: 6 }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(button('Back to the store'));
    expect(await screen.findByRole('list', { name: 'Sections' })).toBeInTheDocument();
  });

  it('changes its size, but not to one that leaves something outside', async () => {
    seed({ Bakery: box(0, 0, 2, 2), Dairy: box(8, 0, 2, 2) }, { ...map, entrance: { x: 0, y: 11 } });
    const { user } = startApp();
    await user.click(await findButton('Change size'));
    const dialog = await screen.findByRole('dialog', { name: 'Change size' });
    const columns = within(dialog).getByLabelText('Columns');
    const rows = within(dialog).getByLabelText('Rows');
    await user.clear(columns);
    await user.type(columns, '9');
    await user.clear(rows);
    await user.type(rows, '11{Enter}');
    expect(await within(dialog).findByText(/^Outside the new size: Dairy and Entrance\./)).toBeInTheDocument();
    expect(posts()).toEqual([]);

    await user.clear(columns);
    await user.type(columns, '20');
    await user.clear(rows);
    await user.type(rows, '12{Enter}');
    expect(await screen.findByRole('group', { name: 'Map with 20 columns and 12 rows', hidden: true })).toBeInTheDocument();
    await waitFor(() => expect(serverMap()).toEqual({ columns: 20, rows: 12, entrance: { x: 0, y: 11 } }));
  });

  it('is removed after a question; the sections stay', async () => {
    seed({ Bakery: box(0, 0, 2, 2) });
    const { user } = startApp();
    await user.click(await findButton('Remove map'));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove the map?' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText(/^This store has no layout yet/)).toBeInTheDocument();
    await waitFor(() => expect(serverMap()).toBeUndefined());
    expect(server.storeContent(storeId)?.sections).toEqual([{ id: sectionId(1), name: 'Bakery' }]);
  });

  it('leads to the sections when there are none', async () => {
    seed({});
    startApp();
    expect(await screen.findByRole('link', { name: 'Add sections' })).toHaveAttribute('href', `#/s/${storeId}`);
  });
});

describe('the boxes', () => {
  it('lists the sections that are not on the map, and puts one on a free spot and takes it off again', async () => {
    seed({ Bakery: box(0, 0, 3, 2), Dairy: null, Drinks: null });
    const { user } = startApp();
    const missing = await screen.findByRole('list', { name: 'Not on the map yet' });
    expect(within(missing).getAllByRole('listitem').map((x) => x.textContent)).toEqual(['2Dairy', '3Drinks']);

    await user.click(button('Put on the map: Dairy'));
    const dairy = await findButton('2 Dairy: column 4, row 1, 3 wide, 2 high');
    expect(dairy).toHaveFocus();
    expect(dairy).toHaveAttribute('aria-pressed', 'true');
    expect(status()).toHaveTextContent('Dairycolumn 4, row 1, 3 wide, 2 high');
    expect(within(missing).getAllByRole('listitem').map((x) => x.textContent)).toEqual(['3Drinks']);
    await waitFor(() => expect(serverBoxes()).toEqual([box(0, 0, 3, 2), box(3, 0, 3, 2), null]));

    await user.click(button('Take off the map'));
    await waitFor(() => expect(button('Put on the map: Dairy')).toHaveFocus());
    await waitFor(() => expect(serverBoxes()).toEqual([box(0, 0, 3, 2), null, null]));

    await user.click(button('Show on the map: Bakery'));
    expect(button(/^1 Bakery/)).toHaveFocus();
    expect(status()).toHaveTextContent('Bakery');
    await user.click(screen.getByTestId('map-grid'));
    expect(status()).toHaveTextContent('Tap a section on the map');
  });

  it('moves and resizes with the buttons, up to the edges', async () => {
    seed({ Bakery: box(1, 1, 2, 2) });
    const { user } = startApp();
    await user.click(await findButton(/^1 Bakery/));
    for (const [name, place] of [
      ['Move left', 'column 1, row 2, 2 wide, 2 high'],
      ['Move left', 'column 1, row 2, 2 wide, 2 high'],
      ['Move up', 'column 1, row 1, 2 wide, 2 high'],
      ['Move right', 'column 2, row 1, 2 wide, 2 high'],
      ['Move down', 'column 2, row 2, 2 wide, 2 high'],
      ['Wider', 'column 2, row 2, 3 wide, 2 high'],
      ['Higher', 'column 2, row 2, 3 wide, 3 high'],
      ['Narrower', 'column 2, row 2, 2 wide, 3 high'],
      ['Lower', 'column 2, row 2, 2 wide, 2 high'],
      ['Lower', 'column 2, row 2, 2 wide, 1 high'],
      ['Lower', 'column 2, row 2, 2 wide, 1 high'],
    ]) {
      await user.click(button(name));
      await waitFor(() => expect(status()).toHaveTextContent(place));
    }
    expect(button('Lower')).toHaveAttribute('aria-disabled', 'true');
    expect(button('Lower')).toHaveFocus();
    await waitFor(() => expect(serverBoxes()).toEqual([box(1, 1, 2, 1)]));
  });

  it('moves and resizes with the arrow keys, up to the edges', async () => {
    seed({ Bakery: box(1, 0, 2, 1) });
    const { user } = startApp();
    await findButton(/^1 Bakery/);
    act(() => button(/^1 Bakery/).focus());
    expect(status()).toHaveTextContent('Bakery');
    await user.keyboard('{ArrowUp}{ArrowLeft}{ArrowLeft}{ArrowDown}');
    await findButton('1 Bakery: column 1, row 2, 2 wide, 1 high');
    await user.keyboard('{Shift>}{ArrowRight}{ArrowDown}{ArrowDown}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowLeft}{ArrowRight}{/Shift}');
    expect(await findButton('1 Bakery: column 1, row 2, 3 wide, 1 high')).toHaveFocus();
    await waitFor(() => expect(serverBoxes()).toEqual([box(0, 1, 3, 1)]));
  });

  it('warns while sections lie over each other', async () => {
    seed({ Bakery: box(0, 0, 2, 2), Dairy: box(2, 0, 2, 2), Drinks: box(5, 5, 1, 1) });
    const { user } = startApp();
    await user.click(await findButton(/^2 Dairy/));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(button('Move left'));
    expect(await screen.findByRole('alert')).toHaveTextContent('These sections lie over each other: Bakery and Dairy.');
    await waitFor(() => expect(serverBoxes()?.[1]).toEqual(box(1, 0, 2, 2))); // a warning only
    await user.click(button('Move right'));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  describe('dragging', () => {
    /** Cells of 30 px; jsdom has no layout and no pointer capture. */
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 300, 360));
      HTMLElement.prototype.setPointerCapture = () => {};
    });

    const drag = (target: HTMLElement, right: number, down: number, pointerType = 'mouse', end: 'pointerUp' | 'pointerCancel' = 'pointerUp') => {
      const to = { clientX: 100 + right, clientY: 100 + down, pointerType };
      fireEvent.pointerDown(target, { button: 0, isPrimary: true, clientX: 100, clientY: 100, pointerType });
      fireEvent.pointerMove(target, to);
      fireEvent[end](target, to);
    };

    it('moves a box and resizes it by its corner, whole cells at a time', async () => {
      seed({ Bakery: box(1, 1, 2, 2) });
      const { stores } = startApp();
      drag(await findButton(/^1 Bakery/), 70, -14); // 2.3 cells right, 0.5 up
      await findButton('1 Bakery: column 4, row 2, 2 wide, 2 high');
      drag(screen.getByTestId('resize-handle'), -500, 60);
      await findButton('1 Bakery: column 4, row 2, 1 wide, 4 high');
      drag(button(/^1 Bakery/), 5000, 5000);
      await findButton('1 Bakery: column 10, row 9, 1 wide, 4 high');
      await waitFor(() => expect(serverBoxes()).toEqual([box(9, 8, 1, 4)]));

      await act(() => stores.idle());
      const sent = posts().length;
      drag(button(/^1 Bakery/), -90, 0, 'mouse', 'pointerCancel');
      drag(button(/^1 Bakery/), 10, 10);
      await act(() => stores.idle());
      expect(posts()).toHaveLength(sent);
    });

    it('leaves a dropped box where it is while the change is being stored', async () => {
      seed({ Bakery: box(1, 1, 2, 2) });
      const { stores } = startApp();
      const bakery = await findButton(/^1 Bakery/);
      await act(() => stores.idle());
      const letGo = await holdDatabase(phone.dbName);
      drag(bakery, 60, 0);
      const { left } = bakery.style;
      expect(left).toBe('30%'); // of 10 columns
      fireEvent.pointerMove(bakery, { clientX: 400, clientY: 100 }); // only passing over it
      expect(bakery.style.left).toBe(left);
      expect(bakery).toHaveAccessibleName('1 Bakery: column 2, row 2, 2 wide, 2 high');
      await act(letGo);
      await findButton('1 Bakery: column 4, row 2, 2 wide, 2 high');
      expect(bakery.style.left).toBe(left);
    });

    it('lets a finger drag the selected box only, as it scrolls the page on the others', async () => {
      seed({ Bakery: box(0, 0, 2, 2), Dairy: box(4, 4, 2, 2) });
      const { user, stores } = startApp();
      const dairy = await findButton(/^2 Dairy/);
      drag(dairy, 60, 60, 'touch');
      await act(() => stores.idle());
      expect(posts()).toEqual([]);
      await user.click(dairy);
      drag(dairy, 60, 60, 'touch');
      await waitFor(() => expect(serverBoxes()).toEqual([box(0, 0, 2, 2), box(6, 6, 2, 2)]));
    });
  });
});

it('loses no step when they come faster than the device stores them', async () => {
  seed({ Bakery: box(0, 0, 2, 2) }, { ...map, entrance: { x: 5, y: 11 } });
  const { stores } = startApp();
  const bakery = await findButton(/^1 Bakery/);
  const entrance = button(/^Entrance/);
  await act(() => stores.idle());
  const letGo = await holdDatabase(phone.dbName);
  for (const [key, shiftKey] of [['ArrowRight', false], ['ArrowDown', false], ['ArrowDown', false], ['ArrowRight', true]] as const) {
    fireEvent.keyDown(bakery, { key, shiftKey });
  }
  fireEvent.keyDown(entrance, { key: 'ArrowLeft' });
  fireEvent.keyDown(entrance, { key: 'ArrowLeft' });
  await act(letGo);
  await findButton('1 Bakery: column 2, row 3, 3 wide, 2 high');
  await waitFor(() => expect(serverBoxes()).toEqual([box(1, 2, 3, 2)]));
  expect(serverMap()?.entrance).toEqual({ x: 3, y: 11 });
});

it('marks the entrance, moves it and removes it', async () => {
  seed({ Bakery: box(4, 10, 3, 2) });
  const { user } = startApp();
  await user.click(await findButton('Mark the entrance'));
  expect(await findButton('Entrance: column 4, row 12')).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'Wider' })).not.toBeInTheDocument();
  expect(screen.queryByTestId('resize-handle')).not.toBeInTheDocument();
  await user.keyboard('{ArrowUp}{Shift>}{ArrowRight}{/Shift}');
  await findButton('Entrance: column 4, row 11');
  await user.click(button('Move left'));
  await waitFor(() => expect(serverMap()).toEqual({ ...map, entrance: { x: 2, y: 10 } }));
  await user.click(button('Remove the entrance'));
  await waitFor(() => expect(button('Mark the entrance')).toHaveFocus());
  await waitFor(() => expect(serverMap()).toEqual(map));
  expect(serverBoxes()).toEqual([box(4, 10, 3, 2)]);
});

describe('the focus goes to what an action has moved, also while an earlier change is on its way', () => {
  const actions = [
    { action: 'a box put on the map', from: null, press: 'Put on the map: Dairy', to: /^2 Dairy: column/ },
    { action: 'a box taken off the map', from: /^2 Dairy: column/, press: 'Take off the map', to: 'Put on the map: Dairy' },
    { action: 'the entrance marked', from: null, press: 'Mark the entrance', to: /^Entrance: column/ },
    { action: 'the entrance removed', from: /^Entrance: column/, press: 'Remove the entrance', to: 'Mark the entrance' },
  ] as const;

  /** The map before the action, with a box that the earlier change moves; the device is idle. */
  const open = async (from: RegExp | null) => {
    const drawn = from !== null;
    seed(
      { Bakery: box(0, 0, 2, 2), Dairy: drawn ? box(4, 4, 2, 2) : null, Drinks: box(7, 7, 2, 2) },
      { ...map, ...(drawn && { entrance: { x: 5, y: 11 } }) },
    );
    const { stores, user } = startApp();
    await findButton(/^1 Bakery/);
    await act(() => stores.idle());
    return { stores, user };
  };

  it.each(actions)('$action, when the server answers an earlier change first', async ({ from, press, to }) => {
    const { stores, user } = await open(from);
    phone.goOffline();
    fireEvent.keyDown(button(/^1 Bakery/), { key: 'ArrowRight' });
    await findButton('1 Bakery: column 2, row 1, 2 wide, 2 high');
    await act(() => stores.idle());
    // Comes with the answer, to see on the screen that it is there.
    server.changeStore(storeId, { type: 'renameSection', sectionId: sectionId(3), name: 'Water' });
    if (from !== null) {
      await user.click(button(from));
    }

    const letGo = await holdDatabase(phone.dbName);
    await user.click(button(press));
    const online = phone.goOnline();
    await findButton(/^3 Water: column/);
    expect(screen.queryByRole('button', { name: to })).not.toBeInTheDocument();
    await act(letGo);
    expect(await findButton(to)).toHaveFocus();
    await act(() => online);
    expect(button(to)).toHaveFocus();
  });

  it.each(actions)('$action, when an earlier change is still being stored', async ({ from, press, to }) => {
    const { stores, user } = await open(from);
    if (from !== null) {
      await user.click(button(from));
    }
    // Held once before and once between the two changes, so that they are stored, and shown, one after the other.
    const letGo = await holdDatabase(phone.dbName);
    const transactions = vi.spyOn(IDBDatabase.prototype, 'transaction');
    fireEvent.keyDown(button(/^1 Bakery/), { key: 'ArrowRight' });
    await waitFor(() => expect(transactions).toHaveBeenCalledTimes(1));
    const heldAgain = holdDatabase(phone.dbName);
    await waitFor(() => expect(transactions).toHaveBeenCalledTimes(2));
    await user.click(button(press));
    await act(letGo);
    await findButton('1 Bakery: column 2, row 1, 2 wide, 2 high');
    expect(screen.queryByRole('button', { name: to })).not.toBeInTheDocument();
    await act(await heldAgain);
    expect(await findButton(to)).toHaveFocus();
    await act(() => stores.idle());
    expect(button(to)).toHaveFocus();
  });
});

describe('several devices and no network', () => {
  it('keeps what was drawn offline over a reload and sends it later', async () => {
    seed({ Bakery: null });
    const first = startApp();
    await findButton('Put on the map: Bakery');
    phone.goOffline();
    await first.user.click(button('Put on the map: Bakery'));
    await first.user.click(button('Move right'));
    await findButton('1 Bakery: column 2, row 1, 3 wide, 2 high');
    first.unmount();
    await first.stores.close();

    startApp();
    await findButton('1 Bakery: column 2, row 1, 3 wide, 2 high');
    expect(serverBoxes()).toEqual([null]);
    await act(() => phone.goOnline());
    expect(serverBoxes()).toEqual([box(1, 0, 3, 2)]);
  });

  it('says once that a box is out of bounds on the map another device made smaller', async () => {
    seed({ Bakery: box(0, 0, 2, 2), Dairy: box(4, 4, 2, 2) });
    const { user } = startApp();
    await user.click(await findButton(/^1 Bakery/));
    phone.goOffline();
    for (let i = 0; i < 6; i++) {
      await user.click(button('Move right'));
    }
    await findButton('1 Bakery: column 7, row 1, 2 wide, 2 high');
    server.changeStore(storeId, { type: 'setMap', map: { columns: 6, rows: 6 } });
    await act(() => phone.goOnline());

    // The four steps that still fit were taken, the two others refused.
    const alert = screen.getByRole('alert');
    const refused = 'The place of “Bakery” on the map was not saved: the map was made smaller on another device.';
    expect(within(alert).getAllByText(refused)).toHaveLength(1);
    expect(button('1 Bakery: column 5, row 1, 2 wide, 2 high')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Map with 6 columns and 6 rows' })).toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText(refused)).not.toBeInTheDocument());
  });

  it('says nothing about a step out of bounds when the box ended up inside', async () => {
    seed({ Bakery: box(3, 0, 2, 2) });
    const { user } = startApp();
    await user.click(await findButton(/^1 Bakery/));
    phone.goOffline();
    for (const name of ['Move right', 'Move right', 'Move left']) {
      await user.click(button(name));
    }
    server.changeStore(storeId, { type: 'setMap', map: { columns: 6, rows: 6 } });
    await act(() => phone.goOnline());
    await findButton('1 Bakery: column 5, row 1, 2 wide, 2 high');
    expect(serverBoxes()).toEqual([box(4, 0, 2, 2)]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says that a new size or a box was refused because of another device', async () => {
    seed({ Bakery: box(0, 0, 2, 2), Dairy: box(4, 4, 2, 2) });
    const { stores } = startApp();
    await findButton(/^2 Dairy/);
    phone.goOffline();
    await act(() => stores.change(storeId, { type: 'setMap', map: { columns: 8, rows: 8 } }));
    server.changeStore(storeId, { type: 'setBox', sectionId: sectionId(2), box: box(8, 8, 2, 2) });
    await act(() => phone.goOnline());
    expect(screen.getByRole('alert')).toHaveTextContent(/The map was not changed: a section or the entrance would be outside/);
    expect(screen.getByRole('group', { name: 'Map with 10 columns and 12 rows' })).toBeInTheDocument();

    phone.goOffline();
    await act(() => stores.change(storeId, { type: 'setBox', sectionId: sectionId(2), box: box(0, 4, 2, 2) }));
    server.changeStore(storeId, { type: 'setMap' });
    await act(() => phone.goOnline());
    expect(screen.getByText('The place of “Dairy” on the map was not saved: the map was removed on another device.')).toBeInTheDocument();
    expect(screen.getByText(/^This store has no layout yet/)).toBeInTheDocument();
  });
});

describe('in the other languages', () => {
  it.each<{ language: Language; labels: Record<'title' | 'draw' | 'put' | 'box' | 'wider' | 'entrance', string>; map: string }>([
    {
      language: 'bg',
      labels: {
        title: 'Разположение: Lidl',
        draw: 'Начертай карта',
        put: 'Сложи на картата: Мляко',
        box: '1 Мляко: колона 1, ред 1, широчина 3, височина 2',
        wider: 'По-широко',
        entrance: 'Отбележи входа',
      },
      map: 'Карта с 10 колони и 12 реда',
    },
    {
      language: 'es',
      labels: {
        title: 'Distribución: Lidl',
        draw: 'Dibujar un plano',
        put: 'Poner en el plano: Мляко',
        box: '1 Мляко: columna 1, fila 1, 3 de ancho, 2 de alto',
        wider: 'Más ancho',
        entrance: 'Marcar la entrada',
      },
      map: 'Plano con 10 columnas y 12 filas',
    },
  ])('draws a map in $language', async ({ language, labels, map: mapLabel }) => {
    seed({ Мляко: null }, null);
    const { user } = startApp(language);
    expect(await screen.findByRole('heading', { name: labels.title })).toBeInTheDocument();
    await user.click(button(labels.draw));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: labels.draw }));
    expect(await screen.findByRole('group', { name: mapLabel, hidden: true })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(button(labels.put));
    await findButton(labels.box);
    await user.click(button(labels.wider));
    await user.click(button(labels.entrance));
    await waitFor(() => expect(serverBoxes()).toEqual([box(0, 0, 4, 2)]));
    await waitFor(() => expect(serverMap()).toEqual({ ...map, entrance: { x: 5, y: 11 } }));
  });
});
