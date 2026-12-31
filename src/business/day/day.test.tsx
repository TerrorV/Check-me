// The pages Today and Team of the portal (CM-138) with a fake gateway: for an owner, a member and staff.
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readHousehold } from '../../account/accountStorage';
import type { Batch, Recipe, Sale } from '../../inventory/client';
import { dayAfter } from '../../inventory/expiry';
import { languageKey } from '../../i18n/languages';
import { dayOf } from '../../receipts/day';
import { button, freshBrowserPerTest, gateway, goTo, openPortal, user } from '../../test/accountPages';
import { FakeInventoryApi, stockItem } from '../../test/fakeInventory';
import { businessLanguages } from '../texts';

freshBrowserPerTest();
await businessLanguages.load('en');

const groceries = '254aff23-20dd-4438-a07c-1569d28eb70e';
const tools = '354aff23-20dd-4438-a07c-1569d28eb70e';
const today = dayOf(new Date());
const line = (id: number, itemId: number, quantity: number, unit: string) => ({ id, itemId, quantity, unit });
const rolls: Recipe = { id: 1, name: 'Rolls', servings: 1, product: { itemId: 1, quantity: 20, unit: 'pcs', mode: 'forStock' }, lines: [line(11, 3, 500, 'g')] };
const ago = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString();
const sale = (id: number, itemId: number, name: string, quantity: number, part: Partial<Sale> = {}): Sale => ({
  ...{ id, createdAt: ago(0), memberId: null, undoneAt: null, undoneByMemberId: null, missing: [] },
  items: [{ itemId, quantity, unit: 'pcs', name, recipeId: null, lines: [{ itemId, quantity, unit: 'pcs', baseUnit: 'pcs', taken: quantity, missing: 0 }] }],
  ...part,
});
const batch = (id: number, good: number, failed: number, part: Partial<Batch> = {}): Batch => ({
  ...{ id, createdAt: ago(0), memberId: null, undoneAt: null, undoneByMemberId: null, recipeName: 'Rolls', itemId: 1, good, failed, unit: 'pcs', expiresOn: null, lines: [] },
  ...part,
});

let bakery = '';
let api: FakeInventoryApi;
beforeEach(() => {
  bakery = gateway.business('Rye & Co', ['Ana', 'Boris', 'Vera'], { Vera: 'staff' });
  api = new FakeInventoryApi({
    items: [
      stockItem(1, 'Roll', { amount: 8, sellingPrice: 0.5, reorderThreshold: 10, madeBy: { recipeId: 1, recipeName: 'Rolls', mode: 'forStock' } }),
      stockItem(2, 'Jam', { amount: 6 }),
      stockItem(3, 'Flour', { baseUnit: 'g', amount: 200, reorderThreshold: 1000 }),
      stockItem(4, 'Milk', { baseUnit: 'l', amount: 4, portions: [{ expiresAt: dayAfter(today, 2), amount: 3 }, { expiresAt: dayAfter(today, 20), amount: 1 }] }),
      stockItem(5, 'Yeast', { baseUnit: 'g', amount: 40 }),
    ],
    recipes: [rolls],
    sales: [sale(2, 1, 'Roll', 12), sale(1, 2, 'Jam', 1)],
    batches: [batch(1, 18, 2)],
  });
  api.runsOut = { 5: dayAfter(today, 3) };
  gateway.counters.set(bakery, api);
});

async function open(as: 'Ana' | 'Boris' | 'Vera', hash = '#/today') {
  gateway.signIn(as);
  const page = openPortal(hash);
  await screen.findByRole('navigation');
  return page;
}
const plain = (text: string | null | undefined): string => (text ?? '').replaceAll(' ', ' ');
const card = (name: string) => screen.findByRole('region', { name });
/** Each row of a card as its texts, one after the other. */
const rows = async (name: string) =>
  within(await card(name))
    .queryAllByRole('listitem')
    .map((row) => [...row.querySelectorAll('span, a, div')].filter((x) => x.children.length === 0 && x.textContent !== '').map((x) => plain(x.textContent)));
const showsRows = (name: string, expected: unknown) => waitFor(async () => expect(await rows(name)).toEqual(expected));
const onList = (id: string) => gateway.checkme.items(id).map(({ name, state }) => [name, state]);
const comeBack = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));

