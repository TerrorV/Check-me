// The inventory of a household (CM-100): without address and key, with the switch on a list and who made a movement, in the
// whole app with a fake gateway. Without accounts it is as before: src/inventory/*.test.tsx, and the last part here.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey, type Language } from '../i18n/languages';
import { inventorySettingsKey } from '../inventory/settings';
import { button, choose, freshBrowserPerTest, gateway, goTo, item, openPage, signInAs, user } from '../test/accountPages';
import type { HouseholdDocument } from './api';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';
const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
const milkCode = '4006381333931';
const feeds = 'Ticked items go to the inventory';
const signedOut = 'You are no longer signed in. Sign in again first.';

freshBrowserPerTest();

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => import('../inventory/InventorySection'));

const go = (hash: string) => act(() => void (window.location.hash = hash));
const back = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));
const rows = async () => within(await screen.findByRole('list', { name: 'Items' })).getAllByRole('button').map((x) => x.textContent);
const history = async () => within(await screen.findByRole('list', { name: 'History' })).getAllByRole('listitem').map((x) => x.textContent);
const option = async (name: string, chosen: string) => {
  await user.click(await button(`Options for ${name}`));
  await user.click(await screen.findByRole('menuitem', { name: chosen }));
};
const switchTo = choose;
const saveKey = (key = inventorySettingsKey) => localStorage.setItem(key, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'household-key' }));
const savedKeys = () => Object.keys(localStorage).filter((key) => key.startsWith(inventorySettingsKey));
const inventoryCalls = () => gateway.calls.filter(({ path }) => path.startsWith('/parties/')).map(({ path }) => path);

/** Ana in Home with Boris, and alone in Cabin; Home is the chosen one. */
async function openHome(hash = '#/inventory/stock', part: Partial<HouseholdDocument> = {}) {
  const home = gateway.household('Home', ['Ana', 'Boris']);
  const cabin = gateway.household('Cabin', ['Ana']);
  gateway.list(listId, home, ['milk'], part);
  gateway.inStock(home, 'Milk', 3, 'Ana');
  gateway.inStock(cabin, 'Firewood', 40, 'Ana');
  const page = await signInAs('Ana');
  go(hash);
  return { page, home, cabin };
}

