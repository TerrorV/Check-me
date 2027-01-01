// "Add item" on the page "Stock" (CM-146): a new item with everything it has, a name that is in stock already, and what
// happens when somebody else was faster or an answer is lost. Who may do what: src/account/addToInventory.test.tsx and
// src/business/stock/putAway.test.tsx.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, type Language } from '../i18n/languages';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import { inventorySettingsKey } from './settings';

const shelf = { id: 7, name: 'Shelf' };
const milkCode = '4006381333931';
const milk = stockItem(1, 'Milk', { baseUnit: 'l', amount: 2, locations: [shelf] });
const user = userEvent.setup();

beforeAll(() => import('./InventorySection'));
beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

function open(api: FakeInventoryApi, language: Language = 'en'): void {
  localStorage.setItem(languageKey, language);
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  window.history.replaceState(null, '', '/#/inventory/stock');
  render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
}
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const dialog = () => screen.findByRole('dialog', { name: 'Add item' });
const press = async (name: string) => user.click(within(await dialog()).getByRole('button', { name }));
const type = async (name: string, text: string) => user.type(within(await dialog()).getByLabelText(name), text);
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const rows = async () => within(await screen.findByRole('list', { name: 'Items' })).getAllByRole('button').map((x) => x.textContent);
const scan = async (code: string) => {
  await user.click(await button('Scan a barcode'));
  await user.type(await screen.findByRole('textbox', { name: 'Barcode number' }), `${code}{Enter}`);
};

describe('adding an item', () => {
  it('is the main thing where nothing is in stock, and puts it there with its amount, unit, date and places', async () => {
    const api = new FakeInventoryApi({ hasDates: true, locations: [shelf] });
    open(api);
    const add = await button('Add item');
    expect(add).toHaveClass('MuiButton-contained');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    await user.click(add);
    await type('Name', ' Rice ');
    await type('Quantity', '1,5');
    await press('kg');
    await user.click(await within(await dialog()).findByRole('button', { name: 'A week' }));
    await type('Place (optional)', 'Cellar'); // a new one, without Enter
    await press('Save');
    await closed();

    expect(await screen.findByText(/^In stock now: Rice, 1\.5.kg\.$/)).toBeInTheDocument();
    expect(await rows()).toEqual([expect.stringMatching(/^RiceCellar1\.5.kg$/)]);
    expect(api.items).toEqual([expect.objectContaining({ name: 'Rice', baseUnit: 'kg', amount: 1.5, locations: [{ id: 8, name: 'Cellar' }] })]);
    expect(api.items[0].portions).toEqual([{ expiresAt: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) as string, amount: 1.5 }]);
    expect(api.movements).toEqual([expect.objectContaining({ itemId: api.items[0].id, delta: 1.5 })]);
    await user.click(await button(/^Rice/));
    expect(within(await screen.findByRole('list', { name: 'History' })).getByRole('listitem')).toHaveTextContent(/^Added \+1\.5.kg/);
    await user.click(await button('All items'));
    expect(await button('Add item')).toHaveClass('MuiButton-outlined');
    await user.type(screen.getByRole('searchbox', { name: 'Search items' }), 'ric');
    expect(await rows()).toHaveLength(1);
    await user.click(await button('Add item'));
    await type('Name', 'Salt');
    await type('Quantity', '1');
    await press('Save');
    await closed();
    expect(await rows()).toHaveLength(2); // also what the search would hide
  });

  it('asks for a name and an amount, and asks before it forgets them', async () => {
    const api = new FakeInventoryApi();
    open(api);
    await user.click(await button('Add item'));
    await press('Save');
    expect(within(await dialog()).getByLabelText('Name')).toHaveAccessibleDescription('Enter a name.');
    expect(within(await dialog()).getByLabelText('Quantity')).toBeInvalid();
    await type('Name', 'Rice');
    await user.keyboard('{Escape}');
    expect(within(await screen.findByRole('alertdialog')).getByText('What you entered here is not saved.')).toBeInTheDocument();
    expect(api.items).toEqual([]);
  });

  it('is offered no date by a service that keeps none', async () => {
    open(new FakeInventoryApi());
    await user.click(await button('Add item'));
    await waitFor(async () => expect(within(await dialog()).getByLabelText('Name')).toBeInTheDocument());
    expect(within(await dialog()).queryByText('Best before')).not.toBeInTheDocument();
  });
});

describe('a name that is in stock already', () => {
  it('is added to, in a unit of that item, and no second item is made', async () => {
    const api = new FakeInventoryApi({ items: [milk], locations: [shelf] });
    open(api);
    await user.click(await button('Add item'));
    await type('Name', 'mILK');
    expect(within(await dialog()).getByText(/^Milk is in stock already: 2.l\. What you enter here is added to it\.$/)).toBeInTheDocument();
    expect(within(await dialog()).queryByRole('button', { name: 'pcs' })).not.toBeInTheDocument();
    expect(within(await dialog()).getByText('Kept in Shelf')).toBeInTheDocument();
    await press('ml');
    await type('Quantity', '500');
    await press('Add to this item');
    await closed();
    expect(await screen.findByText(/^In stock now: Milk, 2\.5.l\.$/)).toBeInTheDocument();
    expect(await rows()).toEqual([expect.stringMatching(/^MilkShelf2\.5.l$/)]);
    expect(api.recorded.map(({ request }) => request)).toEqual([{ quantity: 500, unit: 'ml', reason: 'intake' }]);
    expect(api.calls).not.toContain('createItem');
  });

  it('is said also when somebody else added it while the page was open', async () => {
    const api = new FakeInventoryApi();
    open(api);
    await user.click(await button('Add item'));
    await type('Name', 'Milk');
    await type('Quantity', '1');
    await press('l');
    api.items = [milk];
    await press('Save');
    expect(await within(await dialog()).findByText(/^Milk is in stock already/)).toBeInTheDocument();
    expect(api.items).toEqual([milk]);
    await press('Add to this item');
    await closed();
    expect(api.items.map(({ name, amount }) => [name, amount])).toEqual([['Milk', 3]]);
  });

  it('is a new one again when that item was deleted meanwhile', async () => {
    const api = new FakeInventoryApi({ items: [milk] });
    open(api);
    await user.click(await button('Add item'));
    await type('Name', 'Milk');
    await type('Quantity', '1');
    api.items = [];
    await press('Add to this item');
    expect(await within(await dialog()).findByRole('button', { name: 'Save' })).toBeInTheDocument();
    await press('Save');
    await closed();
    expect(api.items.map(({ name, amount }) => [name, amount])).toEqual([['Milk', 1]]);
  });
});

