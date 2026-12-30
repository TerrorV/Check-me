// A scanned receipt keeps its prices (CM-128): the confirmation sheet with them, in the three languages. The receipts are made up.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import type { RecognizedItem, RecognizedReceipt } from '../inventory/client';
import { inventorySettingsKey } from '../inventory/settings';
import { dayOf } from '../receipts/day';
import { ReceiptOutbox } from '../receipts/ReceiptOutbox';
import { MemoryReceiptsDb } from '../receipts/receiptsDb';
import { readQrCodes } from '../scan/readQrCodes';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeInventoryApi, recognized } from '../test/fakeInventory';
import { preparePhoto } from './preparePhoto';

vi.mock('./preparePhoto', () => ({ preparePhoto: vi.fn() }));
vi.mock('../scan/readQrCodes', () => ({ readQrCodes: vi.fn() }));

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const address = 'http://inventory.test:5190';
const original = new File(['photo'], 'photo.jpg', { type: 'image/jpeg' });
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = (n: number, name: string, extra: Partial<Item> = {}): Item => ({ id: id(n), name, state: 'outstanding', updatedAt: '2026-12-22T00:00:00.000Z', ...extra });

const words = {
  en: {
    scan: 'Scan', device: 'Photo from this device', title: 'Is this right?', receipt: 'Receipt', edit: 'Change the receipt: ',
    head: 'dm, Dec 29, 2026, 8.65 EUR', shop: 'Shop', day: 'Day', total: 'Total', currency: 'Currency', decimal: '.',
    price: (name: string, price: string) => `Price of ${name}: ${price}`, noPrice: 'No price', field: 'Price (EUR)',
    both: ['Price of Rye bread (EUR)', 'Price of Bread (EUR)'],
    sum: 'The prices add up to 7.65 EUR, not to 8.65 EUR.', note: 'What was paid is saved for the household too.',
    dontKeep: 'Do not keep the prices', notKept: 'The prices are not kept.', keep: 'Keep the prices', save: 'Save the receipt', confirm: 'Confirm (2)',
    notRead: 'Could not be read.', wrongDay: 'Enter the day on the receipt.', wrongAmount: 'Enter an amount with at most 2 decimals.', wrongCurrency: 'Three letters, such as EUR.',
    saved: '8.65 EUR at dm saved', savedAlone: '8.65 EUR saved', undo: 'Undo', undone: '8.65 EUR at dm is not kept. What was ticked stays ticked.',
    waiting: '8.65 EUR at dm waits on this device and is sent later.', refused: '8.65 EUR at dm could not be saved. That did not work: InventoryService answered with error 400.',
    exists: { 0: 'You saved this one today.', 1: 'You saved this one yesterday.', 9: /^You saved this one on \w{3} \d{1,2}, \d{4}\.$/ },
    existsOn: 'You saved this one on {day}.',
  },
  bg: {
    scan: 'Сканирай', device: 'Снимка от това устройство', title: 'Така ли е?', receipt: 'Касов бон', edit: 'Промени бона: ',
    head: 'dm, 29.12.2026 г., 8,65 EUR', shop: 'Магазин', day: 'Дата', total: 'Общо', currency: 'Валута', decimal: ',',
    price: (name: string, price: string) => `Цена на ${name}: ${price}`, noPrice: 'Без цена', field: 'Цена (EUR)',
    both: ['Цена на Rye bread (EUR)', 'Цена на Bread (EUR)'],
    sum: 'Сборът на цените е 7,65 EUR, а не 8,65 EUR.', note: 'Платеното също се запазва за домакинството.',
    dontKeep: 'Не запазвай цените', notKept: 'Цените не се запазват.', keep: 'Запазвай цените', save: 'Запази бона', confirm: 'Потвърди (2)',
    notRead: 'Не можа да се прочете.', wrongDay: 'Въведи датата от бона.', wrongAmount: 'Въведи сума с най-много 2 знака след запетаята.', wrongCurrency: 'Три букви, например EUR.',
    saved: 'Запазено: 8,65 EUR от dm', savedAlone: 'Запазено: 8,65 EUR', undo: 'Отмени', undone: 'Няма да се пази: 8,65 EUR от dm. Отметнатото остава отметнато.',
    waiting: 'Чака на това устройство и ще се изпрати по-късно: 8,65 EUR от dm.', refused: 'Не можа да се запази: 8,65 EUR от dm. Не се получи: InventoryService върна грешка 400.',
    exists: { 0: 'Този бон вече е запазен днес.', 1: 'Този бон вече е запазен вчера.', 9: /^Този бон вече е запазен: \d{1,2}\.\d{2}\.\d{4} г\.$/ },
    existsOn: 'Този бон вече е запазен: {day}.',
  },
  es: {
    scan: 'Escanear', device: 'Foto de este dispositivo', title: '¿Es correcto?', receipt: 'Ticket', edit: 'Cambiar el ticket: ',
    head: 'dm, 29 dic 2026, 8,65 EUR', shop: 'Tienda', day: 'Fecha', total: 'Total', currency: 'Moneda', decimal: ',',
    price: (name: string, price: string) => `Precio de ${name}: ${price}`, noPrice: 'Sin precio', field: 'Precio (EUR)',
    both: ['Precio de Rye bread (EUR)', 'Precio de Bread (EUR)'],
    sum: 'Los precios suman 7,65 EUR, no 8,65 EUR.', note: 'Lo pagado también se guarda para el hogar.',
    dontKeep: 'No guardar los precios', notKept: 'Los precios no se guardan.', keep: 'Guardar los precios', save: 'Guardar el ticket', confirm: 'Confirmar (2)',
    notRead: 'No se ha podido leer.', wrongDay: 'Escribe la fecha del ticket.', wrongAmount: 'Escribe un importe con 2 decimales como máximo.', wrongCurrency: 'Tres letras, por ejemplo EUR.',
    saved: 'Guardado: 8,65 EUR en dm', savedAlone: 'Guardado: 8,65 EUR', undo: 'Deshacer', undone: 'No se guarda: 8,65 EUR en dm. Lo tachado sigue tachado.',
    waiting: 'Espera en este dispositivo y se enviará más tarde: 8,65 EUR en dm.', refused: 'No se ha podido guardar: 8,65 EUR en dm. No ha funcionado: InventoryService ha respondido con el error 400.',
    exists: { 0: 'Ya guardaste este ticket hoy.', 1: 'Ya guardaste este ticket ayer.', 9: /^Ya guardaste este ticket el \d{1,2} \w{3} \d{4}\.$/ },
    existsOn: 'Ya guardaste este ticket el {day}.',
  },
} as const;

