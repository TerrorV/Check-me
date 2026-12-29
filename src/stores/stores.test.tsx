// The stores screens (CM-082), with the real SyncedStores against the fake server.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeCheckmeServer, sectionId } from '../test/fakeServer';
import { holdDatabase } from '../test/holdDatabase';
import { readQrCode } from '../test/readQrCode';
import { device } from '../test/storesSetup';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';

let server: FakeCheckmeServer;
let phone: ReturnType<typeof device>;

/** Starts the app on this device; a second time, after `unmount` and `close`, is a reload. */
function startApp(hash: string, language: Language = 'en') {
  localStorage.setItem(languageKey, language);
  window.history.replaceState(null, '', `/${hash}`);
  const stores = phone.start();
  const { unmount } = render(<App store={new MemoryListStore({ lists: [{ id: listId, items: [] }] })} stores={stores} />);
  return { stores, unmount, user: userEvent.setup() };
}

const button = (name: string) => screen.getByRole('button', { name });
const sectionNames = (label = 'Sections') =>
  within(screen.getByRole('list', { name: label }))
    .getAllByRole('listitem')
    .map((x) => x.textContent);
const findSection = (name: string) => screen.findByRole('button', { name: `Edit ${name}` });
const onServer = (id = storeId) => server.storeContent(id)?.sections.map((x) => x.name);
const shownStoreId = () => window.location.hash.replace('#/s/', '');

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
  vi.unstubAllGlobals();
  await phone.closeAll();
  window.history.replaceState(null, '', '/');
});

