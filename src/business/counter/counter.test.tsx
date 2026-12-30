// Selling and making at the counter (CM-136), with a fake gateway: the whole portal, for an owner and for staff.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recipe, Sale } from '../../inventory/client';
import { languageKey, languages } from '../../i18n/languages';
import { button, confirm, freshBrowserPerTest, gateway, goTo, openPortal, signInAs, user } from '../../test/accountPages';
import { FakeInventoryApi, stockItem } from '../../test/fakeInventory';
import { businessLanguages } from '../texts';

freshBrowserPerTest();
await businessLanguages.load('en');

const line = (id: number, itemId: number, quantity: number, unit: string) => ({ id, itemId, quantity, unit });
const recipes: Recipe[] = [
  { id: 1, name: 'Rolls', servings: 1, product: { itemId: 1, quantity: 20, unit: 'pcs', mode: 'forStock' }, lines: [line(11, 5, 500, 'g'), line(12, 6, 10, 'g')] },
  { id: 2, name: 'Coffee', servings: 1, product: { itemId: 3, quantity: 1, unit: 'pcs', mode: 'toOrder' }, lines: [line(21, 7, 18, 'g'), line(22, 8, 1, 'pcs')], otherCost: 0.1 },
  { id: 3, name: 'Latte', servings: 1, product: { itemId: 4, quantity: 1, unit: 'pcs', mode: 'toOrder' }, lines: [line(31, 7, 18, 'g')] },
];
const sale = (id: number, itemId: number, quantity: number, daysAgo: number, part: Partial<Sale> = {}): Sale => ({
  ...{ id, createdAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(), memberId: null, undoneAt: null, undoneByMemberId: null, missing: [] },
  items: [{ itemId, quantity, unit: 'pcs', name: `#${itemId}`, recipeId: null, lines: [] }],
  ...part,
});

let bakery = '';
let api: FakeInventoryApi;
beforeEach(() => {
  bakery = gateway.business('Rye & Co', ['Ana', 'Boris', 'Vera'], { Vera: 'staff' });
  api = new FakeInventoryApi({
    items: [
      stockItem(1, 'Roll', { amount: 8, sellingPrice: 0.5, barcodes: ['4006381333931'] }),
      stockItem(2, 'Bread', { amount: 3, sellingPrice: 2.25 }),
      stockItem(3, 'Coffee', { sellingPrice: 1.5 }),
      stockItem(4, 'Latte', { sellingPrice: 2 }),
      stockItem(5, 'Flour', { baseUnit: 'g', amount: 200 }),
      stockItem(6, 'Yeast', { baseUnit: 'g', amount: 1000 }),
      stockItem(7, 'Beans', { baseUnit: 'g', amount: 90 }),
      stockItem(8, 'Cup', { amount: 40 }),
      stockItem(9, 'Olives', { baseUnit: 'g', amount: 900, sellingPrice: 12 }),
    ],
    recipes,
    barcodes: { '96385074': 2 },
    sales: [sale(1, 2, 9, 2), sale(2, 1, 5, 3), sale(3, 3, 30, 40), sale(4, 4, 50, 1, { undoneAt: '2026-12-29T08:00:00Z' })],
  });
  gateway.counters.set(bakery, api);
});