const printed: RecognizedReceipt = { shop: 'dm', date: '2026-12-29', currency: 'EUR', total: 8.65 };
/** They add up to the total. */
const products: readonly RecognizedItem[] = [
  recognized('Milk', { quantity: 2, unit: 'l', paid: 2.58 }),
  recognized('Bread', { paid: 1.09 }),
  recognized('Chewing gum', { quantity: 1, unit: 'pcs', paid: 4.98, confidence: 0.3 }),
];
const fiscalCode = '02345678*0001234*2026-12-28*18:05:59*9.65';

const boxes: ReceiptOutbox[] = [];
let connectivity: EventTarget;

beforeAll(() => Promise.all([import('./PhotoTask'), import('../receipts/ReceiptNotice'), loadLanguage('bg'), loadLanguage('es')]));
beforeEach(() => {
  connectivity = new EventTarget();
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
  vi.mocked(readQrCodes).mockReset().mockResolvedValue([]);
});
afterEach(async () => {
  await Promise.all(boxes.splice(0).map((box) => box.abandon()));
  vi.restoreAllMocks();
});

const reading = (receipt: RecognizedReceipt | undefined = printed, inPhoto = products) => new FakeInventoryApi({ capabilities: { recognition: true }, inPhoto, receipt });

/** The amount the way the language writes it, for the names of buttons, which keep the no-break space. */
const amount = (language: Language, text: string): string => `${text.replace('.', words[language].decimal)}\u00a0EUR`;
const plain = (text: string | null | undefined): string => (text ?? '').replace(/\u00a0/g, ' ');