describe('the stores of this device', () => {
  it('makes a store from the list screen, fills it with the starter set, and leads back', async () => {
    const { user } = startApp(`#/l/${listId}`);
    await user.click(await screen.findByRole('link', { name: 'Stores' }));
    expect(await screen.findByText(/^No stores yet/)).toBeInTheDocument();

    await user.click(button('New store'));
    await user.click(button('Create store'));
    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), ' Corner shop {Enter}');
    expect(await screen.findByRole('heading', { name: 'Corner shop' })).toBeInTheDocument();
    expect(screen.getByText('This store has no sections yet.')).toBeInTheDocument();

    await user.click(button('Add these sections'));
    await findSection('Personal care');
    const starter = [
      ...['Fruit and vegetables', 'Bread and pastries', 'Cold cuts', 'Meat and fish', 'Dairy and eggs', 'Pasta, rice and tins'],
      ...['Coffee, tea and breakfast', 'Sweets and snacks', 'Drinks', 'Frozen food', 'Cleaning products', 'Personal care'],
    ];
    expect(sectionNames()).toEqual(starter);
    expect(screen.queryByRole('button', { name: 'Add these sections' })).not.toBeInTheDocument();
    await waitFor(() => expect(onServer(shownStoreId())).toEqual(starter));

    await user.click(button('Back to the stores'));
    const known = await screen.findByRole('list', { name: 'Stores on this device' });
    expect(within(known).getByRole('link')).toHaveTextContent('Corner shop12 sections');
    await user.click(screen.getByRole('link', { name: 'Lists' }));
    expect(await screen.findByLabelText('Add or search')).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/l/${listId}`);
  });

  it('opens a store by its link, which is then known here', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const { user } = startApp('#/stores');
    await user.click(await screen.findByRole('button', { name: 'Open by link' }));
    const field = screen.getByLabelText('Store link or ID');
    await user.type(field, `https://checkme.example/#/l/${listId}{Enter}`);
    expect(screen.getByText('That is not a store link or ID.')).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, `https://checkme.example/#/s/${storeId}{Enter}`);
    expect(await screen.findByRole('heading', { name: 'Lidl' })).toBeInTheDocument();
    expect(sectionNames()).toEqual(['Bakery']);
    expect(window.location.hash).toBe(`#/s/${storeId}`);
    await user.click(button('Back to the stores'));
    expect(await screen.findByRole('link', { name: /Lidl/ })).toBeInTheDocument();
  });

  it('says that a link leads nowhere, and opens the store once it is there', async () => {
    const { user } = startApp(`#/s/${storeId}`);
    expect(await screen.findByText(/^There is no store at this link/)).toBeInTheDocument();
    server.seedStore(storeId, 'Lidl');
    await user.click(button('Try again'));
    expect(await screen.findByRole('heading', { name: 'Lidl' })).toBeInTheDocument();
  });

  it('opens a link by itself when the connection comes back', async () => {
    server.seedStore(storeId, 'Lidl');
    phone.goOffline();
    startApp(`#/s/${storeId}`);
    expect(await screen.findByText(/^The store cannot be loaded right now/)).toBeInTheDocument();
    await act(() => phone.goOnline());
    expect(screen.getByRole('heading', { name: 'Lidl' })).toBeInTheDocument();
  });

  it('shares, renames and forgets a store', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const { user } = startApp(`#/s/${storeId}`);
    await user.click(await screen.findByRole('button', { name: 'Share store' }));
    const link = `${window.location.origin}/#/s/${storeId}`;
    expect(screen.getByTestId('store-link')).toHaveTextContent(link);
    expect(await readQrCode(screen.getByRole('img', { name: 'QR code with the link to this store' }))).toEqual([link]);
    await user.click(button('Copy link'));
    expect(await screen.findByText('Link copied.')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(link);
    await user.click(button('Close'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(button('More'));
    await user.click(screen.getByRole('menuitem', { name: 'Rename store' }));
    await user.clear(await screen.findByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Lidl Mladost{Enter}');
    expect(await screen.findByRole('heading', { name: 'Lidl Mladost' })).toBeInTheDocument();
    await waitFor(() => expect(server.storeContent(storeId)?.name).toBe('Lidl Mladost'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    phone.goOffline();
    await user.type(screen.getByLabelText('New section'), 'Dairy{Enter}');
    await findSection('Dairy');
    await user.click(button('More'));
    await user.click(screen.getByRole('menuitem', { name: 'Forget store' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Forget “Lidl Mladost” on this device?' });
    expect(within(dialog).getByText(/you need that link/)).toBeInTheDocument();
    expect(within(dialog).getByText('1 change has not been sent yet and will be lost.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Forget store' }));
    expect(await screen.findByText(/^No stores yet/)).toBeInTheDocument();
    expect(window.location.hash).toBe('#/stores');
    expect(onServer()).toEqual(['Bakery']);
  });

  it('says that the link of a store made offline does not work yet, and that forgetting it is final', async () => {
    phone.goOffline();
    const { user } = startApp('#/stores');
    await user.click(await screen.findByRole('button', { name: 'New store' }));
    await user.type(screen.getByLabelText('Name'), 'Lidl{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Share store' }));
    expect(screen.getByText('The link works for others once this device has been online.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(button('More'));
    await user.click(screen.getByRole('menuitem', { name: 'Forget store' }));
    expect(await screen.findByText('This store is on this device only and will be gone for good.')).toBeInTheDocument();
  });
});

it.each([
  ['bg', 'Сподели магазина', 'QR код с връзката към този магазин', 'Сканирай кода с друг телефон, за да отвориш магазина на него.'],
  ['es', 'Compartir tienda', 'Código QR con el enlace de esta tienda', 'Escanea el código con otro móvil para abrir la tienda en él.'],
] as const)("describes a store's QR code in %s", async (language, share, name, hint) => {
  server.seedStore(storeId, 'Lidl');
  const { user } = startApp(`#/s/${storeId}`, language);
  await user.click(await screen.findByRole('button', { name: share }));
  expect(screen.getByRole('img', { name })).toBeInTheDocument();
  expect(screen.getByText(hint)).toBeInTheDocument();
});

describe('the sections of a store', () => {
  it('adds and renames sections, and refuses a name that is there already', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy']);
    const { user } = startApp(`#/s/${storeId}`);
    await findSection('Dairy');
    const field = screen.getByLabelText('New section');
    await user.type(field, 'BAKERY{Enter}');
    expect(await screen.findByText('The store already has the section “BAKERY”.')).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'Drinks{Enter}');
    await findSection('Drinks');
    expect(field).toHaveValue('');

    await user.click(button('Edit Dairy'));
    const name = screen.getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'drinks{Enter}');
    expect(await screen.findByText('The store already has the section “drinks”.')).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Milk{Enter}');
    await findSection('Milk');
    await waitFor(() => expect(onServer()).toEqual(['Bakery', 'Milk', 'Drinks']));
  });

  it('says how many items lose their place before a section is removed', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks'], [
      { name: 'milk', sectionId: sectionId(2) },
      { name: 'eggs', sectionId: sectionId(2) },
      { name: 'tea', sectionId: sectionId(3) },
    ]);
    const { user } = startApp(`#/s/${storeId}`);
    const askToRemove = async (section: string) => {
      await user.click(await findSection(section));
      await user.click(button('Remove section'));
      return screen.findByRole('alertdialog', { name: `Remove “${section}”?` });
    };

    let dialog = await askToRemove('Dairy');
    expect(within(dialog).getByText('2 items lose their place in this store.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(sectionNames()).toEqual(['Bakery', 'Dairy', 'Drinks']);

    dialog = await askToRemove('Dairy');
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(sectionNames()).toEqual(['Bakery', 'Drinks']));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(server.storeContent(storeId)?.placements).toEqual([{ name: 'tea', sectionId: sectionId(3) }]));

    dialog = await askToRemove('Drinks');
    expect(within(dialog).getByText('1 item loses its place in this store.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    dialog = await askToRemove('Bakery');
    expect(within(dialog).getByText('No item has its place in this section.')).toBeInTheDocument();
  });

  it('reorders with the arrows from the keyboard, keeping the focus and reading the place out', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks']);
    const { user } = startApp(`#/s/${storeId}`);
    await findSection('Drinks');
    const down = button('Move Bakery down');
    down.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sectionNames()).toEqual(['Dairy', 'Bakery', 'Drinks']));
    expect(screen.getByRole('status')).toHaveTextContent('Bakery: place 2 of 3.');
    expect(down).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sectionNames()).toEqual(['Dairy', 'Drinks', 'Bakery']));
    expect(down).toHaveFocus();
    expect(down).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    await user.click(button('Move Drinks up'));
    await waitFor(() => expect(sectionNames()).toEqual(['Drinks', 'Dairy', 'Bakery']));
    await waitFor(() => expect(onServer()).toEqual(['Drinks', 'Dairy', 'Bakery']));
  });

  it('loses no step when they come faster than the device stores them', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks', 'Frozen']);
    const { stores } = startApp(`#/s/${storeId}`);
    await findSection('Frozen');
    await act(() => stores.idle());
    const letGo = await holdDatabase(phone.dbName);
    fireEvent.click(button('Move Bakery down'));
    fireEvent.click(button('Move Bakery down'));
    fireEvent.click(button('Move Dairy up')); // the first by then
    await act(letGo);
    await waitFor(() => expect(sectionNames()).toEqual(['Dairy', 'Drinks', 'Bakery', 'Frozen']));
    await waitFor(() => expect(onServer()).toEqual(['Dairy', 'Drinks', 'Bakery', 'Frozen']));
  });

  describe('dragging', () => {
    /** Rows of 50 px from the top of the page; jsdom has no layout and no pointer capture. */
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const index = this.parentElement === null ? 0 : [...this.parentElement.children].indexOf(this);
        return new DOMRect(0, index * 50, 300, 50);
      });
      HTMLElement.prototype.setPointerCapture = () => {};
      vi.stubGlobal('scrollBy', () => {});
    });

    const drag = (section: string, from: number, to: number, end: 'pointerUp' | 'pointerCancel' = 'pointerUp') => {
      const handle = screen.getByTestId(`drag-${section}`);
      fireEvent.pointerDown(handle, { button: 0, isPrimary: true, clientY: from });
      fireEvent.pointerMove(handle, { clientY: to });
      fireEvent[end](handle, { clientY: to });
    };

    it('moves a section down, up and to the end', async () => {
      server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks', 'Frozen']);
      startApp(`#/s/${storeId}`);
      await findSection('Frozen');
      drag('Bakery', 25, 100); // its middle passes that of Dairy only
      await waitFor(() => expect(sectionNames()).toEqual(['Dairy', 'Bakery', 'Drinks', 'Frozen']));
      drag('Frozen', 175, 10);
      await waitFor(() => expect(sectionNames()).toEqual(['Frozen', 'Dairy', 'Bakery', 'Drinks']));
      drag('Dairy', 75, 400);
      await waitFor(() => expect(sectionNames()).toEqual(['Frozen', 'Bakery', 'Drinks', 'Dairy']));
      await waitFor(() => expect(onServer()).toEqual(['Frozen', 'Bakery', 'Drinks', 'Dairy']));
    });

    it('leaves the order alone when dropped near its place or cancelled', async () => {
      server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy']);
      const { stores } = startApp(`#/s/${storeId}`);
      await findSection('Dairy');
      drag('Bakery', 25, 45);
      drag('Bakery', 25, 200, 'pointerCancel');
      await act(() => stores.idle());
      expect(sectionNames()).toEqual(['Bakery', 'Dairy']);
      expect(server.requests.filter((x) => x.method === 'POST')).toEqual([]);
    });
  });
});

