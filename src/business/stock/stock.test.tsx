// The page Stock of the portal (CM-137), with a fake gateway: tables and cards, an item at the side, several changed at once,
// and a spreadsheet that is brought in; for an owner, a member and staff.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recipe, StockItem } from '../../inventory/client';
import { languageKey, type Language } from '../../i18n/languages';
import { button, freshBrowserPerTest, gateway, openPortal, user } from '../../test/accountPages';
import { FakeInventoryApi, stockItem } from '../../test/fakeInventory';
import { inWindows1251 } from '../../test/windows1251';
import { businessLanguages } from '../texts';

freshBrowserPerTest();
await businessLanguages.load('en');

const shelf = { id: 1, name: 'Shelf' };
const cellar = { id: 2, name: 'Cellar' };
const inDays = (days: number): string => {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};
const rolls: Recipe = { id: 1, name: 'Rolls', servings: 1, product: { itemId: 1, quantity: 20, unit: 'pcs', mode: 'forStock' }, lines: [{ id: 11, itemId: 3, quantity: 500, unit: 'g' }] };

let bakery = '';
let api: FakeInventoryApi;
beforeEach(() => {
  bakery = gateway.business('Rye & Co', ['Ana', 'Boris', 'Vera'], { Vera: 'staff' });
  api = new FakeInventoryApi({
    items: [
      stockItem(1, 'Roll', { amount: 8, sellingPrice: 0.5, locations: [shelf] }),
      stockItem(2, 'Jam', { amount: 3, sellingPrice: 3 }),
      stockItem(3, 'Flour', { baseUnit: 'g', amount: 2000, reorderThreshold: 2500, reorderMode: 'suggest', locations: [cellar] }),
      stockItem(4, 'Milk', { baseUnit: 'l', amount: 4, locations: [shelf], portions: [{ expiresAt: inDays(2), amount: 4 }] }),
      stockItem(5, 'Screw', { amount: 200 }),
      stockItem(6, 'Sugar', { baseUnit: 'kg', amount: 1 }),
    ],
    recipes: [rolls],
    locations: [shelf, cellar],
    receipts: [],
  });
  api.entered.set(2, { paid: 6, quantity: 3, unit: 'pcs', day: '2026-12-01' });
  api.entered.set(3, { paid: 8, quantity: 10_000, unit: 'g', day: '2026-12-01' });
  api.entered.set(4, { paid: 1.2, quantity: 1, unit: 'l', day: '2026-12-01' });
  api.entered.set(5, { paid: 1.25, quantity: 100, unit: 'pcs', day: '2026-12-01' });
  gateway.counters.set(bakery, api);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Else the window is as wide as a tablet, where the best-before date is not a column of its own. */
const onPhone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));

async function open(as: 'Ana' | 'Boris' | 'Vera', hash = '#/stock') {
  gateway.signIn(as);
  const page = openPortal(hash);
  await screen.findByRole('navigation');
  return page;
}
const plain = (text: string | null | undefined): string => (text ?? '').replaceAll(' ', ' ');
const table = (name = 'Materials') => screen.findByRole('table', { name });
const tab = async (name: RegExp) => user.click(await screen.findByRole('tab', { name }));
const rowOf = (name: string) => screen.findByRole('row', { name: new RegExp(`(^|Pick \\S+ )${name}( |$)`) });
const cells = async (name: string) => within(await rowOf(name)).getAllByRole('cell').map((cell) => plain(cell.textContent)).filter((text) => text !== '');
const names = async (of = 'Materials') => within(await table(of)).getAllByRole('link').map((link) => link.textContent);
const itemOf = (name: string): StockItem | undefined => api.items.find((x) => x.name === name);
const panel = (name: string) => screen.findByRole('dialog', { name });
const noDialog = async () => {
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(window.history.state).toBeFalsy());
};
const status = (text: string | RegExp) => screen.findByText(text);