async function open(as: 'Ana' | 'Boris' | 'Vera', hash: string, options: Parameters<typeof openPortal>[1] = {}) {
  gateway.signIn(as);
  const page = openPortal(hash, options);
  await screen.findByRole('navigation');
  return page;
}
const products = () => screen.findByRole('list', { name: 'What you sell' });
const names = async () => within(await products()).getAllByRole('button').map((x) => x.querySelector('div:not([aria-hidden]) > span')?.textContent);
/** The tile of a product: its name comes first. */
const tile = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}( |$)`) });
/** What a screen reader says for it, with plain spaces. */
const label = async (name: string) => [...(await tile(name)).querySelectorAll('div:not([aria-hidden]) > span')].map((x) => x.textContent?.replaceAll('\u00a0', ' ')).join(', ');
const tap = async (...tiles: string[]) => {
  for (const name of tiles) {
    await user.click(await tile(name));
  }
};
const order = () => screen.getByRole('region', { name: 'Order' });
const sold = async () => user.click(within(order()).getByRole('button', { name: 'Sold' }));
const amountOf = (id: number) => api.items.find((x) => x.id === id)?.amount;
const online = (isOnline: boolean) => {
  gateway.checkme.online = isOnline;
  if (isOnline) {
    act(() => void window.dispatchEvent(new Event('online')));
  }
};
const waitingStrip = () => screen.findByText(/^\d+ sales? waits? on this device\.$/);

describe('Sell', () => {
  it('shows what is for sale, the most sold first, with what is left and what the material allows', async () => {
    await open('Ana', '#/sell');
    expect(await label('Roll')).toBe('Roll, 8 left, 0.50 EUR');
    expect(await names()).toEqual(['Bread', 'Roll', 'Coffee', 'Latte', 'Olives']); // not an old sale, nor one that was undone
    expect(await label('Coffee')).toBe('Coffee, Enough for 5, 1.50 EUR');
    expect(await label('Olives')).toBe('Olives, 900 g left, 12.00 EUR/kg');
    await user.click(await button('Show everything'));
    expect(await label('Flour')).toBe('Flour, 200 g left');
  });

  it('puts an order together by tapping, and counts it off the stock and the material at once', async () => {
    await open('Ana', '#/sell');
    await tap('Coffee', 'Coffee', 'Roll', 'Olives');
    expect(await label('Coffee')).toBe('Coffee, Enough for 3, 1.50 EUR, 2 in the order');
    expect(await label('Latte')).toBe('Latte, Enough for 3, 2.00 EUR'); // the same beans
    expect(await label('Olives')).toBe('Olives, 800 g left, 12.00 EUR/kg, 100 g in the order');
    expect(within(order()).getByText('4.70 EUR')).toBeInTheDocument();
    await user.click(within(order()).getByRole('button', { name: 'Coffee: less' }));
    await user.click(within(order()).getByRole('button', { name: 'Olives: less' }));
    await user.click(within(order()).getByRole('button', { name: 'Roll: more' }));
    expect(within(order()).queryByRole('group', { name: 'Olives' })).not.toBeInTheDocument();
    await goTo('Make');
    await goTo('Sell'); // it is still there
    await screen.findByRole('group', { name: 'Coffee' });
    await sold();
    expect(await screen.findByText('Sold: Coffee 1 pcs, Roll 2 pcs. Used: Beans 18 g, Cup 1 pcs.')).toBeInTheDocument();
    expect(api.sold).toMatchObject([{ request: { items: [{ itemId: 3, quantity: 1, unit: 'pcs' }, { itemId: 1, quantity: 2, unit: 'pcs' }] } }]);
    expect(within(order()).queryByRole('group')).not.toBeInTheDocument();
    expect(await label('Roll')).toBe('Roll, 6 left, 0.50 EUR');
  });

  it('records it once however often "Sold" is tapped, and can be undone', async () => {
    await open('Ana', '#/sell');
    await tap('Roll', 'Roll');
    const press = within(order()).getByRole('button', { name: 'Sold' });
    act(() => {
      fireEvent.click(press);
      fireEvent.click(press);
      fireEvent.click(press);
    });
    await screen.findByText('Sold: Roll 2 pcs.');
    expect(api.sold).toHaveLength(1);
    await user.click(within(order()).getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('The sale was undone: Roll 2 pcs.')).toBeInTheDocument();
    expect(amountOf(1)).toBe(8);
    await waitFor(async () => expect(await label('Roll')).toBe('Roll, 8 left, 0.50 EUR'), { timeout: 3_000 });
  });

  it('takes a typed amount and says what is wrong with one', async () => {
    await open('Ana', '#/sell');
    await sold();
    expect(screen.getByRole('alert')).toHaveTextContent('Pick what was sold first.');
    await tap('Olives');
    const field = screen.getByRole('textbox', { name: 'Olives: Quantity' });
    await user.clear(field);
    await user.type(field, 'x');
    await sold();
    expect(field).toHaveAccessibleDescription('Use a number with up to 3 decimals.');
    expect(api.sold).toEqual([]);
    await user.clear(field);
    await user.type(field, '0,25');
    await user.click(within(screen.getByRole('group', { name: 'Olives: Unit' })).getByRole('button', { name: 'kg' }));
    expect(within(screen.getByRole('group', { name: 'Olives' })).getByText('3.00 EUR')).toBeInTheDocument();
    await sold();
    await screen.findByText('Sold: Olives 0.25 kg.');
    expect(amountOf(9)).toBe(650);
  });

  it('asks when the stock is short: it can be recorded all the same, or go back into the order', async () => {
    await open('Vera', '#/sell');
    await tap('Bread', 'Bread', 'Bread', 'Bread');
    expect(await label('Bread')).toBe('Bread, None left, 4 in the order');
    await sold();
    const held = await screen.findByRole('group', { name: 'Bread 4 pcs' });
    expect(held).toHaveTextContent('Bread');
    expect(api.sales.some(({ id }) => id > 4)).toBe(false);
    await user.click(within(held).getByRole('button', { name: 'Back to the order' }));
    expect(screen.getByRole('textbox', { name: 'Bread: Quantity' })).toHaveValue('4');
    await sold();
    await user.click(await button('Record it anyway'));
    expect(await screen.findByText('Sold: Bread 4 pcs. Missing: Bread 1 pcs.')).toBeInTheDocument();
    expect(api.sales.filter(({ id }) => id > 4)).toHaveLength(1);
    expect(amountOf(2)).toBe(0);
  });

  it('keeps the next order when the one before turns out short', async () => {
    await open('Vera', '#/sell');
    let answer = (): void => {};
    await tap('Bread', 'Bread', 'Bread', 'Bread');
    gateway.slowStock.set(bakery, new Promise((resolve) => (answer = resolve)));
    await sold();
    await tap('Roll');
    gateway.slowStock.delete(bakery);
    answer();
    const held = await screen.findByRole('group', { name: 'Bread 4 pcs' });
    expect(screen.getByRole('textbox', { name: 'Roll: Quantity' })).toHaveValue('1');
    await user.click(within(held).getByRole('button', { name: 'Back to the order' }));
    expect(within(order()).getAllByRole('textbox').map((x) => (x as HTMLInputElement).value)).toEqual(['4', '1']);
  });

  it.each([
    ['in the same unit', 'g', '200', '500', '6.00 EUR'],
    ['in another unit', 'kg', '1', '1300', '15.60 EUR'],
  ])('adds what comes back to what was picked of it meanwhile, %s', async (_, unit, typed, sum, price) => {
    api.items = api.items.map((item) => (item.id === 9 ? { ...item, amount: 200 } : item));
    await open('Ana', '#/sell');
    await tap('Olives', 'Olives', 'Olives');
    await sold();
    const held = await screen.findByRole('group', { name: 'Olives 300 g' });
    await tap('Olives');
    const field = () => screen.getByRole('textbox', { name: 'Olives: Quantity' });
    await user.click(within(screen.getByRole('group', { name: 'Olives: Unit' })).getByRole('button', { name: unit }));
    await user.clear(field());
    await user.type(field(), typed);
    await user.click(within(held).getByRole('button', { name: 'Back to the order' }));
    expect(field()).toHaveValue(sum);
    expect(within(screen.getByRole('group', { name: 'Olives: Unit' })).getByRole('button', { name: 'g' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByRole('group', { name: 'Olives' })).getByText(price)).toBeInTheDocument();
    expect(held).not.toBeInTheDocument();
  });

  it('adds up pieces and weight where the product says what a piece weighs', async () => {
    api.items = api.items.map((item) => (item.id === 9 ? { ...item, amount: 50, allowedUnits: ['g', 'kg', 'pcs'], conversions: [{ unit: 'pcs', unitAmount: 1, baseAmount: 60 }] } : item));
    await open('Ana', '#/sell');
    await tap('Olives');
    await sold();
    const held = await screen.findByRole('group', { name: 'Olives 100 g' });
    await tap('Olives');
    const field = () => screen.getByRole('textbox', { name: 'Olives: Quantity' });
    await user.click(within(screen.getByRole('group', { name: 'Olives: Unit' })).getByRole('button', { name: 'pcs' }));
    await user.clear(field());
    await user.type(field(), '2');
    await user.click(within(held).getByRole('button', { name: 'Back to the order' }));
    expect(field()).toHaveValue('220');
  });

  it('leaves what cannot be added up where it is, and says what is wrong with the typed amount', async () => {
    await open('Vera', '#/sell');
    await tap('Bread', 'Bread', 'Bread', 'Bread');
    await sold();
    const held = await screen.findByRole('group', { name: 'Bread 4 pcs' });
    await tap('Bread');
    const field = () => screen.getByRole('textbox', { name: 'Bread: Quantity' });
    await user.type(field(), 'x');
    await user.click(within(held).getByRole('button', { name: 'Back to the order' }));
    expect(field()).toHaveValue('1x');
    expect(field()).toHaveAccessibleDescription('Use a number with up to 3 decimals.');
    await user.clear(field());
    await user.type(field(), '2');
    await user.click(within(held).getByRole('button', { name: 'Back to the order' }));
    expect(field()).toHaveValue('6');
    expect(field()).not.toHaveAccessibleDescription();
  });

  it('says when something is gone, and keeps the rest', async () => {
    await open('Vera', '#/sell');
    await tap('Bread', 'Roll');
    api.items = api.items.filter(({ id }) => id !== 2);
    await sold();
    const held = await screen.findByRole('group', { name: 'Roll 1 pcs' });
    expect(held).toHaveTextContent('Bread');
    await user.click(within(held).getByRole('button', { name: 'Back to the order' }));
    await sold();
    expect(await screen.findByText('Sold: Roll 1 pcs.')).toBeInTheDocument();
  });

  it('finds by name and by barcode, also with a scanner that types', async () => {
    await open('Vera', '#/sell');
    const search = await screen.findByRole('searchbox', { name: 'Search or barcode' });
    await user.type(search, 'flo');
    expect(await tile('Flour')).toBeInTheDocument(); // also what is not for sale
    await user.clear(search);
    await user.type(search, 'cof{Enter}');
    expect(await screen.findByText('Added: Coffee')).toBeInTheDocument();
    expect(search).toHaveValue('');
    await user.type(search, '4006381333931{Enter}');
    expect(await screen.findByText('Added: Roll')).toBeInTheDocument();
    await user.type(search, '96385074{Enter}'); // only the server knows this one
    expect(await screen.findByText('Added: Bread')).toBeInTheDocument();
    await user.type(search, '5449000000996{Enter}');
    expect(await screen.findByText(/^No item has the barcode 5449000000996 yet\./)).toBeInTheDocument();
    await user.type(search, 'zzz');
    expect(await screen.findByText('Nothing here has the name “zzz”.')).toBeInTheDocument();
    expect(within(order()).getAllByRole('group').map((x) => x.getAttribute('aria-label'))).toEqual(['Coffee', 'Roll', 'Bread']);
  });

  it('knows a product by its barcode that was added after the products were read', async () => {
    await open('Ana', '#/sell');
    const search = await screen.findByRole('searchbox', { name: 'Search or barcode' });
    await products();
    api.items = [...api.items, stockItem(10, 'New cake', { amount: 5, sellingPrice: 3, barcodes: ['5449000000996'] })];
    api.barcodes = { ...api.barcodes, '5449000000996': 10 };
    api.failNext.set('getItems', { ok: false, status: 503 }); // what the server said of it is enough
    await user.type(search, '5449000000996{Enter}');
    expect(await screen.findByText('Added: New cake')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'New cake' })).getByText('3.00 EUR')).toBeInTheDocument();
    expect(order()).toHaveTextContent(/Total3\.00\sEUR/);
    expect(order()).not.toHaveTextContent('Without a price');
    expect(await label('New cake')).toBe('New cake, 4 left, 3.00 EUR, 1 in the order');
    online(false);
    await sold();
    expect(await screen.findByText('This sale waits on this device and is sent by itself: New cake 1 pcs.')).toBeInTheDocument();
  });

  it('shows staff no price of a product found by its barcode, and reads the recipes it came with', async () => {
    await open('Vera', '#/sell');
    const search = await screen.findByRole('searchbox', { name: 'Search or barcode' });
    await products();
    api.items = [...api.items, stockItem(10, 'Mocha', { sellingPrice: 3 })];
    api.recipes = [...api.recipes, { id: 4, name: 'Mocha', servings: 1, product: { itemId: 10, quantity: 1, unit: 'pcs', mode: 'toOrder' }, lines: [line(41, 7, 30, 'g')] }];
    api.barcodes = { ...api.barcodes, '5449000000996': 10 };
    await user.type(search, '5449000000996{Enter}');
    await waitFor(async () => expect(await label('Mocha')).toBe('Mocha, Enough for 2, 1 in the order'));
    expect(document.body.textContent).not.toContain('EUR');
    expect(JSON.stringify({ ...localStorage })).not.toContain('sellingPrice');
  });

  it('keeps the name of what is in the order when it goes from the stock', async () => {
    await open('Ana', '#/sell');
    await tap('Bread');
    api.items = api.items.filter(({ id }) => id !== 2);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(within(order()).getByText('Without a price: Bread')).toBeInTheDocument());
    expect(screen.getByRole('group', { name: 'Bread' })).toBeInTheDocument();
    await sold();
    expect(await within(order()).findByText(/Bread/)).toBeInTheDocument();
    expect(order()).not.toHaveTextContent('Item 2');
  });

  it('counts what was sold just now for the order of the tiles from the next time on, and not what was undone', async () => {
    await open('Vera', '#/sell');
    expect(await names()).toEqual(['Bread', 'Roll', 'Coffee', 'Latte', 'Olives']);
    api.failNext.set('getSales', { ok: false, status: 503 }); // the next look has only what this device counted
    await tap('Latte', 'Latte');
    await sold();
    await screen.findByText(/^Sold: Latte 2 pcs\./);
    expect(await names()).toEqual(['Bread', 'Roll', 'Coffee', 'Latte', 'Olives']); // nothing moves under a finger
    await goTo('Make');
    await goTo('Sell');
    expect(await names()).toEqual(['Bread', 'Roll', 'Latte', 'Coffee', 'Olives']);
    api.failNext.set('getSales', { ok: false, status: 503 });
    await user.click(within(order()).getByRole('button', { name: 'Undo' }));
    await screen.findByText(/^The sale was undone: Latte 2 pcs\./);
    await goTo('Make');
    await goTo('Sell');
    expect(await names()).toEqual(['Bread', 'Roll', 'Coffee', 'Latte', 'Olives']);
  });

  it('scans several barcodes in a row, with the number to type where there is no camera', async () => {
    await open('Vera', '#/sell');
    await user.click(await button('Scan a barcode'));
    const dialog = await screen.findByRole('dialog', { name: 'Scan a barcode' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Barcode number' }), '4006381333931{Enter}');
    expect(await within(dialog).findByText('Added: Roll')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(within(order()).getByRole('group', { name: 'Roll' })).toBeInTheDocument();
  });

  it('has the order of the tiles that the owner sets on this device, for whoever sells there', async () => {
    const page = await open('Ana', '#/sell');
    await products();
    await user.click(await button('Arrange'));
    await user.click(await button('Latte: to the front'));
    await user.click(await button('Bread: later'));
    expect(await button('Bread: later')).toHaveFocus();
    expect(screen.getAllByRole('listitem').slice(-5).map((x) => x.textContent)).toEqual(['Latte', 'Roll', 'Bread', 'Coffee', 'Olives']);
    await user.click(await button('Done'));
    expect(await names()).toEqual(['Latte', 'Roll', 'Bread', 'Coffee', 'Olives']);
    expect(await page.session.signOut()).toBeNull();
    page.close();

    const next = await open('Vera', '#/sell');
    expect(await names()).toEqual(['Latte', 'Roll', 'Bread', 'Coffee', 'Olives']);
    expect(screen.queryByRole('button', { name: 'Arrange' })).not.toBeInTheDocument();
    next.close();

    await open('Ana', '');
    await goTo('Sell'); // someone else begins at the start
    await products();
    await user.click(await button('Arrange'));
    await user.click(await button('The most sold first'));
    await user.click(await button('Done'));
    expect(await names()).toEqual(['Bread', 'Roll', 'Coffee', 'Latte', 'Olives']);
  });

  it('keeps the screen on while it is open, and asks again when the page is back', async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({ released: request.mock.calls.length === 1, release }) as unknown as WakeLockSentinel);
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    try {
      await open('Vera', '#/sell');
      await products();
      expect(request).toHaveBeenCalledExactlyOnceWith('screen');
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
      await goTo('Make');
      await waitFor(() => expect(release).toHaveBeenCalled());
    } finally {
      Reflect.deleteProperty(navigator, 'wakeLock');
    }
  });
});

describe('without a connection', () => {
  it('keeps sales on the device, on every page and after a reload, and sends them in order', async () => {
    const page = await open('Vera', '#/sell');
    await tap('Roll');
    online(false);
    await sold();
    expect(await screen.findByText('This sale waits on this device and is sent by itself: Roll 1 pcs.')).toBeInTheDocument();
    await tap('Coffee', 'Coffee');
    await sold();
    await waitFor(async () => expect(await waitingStrip()).toHaveTextContent('2 sales wait on this device.'));
    expect(screen.getByText(/^The server cannot be reached\. They are sent by themselves/)).toBeInTheDocument();
    expect(await label('Coffee')).toBe('Coffee, Enough for 3'); // what waits is not there any more
    await goTo('Today');
    expect(await waitingStrip()).toBeInTheDocument();
    page.close();

    await open('Vera', '#/sell');
    expect(await screen.findByText(/^No connection to the server\. These are the products and amounts of /)).toBeInTheDocument();
    expect(await label('Roll')).toBe('Roll, 7 left');
    await user.click(await button('Show'));
    expect(within(screen.getByRole('list', { name: 'Sales on this device' })).getAllByRole('listitem').map((x) => x.querySelector('p')?.textContent)).toEqual(['Roll 1 pcs', 'Coffee 2 pcs']);
    expect(api.sales).toHaveLength(4);
    online(true);
    await waitFor(() => expect(screen.queryByText(/on this device\.$/)).not.toBeInTheDocument());
    expect(api.sales.slice(0, 2).map(({ items }) => items[0].name)).toEqual(['Coffee', 'Roll']); // newest first
    expect(amountOf(1)).toBe(7);
  });

  it('says later what was missing, when nobody could be asked', async () => {
    await open('Vera', '#/sell');
    await tap('Bread', 'Bread', 'Bread', 'Bread');
    online(false);
    await sold();
    await waitingStrip();
    await tap('Roll');
    await sold();
    await waitFor(async () => expect(await waitingStrip()).toHaveTextContent('2 sales wait'));
    online(true);
    expect(await screen.findByText('Sent later and recorded, although the stock did not cover it. Missing: Bread 1 pcs.')).toBeInTheDocument();
    expect(await screen.findByText('Sold: Roll 1 pcs.')).toBeInTheDocument();
    expect(api.sales.filter(({ id }) => id > 4)).toHaveLength(2);
  });

  it('undoes one that waits: it is never sent', async () => {
    await open('Vera', '#/sell');
    await tap('Roll');
    online(false);
    await sold();
    await waitingStrip();
    await tap('Bread');
    await sold();
    await waitFor(async () => expect(await waitingStrip()).toHaveTextContent('2 sales wait'));
    await user.click(within(order()).getByRole('button', { name: 'Undo' })); // the last one
    expect(await screen.findByText('The sale was undone: Bread 1 pcs.')).toBeInTheDocument();
    await user.click(await button('Show'));
    await user.click(await button('Undo – Roll 1 pcs'));
    online(true);
    await waitFor(() => expect(screen.queryByText(/on this device\.$/)).not.toBeInTheDocument());
    expect(api.items.map(({ amount }) => amount).slice(0, 2)).toEqual([8, 3]);
    expect(api.sales.filter(({ id, undoneAt }) => id > 4 && undoneAt === null)).toEqual([]);
  });

  it('counts one whose answer was lost once', async () => {
    await open('Vera', '#/sell');
    await tap('Roll', 'Roll');
    api.loseNext.add('createSale');
    await sold();
    await waitFor(async () => expect(await waitingStrip()).toHaveTextContent('1 sale waits on this device.'));
    await user.click(await button('Send now'));
    expect(await screen.findByText('Sold: Roll 2 pcs.')).toBeInTheDocument();
    expect(api.sales.filter(({ id }) => id > 4)).toHaveLength(1);
    expect(amountOf(1)).toBe(6);
  });

  it('warns before signing out, in both apps, and then nothing of it is left', async () => {
    const page = await open('Boris', '#/sell');
    await tap('Roll');
    gateway.refusing = null;
    api.failNext.set('createSale', { ok: false, status: 503 });
    await sold();
    await waitingStrip();
    api.failNext.set('createSale', { ok: false, status: 503 });
    expect(await page.session.unsent()).toBe(1);
    page.close();
    const family = await signInAs('Boris');
    expect(await family.account.unsent()).toBe(1);
    family.close();

    api.createSale = async () => ({ ok: false, status: 503 });
    await open('Boris', '#/team');
    await user.click(await button('Sign out'));
    expect(await screen.findByText('1 change has not been sent yet and will be lost.')).toBeInTheDocument();
    await confirm('Sign out');
    await button('Test sign-in');
    const id = gateway.accountId('Boris');
    await waitFor(async () => expect((await indexedDB.databases()).filter(({ name }) => name?.includes(id))).toEqual([]));
    expect(Object.keys({ ...localStorage }).filter((key) => key.includes(id))).toEqual([]);
  });
});

describe('staff', () => {
  it('see no price anywhere, and ask for nothing that is not for them', async () => {
    await open('Vera', '#/sell');
    await tap('Roll');
    await sold();
    await screen.findByText('Sold: Roll 1 pcs.');
    await goTo('Make');
    await tile('Roll');
    expect(document.body.textContent).not.toMatch(/EUR|Total/);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/sellingPrice|otherCost/);
    const asked = gateway.calls.map(({ path }) => path.split('/inventory/api/')[1]).filter((path) => path !== undefined);
    expect(asked.filter((path) => !/^(Items|recipes|sales|batches)$/.test(path))).toEqual([]);
  });

  it('do not see the prices of an earlier role either, also offline', async () => {
    const page = await open('Boris', '#/sell');
    expect(await label('Roll')).toBe('Roll, 8 left, 0.50 EUR');
    gateway.setMember(bakery, 'Boris', 'staff');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(async () => expect(await label('Roll')).toBe('Roll, 8 left'));
    page.close();
    gateway.checkme.online = false;
    await open('Boris', '#/sell');
    expect(await label('Roll')).toBe('Roll, 8 left');
  });

  it('are told when the server does not let them yet', async () => {
    gateway.counters.delete(bakery);
    await open('Vera', '#/sell');
    expect(await screen.findByText('Staff cannot open this here yet. Ask an owner.')).toBeInTheDocument();
    expect(await button('Try again')).toBeInTheDocument();
  });
});

describe('Make', () => {
  const batchDialog = () => screen.findByRole('dialog', { name: 'Made a batch' });

  it('says what is missing for the next ones, for the usual number and for the one typed', async () => {
    await open('Vera', '#/make');
    expect(await label('Roll')).toBe('Roll, 8 left, For 20 more you still need 300 g of Flour.');
    expect(within(await screen.findByRole('list', { name: 'What you make' })).getAllByRole('button')).toHaveLength(1);
    await tap('Roll');
    const good = await within(await batchDialog()).findByRole('textbox', { name: 'How many good ones (pcs)' });
    expect(good).toHaveAccessibleDescription('For 20 more you still need 300 g of Flour.');
    await user.clear(good);
    await user.type(good, '8');
    expect(good).not.toHaveAccessibleDescription();
    await user.clear(good);
    await user.type(good, '10');
    expect(good).toHaveAccessibleDescription('For 10 more you still need 50 g of Flour.');
  });

  it('records good and failed ones, what they used and until when they last, and can be undone', async () => {
    await open('Vera', '#/make');
    await tap('Roll');
    const dialog = await batchDialog();
    const good = await within(dialog).findByRole('textbox', { name: 'How many good ones (pcs)' });
    await user.clear(good);
    await user.type(good, '6');
    await user.click(within(dialog).getByRole('button', { name: 'Some failed' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'How many failed (pcs)' }), '1');
    expect(within(dialog).getByRole('textbox', { name: /^Flour/ })).toHaveValue('175');
    await user.click(within(dialog).getByRole('button', { name: '3 days' }));
    await user.click(within(dialog).getByRole('button', { name: 'Record the batch' }));
    expect(await screen.findByText('Made: Roll 6 pcs, 1 pcs failed. Used: Flour 175 g, Yeast 3.5 g.')).toBeInTheDocument();
    expect(api.made).toMatchObject([{ request: { recipeId: 1, good: 6, failed: 1, expiresOn: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) as string } }]);
    await waitFor(async () => expect(await label('Roll')).toBe('Roll, 14 left, For 20 more you still need 475 g of Flour.'));
    await user.click(await button('Undo'));
    expect(await screen.findByText('The batch was undone: Roll 6 pcs, 1 pcs failed.')).toBeInTheDocument();
    expect(amountOf(5)).toBe(200);
  });

  it('says how many more there is material for', async () => {
    api.items = api.items.map((item) => (item.id === 5 ? { ...item, amount: 2000 } : item));
    await open('Ana', '#/make');
    expect(await label('Roll')).toBe('Roll, 8 left, Enough for 80 more');
  });

  it('leads owners to the recipes when nothing is made ahead, and staff to an owner', async () => {
    api.recipes = [];
    const page = await open('Ana', '#/make');
    expect(await screen.findByRole('link', { name: 'Open the recipes' })).toHaveAttribute('href', '/#/inventory/recipes');
    page.close();
    await open('Vera', '');
    await goTo('Make');
    expect(await screen.findByText(/^Nothing is made for stock yet\. An owner has to note first/)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('link', { name: 'Open the recipes' })).not.toBeInTheDocument();
  });
});

it('has the last sales and batches, with who made them, to undo an earlier one', async () => {
  await open('Vera', '#/sell');
  await tap('Roll');
  await sold();
  await screen.findByText('Sold: Roll 1 pcs.');
  await user.click(await screen.findByRole('link', { name: 'Last sales and batches' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Sell' })).toBeInTheDocument();
  await user.click(await button(/^Undo – Sold: Roll 1 pcs\./));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Undo' }));
  expect(await screen.findByText('The sale was undone: Roll 1 pcs.')).toBeInTheDocument();
  await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Sell' }));
  expect(await label('Roll')).toBe('Roll, 8 left');
});

it('shows an example and where to begin while there is nothing', async () => {
  api.items = [];
  api.recipes = [];
  await open('Ana', '#/sell');
  expect(await screen.findByText('For example: 3 pieces of one thing and 1 of another.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open the stock' })).toHaveAttribute('href', '/#/inventory/stock');
});

describe.each(languages)('in %s', (language) => {
  it('has words for everything', async () => {
    localStorage.setItem(languageKey, language);
    await open('Ana', '#/sell');
    const seen: string[] = [];
    const look = (): void => {
      const labels = [...document.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label'));
      seen.push(document.body.textContent ?? '', ...labels.map(String));
    };
    await tap('Bread', 'Bread', 'Bread', 'Bread');
    look();
    const [press] = within(screen.getAllByRole('region')[0]).getAllByRole('button').slice(-1);
    await user.click(press);
    await screen.findByRole('group', { name: /^Bread 4/ });
    look();
    online(false);
    await tap('Roll');
    await user.click(press);
    await screen.findByText((_, x) => x?.tagName === 'STRONG' && /^1 /.test(x.textContent ?? ''));
    look();
    await user.click(within(screen.getByRole('navigation')).getAllByRole('link')[2]);
    await tap('Roll');
    await screen.findByRole('dialog');
    look();
    expect(seen.join('\n')).not.toMatch(/\b(business|inventory|scan|amount|unit|edit|common|account)\.[a-z]/);
    // An open dialog goes one step back in the history when it goes away, which would come in the middle of the next test.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(window.history.state).toBeFalsy());
  });
});