describe('Today, for an owner', () => {
  it('has what was sold with what came in, what was made, what to make, to buy and to use soon', async () => {
    await open('Ana');
    await showsRows('Sold today', [
      ['Jam', 'Without a selling price: 1', '1'],
      ['Roll', '6.00 EUR', '12'],
    ]);
    expect(await card('Sold today')).toHaveTextContent('At least 6.00 EUR came in. Some of it was sold without a selling price.');
    expect(await rows('Made today')).toEqual([['Roll', '2 failed', '18']]);
    expect(await rows('What to make next')).toEqual([['Roll', '8 left', 'You want at least 10', 'For 20 more you still need 300 g of Flour.']]);
    const buy = await rows('What to buy');
    expect(buy.map((row) => row.slice(0, 3))).toEqual([
      ['Yeast', '40 g left', expect.stringMatching(/^Runs out around .+ \(in 3 days\)$/)],
      ['Flour', '200 g left', 'Low at 1,000 g'],
    ]);
    expect(await rows('What to use soon')).toEqual([['Milk', expect.stringMatching(/^3 l · best before .+ \(in 2 days\)$/)]]);
    expect(within(await card('What to buy')).getByRole('link', { name: 'Flour' })).toHaveAttribute('href', '#/stock/3');
    expect(within(await card('What to make next')).getByRole('link', { name: 'Roll' })).toHaveAttribute('href', '#/make');
  });

  it('puts all there is to buy on the list that feeds the stock, in one tap, once', async () => {
    gateway.list(tools, bakery, [], { name: 'Tools' });
    gateway.list(groceries, bakery, ['flour'], { name: 'Supplies', feedsInventory: true });
    const page = await open('Boris');
    await showsRows('What to buy', [
      ['Yeast', '40 g left', expect.anything()],
      ['Flour', '200 g left', 'Low at 1,000 g', 'On the list'],
    ]);
    expect(screen.getByRole('combobox', { name: 'List' })).toHaveTextContent('Supplies');
    await user.click(await button('Put on the list: Yeast'));
    expect(await screen.findByText('On the list “Supplies”: Yeast.')).toBeInTheDocument();
    expect(onList(groceries)).toEqual([['flour', 'outstanding'], ['Yeast', 'outstanding']]);
    expect(onList(tools)).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Put / })).not.toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Open the list' });
    expect(link).toHaveAttribute('href', `/#/l/${groceries}`);
    page.session.prepareFamily(page.session.getState().business); // what a click on it does first
    expect(readHousehold(gateway.accountId('Boris'))).toBe(bakery);
  });

  it('takes another list of the business, and says what is on that one', async () => {
    gateway.list(tools, bakery, ['Yeast'], { name: 'Tools' });
    gateway.list(groceries, bakery, [], { name: 'Supplies', feedsInventory: true });
    await open('Ana');
    await user.click(await button('Put all 2 items on the list'));
    expect(await screen.findByText('On the list “Supplies”: Yeast and Flour.')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'List' }));
    await user.click(await screen.findByRole('option', { name: 'Tools' }));
    await user.click(await button('Put on the list: Flour'));
    expect(await screen.findByText('On the list “Tools”: Flour.')).toBeInTheDocument();
    expect(onList(tools)).toEqual([['Yeast', 'outstanding'], ['Flour', 'outstanding']]);
  });

  it('makes the first list of the business, one, however often it takes', async () => {
    gateway.list(tools, bakery, [], { ended: true });
    await open('Ana');
    expect(await screen.findByText(/^The business has no list yet\./)).toBeInTheDocument();
    gateway.loseAnswerTo = /^PUT .+\/documents\//;
    await user.click(await button('Put all 2 items on the list'));
    expect(await screen.findByText(/^The server cannot be reached\./)).toBeInTheDocument();
    await user.click(await button('Put all 2 items on the list'));
    expect(await screen.findByText('On the list “Shopping list”: Yeast and Flour.')).toBeInTheDocument();
    const lists = gateway.documentsOf(bakery).filter(({ ended }) => !ended);
    expect(lists).toMatchObject([{ kind: 'list', name: 'Shopping list', access: 'members', feedsInventory: true }]);
    expect(onList(lists[0].id)).toEqual([['Yeast', 'outstanding'], ['Flour', 'outstanding']]);
  });

  it.each([
    ['en', /^Put all/, 'There is no room for another list or store: there are as many as there can be. Those that have ended count too. Use one of those you have.'],
    ['bg', /^Добави всичките/, 'Няма място за още един списък или магазин: вече са толкова, колкото може да има. Броят се и закритите. Използвай някой от тези, които имаш.'],
    ['es', /^Poner los/, 'No cabe otra lista ni otra tienda: ya hay tantas como puede haber. Las cerradas también cuentan. Usa una de las que tienes.'],
  ] as const)('says in %s that there is no room for a first list', async (language, put, text) => {
    localStorage.setItem(languageKey, language);
    await open('Ana');
    gateway.refusing = { call: /^PUT .+\/documents\//, status: 409, code: 'too_many_documents' };
    await user.click(await button(put));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('does not lead to the list before everything is on it: leaving the page would end that call', async () => {
    const answer = gateway.fetch;
    let go = (): void => undefined;
    const held = new Promise<void>((resolve) => (go = resolve));
    vi.spyOn(gateway, 'fetch').mockImplementation(async (request) => {
      if (request.method === 'POST' && request.url.includes('/api/v2/lists')) {
        await held;
      }
      return answer(request);
    });
    await open('Ana');
    await user.click(await button('Put all 2 items on the list'));
    const link = await screen.findByRole('link', { name: 'Open the list' });
    expect(link).toHaveAttribute('aria-disabled', 'true');
    go();
    expect(await screen.findByText('On the list “Shopping list”: Yeast and Flour.')).toBeInTheDocument();
    expect(link).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('stays as it was without a connection, and says so', async () => {
    await open('Ana');
    await showsRows('Made today', [['Roll', '2 failed', '18']]);
    gateway.checkme.online = false;
    comeBack();
    expect(await screen.findByText(/^No connection to the server\./)).toBeInTheDocument();
    expect(await rows('Made today')).toEqual([['Roll', '2 failed', '18']]);
    gateway.checkme.online = true;
    api.batches = [batch(2, 10, 0), ...api.batches];
    comeBack();
    await showsRows('Made today', [['Roll', '2 failed', '28']]);
    expect(screen.queryByText(/^No connection to the server\./)).not.toBeInTheDocument();
  });

  it('says why the day could not be read, and reads it again', async () => {
    api.failNext.set('getToday', { ok: false, status: 500 });
    await open('Ana');
    expect((await screen.findAllByText(/^What was sold and made today could not be read\./)).length).toBeGreaterThan(0);
    await showsRows('What to make next', [['Roll', '8 left', 'You want at least 10', 'For 20 more you still need 300 g of Flour.']]); // the products are there
    await user.click(await button('Try again'));
    await showsRows('Made today', [['Roll', '2 failed', '18']]);
  });

  it('begins with the stock in a business that has nothing yet', async () => {
    api.items = [];
    api.recipes = [];
    api.sales = [];
    api.batches = [];
    await open('Ana');
    expect(await screen.findByText('There is nothing to sell yet. Add your products to the stock first.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the stock' })).toHaveAttribute('href', '#/stock');
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('follows a sale and a batch of this device', async () => {
    await open('Ana', '#/make');
    await user.click(await screen.findByRole('button', { name: /^Roll/ }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByRole('textbox', { name: /^How many good ones/ }));
    await user.type(within(dialog).getByRole('textbox', { name: /^How many good ones/ }), '8');
    await user.click(within(dialog).getByRole('button', { name: 'Record the batch' }));
    await waitFor(() => expect(api.batches).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await goTo('Today');
    await showsRows('Made today', [['Roll', '2 failed', '26']]);
  });

  it('counts a sale that waits for a connection in what is left, and says that it is not in the day yet', async () => {
    await open('Ana', '#/sell');
    await user.click(await screen.findByRole('button', { name: /^Roll/ }));
    gateway.checkme.online = false;
    await user.click(await button('Sold'));
    await goTo('Today');
    expect(await screen.findByText(/^The sales that wait on this device/)).toBeInTheDocument();
    expect((await rows('What to make next'))[0][1]).toBe('7 left');
    gateway.checkme.online = true;
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(async () => expect((await rows('Sold today')).find(([name]) => name === 'Roll')?.at(-1)).toBe('13'));
    expect(screen.queryByText(/^The sales that wait/)).not.toBeInTheDocument();
  });

  it.each([
    ['bg', 'Днес', 'Продадено днес', 'Какво да се направи сега', 'Какво да се купи', 'Поне 6,00 EUR'],
    ['es', 'Hoy', 'Vendido hoy', 'Qué hacer ahora', 'Qué comprar', 'al menos 6,00 EUR'],
  ])('speaks %s', async (language, place, sold, make, buy, cameIn) => {
    localStorage.setItem(languageKey, language);
    await open('Ana');
    expect(await screen.findByRole('heading', { level: 1, name: place })).toBeInTheDocument();
    await waitFor(async () => expect(plain((await card(sold)).textContent).toLowerCase()).toContain(cameIn.toLowerCase()));
    expect(await card(make)).toHaveTextContent('Flour');
    expect(await card(buy)).toHaveTextContent('Yeast');
  });
});

describe('Today, for staff', () => {
  it('has the same day without money, and what runs low without the lists', async () => {
    gateway.list(groceries, bakery, [], { feedsInventory: true });
    await open('Vera');
    await showsRows('Sold today', [['Jam', '1'], ['Roll', '12']]);
    expect(await rows('Made today')).toEqual([['Roll', '2 failed', '18']]);
    expect(await rows('What to make next')).toHaveLength(1);
    expect(await rows('What to buy')).toEqual([['Flour', '200 g left', 'Low at 1,000 g']]); // the estimate of the yeast is not theirs
    expect(await rows('What to use soon')).toHaveLength(1);
    expect(screen.getByRole('main')).not.toHaveTextContent(/EUR|price|came in/);
    expect(screen.queryByRole('button', { name: /list/ })).not.toBeInTheDocument();
    expect(gateway.calls.filter(({ path }) => /documents|\/lists|business|insights/.test(path))).toEqual([]);
  });

  it('whoever becomes staff loses the money that was on the page', async () => {
    await open('Boris');
    await showsRows('Sold today', [['Jam', 'Without a selling price: 1', '1'], ['Roll', '6.00 EUR', '12']]);
    gateway.setMember(bakery, 'Boris', 'staff');
    comeBack();
    await showsRows('Sold today', [['Jam', '1'], ['Roll', '12']]);
    expect(screen.getByRole('main')).not.toHaveTextContent(/EUR/);
  });
});

describe('Team', () => {
  const recent = () => screen.findByRole('region', { name: 'Who did what lately' });

  it.each(['Ana', 'Vera'] as const)('says to %s who did what in the last seven days, without a price', async (as) => {
    const [ana, vera] = ['Ana', 'Vera'].map((name) => gateway.accountId(name));
    api.sales = [
      sale(5, 1, 'Roll', 2, { memberId: vera }),
      sale(4, 1, 'Roll', 3, { memberId: vera, createdAt: ago(1), undoneAt: ago(1) }),
      sale(3, 2, 'Jam', 1, { memberId: 'somebody who left', createdAt: ago(3) }),
      sale(2, 1, 'Roll', 99, { memberId: ana, createdAt: ago(9) }),
    ];
    api.batches = [batch(1, 18, 2, { memberId: ana, createdAt: ago(2) })];
    await open(as, '#/team');
    const you = (name: string): string => (name === as ? `${name} (you)` : name);
    const people = await waitFor(async () => {
      const list = within(await recent()).getAllByRole('list')[0];
      return [...list.children].map((x) => plain(x.textContent));
    });
    expect(people).toEqual([
      expect.stringMatching(new RegExp(`^${you('Vera').replace(/[()]/g, '\\$&')}1 sale.+ · Roll 2 pcs.+ · Roll 3 pcs · Undone$`)),
      expect.stringMatching(new RegExp(`^${you('Ana').replace(/[()]/g, '\\$&')}1 batch.+ · Roll 18 pcs, 2 pcs failed$`)),
      expect.stringMatching(/^A former member1 sale.+ · Jam 1 pcs$/),
    ]);
    expect(await recent()).not.toHaveTextContent(/EUR|99/);
    expect(within(await recent()).getByRole('link', { name: 'All sales and batches' })).toHaveAttribute('href', '#/sell/last');
  });

  it('has the people also when it cannot be said what they did, and tries again', async () => {
    api.failNext.set('getSales', { ok: false, status: 500 });
    await open('Ana', '#/team');
    expect(await screen.findByText('Who did what could not be read.')).toBeInTheDocument();
    expect((await screen.findAllByText(/^Boris/)).length).toBeGreaterThan(0);
    api.sales = [];
    api.batches = [];
    await user.click(within(await recent()).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing was sold or made in the last 7 days.')).toBeInTheDocument();
  });
});