async function open(language: Language, api: FakeInventoryApi, items: Item[] = [item(1, 'milk'), item(2, 'bread')], withReceipts = true) {
  const w = words[language];
  localStorage.setItem(languageKey, language);
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: address, apiKey: 'key' }));
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const store = new MemoryListStore({ lists: [{ id: listId, items }] });
  const receipts = new ReceiptOutbox({ db: Promise.resolve(new MemoryReceiptsDb()), apiOf: (place) => (place === address ? api : null), connectivity, setTimer: () => () => {}, log: () => {} });
  boxes.push(receipts);
  render(<App store={store} inventoryApi={() => api} receipts={withReceipts ? receipts : undefined} />);
  const user = userEvent.setup();
  const button = (name: string | RegExp) => screen.getByRole('button', { name });
  /** Takes a photo, and returns the sheet it leads to. */
  const scan = async (): Promise<HTMLElement> => {
    await user.click(await screen.findByRole('button', { name: w.scan }));
    await user.upload(await screen.findByLabelText(w.device), original);
    return screen.findByRole('dialog', { name: w.title });
  };
  const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const press = async (name: string) => {
    await user.click(button(name));
    await closed();
  };
  const price = (name: string, text: string) => button(w.price(name, amount(language, text)));
  const summary = () => (store.getList()?.items ?? []).map((x) => `${x.name} ${x.state}`);
  return { w, user, store, receipts, scan, press, price, button, summary };
}

const card = (w: { readonly receipt: string }) => screen.getByRole('region', { name: w.receipt });

