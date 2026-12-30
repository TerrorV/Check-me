// Best-before dates (CM-131) in every language: chosen when something is put away or a batch is made, and shown on the item.
// The card "Use soon": src/account/useSoon.test.tsx. Today is Wednesday, 30 December 2026.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import type { IntakeEntry, Recipe, StockMovement } from './client';
import { dayAfter, expiryDay, isExpiryWrong, lastSpan, noExpiry, spansToOffer } from './expiry';
import { inventorySettingsKey } from './settings';

const words = {
  en: {
    ...{ title: 'Best before (optional)', heading: 'Best before', date: 'A date', putAway: 'Put away', item: 'Item' },
    choices: ['3 days', 'A week', 'A month', 'A date'],
    afterLast: ['5 days, as last time', '3 days', 'A week', 'A month', 'A date'],
    weekAsLast: ['A week, as last time', '3 days', 'A month', 'A date'],
    keepsLong: 'About 24 months, as last time',
    threeDays: 'best before Jan 2, 2027 (in 3 days)',
    month: 'best before Jan 30, 2027 (in 31 days)',
    wrong: 'Enter a whole date, today or later.',
    rows: ['Dec 29, 2026 (yesterday): 1 l', 'Dec 30, 2026 (today): 2 l', 'Mar 1, 2027: 3 l', 'No date: 0.5 l'],
    history: [/^Thrown away [-−]1 l.* · best before Dec 29, 2026$/, /^Added \+2 l.* · best before Dec 30, 2026$/],
    ...{ batch: 'Made a batch', record: 'Record the batch' },
    ...{ quantity: 'Quantity', recordMovement: 'Record' },
  },
  bg: {
    ...{ title: 'Най-добър до (по желание)', heading: 'Най-добър до', date: 'Дата', putAway: 'Прибери', item: 'Продукт' },
    choices: ['3 дни', 'Една седмица', 'Един месец', 'Дата'],
    afterLast: ['5 дни, както миналия път', '3 дни', 'Една седмица', 'Един месец', 'Дата'],
    weekAsLast: ['Една седмица, както миналия път', '3 дни', 'Един месец', 'Дата'],
    keepsLong: 'Около 24 месеца, както миналия път',
    threeDays: 'най-добър до 2.01.2027 г. (след 3 дни)',
    month: 'най-добър до 30.01.2027 г. (след 31 дни)',
    wrong: 'Въведи цяла дата, днес или по-късно.',
    rows: ['29.12.2026 г. (вчера): 1 л', '30.12.2026 г. (днес): 2 л', '1.03.2027 г.: 3 л', 'Без дата: 0,5 л'],
    history: [/^Изхвърлено [-−]1 л.* · най-добър до 29\.12\.2026 г\.$/, /^Добавено \+2 л.* · най-добър до 30\.12\.2026 г\.$/],
    ...{ batch: 'Направена партида', record: 'Запиши партидата' },
    ...{ quantity: 'Количество', recordMovement: 'Запиши' },
  },
  es: {
    ...{ title: 'Consumo preferente (opcional)', heading: 'Consumo preferente', date: 'Una fecha', putAway: 'Colocar', item: 'Producto' },
    choices: ['3 días', 'Una semana', 'Un mes', 'Una fecha'],
    afterLast: ['5 días, como la última vez', '3 días', 'Una semana', 'Un mes', 'Una fecha'],
    weekAsLast: ['Una semana, como la última vez', '3 días', 'Un mes', 'Una fecha'],
    keepsLong: 'Alrededor de 24 meses, como la última vez',
    threeDays: 'consumo preferente: 2 ene 2027 (dentro de 3 días)',
    month: 'consumo preferente: 30 ene 2027 (dentro de 31 días)',
    wrong: 'Escribe una fecha completa, de hoy en adelante.',
    rows: ['29 dic 2026 (ayer): 1 l', '30 dic 2026 (hoy): 2 l', '1 mar 2027: 3 l', 'Sin fecha: 0,5 l'],
    history: [/^Tirado [-−]1 l.* · consumo preferente: 29 dic 2026$/, /^Añadido \+2 l.* · consumo preferente: 30 dic 2026$/],
    ...{ batch: 'Tanda hecha', record: 'Registrar la tanda' },
    ...{ quantity: 'Cantidad', recordMovement: 'Registrar' },
  },
} as const;

