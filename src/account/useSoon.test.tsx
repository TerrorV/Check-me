// "Use soon" (CM-131) on the page with the lists, in the whole app with a fake gateway and in every language. The dates of
// an item and how they are chosen: src/inventory/expiry.test.tsx. Today is Wednesday, 30 December 2026.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import type { StockItem } from '../inventory/client';
import { freshBrowserPerTest, gateway, openPage, signInAs, user } from '../test/accountPages';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';

const words = {
  en: {
    ...{ title: 'Use soon', used: 'Used it', discard: 'Thrown away', all: 'Show all (4)', record: 'Record' },
    rows: [
      'Bread1 pcs · best before Dec 29, 2026 (yesterday)',
      'Milk2 l · best before Dec 30, 2026 (today)1 l · best before Jan 2, 2027 (in 3 days)Kept in Fridge',
      'Yoghurt4 pcs · best before Jan 6, 2027 (in 7 days)',
    ],
    ...{ quantity: 'How much (l)', now: '2 l · best before Dec 30, 2026 (today)' },
    usedNotice: 'Used: Milk, 2 l.',
    discardNotice: 'Thrown away: Milk, 0.5 l.',
    ...{ missing: 'Enter the quantity.', tooMuch: 'Milk: only 1 l with this date.' },
    ...{ again: 'Try again', dates: 'Best before', left: ['Dec 30, 2026 (today): 2 l', 'Jan 2, 2027 (in 3 days): 1 l'] },
  },
  bg: {
    ...{ title: 'Използвай скоро', used: 'Използвано', discard: 'Изхвърлено', all: 'Покажи всички (4)', record: 'Запиши' },
    rows: [
      'Bread1 бр. · най-добър до 29.12.2026 г. (вчера)',
      'Milk2 л · най-добър до 30.12.2026 г. (днес)1 л · най-добър до 2.01.2027 г. (след 3 дни)Място: Fridge',
      'Yoghurt4 бр. · най-добър до 6.01.2027 г. (след 7 дни)',
    ],
    ...{ quantity: 'Колко (л)', now: '2 л · най-добър до 30.12.2026 г. (днес)' },
    usedNotice: 'Използвано: Milk, 2 л.',
    discardNotice: 'Изхвърлено: Milk, 0,5 л.',
    ...{ missing: 'Въведи количество.', tooMuch: 'Milk: с тази дата има само 1 л.' },
    ...{ again: 'Опитай пак', dates: 'Най-добър до', left: ['30.12.2026 г. (днес): 2 л', '2.01.2027 г. (след 3 дни): 1 л'] },
  },
  es: {
    ...{ title: 'Usar pronto', used: 'Usado', discard: 'Tirado', all: 'Mostrar todos (4)', record: 'Registrar' },
    rows: [
      'Bread1 ud. · consumo preferente: 29 dic 2026 (ayer)',
      'Milk2 l · consumo preferente: 30 dic 2026 (hoy)1 l · consumo preferente: 2 ene 2027 (dentro de 3 días)Lugar: Fridge',
      'Yoghurt4 uds. · consumo preferente: 6 ene 2027 (dentro de 7 días)',
    ],
    ...{ quantity: 'Cuánto (l)', now: '2 l · consumo preferente: 30 dic 2026 (hoy)' },
    usedNotice: 'Usado: Milk, 2 l.',
    discardNotice: 'Tirado: Milk, 0,5 l.',
    ...{ missing: 'Escribe la cantidad.', tooMuch: 'Milk: con esta fecha solo hay 1 l.' },
    ...{ again: 'Reintentar', dates: 'Consumo preferente', left: ['30 dic 2026 (hoy): 2 l', '2 ene 2027 (dentro de 3 días): 1 l'] },
  },
} as const;

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const milk = stockItem(1, 'Milk', {
  ...{ baseUnit: 'l', amount: 3.5, locations: [{ id: 10, name: 'Fridge' }] },
  portions: [{ expiresAt: '2026-12-30', amount: 2 }, { expiresAt: '2027-01-02', amount: 1 }, { expiresAt: null, amount: 0.5 }],
});
const one = (id: number, name: string, expiresAt: string, amount = 1): StockItem => stockItem(id, name, { amount, portions: [{ expiresAt, amount }] });
const bread = one(2, 'Bread', '2026-12-29');
const yoghurt = one(3, 'Yoghurt', '2027-01-06', 4);
const eggs = one(4, 'Eggs', '2027-01-06', 6);
const rice = one(5, 'Rice', '2027-01-07');