describe.each(['en', 'bg', 'es'] as const)('in %s', (language) => {
  it('shows what was paid, takes one price put right, and saves the receipt with the ticks', async () => {
    const api = reading();
    const { w, user, scan, press, price, button, summary } = await open(language, api);
    await scan();
    expect(plain(within(card(w)).getByRole('button', { expanded: false }).getAttribute('aria-label'))).toBe(`${w.edit}${w.head}`);
    expect(screen.getByText(w.note)).toBeInTheDocument();
    expect(screen.queryByText(w.sum)).not.toBeInTheDocument();
    expect(price('Chewing gum', '4.98')).toHaveTextContent(`4${w.decimal}98 EUR`);

    await user.click(price('milk', '2.58'));
    const field = screen.getByLabelText(w.field);
    expect(field).toHaveFocus();
    await user.keyboard('1,58{Enter}');
    expect(screen.queryByLabelText(w.field)).not.toBeInTheDocument();
    expect(price('milk', '1.58')).toBeInTheDocument();
    expect(screen.getByText(w.sum)).toBeInTheDocument(); // and it blocks nothing

    await press(w.confirm);
    expect(summary()).toEqual(['milk done', 'bread done']);
    expect(await screen.findByText(w.saved)).toBeInTheDocument();
    expect(api.receipts?.map((x) => x.request)).toEqual([
      {
        ...{ shop: 'dm', day: '2026-12-29', currency: 'EUR', total: 8.65 },
        lines: [
          { name: 'Milk', quantity: 2, unit: 'l', paid: 1.58, listId, sourceItemId: id(1) },
          { name: 'Bread', paid: 1.09, listId, sourceItemId: id(2) },
          { name: 'Chewing gum', quantity: 1, unit: 'pcs', paid: 4.98 },
        ],
      },
    ]);

    await user.click(button(w.undo));
    expect(await screen.findByText(w.undone)).toBeInTheDocument();
    await waitFor(() => expect(api.receipts).toEqual([]));
    expect(summary()).toEqual(['milk done', 'bread done']);
  });

  it('lets the shop, the day, the total and the currency be changed', async () => {
    const api = reading();
    const { w, user, scan, press, button } = await open(language, api);
    await scan();
    await user.click(within(card(w)).getByRole('button', { expanded: false }));
    await user.clear(screen.getByLabelText(w.shop));
    await user.clear(screen.getByLabelText(w.day));
    await user.clear(screen.getByLabelText(w.total));
    await user.type(screen.getByLabelText(w.total), '1.999');
    await user.clear(screen.getByLabelText(w.currency));
    await user.click(button(w.confirm));
    for (const problem of [w.wrongDay, w.wrongAmount, w.wrongCurrency]) {
      expect(screen.getByText(problem)).toBeInTheDocument();
    }
    await user.type(screen.getByLabelText(w.day), '2026-12-27');
    await user.clear(screen.getByLabelText(w.total));
    await user.type(screen.getByLabelText(w.total), `8${w.decimal}65`);
    await user.type(screen.getByLabelText(w.currency), 'eur');
    await press(w.confirm);
    expect(await screen.findByText(w.savedAlone)).toBeInTheDocument();
    expect(api.receipts?.[0].request).toMatchObject({ day: '2026-12-27', currency: 'EUR', total: 8.65 });
    expect(api.receipts?.[0].request).not.toHaveProperty('shop');
  });

  it('asks for a day and a total that could not be read', async () => {
    const api = reading({ shop: 'dm' }, [recognized('Milk'), recognized('Bread', { paid: 1.09 })]);
    const { w, user, scan, button, press } = await open(language, api);
    await scan();
    expect(screen.getAllByText(w.notRead)).toHaveLength(2);
    await user.click(button(w.price('milk', w.noPrice)));
    await user.type(screen.getByLabelText(w.field), 'x');
    await user.click(button(w.confirm));
    expect(screen.getAllByText(w.wrongAmount)).toHaveLength(2);
    expect(screen.getByText(w.wrongDay)).toBeInTheDocument();
    expect(api.receiptCalls).toEqual([]);
    await user.clear(screen.getByLabelText(w.field)); // nobody has to know every price
    await user.type(screen.getByLabelText(w.day), '2026-12-29');
    await user.type(screen.getByLabelText(w.total), '8,65');
    await press(w.confirm);
    await screen.findByText(w.saved);
    expect(api.receipts?.[0].request.lines[0]).toEqual({ name: 'Milk', listId, sourceItemId: id(1) });
  });

  it('keeps no prices after one tap, also of the next receipt, until the user wants them again', async () => {
    const api = reading();
    const { w, user, scan, press, button, summary } = await open(language, api);
    await scan();
    await user.click(button(w.dontKeep));
    expect(screen.getByText(w.notKept)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /EUR/ })).not.toBeInTheDocument();
    await press(w.confirm);
    expect(summary()).toEqual(['milk done', 'bread done']);
    await scan();
    expect(screen.getByText(w.notKept)).toBeInTheDocument();
    expect(api.receiptCalls).toEqual([]);
    await user.click(button(w.keep));
    expect(card(w)).toBeInTheDocument();
    await press(w.save);
    expect(await screen.findByText(w.saved)).toBeInTheDocument();
  });

  it('waits without a connection, and is saved later', async () => {
    const api = reading();
    api.failNext.set('createReceipt', { ok: false, status: 0 });
    const { w, scan, press, summary, receipts } = await open(language, api);
    await scan();
    await press(w.confirm);
    expect(await screen.findByText(w.waiting)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: w.undo })).toBeInTheDocument();
    expect([summary(), await receipts.unsent(), api.receipts]).toEqual([['milk done', 'bread done'], 1, []]);
    act(() => void connectivity.dispatchEvent(new Event('online')));
    expect(await screen.findByText(w.saved)).toBeInTheDocument();
    expect(new Set(api.receiptCalls.map((x) => x.idempotencyKey)).size).toBe(1);
    expect([await receipts.unsent(), api.receipts?.length]).toEqual([0, 1]);
  });

  it('says when it cannot be saved at all', async () => {
    const api = reading();
    api.failNext.set('createReceipt', { ok: false, status: 400, title: 'In English.' });
    const { w, scan, press } = await open(language, api);
    await scan();
    await press(w.confirm);
    expect(await screen.findByText(w.refused)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: w.undo })).not.toBeInTheDocument();
  });

  it.each([0, 1, 4, 9] as const)('says that it was saved %i days ago, saves nothing twice and still ticks', async (daysAgo) => {
    vi.mocked(readQrCodes).mockResolvedValue([fiscalCode]);
    const api = reading();
    const { w, scan, press, summary } = await open(language, api);
    const before = new Date();
    before.setDate(before.getDate() - daysAgo);
    api.receipts = [{ id: 7, memberId: null, savedAt: before.toISOString(), request: { day: dayOf(before), currency: 'EUR', total: 9.65, fiscalId: fiscalCode, lines: [] } }];
    await scan();
    await press(w.confirm);
    const weekday = new Intl.DateTimeFormat(language, { weekday: 'long' }).format(before);
    expect(await screen.findByText(daysAgo === 4 ? w.existsOn.replace('{day}', weekday) : w.exists[daysAgo])).toBeInTheDocument();
    expect(api.receipts).toHaveLength(1);
    expect(summary()).toEqual(['milk done', 'bread done']);
  });

  it('names each product of a line that is about two', async () => {
    const api = reading(printed, [recognized('Rye bread', { paid: 5.65 }), recognized('Bread', { paid: 3 })]);
    api.answers = { bread: ['yes', 0] };
    const { w, user, scan, price, press } = await open(language, api, [item(1, 'bread')]);
    await scan();
    await user.click(price('bread', '8.65'));
    const [rye, white] = w.both.map((name) => screen.getByLabelText(name));
    expect(rye).toHaveValue(`5${w.decimal}65`);
    await user.clear(white);
    await user.type(white, '3.10');
    expect(price('bread', '8.75')).toBeInTheDocument();
    await press(w.confirm.replace('2', '1'));
    await waitFor(() => expect(api.receipts?.[0].request.lines.map(({ name, paid, sourceItemId }) => [name, paid, sourceItemId])).toEqual([
      ['Rye bread', 5.65, id(1)],
      ['Bread', 3.1, id(1)],
    ]));
  });
});