describe('with accounts', () => {
  it('needs no address and no key: the settings are gone, and a key stored earlier is deleted', async () => {
    saveKey();
    saveKey(`${inventorySettingsKey}@acc00000-0000-4000-8000-000000000001`);
    saveKey(`${inventorySettingsKey}@someone-else`);
    localStorage.setItem('checkme.knownBarcodes', '[]');
    const { home } = await openHome();
    expect(await rows()).toEqual(['MilkNo location3 pcs']);
    expect(savedKeys()).toEqual([]);
    expect(localStorage.getItem('checkme.knownBarcodes')).toBe('[]');
    go('#/inventory/settings');
    expect(await screen.findByText('Nothing to put away.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Put away' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Inventory settings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/key/i)).not.toBeInTheDocument();
    expect(gateway.keysSent).toEqual([]);
    expect(new Set(inventoryCalls().map((path) => path.split('/api/')[0]))).toEqual(new Set([`/parties/${home}/inventory`]));
  });

  it('deletes the key also when nobody signs in, and asks to sign in; after that the inventory shows', async () => {
    saveKey();
    const sent = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    gateway.inStock(gateway.household('Home', ['Ana']), 'Milk', 3);
    const page = openPage('#/inventory/stock');
    await page.started;
    expect(await screen.findByText('The inventory belongs to a household. Sign in to see it.')).toBeInTheDocument();
    expect(savedKeys()).toEqual([]);
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    const before = sent.mock.calls.length;
    await user.click(await button('Sign in'));
    await user.click(await button('Test sign-in'));
    page.close();
    gateway.signIn('Ana');
    window.history.replaceState(null, '', '/');
    openPage();
    expect(await rows()).toEqual(['MilkNo location3 pcs']);
    expect(sent.mock.calls).toHaveLength(before);
  });

  it('tells someone without a household where to get one', async () => {
    await signInAs('Ana');
    go('#/inventory');
    expect(await screen.findByText(/^You are not in a household\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('says so when the server has no inventory', async () => {
    gateway.hasInventory = false;
    await openHome();
    expect(await screen.findByText(/^The inventory of this household cannot be opened\./)).toBeInTheDocument();
    expect(screen.queryByText(/InventoryService|settings/)).not.toBeInTheDocument();
  });

  it('says so without a connection, and reads the stock once it is back', async () => {
    const { page } = await openHome();
    await rows();
    page.close();
    gateway.checkme.online = false;
    openPage('#/inventory/stock');
    expect(await screen.findByText('The server cannot be reached. Check the connection and try again.')).toBeInTheDocument();
    gateway.checkme.online = true;
    await user.click(await button('Try again'));
    expect(await rows()).toEqual(['MilkNo location3 pcs']);
  });
});

describe('the history of an item', () => {
  it('names who made each movement', async () => {
    const { home } = await openHome();
    gateway.inStock(home, 'Bread', 1, 'Boris');
    gateway.inStock(home, 'Salt', 1, 'acc00000-0000-4000-8000-999999999999');
    gateway.inStock(home, 'Eggs', 6, null);
    await user.click(await button('Refresh'));
    const open = async (name: string) => user.click(await button(new RegExp(`^${name}`)));
    for (const [name, line] of [
      ['Bread', /^Added \+1 pcs.* · then 1 pcs · by Boris$/],
      ['Salt', /^Added \+1 pcs.* · then 1 pcs · by a former member$/],
      ['Milk', /^Added \+3 pcs.* · then 3 pcs · by Ana \(you\)$/],
    ] as const) {
      await open(name);
      await waitFor(async () => expect(await history()).toEqual([expect.stringMatching(line)]));
      await user.click(await button('All items'));
    }
    await open('Eggs');
    await history();
    await act(async () => undefined);
    expect((await history())[0]).not.toMatch(/ by /);
    await user.click(await button('All items'));

    await open('Milk');
    await user.type(await screen.findByLabelText('Quantity'), '1');
    await user.click(await button('Record'));
    await waitFor(async () => expect(await history()).toHaveLength(2));
    expect((await history())[0]).toMatch(/^Used −1 pcs.* · then 2 pcs · by Ana \(you\)$/);
  });
});

describe('what was sold', () => {
  it('can be recorded by every member, and the list says who recorded and who undid it', async () => {
    const { page, home } = await openHome();
    await user.click(await button('Sold'));
    await user.click(await button('Milk: more'));
    await user.click(await button('Record the sale'));
    await waitFor(() => expect(screen.getByText('Sold: Milk 1 pcs.')).toBeInTheDocument());
    page.close();

    // Boris owns nothing here, and has both actions all the same.
    expect(gateway.members(home).Boris).toBe('member');
    gateway.signIn('Boris');
    await openPage('').started;
    await button('Open list'); // somebody else starts at the lists
    go('#/inventory/stock');
    expect(await rows()).toEqual(['MilkNo location2 pcs']);
    expect(await button('Made a batch')).toBeInTheDocument();
    await user.click(await button('Sold'));
    await user.click(await button('Milk: more'));
    await user.click(await button('Record the sale'));
    await waitFor(() => expect(screen.getByText('Sold: Milk 1 pcs.')).toBeInTheDocument());
    await user.click(screen.getByRole('link', { name: 'Last sales and batches' }));
    const log = async () => within(await screen.findByRole('list', { name: 'Sales and batches' })).getAllByRole('listitem').map((x) => x.textContent);
    await waitFor(async () => expect(await log()).toEqual([expect.stringMatching(/ · by Boris \(you\)Undo$/), expect.stringMatching(/ · by AnaUndo$/)]));
    await user.click(screen.getAllByRole('button', { name: 'Undo – Sold: Milk 1 pcs.' })[1]);
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Undo' }));
    await waitFor(async () => expect((await log())[1]).toMatch(/ · by AnaUndone .* · by Boris \(you\)$/));
  });
});

describe('switching households', () => {
  it('switches the stock, with nothing left over from the other', async () => {
    const { cabin } = await openHome();
    expect(await rows()).toEqual(['MilkNo location3 pcs']);
    expect(screen.getByText('Home')).toBeInTheDocument();
    await user.click(await button(/^Milk/));
    await screen.findByRole('list', { name: 'History' });
    await goTo('Lists');
    await switchTo('Cabin');
    await screen.findByRole('heading', { name: 'Cabin' });
    const before = inventoryCalls().length;
    go('#/inventory/stock');
    expect(await rows()).toEqual(['FirewoodNo location40 pcs']);
    expect(screen.getByText('Cabin')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Milk|Home/);
    expect(inventoryCalls().slice(before).every((path) => path.startsWith(`/parties/${cabin}/`))).toBe(true);
  });

  it('drops an answer of the first that comes after the switch', async () => {
    let arrive = (): void => {};
    const { home, page, cabin } = await openHome('#/lists');
    await screen.findByRole('link', { name: /^Groceries/ });
    gateway.slowStock.set(home, new Promise((resolve) => (arrive = resolve)));
    go('#/inventory/stock');
    await screen.findByRole('progressbar', { name: 'Loading stock' });
    act(() => page.account.chooseHousehold(cabin));
    expect(await rows()).toEqual(['FirewoodNo location40 pcs']);
    arrive();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(await rows()).toEqual(['FirewoodNo location40 pcs']);
  });

  it('happens by itself for someone who was removed: the open item of the old one goes', async () => {
    const home = gateway.household('Home', ['Boris', 'Ana']);
    gateway.inStock(gateway.household('Cabin', ['Ana']), 'Firewood', 40);
    gateway.inStock(home, 'Milk', 3, 'Boris');
    await signInAs('Ana');
    go('#/inventory/stock');
    await user.click(await button(/^Milk/));
    await screen.findByText(/by Boris/);
    gateway.setMember(home, 'Ana', null);
    await user.type(await screen.findByLabelText('Quantity'), '1');
    await user.click(await button('Record'));
    expect(await rows()).toEqual(['FirewoodNo location40 pcs']);
    expect(document.body).not.toHaveTextContent(/Milk|Boris/);
  });

  it('does not change whose inventory a scanned barcode is looked up in: it is that of the list', async () => {
    const { cabin } = await openHome('#/lists');
    gateway.list(otherListId, cabin, ['Firewood'], { name: 'Cabin things' });
    gateway.barcodes.set(milkCode, 'Firewood');
    back();
    await screen.findByRole('link', { name: /^Groceries/ });
    await switchTo('Cabin');
    await screen.findByRole('link', { name: /^Cabin things/ });
    await switchTo('Home');
    go(`#/l/${otherListId}`);
    await item('Firewood');
    await user.click(await button('Scan'));
    await user.type(await screen.findByRole('textbox', { name: 'Barcode number' }), `${milkCode}{Enter}`);
    expect(await screen.findByText('Ticked off Firewood')).toBeInTheDocument();
    expect(inventoryCalls().filter((path) => path.includes('by-barcode'))).toEqual([`/parties/${cabin}/inventory/api/Items/by-barcode/${milkCode}`]);
  });
});

it('writes nothing once the session has ended, and says why', async () => {
  const { home } = await openHome();
  await user.click(await button(/^Milk/));
  await screen.findByRole('list', { name: 'History' });
  gateway.cookie = null;
  await user.type(await screen.findByLabelText('Quantity'), '1');
  await user.click(await button('Record'));
  expect(await screen.findByText(signedOut)).toBeInTheDocument();
  expect(gateway.calls.filter(({ method, path }) => method === 'POST' && path.startsWith(`/parties/${home}`))).toEqual([]);
});

it('writes nothing in the name of someone else who signed in meanwhile', async () => {
  const { home } = await openHome();
  await user.click(await button(/^Milk/));
  await screen.findByRole('list', { name: 'History' });
  gateway.signIn('Boris'); // in another tab, and in the same household
  await user.type(await screen.findByLabelText('Quantity'), '1');
  await user.click(await button('Record'));
  await waitFor(() => expect(screen.queryByRole('list', { name: 'History' })).not.toBeInTheDocument());
  expect(gateway.calls.filter(({ method, path }) => method === 'POST' && path.startsWith(`/parties/${home}`))).toEqual([]);
});

describe('the switch on a list', () => {
  it('sends what is ticked to the inventory, and stops it again; the rest of the list stays', async () => {
    await openHome('#/inventory', { access: 'link' });
    expect(await screen.findByText(/^No list of this household is connected to the inventory yet/)).toBeInTheDocument();
    await user.click(await screen.findByRole('link', { name: 'Lists and stores' }));
    gateway.changeDocument(listId, { name: 'Food' }); // another member, meanwhile
    await option('Groceries', 'Inventory');
    const dialog = await screen.findByRole('dialog', { name: '“Groceries” and the inventory' });
    const toggle = within(dialog).getByRole('switch', { name: feeds });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/^What is ticked off on this list then waits under “Put away” in the inventory of Home\./);
    expect(within(dialog).getByText(/^Anyone with the link can open this list\./)).toBeInTheDocument();
    await user.click(toggle);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('link', { name: new RegExp(`^Food.* · ${feeds}$`) })).toBeInTheDocument();
    expect(gateway.document(listId)).toMatchObject({ kind: 'list', name: 'Food', access: 'link', feedsInventory: true, ended: false });

    await user.click(await screen.findByRole('link', { name: /^Food/ }));
    expect(await screen.findByText(new RegExp(` · ${feeds}$`))).toBeInTheDocument();
    go('#/inventory');
    await screen.findByText('Nothing to put away.');
    expect(screen.queryByText(/^No list of this household/)).not.toBeInTheDocument();

    go('#/lists');
    await option('Food', 'Inventory');
    const again = await screen.findByRole('switch', { name: feeds });
    expect(again).toBeChecked();
    await user.click(again);
    await user.click(await button('Save'));
    await waitFor(() => expect(gateway.document(listId)?.feedsInventory).toBe(false));
    expect(gateway.document(listId)?.access).toBe('link');
  });

  it('says why it was not changed, and is not there for a store', async () => {
    const { home } = await openHome('#/lists');
    gateway.store(storeId, home, 'Corner shop');
    await option('Groceries', 'Inventory');
    await user.click(await screen.findByRole('switch', { name: feeds }));
    expect(screen.queryByText(/^Anyone with the link can open this list\./)).not.toBeInTheDocument();
    gateway.checkme.online = false;
    await user.click(await button('Save'));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('The server cannot be reached. Check the connection and try again.')).toBeInTheDocument();
    expect(gateway.document(listId)?.feedsInventory).toBe(false);
    gateway.checkme.online = true;
    await user.click(await button('Cancel'));
    back();
    await user.click(await button('Options for Corner shop'));
    await screen.findByRole('menuitem', { name: 'Rename' });
    expect(screen.queryByRole('menuitem', { name: 'Inventory' })).not.toBeInTheDocument();
  });
});

describe.each(['missing', 'page'] as const)('without accounts (%s)', (accounts) => {
  it('is reached with the address and key of this device, which stay', async () => {
    gateway.accounts = accounts;
    saveKey();
    const asked: Request[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (request) => {
      asked.push(request as Request);
      return Response.json([]);
    });
    await openPage('#/inventory/stock').started;
    expect(await screen.findByText('No items yet. Put away a purchase to add one.')).toBeInTheDocument();
    expect(asked.map((x) => [x.url, x.headers.get('X-Api-Key')])).toContainEqual(['http://inventory.test:5190/api/Items', 'household-key']);
    await user.click(await button('Inventory settings'));
    expect(await screen.findByLabelText('InventoryService address')).toHaveValue('http://inventory.test:5190');
    expect(await button('Photo recognition settings')).toBeInTheDocument();
    expect(savedKeys()).toEqual([inventorySettingsKey]);
    expect(inventoryCalls()).toEqual([]);
  });
});

describe.each<[Language, Readonly<Record<'none' | 'options' | 'inventory' | 'feeds' | 'save' | 'by' | 'signIn' | 'gone', string>>]>([
  [
    'bg',
    {
      none: 'Още никой списък на домакинството не е свързан с наличностите, затова отметнатото не идва тук. В „Списъци и магазини“ отвори възможностите за някой списък, избери „Наличности“ и го включи.',
      options: 'Възможности за „Groceries“',
      inventory: 'Наличности',
      feeds: 'Отметнатото отива в наличностите',
      save: 'Запази',
      by: 'от Ana (ти)',
      signIn: 'Наличностите са на домакинството. Влез в профила си, за да ги видиш.',
      gone: 'Наличностите на домакинството не могат да се отворят. Или вече не си член, или на този сървър няма наличности.',
    },
  ],
  [
    'es',
    {
      none: 'Ninguna lista del hogar está conectada todavía con el inventario, así que lo que se tacha no llega aquí. En «Listas y tiendas», abre las opciones de una lista, elige «Inventario» y actívalo.',
      options: 'Opciones de «Groceries»',
      inventory: 'Inventario',
      feeds: 'Lo tachado va al inventario',
      save: 'Guardar',
      by: 'por Ana (tú)',
      signIn: 'El inventario es de un hogar. Inicia sesión para verlo.',
      gone: 'No se puede abrir el inventario de este hogar. O ya no eres miembro, o este servidor no tiene inventario.',
    },
  ],
])('in %s', (language, words) => {
  it('words the switch, who made a movement, and why there is no inventory', async () => {
    localStorage.setItem(languageKey, language);
    const { page } = await openHome('#/inventory');
    expect(await screen.findByText(words.none)).toBeInTheDocument();
    go('#/inventory/stock');
    await user.click(await button(/^Milk/));
    expect(await screen.findByText((text) => text.endsWith(` · ${words.by}`))).toBeInTheDocument();
    go('#/lists');
    await user.click(await button(words.options));
    await user.click(await screen.findByRole('menuitem', { name: words.inventory }));
    await user.click(await screen.findByRole('switch', { name: words.feeds }));
    await user.click(await button(words.save));
    expect(await screen.findByText((text) => text.endsWith(` · ${words.feeds}`))).toBeInTheDocument();
    gateway.hasInventory = false;
    go('#/inventory');
    expect(await screen.findByText(words.gone)).toBeInTheDocument();
    page.close();

    gateway.cookie = null;
    localStorage.removeItem('checkme.account');
    openPage('#/inventory');
    expect(await screen.findByText(words.signIn)).toBeInTheDocument();
  });
});