describe('several devices and no network', () => {
  it('keeps an offline edit over a reload and sends it later', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    const first = startApp(`#/s/${storeId}`);
    await findSection('Bakery');
    phone.goOffline();
    await first.user.type(screen.getByLabelText('New section'), 'Dairy{Enter}');
    await findSection('Dairy');
    first.unmount();
    await first.stores.close();

    startApp(`#/s/${storeId}`);
    await findSection('Dairy');
    expect(sectionNames()).toEqual(['Bakery', 'Dairy']);
    expect(onServer()).toEqual(['Bakery']);
    await act(() => phone.goOnline());
    expect(onServer()).toEqual(['Bakery', 'Dairy']);
  });

  it('shows what another device changed when the page gets the focus back', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy']);
    const { user } = startApp(`#/s/${storeId}`);
    await user.click(await findSection('Dairy'));
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(2) });
    server.changeStore(storeId, { type: 'addSection', sectionId: sectionId(3), name: 'Drinks' });
    act(() => void window.dispatchEvent(new Event('focus')));
    await screen.findByText('Drinks');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); // there is no Dairy to edit any more
    expect(sectionNames()).toEqual(['Bakery', 'Drinks']);

    server.changeStore(storeId, { type: 'renameStore', name: 'Aldi' });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByRole('heading', { name: 'Aldi' })).toBeInTheDocument();
    expect(server.requests.at(-1)?.ifNoneMatch).toBe('"4"');
  });

  it('says which changes the server refused, until that is closed', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery', 'Dairy', 'Drinks']);
    const { user, stores } = startApp(`#/s/${storeId}`);
    await findSection('Drinks');
    phone.goOffline();
    await act(async () => {
      await stores.change(storeId, { type: 'renameSection', sectionId: sectionId(1), name: 'Bread' });
      await stores.change(storeId, { type: 'renameSection', sectionId: sectionId(2), name: 'Milk' });
      await stores.change(storeId, { type: 'moveSection', sectionId: sectionId(3), beforeSectionId: sectionId(2) });
    });
    server.changeStore(storeId, { type: 'removeSection', sectionId: sectionId(2) });
    server.changeStore(storeId, { type: 'addSection', sectionId: sectionId(4), name: 'bread' });
    await act(() => phone.goOnline());

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Not everything could be saved');
    expect(within(alert).getByText('“Bread” was not saved: the store has another section with that name.')).toBeInTheDocument();
    expect(within(alert).getByText('“Milk” was not saved: that section was removed on another device.')).toBeInTheDocument();
    expect(within(alert).getByText('A section was not moved: the sections were changed on another device.')).toBeInTheDocument();
    expect(sectionNames()).toEqual(['Bakery', 'Drinks', 'bread']);
    await user.click(within(alert).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('says that the server no longer has a store, and keeps showing it', async () => {
    server.seedStore(storeId, 'Lidl', ['Bakery']);
    startApp(`#/s/${storeId}`);
    await findSection('Bakery');
    server.deleteStore(storeId);
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(await screen.findByText(/^This store is no longer on the server/)).toBeInTheDocument();
    expect(sectionNames()).toEqual(['Bakery']);
  });
});