describe('what is saved', () => {
  it('has the lines that tick nothing too, without adding them to the list', async () => {
    const api = reading();
    const { user, scan, summary, press } = await open('en', api);
    const sheet = await scan();
    await user.click(within(sheet).getByRole('checkbox', { name: 'milk · 2 l' }));
    await user.click(within(sheet).getByRole('checkbox', { name: 'bread' }));
    await press('Save the receipt');
    await screen.findByText('8.65 EUR at dm saved');
    expect(summary()).toEqual(['milk outstanding', 'bread outstanding']);
    expect(api.receipts?.[0].request.lines).toEqual([
      { name: 'Milk', quantity: 2, unit: 'l', paid: 2.58 },
      { name: 'Bread', paid: 1.09 },
      { name: 'Chewing gum', quantity: 1, unit: 'pcs', paid: 4.98 },
    ]);
  });

  it('has the name and amount the user gave a line, the item that was added, and one ticked off before', async () => {
    const api = reading(printed, [recognized('Wht cheese', { quantity: 0.4, unit: 'kg', paid: 5 }), recognized('Salt', { paid: 1 }), recognized('Salt', { paid: 2.65 })]);
    const { user, store, scan, press } = await open('en', api, [item(9, 'salt', { state: 'done' })]);
    const sheet = await scan();
    await user.click(within(sheet).getByRole('button', { name: /^Edit Wht cheese/ }));
    await user.clear(within(sheet).getByLabelText('Name'));
    await user.type(within(sheet).getByLabelText('Name'), 'White cheese');
    await user.clear(within(sheet).getByLabelText('Quantity'));
    await user.type(within(sheet).getByLabelText('Quantity'), '0.5');
    await press('Confirm (1)');
    await screen.findByText('8.65 EUR at dm saved');
    const added = store.getList()?.items.find((x) => x.name === 'White cheese')?.id;
    expect(api.receipts?.[0].request.lines).toEqual([
      { name: 'White cheese', quantity: 0.5, unit: 'kg', paid: 5, listId, sourceItemId: added },
      { name: 'Salt', paid: 3.65, listId, sourceItemId: id(9) },
    ]);
  });

  it('has what the photo shows, not the amount the list asked for, and each product once', async () => {
    const api = reading(printed, [recognized('Milk 1.5%', { quantity: 1, unit: 'pcs', paid: 1.5 }), recognized('Kefir', { paid: 2 })]);
    // Two entries of the list are the milk, one of them is the kefir too.
    api.answers = { milk: ['yes', 0], dairy: ['yes', 0] };
    const { scan, press, price } = await open('en', api, [item(1, 'milk', { quantity: 2, unit: 'l' }), item(2, 'dairy')]);
    await scan();
    expect(price('milk', '1.50')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Price of dairy/ })).not.toBeInTheDocument();
    await press('Confirm (3)');
    await screen.findByText('8.65 EUR at dm saved');
    expect(api.receipts?.[0].request.lines).toMatchObject([
      { name: 'Milk 1.5%', quantity: 1, unit: 'pcs', paid: 1.5, sourceItemId: id(1) },
      { name: 'Kefir', paid: 2 },
    ]);
  });

  it('shows the price of a question too, and takes the answer', async () => {
    const api = reading(printed, [recognized('Pampers', { paid: 8.65 })]);
    api.answers = { diapers: ['unsure', 0] };
    const { user, scan, price, button, press } = await open('en', api, [item(1, 'diapers')]);
    await scan();
    await user.click(price('Pampers', '8.65'));
    await user.keyboard('8.60{Enter}');
    await user.click(button('Yes'));
    expect(price('diapers', '8.60')).toBeInTheDocument();
    await press('Confirm (1)');
    await waitFor(() => expect(api.receipts?.[0].request.lines).toEqual([{ name: 'Pampers', paid: 8.6, listId, sourceItemId: id(1) }]));
  });

  it('is saved once although Confirm was tapped twice', async () => {
    const api = reading();
    const { user, scan, button } = await open('en', api);
    await scan();
    await user.dblClick(button('Confirm (2)'));
    await screen.findByText('8.65 EUR at dm saved');
    expect(api.receiptCalls).toHaveLength(1);
  });
});