freshBrowserPerTest();

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => Promise.all([import('../inventory/InventorySection'), import('../inventory/InventoryLines'), ...languages.map(loadLanguage)]));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) });
});

afterEach(() => {
  vi.useRealTimers();
});

const asked = () => gateway.calls.filter(({ path }) => path.includes('/inventory/api/expiring')).length;
/** Long enough for a card that is not to come. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
const plain = (x: Element) => x.textContent?.replace(/\s+/g, ' ');

/** Ana in Home, with these items in stock; without a list that feeds the inventory. */
async function openHome(items: StockItem[] | null) {
  const home = gateway.household('Home', ['Ana']);
  gateway.list(listId, home, ['milk'], { feedsInventory: false });
  const api = new FakeInventoryApi({ items: items ?? [], hasDates: true });
  if (items !== null) {
    gateway.dated.set(home, api);
  }
  await signInAs('Ana');
  act(() => void (window.location.hash = '#/lists'));
  await screen.findByRole('link', { name: /^Groceries/ });
  return api;
}

describe.each(languages)('what to use soon, in %s', (language) => {
  const w = words[language];
  /** The line of the block above the lists, with what is behind it. */
  const card = async () => {
    const line = await screen.findByRole('region', { name: w.title });
    const closed = within(line).queryByRole('button', { expanded: false });
    if (closed !== null) {
      await user.click(closed);
    }
    return line;
  };
  const tap = async (action: string, name: string) => user.click(within(await card()).getByRole('button', { name: `${action}: ${name}` }));
  const dialog = () => screen.findByRole('dialog');
  const record = async () => user.click(within(await dialog()).getByRole('button', { name: w.record }));

  beforeEach(() => localStorage.setItem(languageKey, language));

  it('shows on the page with the lists, the oldest first, with a way to the item', async () => {
    await openHome([rice, yoghurt, milk, bread]);
    const found = await card();
    expect(within(found).getByRole('heading', { level: 3, name: `${w.title} · 3` })).toBeInTheDocument();
    const rows = within(within(found).getByRole('list', { name: w.title })).getAllByRole('link');
    expect(rows.map(plain)).toEqual(w.rows); // rice keeps for more than a week
    expect(within(found).getAllByRole('button').slice(1).map((x) => x.getAttribute('aria-label'))).toEqual(
      ['Bread', 'Milk', 'Yoghurt'].flatMap((name) => [`${w.used}: ${name}`, `${w.discard}: ${name}`]),
    );
    expect(rows[1]).toHaveAttribute('href', '#/inventory/stock/1');
    await user.click(rows[1]);
    expect(await screen.findByRole('heading', { level: 2, name: 'Milk' })).toBeInTheDocument();
    const left = within(screen.getByRole('list', { name: w.dates })).getAllByRole('listitem');
    expect(left.map(plain).slice(0, 2)).toEqual(w.left);
  });

  it('“used” takes all of the oldest date when nothing else is typed, and says so', async () => {
    const api = await openHome([milk]);
    await tap(w.used, 'Milk');
    expect(await screen.findByRole('dialog', { name: `${w.used}: Milk` })).toBeInTheDocument();
    expect(within(await dialog()).getByText((_, x) => x?.tagName === 'P' && plain(x) === w.now)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: w.quantity })).toHaveValue('2');
    await record();
    const notice = await screen.findByText((_, x) => x?.getAttribute('role') === 'status' && plain(x) === w.usedNotice);
    await waitFor(() => expect(notice).toHaveFocus());
    expect(api.recorded.map(({ itemId, request }) => ({ itemId, ...request }))).toEqual([{ itemId: 1, quantity: -2, unit: 'l', reason: 'consumption' }]);
    expect(api.items[0].portions).toEqual(milk.portions?.slice(1));
    // The next date of it comes up.
    expect(within(await card()).getAllByRole('link').map(plain)).toEqual([expect.not.stringContaining(language === 'es' ? '30 dic' : 'Dec 30')]);
  });

  it('“thrown away” takes less when less is typed, and only of that date', async () => {
    const api = await openHome([milk]);
    await tap(w.discard, 'Milk');
    const field = await screen.findByRole('textbox', { name: w.quantity });
    await user.clear(field);
    await record();
    expect(field).toHaveAccessibleDescription(w.missing);
    expect(field).toHaveFocus();
    await user.type(field, language === 'en' ? '0.5{Enter}' : '0,5{Enter}');
    expect(await screen.findByText((_, x) => x?.getAttribute('role') === 'status' && plain(x) === w.discardNotice)).toBeInTheDocument();
    expect(api.discarded.map(({ request }) => request)).toEqual([{ quantity: 0.5, unit: 'l', expiresAt: '2026-12-30' }]);
    expect(api.movements.at(-1)).toMatchObject({ waste: true, delta: -0.5 });
    expect(api.items[0].portions?.[0]).toEqual({ expiresAt: '2026-12-30', amount: 1.5 });
  });

  it('says how much there is when somebody was faster', async () => {
    const api = await openHome([milk]);
    await tap(w.discard, 'Milk');
    api.items = [{ ...milk, amount: 1, portions: [{ expiresAt: '2026-12-30', amount: 1 }] }];
    await record();
    expect(await within(await dialog()).findByText((_, x) => x?.tagName === 'DIV' && x.children.length === 0 && plain(x) === w.tooMuch)).toBeInTheDocument();
    expect(api.items[0].amount).toBe(1);
  });

  it('there is no card when there is nothing, and more than three on request', async () => {
    const api = await openHome([rice, stockItem(6, 'Salt', { amount: 1, portions: [{ expiresAt: null, amount: 1 }] })]);
    await waitFor(() => expect(asked()).toBe(1));
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
    // Coming back to the page looks again.
    api.items = [milk, bread, yoghurt, eggs];
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(within(await card()).getAllByRole('link')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: w.all }));
    expect(within(await card()).getAllByRole('link')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: w.all })).not.toBeInTheDocument();
  });

  it('there is no card and no message from an InventoryService without the call, or without an inventory', async () => {
    await openHome(null);
    await waitFor(() => expect(asked()).toBe(1));
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    gateway.hasInventory = false;
    openPage('#/lists');
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
  });

  it('there is no card for a guest, and nothing is asked', async () => {
    openPage('');
    await waitFor(() => expect(window.location.hash).not.toBe(''));
    act(() => void (window.location.hash = '#/lists'));
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
    expect(asked()).toBe(0);
  });
});

it('without an answer the same request is sent again, which counts once', async () => {
  const w = words.en;
  const api = await openHome([milk]);
  await user.click(await screen.findByRole('button', { name: /^Use soon/ }));
  for (const [action, method, calls] of [
    [w.discard, 'discard', api.discarded],
    [w.used, 'recordMovement', api.recorded],
  ] as const) {
    api.loseNext.add(method);
    await user.click(await screen.findByRole('button', { name: `${action}: Milk` }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: w.record }));
    await user.click(await within(dialog).findByRole('button', { name: w.again }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
  }
  expect(api.items[0].portions).toEqual([{ expiresAt: null, amount: 0.5 }]);
  await waitFor(() => expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument());
});