const movement = (itemId: number, createdAt: string, extra: Partial<StockMovement> = {}): StockMovement => ({
  ...{ id: 1, itemId, delta: 1, enteredQuantity: 1, enteredUnit: 'l', reason: 'intake', sourceRef: null, memberId: null, note: null, amountAfter: 1 },
  createdAt,
  ...extra,
});
const entry = (id: number, name: string, suggestedItemId: number | null = null): IntakeEntry => ({
  ...{ id, name, quantity: 1, unit: 'l', barcode: null, createdAt: '2026-12-30T08:00:00Z' },
  suggestedItemId,
});
const milk = stockItem(1, 'Milk', { baseUnit: 'l', portions: [] });
const oil = stockItem(2, 'Oil', { baseUnit: 'l', portions: [] });
const bread = stockItem(3, 'Bread', { portions: [], madeBy: { recipeId: 20, recipeName: 'Bread', mode: 'forStock' } });
const baking: Recipe = {
  ...{ id: 20, name: 'Bread', servings: 1, product: { itemId: 3, quantity: 1, unit: 'pcs', mode: 'forStock' } },
  lines: [{ id: 1, itemId: 1, quantity: 1, unit: 'l' }],
};

beforeAll(async () => {
  await Promise.all([import('./InventorySection'), ...languages.map(loadLanguage)]);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a best-before date', () => {
  it('is a span from today, or the date that was typed', () => {
    const today = '2026-12-30';
    expect(expiryDay(noExpiry, today)).toBeNull();
    expect(expiryDay({ choice: 3, typed: '' }, today)).toBe('2027-01-02');
    expect(expiryDay({ choice: 'month', typed: '' }, today)).toBe('2027-01-30');
    expect(expiryDay({ choice: 'date', typed: '2027-05-01' }, today)).toBe('2027-05-01');
    expect(expiryDay({ choice: 'date', typed: '' }, today)).toBeNull();
    // A month from the last days of January is the last day of February.
    expect(dayAfter('2027-01-30', 'month')).toBe('2027-02-28');
    expect(dayAfter('2027-03-27', 7)).toBe('2027-04-03');
  });

  it('is wrong when it is not all there or was before today', () => {
    const wrong = (typed: string) => isExpiryWrong({ choice: 'date', typed }, '2026-12-30');
    expect(['', '2026-12-29', '2026-12-30', '2027-01-01'].map(wrong)).toEqual([true, true, false, false]);
    expect(isExpiryWrong(noExpiry, '2026-12-30')).toBe(false);
  });

  it('is offered first as long as last time, each span once', () => {
    expect(spansToOffer(null, null)).toEqual([3, 7, 'month']);
    expect(spansToOffer(7, null)).toEqual([7, 3, 'month']);
    // The one that is chosen stays when another item is chosen.
    expect(spansToOffer(14, 5)).toEqual([14, 3, 7, 'month', 5]);
  });

  it('knows the last time from what was put in, not from what was thrown away', () => {
    const at = (day: string) => `${day}T12:00:00`;
    const first = movement(1, at('2026-12-01'), { expiresAt: '2026-12-06' });
    expect(lastSpan([])).toBeNull();
    expect(lastSpan([movement(1, at('2026-12-01'))])).toBeNull();
    expect(lastSpan([first, movement(1, at('2026-12-02')), movement(1, at('2026-12-03'), { reason: 'consumption', waste: true, expiresAt: '2026-12-20' })])).toBe(5);
    expect(lastSpan([first, movement(1, at('2026-12-10'), { reason: 'production', expiresAt: '2027-01-10' })])).toBe('month');
    expect(lastSpan([movement(1, at('2026-12-10'), { expiresAt: '2026-12-10' })])).toBeNull();
  });
});