describe('the fiscal QR code', () => {
  it('is looked for in the photo as it was taken, and its day and total win', async () => {
    vi.mocked(readQrCodes).mockResolvedValue(['https://shop.example/app', fiscalCode]);
    const api = reading();
    const { scan, press } = await open('en', api);
    await scan();
    expect(vi.mocked(readQrCodes).mock.calls[0][0]).toBe(original);
    expect(plain(within(card(words.en)).getByRole('button', { expanded: false }).textContent)).toBe('dmDec 28, 20269.65 EUR');
    expect(screen.getByText('The prices add up to 8.65 EUR, not to 9.65 EUR.')).toBeInTheDocument();
    await press('Confirm (2)');
    await screen.findByText('9.65 EUR at dm saved');
    expect(api.receipts?.[0].request).toMatchObject({ day: '2026-12-28', total: 9.65, fiscalId: fiscalCode });
  });

  it.each([
    ['foreign', ['V0;123;Kassenbeleg-V1;Beleg^9.65_0.00^9.65:Bar;12;34;2026-12-28T18:05:59.000Z']],
    ['wrong', ['02345678*0001234*2026-13-28*18:05:59*9.65']],
    ['an address', ['https://shop.example/9.65']],
    ['of two receipts', [fiscalCode, fiscalCode.replace('1234', '1235')]],
  ])('is ignored when it is %s', async (_, codes) => {
    vi.mocked(readQrCodes).mockResolvedValue(codes);
    const api = reading();
    const { scan, press } = await open('en', api);
    await scan();
    await press('Confirm (2)');
    await screen.findByText('8.65 EUR at dm saved');
    expect(api.receipts?.[0].request).toMatchObject({ day: '2026-12-29', total: 8.65 });
    expect(api.receipts?.[0].request).not.toHaveProperty('fiscalId');
  });
});

describe('the sheet is as before', () => {
  const asBefore = async ({ scan, press, summary }: Awaited<ReturnType<typeof open>>, api: FakeInventoryApi) => {
    await scan();
    expect(screen.queryByRole('region', { name: 'Receipt' })).not.toBeInTheDocument();
    expect(screen.queryByText(/price|EUR/i)).not.toBeInTheDocument();
    await press('Confirm (2)');
    expect(summary()).toEqual(['milk done', 'bread done']);
    expect(api.receiptCalls).toEqual([]);
  };

  it('with an InventoryService that keeps no receipts', async () => {
    const api = reading();
    api.receipts = undefined;
    await asBefore(await open('en', api), api);
    expect(api.calls).toContain('findReceipts');
  });

  it('for a cart or a product, which are not asked about', async () => {
    const api = reading();
    api.receipt = undefined;
    await asBefore(await open('en', api), api);
    expect(api.calls).not.toContain('findReceipts');
    expect(readQrCodes).not.toHaveBeenCalled();
  });

  it('where the app keeps no receipts', async () => {
    const api = reading();
    await asBefore(await open('en', api, undefined, false), api);
  });

  it('when nothing about money was read', async () => {
    const api = reading({ shop: 'dm' }, [recognized('Milk'), recognized('Bread')]);
    await asBefore(await open('en', api), api);
  });
});

it('shows the prices when it cannot be found out whether receipts are kept: this one can wait', async () => {
  const api = reading();
  api.failNext.set('findReceipts', { ok: false, status: 503 });
  const { scan } = await open('en', api);
  await scan();
  expect(card(words.en)).toBeInTheDocument();
});

it('shows nothing of a photo that was given up while its code was looked for', async () => {
  let found: (codes: string[]) => void = () => {};
  vi.mocked(readQrCodes).mockReturnValue(new Promise((resolve) => (found = resolve)));
  const api = reading();
  const { user } = await open('en', api);
  await user.click(await screen.findByRole('button', { name: 'Scan' }));
  await user.upload(await screen.findByLabelText('Photo from this device'), original);
  await waitFor(() => expect(readQrCodes).toHaveBeenCalled());
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await act(async () => found([fiscalCode]));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