describe('the tables', () => {
  it('show products with cost, price and what is left of it, and materials with when they are low', async () => {
    await open('Ana');
    await rowOf('Roll'); // the page loads first, and the costs come after it
    await waitFor(async () => expect(await cells('Roll')).toEqual(['8 pcs', 'Shelf', '0.02 EUR', '0.50 EUR', '0.48 EUR (96% of the price)']));
    expect(await cells('Jam')).toEqual(['3 pcs', '–', '2.00 EUR', '3.00 EUR', '1.00 EUR (33.3% of the price)']);
    await tab(/^Materials \(4\)/);
    expect(await cells('Flour')).toEqual(['2,000 g', '2,500 g', 'Cellar', '0.80 EUR/kg']);
    expect(await cells('Screw')).toEqual(['200 pcs', '–', '–', '0.0125 EUR']); // a cent would not say it
    expect(within(await rowOf('Flour')).getByText('Low')).toBeInTheDocument();
    expect(within(await rowOf('Milk')).getByText(/^Best before .*in 2 days/)).toBeInTheDocument();
    expect(within(await rowOf('Sugar')).getByText('No price')).toBeInTheDocument();
  });

  it('say of what has a selling price that its cost is missing, not its price', async () => {
    api.items = api.items.map((item) => (item.name === 'Sugar' ? { ...item, sellingPrice: 2 } : item));
    await open('Ana');
    expect(await within(await rowOf('Sugar')).findByText('No cost')).toBeInTheDocument();
    expect(within(await rowOf('Sugar')).queryByText('No price')).not.toBeInTheDocument();
    expect(await button('No price (1)')).toBeInTheDocument();
  });

  it('sort by a tap on the column, up and then down', async () => {
    await open('Ana');
    await tab(/^Materials/);
    expect(await names()).toEqual(['Flour', 'Milk', 'Screw', 'Sugar']);
    const header = (name: string) => screen.getByRole('columnheader', { name });
    expect(header('Name')).toHaveAttribute('aria-sort', 'ascending');
    await user.click(screen.getByRole('button', { name: 'In stock' }));
    expect(await names()).toEqual(['Screw', 'Sugar', 'Flour', 'Milk']);
    await user.click(screen.getByRole('button', { name: 'In stock' }));
    expect(header('In stock')).toHaveAttribute('aria-sort', 'descending');
    expect(header('Name')).not.toHaveAttribute('aria-sort');
    expect(await names()).toEqual(['Milk', 'Flour', 'Sugar', 'Screw']);
  });

  it('search and filter, with how many there are', async () => {
    await open('Ana');
    await tab(/^Materials/);
    const only = async (name: string) => user.click(await button(name));
    await only('Low (1)');
    expect(await names()).toEqual(['Flour']);
    await only('Use soon (1)');
    expect(await names()).toEqual(['Milk']);
    await only('No price (1)');
    expect(await names()).toEqual(['Sugar']);
    await only('No price (1)');
    await user.type(screen.getByRole('searchbox', { name: 'Search by name or place' }), 'shelf');
    expect(await names()).toEqual(['Milk']);
    expect(await status('1 item')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Products (1)' })).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox'), 'x');
    expect(await status('Nothing here matches.')).toBeInTheDocument();
  });

  it('are used with the keyboard alone', async () => {
    await open('Ana');
    await tab(/^Materials/);
    const grid = await table();
    expect(grid).toHaveAccessibleDescription('With the keyboard: the arrow keys move, Space picks, Enter opens.');
    const link = (name: string) => within(grid).getByRole('link', { name });
    // One stop for Tab in the whole body.
    expect(within(grid).getAllByRole('link').filter((x) => x.tabIndex === 0)).toEqual([link('Flour')]);
    act(() => screen.getByRole('button', { name: 'Cost' }).focus());
    await user.tab();
    expect(link('Flour')).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(link('Screw')).toHaveFocus();
    await user.keyboard('{End}{ArrowDown}');
    expect(link('Sugar')).toHaveFocus();
    await user.keyboard('{Home} ');
    expect(link('Flour')).toHaveFocus();
    expect(within(grid).getByRole('checkbox', { name: 'Pick Flour' })).toBeChecked();
    await user.keyboard('{ArrowLeft}{ArrowDown}');
    expect(within(grid).getByRole('checkbox', { name: 'Pick Milk' })).toHaveFocus();
    await user.keyboard(' ');
    expect(await screen.findByRole('region', { name: '2 picked' })).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    expect(link('Milk')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await panel('Milk')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await noDialog();
    expect(window.location.hash).toBe('#/stock');
    expect(await screen.findByRole('link', { name: 'Milk' })).toHaveFocus();
  });

  it('are cards on a phone, with the same to sort by', async () => {
    onPhone();
    await open('Ana');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Products' });
    const cards = () => within(list).getAllByRole('link').map((x) => plain(x.textContent));
    await waitFor(() => expect(cards()[0]).toBe('Jam3 pcsCost: 2.00 EURSelling price: 3.00 EURWhat is left of it: 1.00 EUR (33.3% of the price)'));
    await user.click(screen.getByRole('combobox', { name: 'Sort by' }));
    await user.click(await screen.findByRole('option', { name: 'Selling price' }));
    expect(cards()[0]).toMatch(/^Roll/);
    const isDown = screen.getByRole('button', { name: 'Last ones first', pressed: false });
    await user.click(isDown);
    expect(isDown).toHaveAttribute('aria-pressed', 'true');
    expect(cards()[0]).toMatch(/^Jam/);
    await user.click(within(list).getByRole('link', { name: /^Roll/ }));
    expect(await panel('Roll')).toBeInTheDocument();
  });

  it('show a hundred at a time, and pick all that match', async () => {
    api.items = Array.from({ length: 130 }, (_, i) => stockItem(i + 1, `Part ${i + 1}`));
    api.recipes = [];
    await open('Ana');
    expect(await status('100 of 130 items')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Pick all 130 items' }));
    expect(await screen.findByRole('region', { name: '130 picked' })).toBeInTheDocument();
    await user.click(await button('Show more'));
    expect(await screen.findByRole('link', { name: 'Part 130' })).toBeInTheDocument();
  }, 20_000);

  it('say so when the costs could not be read, and read them again', async () => {
    api.failNext.set('getPrices', { ok: false, status: 500 });
    await open('Ana');
    expect(await screen.findByText(/^What things cost could not be read\./)).toBeInTheDocument();
    expect(await cells('Jam')).toContain('…');
    await user.click(await button('Try again'));
    await waitFor(async () => expect(await cells('Jam')).toContain('2.00 EUR'));
    expect(screen.queryByText(/^What things cost could not be read\./)).not.toBeInTheDocument();
  });
});

describe('staff', () => {
  it('see what there is and where, correct an amount, and see and ask for no prices', async () => {
    await open('Vera');
    expect(await cells('Roll')).toEqual(['8 pcs', 'Shelf']);
    expect(screen.queryByRole('columnheader', { name: /Cost|price|left/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^No price|^Add item|^Scan/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bring in a spreadsheet' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Roll' }));
    const side = await panel('Roll');
    expect(within(side).getByText('Flour 500 g')).toBeInTheDocument();
    expect(within(side).getByText('Kept in Shelf')).toBeInTheDocument();
    expect(side).not.toHaveTextContent('EUR');
    expect(within(side).queryByText('History')).not.toBeInTheDocument();
    await user.type(within(side).getByRole('textbox', { name: 'Quantity' }), '2');
    await user.click(within(side).getByRole('button', { name: 'Record' }));
    await waitFor(() => expect(itemOf('Roll')?.amount).toBe(6));
    expect(await within(side).findByText('6 pcs')).toBeInTheDocument();
    expect(gateway.calls.filter(({ path }) => /prices|cost|files|import|movements$/.test(path)).map(({ method, path }) => `${method} ${path.split('/api/')[1]}`)).toEqual(['POST Items/1/movements']);
  });

  it('do not come to bring in a spreadsheet by its address', async () => {
    await open('Vera', '#/stock/import');
    expect(await screen.findByRole('table', { name: 'Products' })).toBeInTheDocument();
    expect(screen.queryByText(/^Step 1/)).not.toBeInTheDocument();
  });
});

describe('an item at the side', () => {
  it('has its recipe, prices, places and history, and is reached by its address', async () => {
    await open('Boris', '#/stock/1');
    const side = await panel('Roll');
    for (const heading of ['What it is made of', 'Where it is kept', 'History']) {
      expect(await within(side).findByRole('heading', { name: heading })).toBeInTheDocument();
    }
    expect((await within(side).findAllByText('Flour 500 g')).length).toBeGreaterThan(0);
    expect(await within(side).findByRole('button', { name: 'Enter a purchase without a receipt' })).toBeInTheDocument();
    const field = within(side).getByRole('combobox', { name: 'Places' });
    await user.type(field, 'Shop window'); // a new one, without Enter
    await user.click(within(side).getByRole('button', { name: 'Save places' }));
    expect(await within(side).findByText('The places are saved.')).toBeInTheDocument();
    expect(itemOf('Roll')?.locations.map(({ name }) => name)).toEqual(['Shelf', 'Shop window']);
    await user.click(within(side).getAllByRole('button', { name: 'Close' })[0]);
    await noDialog();
    await waitFor(async () => expect(await cells('Roll')).toContain('Shelf, Shop window'));
  });

  it('takes a selling price, and shows what is left of it in the table', async () => {
    await open('Ana', '#/stock/2');
    const side = await panel('Jam');
    const field = await within(side).findByRole('textbox', { name: /^Selling price/ });
    await user.clear(field);
    await user.type(field, '1,50');
    await user.click(within(side).getByRole('button', { name: 'Save price' }));
    expect(await within(side).findByText('The selling price is saved.')).toBeInTheDocument();
    expect(itemOf('Jam')?.sellingPrice).toBe(1.5);
    await user.click(within(side).getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(async () => expect((await cells('Jam')).at(-1)).toMatch(/^-0\.50 EUR/));
  });

  it('that is not there any more is said to be gone', async () => {
    await open('Ana', '#/stock/99');
    expect(await screen.findByText('This is no longer in the stock.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('can be a new one, without any of it in stock, but not a second one of the same name', async () => {
    await open('Ana');
    await user.click(await button('Add item'));
    const dialog = await screen.findByRole('dialog', { name: 'Add item' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'flour');
    expect(await within(dialog).findByText(/^Flour is in stock already: 2,?000.g\. What you enter here is added to it\.$/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add to this item' })); // without an amount
    expect(itemOf('Flour')?.amount).toBe(2000);
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), ' 2');
    await user.click(within(dialog).getByRole('button', { name: 'kg' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await panel('flour 2')).toBeInTheDocument();
    expect(itemOf('flour 2')).toMatchObject({ baseUnit: 'kg', amount: 0 });
  });
});

describe('several at once', () => {
  const pick = async (...all: string[]) => {
    for (const name of all) {
      await user.click(await screen.findByRole('checkbox', { name: `Pick ${name}` }));
    }
    await user.click(await button('Change'));
    return screen.findByRole('dialog', { name: `Change ${all.length} items` });
  };

  it('get a new place, and a threshold each in its unit', async () => {
    await open('Ana');
    await tab(/^Materials/);
    const dialog = await pick('Flour', 'Milk', 'Screw');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Enter a place or an amount.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('combobox', { name: 'Place' }), 'Pantry');
    await user.type(within(dialog).getByRole('textbox', { name: /\(in pcs\)$/ }), '50');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('3 items were changed.')).toBeInTheDocument();
    await noDialog();
    expect(api.locations.map(({ name }) => name)).toEqual(['Shelf', 'Cellar', 'Pantry']);
    expect(['Flour', 'Milk', 'Screw', 'Sugar'].map((name) => itemOf(name)?.locations.map((x) => x.name).join())).toEqual(['Pantry', 'Pantry', 'Pantry', '']);
    expect(itemOf('Screw')).toMatchObject({ reorderThreshold: 50, reorderMode: 'suggest' });
    expect(itemOf('Flour')).toMatchObject({ reorderThreshold: 2500 });
    expect(screen.queryByRole('region', { name: /picked/ })).not.toBeInTheDocument();
  });

  it('say how far it went when the server stops, and go on with the others', async () => {
    await open('Ana');
    await tab(/^Materials/);
    const dialog = await pick('Screw', 'Sugar');
    await user.type(within(dialog).getByRole('textbox', { name: /\(in pcs\)$/ }), '50');
    await user.type(within(dialog).getByRole('textbox', { name: /\(in kg\)$/ }), '2');
    const real = api.updateReorderSettings.bind(api);
    const update = vi.spyOn(api, 'updateReorderSettings').mockImplementation((id, settings) => (id === 6 ? Promise.resolve({ ok: false, status: 500 }) : real(id, settings)));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(/^1 of 2 were changed\. Something is wrong at the server/)).toBeInTheDocument();
    update.mockRestore();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('1 item was changed.')).toBeInTheDocument();
    expect([itemOf('Screw')?.reorderThreshold, itemOf('Sugar')?.reorderThreshold]).toEqual([50, 2]);
  });
});

describe('a spreadsheet', () => {
  const bringIn = async (content: string | Uint8Array<ArrayBuffer>, name = 'stock.csv') => {
    await open('Ana', '#/stock/import');
    await screen.findByText('Step 1 of 3: the file or the cells');
    await user.upload(screen.getByLabelText('Choose a file'), new File([content], name, { type: 'text/csv' }));
  };
  const columnOf = (field: string) => screen.getByRole('combobox', { name: field });
  const look = async () => user.click(await button('Look at the rows'));
  const rows = async () => within(await screen.findByRole('list', { name: 'Rows' })).getAllByRole('listitem').map((x) => plain(x.textContent));

  it('with semicolons and a wrong row is looked at first, put right, and then brought in', async () => {
    await bringIn('Name;Amount;Unit;Place;Min;Price;Supplier\nFlour;3;kg;Cellar;1,5;0,90;Ivo\nSalt;2,5;kg;Pantry;;0,40;Ivo\nYeast;many;box;;;;\nMilk;4;l;Shelf;;1,20;');
    expect(await screen.findByText(/^4 rows in stock\.csv\./)).toBeInTheDocument();
    expect(['Name', 'Amount now', 'Unit', 'Place', 'Low at', 'Cost to buy'].map((field) => columnOf(field).textContent)).toEqual(['Name', 'Amount', 'Unit', 'Place', 'Min', 'Price']);
    expect(columnOf('Between the cells')).toHaveTextContent('Semicolon');
    expect(screen.getByText('Not brought in: Supplier.')).toBeInTheDocument();
    await look();
    expect(await screen.findByText(/^1 of 4 rows is wrong\./)).toBeInTheDocument();
    const [wrong, flour, salt, milk] = await rows();
    expect(wrong).toMatch(/^4YeastWrongUnit: “box” is none of the units here: .*Put right$/);
    expect(flour).toBe('2FlourChangedAmount now: 3,000 g (was 2,000 g)Low at: 1,500 g (was 2,500 g)Cost to buy: 0.90 EUR/kg (was 0.80 EUR/kg)Change');
    expect(salt).toBe('3SaltNewAmount now: 2.5 kgPlace: Pantry (a new place)Cost to buy: 0.40 EUR/kgChange');
    expect(milk).toBe('5MilkAs it isChange');
    expect(await button('Bring in 2 rows')).toBeDisabled();
    expect(itemOf('Salt')).toBeUndefined(); // only looked at

    await user.click(await button('Put right: Yeast, row 4'));
    const dialog = await screen.findByRole('dialog', { name: 'Row 4' });
    await user.click(within(dialog).getByRole('combobox', { name: 'Unit' }));
    await user.click(await screen.findByRole('option', { name: 'g' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(/^“many” does not work here\./)).toBeInTheDocument();
    const amount = within(dialog).getByRole('textbox', { name: 'Amount now' });
    await user.clear(amount);
    await user.type(amount, '250');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Nothing is written yet. 3 of 4 rows change something.')).toBeInTheDocument();
    await noDialog();
    await user.click(await button('Bring in 3 rows'));
    expect(await screen.findByText('Brought in: 3 items are new or changed.')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/stock');
    expect(itemOf('Yeast')).toMatchObject({ baseUnit: 'g', amount: 250 });
    expect(itemOf('Salt')).toMatchObject({ baseUnit: 'kg', amount: 2.5, locations: [{ name: 'Pantry' }] });
    expect(itemOf('Flour')).toMatchObject({ amount: 3000, reorderThreshold: 1500 });
  });

  it('in Cyrillic of Windows-1251 is read as it was written', async () => {
    await bringIn(inWindows1251('Наименование;К-во;Мярка;Склад;Ед. цена\r\nБрашно;1.500,5;кг;Мазе;0,80\r\nЯйца;30;бр.;;\r\n'), 'sklad.csv');
    expect(await screen.findByText(/^2 rows in sklad\.csv\./)).toBeInTheDocument();
    expect(columnOf('Letters')).toHaveTextContent('Cyrillic (Windows-1251)');
    expect(columnOf('Name')).toHaveTextContent('Наименование');
    expect(screen.getByText('Such as: Брашно; Яйца')).toBeInTheDocument();
    await look();
    await user.click(await button('Bring in 2 rows'));
    await screen.findByText('Brought in: 2 items are new or changed.');
    expect(itemOf('Брашно')).toMatchObject({ baseUnit: 'kg', amount: 1500.5, locations: [{ name: 'Мазе' }] });
    expect(itemOf('Яйца')).toMatchObject({ baseUnit: 'pcs', amount: 30 });
  });

  it('can be pasted, its columns chosen by hand, and an ambiguous number asked about', async () => {
    await open('Ana', '#/stock/import');
    fireEvent.change(await screen.findByRole('textbox', { name: 'Or paste the cells here' }), { target: { value: 'A1\tRice\t1.500\nA2\tOats\t2' } });
    await user.click(await button('Use these cells'));
    expect(columnOf('Name')).toHaveTextContent('Column 1'); // a wrong guess
    await user.click(columnOf('Name'));
    await user.click(await screen.findByRole('option', { name: 'Column 2' }));
    const asked = await screen.findByRole('radiogroup', { name: 'How much is 1.500 in this spreadsheet?' });
    expect(within(asked).getByRole('radio', { name: '1.5' })).toBeChecked();
    await user.click(within(asked).getByRole('radio', { name: '1,500' }));
    await look();
    await user.click(await button('Bring in 2 rows'));
    await screen.findByText('Brought in: 2 items are new or changed.');
    expect(itemOf('Rice')).toMatchObject({ baseUnit: 'pcs', amount: 1500 });
  });

  it('lowers an amount only when that is said, and leaves out wrong rows', async () => {
    await bringIn('Name,Amount\nJam,1\nJam,2\n,4\nScrew,300');
    await look();
    const [again, nameless, jam] = await rows();
    expect(again).toMatch(/^3JamWrongName: another row has the same name\./);
    expect(nameless).toMatch(/^4Row 4WrongName: the name is missing\./);
    expect(jam).toMatch(/^2JamLess than nowAmount now: 1 pcs \(was 3 pcs\)/);
    await user.click(await button('Leave out the 2 wrong rows'));
    const apply = await button('Bring in 2 rows');
    await waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
    expect(apply).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: '1 item will have less than now. That is right.' }));
    await user.click(apply);
    await screen.findByText('Brought in: 2 items are new or changed.');
    expect([itemOf('Jam')?.amount, itemOf('Screw')?.amount]).toEqual([1, 300]);
  });

  const yes = (label: string) => screen.findByRole('checkbox', { name: label });
  const amounts = () => [itemOf('Jam')?.amount, itemOf('Screw')?.amount];
  const setAmount = (name: string, amount: number) => {
    api.items = api.items.map((x) => (x.name === name ? { ...x, amount } : x));
  };

  it('lowers nothing that the yes was not given for when the stock changed meanwhile', async () => {
    await bringIn('Name,Amount\nJam,1\nScrew,300');
    await look();
    await user.click(await yes('1 item will have less than now. That is right.'));
    setAmount('Screw', 500); // on another device
    await user.click(await button('Bring in 2 rows'));
    expect(await screen.findByText(/^The stock has changed in the meantime, and nothing was written\./)).toBeInTheDocument();
    expect(amounts()).toEqual([3, 500]);
    expect(await rows()).toEqual(['2JamLess than nowAmount now: 1 pcs (was 3 pcs)Change', '3ScrewLess than nowAmount now: 300 pcs (was 500 pcs)Change']);
    const both = await yes('2 items will have less than now. That is right.');
    expect(both).not.toBeChecked();
    expect(await button('Bring in 2 rows')).toBeDisabled();

    await user.click(both);
    setAmount('Jam', 2); // one was sold: less is taken away than was agreed to
    await user.click(await button('Bring in 2 rows'));
    await screen.findByText('Brought in: 2 items are new or changed.');
    expect(amounts()).toEqual([1, 300]);
  });

  it('takes the yes back when a row that is changed here lowers an amount too', async () => {
    await bringIn('Name,Amount\nJam,1\nScrew,300');
    await look();
    await user.click(await yes('1 item will have less than now. That is right.'));
    const change = async (row: string, amount: string) => {
      await user.click(await button(row));
      const field = within(await screen.findByRole('dialog')).getByRole('textbox', { name: 'Amount now' });
      await user.clear(field);
      await user.type(field, amount);
      await user.click(await button('Save'));
      await noDialog();
    };
    await change('Change: Screw, row 3', '30');
    expect(await yes('2 items will have less than now. That is right.')).not.toBeChecked();
    expect(await button('Bring in 2 rows')).toBeDisabled();
    await user.click(await yes('2 items will have less than now. That is right.'));
    await change('Change: Jam, row 2', '0'); // another amount than the one agreed to
    await waitFor(async () => expect(await yes('2 items will have less than now. That is right.')).not.toBeChecked());
    await user.click(await yes('2 items will have less than now. That is right.'));
    await user.click(await button('Bring in 2 rows'));
    await screen.findByText('Brought in: 2 items are new or changed.');
    expect(amounts()).toEqual([0, 30]);
  });

  it('writes nothing, and says no more than that, when the look before a lower amount has no answer', async () => {
    await bringIn('Name,Amount\nJam,1');
    await look();
    await user.click(await yes('1 item will have less than now. That is right.'));
    gateway.checkme.online = false;
    await user.click(await button('Bring in 1 row'));
    await waitFor(() => expect(screen.getAllByRole('alert').at(-1)).toHaveTextContent('The server cannot be reached.'));
    await waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
    expect(screen.queryByText(/It is not known whether/)).not.toBeInTheDocument();
    expect(itemOf('Jam')?.amount).toBe(3);
    gateway.checkme.online = true;
    await user.click(await button('Bring in 1 row'));
    await screen.findByText('Brought in: 1 item is new or changed.');
    expect(itemOf('Jam')?.amount).toBe(1);
  });

  it('writes nothing when the stock changed meanwhile, and shows the rows anew', async () => {
    await bringIn('Name,Amount\nJam,5');
    await look();
    const apply = await button('Bring in 1 row');
    api.items = api.items.map((x) => (x.name === 'Jam' ? { ...x, amount: 9 } : x));
    await user.click(apply);
    expect(await screen.findByText(/^The stock has changed in the meantime, and nothing was written\./)).toBeInTheDocument();
    expect(await rows()).toEqual(['2JamLess than nowAmount now: 5 pcs (was 9 pcs)Change']);
    expect(itemOf('Jam')?.amount).toBe(9);
  });

  it('without an answer says that it is not known, and finds out by looking again', async () => {
    await bringIn('Name,Amount\nJam,5');
    await look();
    const apply = await button('Bring in 1 row');
    gateway.checkme.online = false;
    await user.click(apply);
    expect(await screen.findByText(/It is not known whether the rows were written\./)).toBeInTheDocument();
    gateway.checkme.online = true;
    api.items = api.items.map((x) => (x.name === 'Jam' ? { ...x, amount: 5 } : x)); // they were
    await user.click(await button('Look at the rows again'));
    expect(await screen.findByText('The stock is like that already: none of the 1 rows changes anything.')).toBeInTheDocument();
  });

  it('that is a workbook, or has nothing in it, is refused with what to do', async () => {
    await bringIn(Uint8Array.from([0x50, 0x4b, 3, 4, 0]), 'stock.csv');
    expect(await screen.findByText(/^This is a whole workbook\. Save the sheet as CSV/)).toBeInTheDocument();
    await user.upload(screen.getByLabelText('Choose a file'), new File(['\n\n'], 'empty.csv', { type: 'text/csv' }));
    expect(await screen.findByText('There is nothing in it.')).toBeInTheDocument();
  });
});

describe('in every language', () => {
  it.each([
    ['bg', 'Материали', 'Внеси таблица', 'Продажна цена'],
    ['es', 'Materiales', 'Traer una hoja de cálculo', 'Precio de venta'],
  ] as const)('%s', async (language: Language, materials, bring, price) => {
    localStorage.setItem(languageKey, language);
    await open('Ana');
    expect(await screen.findByRole('tab', { name: `${materials} (4)` })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: bring })).toHaveAttribute('href', '#/stock/import');
    expect(await screen.findByRole('columnheader', { name: price })).toBeInTheDocument();
  });
});