describe.each(languages)('best-before dates, in %s', (language) => {
  const w = words[language];
  const user = userEvent.setup();
  const button = (name: string) => screen.findByRole('button', { name });
  const region = (name: string) => screen.findByRole('region', { name });
  const group = (within_: HTMLElement) => within(within_).findByRole('group', { name: w.title });
  const choices = async (within_: HTMLElement) => within(await group(within_)).getAllByRole('button').map((x) => x.textContent);
  const rowsOf = (list: HTMLElement) => within(list).getAllByRole('listitem').map((x) => x.textContent?.replace(/\s+/g, ' '));

  function open(api: FakeInventoryApi, hash = '#/inventory') {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/${hash}`);
    return render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
  }

  it('one tap says how long it keeps, a second one takes that back, and none is needed', async () => {
    const api = new FakeInventoryApi({ items: [milk], entries: [entry(7, 'milk', 1), entry(8, 'cream', 1), entry(9, 'yoghurt')] });
    open(api);
    const first = await region('milk');
    expect(await choices(first)).toEqual(w.choices);
    const [days, , month] = within(await group(first)).getAllByRole('button');
    await user.click(days);
    expect(days).toHaveAttribute('aria-pressed', 'true');
    expect(within(first).getByText(w.threeDays)).toHaveAttribute('aria-live', 'polite');
    await user.click(days);
    expect(days).toHaveAttribute('aria-pressed', 'false');
    expect(within(first).queryByText(w.threeDays)).not.toBeInTheDocument();
    await user.click(month);
    expect(within(first).getByText(w.month)).toBeInTheDocument();
    await user.click(within(first).getByRole('button', { name: w.putAway }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'milk' })).not.toBeInTheDocument());

    await user.click(within(await region('cream')).getByRole('button', { name: w.putAway }));
    await waitFor(() => expect(api.assigned).toHaveLength(2));
    // Also for something new; with the keyboard alone.
    const last = await region('yoghurt');
    within(await group(last)).getAllByRole('button')[1].focus();
    await user.keyboard(' ');
    await user.click(within(last).getByRole('button', { name: w.putAway }));
    await waitFor(() => expect(api.assigned).toHaveLength(3));
    expect(api.assigned.map(({ request }) => request.expiresAt)).toEqual(['2027-01-30', undefined, '2027-01-06']);
    expect(api.items.map(({ portions }) => portions)).toEqual([
      [{ expiresAt: '2027-01-30', amount: 1 }, { expiresAt: null, amount: 1 }],
      [{ expiresAt: '2027-01-06', amount: 1 }],
    ]);
  });

  it('a date can be typed, and has to be whole and not before today', async () => {
    const api = new FakeInventoryApi({ items: [milk], entries: [entry(7, 'milk', 1)] });
    open(api);
    const card = await region('milk');
    await user.click(await within(card).findByRole('button', { name: w.date }));
    const field = within(card).getByLabelText(w.heading);
    await waitFor(() => expect(field).toHaveFocus());
    for (const typed of ['', '2026-12-29']) {
      fireEvent.change(field, { target: { value: typed } });
      expect(field).not.toHaveAccessibleDescription();
      await user.click(within(card).getByRole('button', { name: w.putAway }));
      expect(field).toHaveAccessibleDescription(w.wrong);
      expect(field).toBeInvalid();
    }
    expect(api.assigned).toEqual([]);
    fireEvent.change(field, { target: { value: '2026-12-30' } });
    await user.click(within(card).getByRole('button', { name: w.putAway }));
    await waitFor(() => expect(api.assigned[0]?.request.expiresAt).toBe('2026-12-30'));
  });

  it('the span from last time is offered first, for the item that is chosen', async () => {
    const movements = [
      movement(1, '2026-12-01T12:00:00', { expiresAt: '2026-12-06' }),
      movement(2, '2025-01-01T12:00:00', { id: 2, expiresAt: '2027-01-01' }),
    ];
    const api = new FakeInventoryApi({ items: [milk, oil], movements, entries: [entry(7, 'milk', 1), entry(8, 'more milk', 1)] });
    open(api);
    const card = await region('milk');
    await waitFor(async () => expect(await choices(card)).toEqual(w.afterLast));
    await waitFor(async () => expect(await choices(await region('more milk'))).toEqual(w.afterLast));
    expect(api.calls.filter((x) => x === 'getMovements')).toHaveLength(1);
    const item = within(card).getByRole('combobox', { name: w.item });
    await user.click(item);
    await user.click(await screen.findByRole('option', { name: 'Oil' }));
    expect(await within(card).findByRole('button', { name: w.keepsLong })).toBeInTheDocument();
  });

  it('a batch has one too, with the span of the batch before first', async () => {
    const api = new FakeInventoryApi({ items: [{ ...milk, amount: 5, portions: [{ expiresAt: null, amount: 5 }] }, bread], recipes: [baking] });
    api.movements = [movement(3, '2026-12-20T12:00:00', { reason: 'production', expiresAt: '2026-12-27' })];
    open(api, '#/inventory/stock/3');
    await user.click(await button(w.batch));
    const dialog = await screen.findByRole('dialog');
    await waitFor(async () => expect(await choices(dialog)).toEqual(w.weekAsLast));
    await user.click(within(await group(dialog)).getAllByRole('button')[0]);
    await user.click(within(dialog).getByRole('button', { name: w.record }));
    await waitFor(() => expect(api.made[0]?.request.expiresOn).toBe('2027-01-06'));
    expect(api.items.find(({ id }) => id === 3)?.portions).toEqual([{ expiresAt: '2027-01-06', amount: 1 }]);
  });

  it('the item shows what is left of each date, the oldest first, and its history says what was thrown away', async () => {
    const portions = [
      ...[{ expiresAt: '2026-12-29', amount: 1 }, { expiresAt: '2026-12-30', amount: 2 }],
      ...[{ expiresAt: '2027-03-01', amount: 3 }, { expiresAt: null, amount: 0.5 }],
    ];
    const movements = [
      movement(1, '2026-12-28T12:00:00', { id: 1, delta: 2, enteredQuantity: 2, expiresAt: '2026-12-30' }),
      movement(1, '2026-12-29T12:00:00', { id: 2, delta: -1, enteredQuantity: -1, reason: 'consumption', waste: true, expiresAt: '2026-12-29' }),
    ];
    const api = new FakeInventoryApi({ items: [{ ...milk, amount: 6.5, portions }, oil], movements });
    const { unmount } = open(api, '#/inventory/stock/1');
    expect(await screen.findByRole('heading', { level: 3, name: w.heading })).toBeInTheDocument();
    expect(rowsOf(screen.getByRole('list', { name: w.heading }))).toEqual(w.rows);
    const seen = () => screen.getAllByRole('listitem').map((x) => (x.textContent ?? '').replace(/\s+/g, ' '));
    await waitFor(() => expect(seen()).toEqual([...w.rows, expect.stringMatching(w.history[0]), expect.stringMatching(w.history[1])]));

    // Whatever is used is of the oldest date, and shows here right away.
    await user.type(screen.getByRole('textbox', { name: w.quantity }), '1');
    await user.click(await button(w.recordMovement));
    await waitFor(() => expect(rowsOf(screen.getByRole('list', { name: w.heading }))).toEqual(w.rows.slice(1)));
    unmount();
    open(api, '#/inventory/stock/2');
    expect(await screen.findByRole('heading', { level: 2, name: 'Oil' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: w.heading })).not.toBeInTheDocument();
  });

  it('an InventoryService without dates for each purchase is not asked to keep one', async () => {
    const old = stockItem(1, 'Milk', { baseUnit: 'l', amount: 1 });
    const page = open(new FakeInventoryApi({ items: [old], entries: [entry(7, 'milk', 1)] }));
    await region('milk');
    expect(screen.queryByRole('group', { name: w.title })).not.toBeInTheDocument();
    page.unmount();
    // Without items it is the call for what expires that tells.
    const first = open(new FakeInventoryApi({ entries: [entry(7, 'milk')] }));
    await region('milk');
    expect(screen.queryByRole('group', { name: w.title })).not.toBeInTheDocument();
    first.unmount();
    open(new FakeInventoryApi({ hasDates: true, entries: [entry(7, 'milk')] }));
    expect(await choices(await region('milk'))).toEqual(w.choices);
  });
});