describe('when the answer is lost', () => {
  it('a second try makes no second item', async () => {
    const api = new FakeInventoryApi();
    open(api);
    await user.click(await button('Add item'));
    await type('Name', 'Rice');
    await type('Quantity', '2');
    api.loseNext.add('createItem');
    await press('Save');
    await within(await dialog()).findByRole('alert');
    expect(api.items).toHaveLength(1);
    await press('Save');
    await closed();
    expect(api.items.map(({ name, amount }) => [name, amount])).toEqual([['Rice', 2]]);
  });

  it('a second try adds nothing twice to an item', async () => {
    const api = new FakeInventoryApi({ items: [milk] });
    open(api);
    await user.click(await button('Add item'));
    await type('Name', 'Milk');
    await type('Quantity', '1');
    api.loseNext.add('recordMovement');
    await press('Add to this item');
    await within(await dialog()).findByRole('alert');
    await press('Add to this item');
    await closed();
    expect(api.items[0].amount).toBe(3);
    expect(new Set(api.recorded.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(1);
  });

  it('a place that was not saved is tried again alone, and the item is there also without it', async () => {
    const api = new FakeInventoryApi({ locations: [shelf] });
    open(api);
    await user.click(await button('Add item'));
    await type('Name', 'Rice');
    await type('Quantity', '2');
    await type('Place (optional)', 'Shelf');
    api.failNext.set('setPlaces', { ok: false, status: 500 });
    await press('Save');
    expect(await within(await dialog()).findByText(/^Rice is in stock, but its place or its barcode is not saved\./)).toBeInTheDocument();
    expect(within(await dialog()).getByLabelText('Quantity')).toBeDisabled();
    await press('Save');
    await closed();
    expect(api.items).toEqual([expect.objectContaining({ name: 'Rice', amount: 2, locations: [shelf] })]);

    await user.click(await button('Add item'));
    await type('Name', 'Salt');
    await type('Quantity', '1');
    await type('Place (optional)', 'Shelf');
    api.failNext.set('setPlaces', { ok: false, status: 500 });
    await press('Save');
    await within(await dialog()).findByText(/^Salt is in stock, but/);
    await user.keyboard('{Escape}');
    await closed();
    expect(await rows()).toHaveLength(2);
  });
});

describe('a barcode', () => {
  it('of an item in stock adds to that item', async () => {
    const api = new FakeInventoryApi({ items: [milk], barcodes: { [milkCode]: 1 } });
    open(api);
    await scan(milkCode);
    expect(within(await dialog()).getByLabelText('Name')).toHaveValue('Milk');
    await type('Quantity', '1');
    await press('Add to this item');
    await closed();
    expect(api.items[0].amount).toBe(3);
    expect(api.calls).not.toContain('linkBarcode');
  });

  it('of a known product fills in the form, and stays with the new item', async () => {
    const nutella = { barcode: milkCode, name: 'Nutella', brand: null, packQuantity: 400, packUnit: 'g' as const, imageUrl: null, source: 'openfoodfacts' as const };
    const api = new FakeInventoryApi({ capabilities: { productLookup: true }, products: { [milkCode]: nutella } });
    open(api);
    await scan(milkCode);
    expect(within(await dialog()).getByLabelText('Name')).toHaveValue('Nutella');
    expect(within(await dialog()).getByLabelText('Quantity')).toHaveValue('400');
    expect(within(await dialog()).getByText(/Open Food Facts/)).toBeInTheDocument();
    await press('Save');
    await closed();
    expect(api.items).toEqual([expect.objectContaining({ name: 'Nutella', amount: 400, baseUnit: 'g', barcodes: [milkCode] })]);
  });

  it('that nobody knows leaves the name to enter', async () => {
    const api = new FakeInventoryApi();
    open(api);
    await scan(milkCode);
    await type('Name', 'Rice');
    await type('Quantity', '1');
    await press('Save');
    await closed();
    expect(api.barcodes).toEqual({ [milkCode]: api.items[0].id });
  });
});

it.each([
  ['bg', 'Добави продукт', 'Име', 'Количество', 'Запази', /^Продуктът „rice“ вече е наличен|^Вече е налично: Rice, 2/, 'Добави към него'],
  ['es', 'Añadir producto', 'Nombre', 'Cantidad', 'Guardar', /^Ya está en las existencias: Rice, 2/, 'Añadir a este producto'],
] as const)('is worded in %s', async (language, add, name, quantity, save, done, toIt) => {
  const api = new FakeInventoryApi();
  open(api, language);
  await user.click(await button(add));
  await user.type(await screen.findByLabelText(name), 'Rice');
  await user.type(screen.getByLabelText(quantity), '2');
  await user.click(await button(save));
  expect(await screen.findByText(done)).toBeInTheDocument();
  await user.click(await button(add));
  await user.type(await screen.findByLabelText(name), 'rice');
  expect(await button(toIt)).toBeInTheDocument();
});