describe('in the other languages', () => {
  it.each<{ language: Language; labels: Record<'stores' | 'none' | 'new' | 'name' | 'create' | 'starter' | 'sections' | 'edit' | 'remove' | 'loses', string>; first: string[] }>([
    {
      language: 'bg',
      labels: {
        stores: 'Магазини',
        none: 'Още няма магазини. Създай нов или отвори връзката към магазин, който някой ти е споделил.',
        new: 'Нов магазин',
        name: 'Име',
        create: 'Създай магазин',
        starter: 'Добави тези секции',
        sections: 'Секции',
        edit: 'Редактирай Плодове и зеленчуци',
        remove: 'Премахни секцията',
        loses: 'Няма продукти с място в тази секция.',
      },
      first: ['Плодове и зеленчуци', 'Хляб и печива', 'Колбаси'],
    },
    {
      language: 'es',
      labels: {
        stores: 'Tiendas',
        none: 'Todavía no hay tiendas. Crea una o abre el enlace de una tienda que alguien comparta contigo.',
        new: 'Tienda nueva',
        name: 'Nombre',
        create: 'Crear tienda',
        starter: 'Añadir estas secciones',
        sections: 'Secciones',
        edit: 'Editar Fruta y verdura',
        remove: 'Quitar sección',
        loses: 'Ningún producto tiene su sitio en esta sección.',
      },
      first: ['Fruta y verdura', 'Pan y bollería', 'Charcutería'],
    },
  ])('makes a store with the starter set in $language', async ({ language, labels, first }) => {
    const { user, stores } = startApp(`#/l/${listId}`, language);
    await user.click(await screen.findByRole('link', { name: labels.stores }));
    expect(await screen.findByText(labels.none)).toBeInTheDocument();
    await user.click(button(labels.new));
    await user.type(screen.getByLabelText(labels.name), 'Lidl');
    await user.click(button(labels.create));
    await user.click(await screen.findByRole('button', { name: labels.starter }));
    await user.click(await screen.findByRole('button', { name: labels.edit }));
    await waitFor(() => expect(stores.getStores()?.[0].sections).toHaveLength(12));
    await waitFor(() => expect(onServer(shownStoreId())?.slice(0, 3)).toEqual(first));
    await user.click(button(labels.remove));
    expect(await screen.findByText(labels.loses)).toBeInTheDocument();
  });
});
