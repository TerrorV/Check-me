// "Spending" (CM-129) in every language: this month against the last, the chart and its table, shops, food groups, prices that
// changed, the receipts, and the last prices of an item. Today is Wednesday, 30 December 2026; the receipts are made up.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import type { ReceiptRequest } from './client';
import { loadInsightsTexts } from './insightsTexts';
import { inventorySettingsKey } from './settings';

const words = {
  en: {
    ...{ tabs: ['Purchases and stock', 'Spending'], only: 'Only receipts that were scanned count here.', weeks: 'Weeks', again: 'Try again', undo: 'Undo', save: 'Save', close: 'Close', cancel: 'Cancel' },
    unsupported: 'Spending needs a newer version of InventoryService.',
    unreachable: /^Could not reach InventoryService\./,
    empty: 'No receipts yet. Take a photo of a receipt and keep its prices: what was paid shows here.',
    months: ['This month so far', '28.00 EUR', '2 receipts', 'Last month', '40.00 EUR', '1 receipt'],
    less: '12.00 EUR less than in all of last month.',
    first: 'There is no earlier month to compare with yet.',
    soon: 'The first chart comes on Feb 1, 2027. Then there are three months to compare.',
    chart: ['Spent per month', 'More spent last month than the month before: 40.00 EUR instead of 10.00 EUR.', 'November 2026: 40.00 EUR · 1 receipt'],
    chartOfWeeks: 'Spent per week',
    heads: ['Month', 'Paid', 'Receipts'],
    row: ['November 2026', '40.00 EUR', '1'],
    shops: ['By shop', 'From Oct 1, 2026 until today.', ['Billa', '60.00 EUR'], ['Shop unknown', '10.00 EUR'], ['dm', '8.00 EUR']],
    groups: ['By food group', ['Fruit', '20.00 EUR'], ['Oil and butter', '6.48 EUR'], ['Not sorted yet', '39.52 EUR'], ['Deposits, discounts and lines without a price', '12.00 EUR']],
    each: 'Each currency is counted by itself.',
    lev: '5.00 BGN',
    prices: ['Prices that changed', 'Dearer', 'Butter 13.96 EUR/kg, was 11.96 at Billa in November', '+16.7% · dm · Dec 28, 2026', 'Cheaper'],
    noPrices: 'Nothing to compare yet. A price counts once its line on the receipt is linked to an item.',
    ...{ receipts: 'Receipts', receipt: 'Receipt', older: 'Show older ones', dm: 'dm Dec 28, 2026 8.00 EUR' },
    fields: { shop: 'Shop', total: 'Total (EUR)', price: 'Price (EUR)', quantity: 'Quantity', item: 'Item', paid: 'Paid (EUR)', day: 'When' },
    notLinked: 'Not linked to an item',
    sum: 'The prices add up to 6.00 EUR, not to 8.00 EUR.',
    ...{ wrong: 'Enter an amount with up to 2 decimals.', saved: 'Receipt saved.', unsaved: 'The receipt was changed and is not saved yet.', discard: 'Do not save' },
    pack: ['How much is in a pack?', 'Asked only once. It is kept for Flour.'],
    ...{ remove: 'Delete', deleted: 'Receipt deleted: 8.00 EUR at dm', restored: 'The receipt is back: 8.00 EUR at dm', notRestored: /^The receipt could not be restored: 8\.00 EUR at dm\. Could not reach/, gone: 'This receipt is no longer there.' },
    last: 'Last prices',
    noPriceYet: 'No price yet. It comes from a scanned receipt whose line is linked to this item, or you enter it.',
    rows: ['13.96 EUR/kg Dec 28, 2026 · dm · 3.49 EUR for 250 g', '11.96 EUR/kg Nov 12, 2026 · Billa · 2.99 EUR for 250 g'],
    flour: ['1.29 EUR Dec 20, 2026 · Billa', '2.58 EUR/kg Dec 20, 2026 · Billa · 1.29 EUR for 1 pcs', 'Count as 1 pcs'],
    enter: 'Enter a purchase without a receipt',
    entered: ['The price of Butter is saved.', '12.00 EUR/kg Dec 30, 2026 · entered by hand · 6.00 EUR for 0.5 kg'],
    missing: ['Choose an item.', 'Enter the quantity.'],
  },
  bg: {
    ...{ tabs: ['Покупки и наличности', 'Разходи'], only: 'Тук се броят само сканираните касови бонове.', weeks: 'Седмици', again: 'Опитай пак', undo: 'Отмени', save: 'Запази', close: 'Затвори', cancel: 'Отказ' },
    unsupported: 'За разходите е нужна по-нова версия на InventoryService.',
    unreachable: /^Няма връзка с InventoryService\./,
    empty: 'Още няма касови бонове. Снимай бон и запази цените му: платеното се показва тук.',
    months: ['Този месец досега', '28,00 EUR', '2 касови бона', 'Миналия месец', '40,00 EUR', '1 касов бон'],
    less: 'С 12,00 EUR по-малко, отколкото за целия минал месец.',
    first: 'Още няма по-ранен месец за сравнение.',
    soon: 'Първата графика идва на 1.02.2027 г. Тогава ще има три месеца за сравнение.',
    chart: ['Похарчено по месеци', 'Похарчено повече миналия месец, отколкото предишния месец: 40,00 EUR вместо 10,00 EUR.', 'ноември 2026 г.: 40,00 EUR · 1 касов бон'],
    chartOfWeeks: 'Похарчено по седмици',
    heads: ['Месец', 'Платено', 'Касови бонове'],
    row: ['ноември 2026 г.', '40,00 EUR', '1'],
    shops: ['По магазини', 'От 1.10.2026 г. до днес.', ['Billa', '60,00 EUR'], ['Неизвестен магазин', '10,00 EUR'], ['dm', '8,00 EUR']],
    groups: ['По групи храни', ['Плодове', '20,00 EUR'], ['Олио и масло', '6,48 EUR'], ['Още без група', '39,52 EUR'], ['Депозити, отстъпки и редове без цена', '12,00 EUR']],
    each: 'Всяка валута се брои отделно.',
    lev: '5,00 BGN',
    prices: ['Променени цени', 'По-скъпо', 'Butter 13,96 EUR/кг, преди 11,96 (Billa, ноември)', '+16,7% · dm · 28.12.2026 г.', 'По-евтино'],
    noPrices: 'Още няма какво да се сравни. Една цена се брои, когато редът ѝ от бона е свързан с продукт.',
    ...{ receipts: 'Касови бонове', receipt: 'Касов бон', older: 'Покажи по-стари', dm: 'dm 28.12.2026 г. 8,00 EUR' },
    fields: { shop: 'Магазин', total: 'Общо (EUR)', price: 'Цена (EUR)', quantity: 'Количество', item: 'Продукт', paid: 'Платено (EUR)', day: 'Кога' },
    notLinked: 'Не е свързан с продукт',
    sum: 'Сборът на цените е 6,00 EUR, а не 8,00 EUR.',
    ...{ wrong: 'Въведи сума с най-много 2 знака след запетаята.', saved: 'Бонът е запазен.', unsaved: 'Бонът е променен и още не е запазен.', discard: 'Не запазвай' },
    pack: ['Колко има в една опаковка?', 'Пита се само веднъж. Запазва се за Flour.'],
    ...{ remove: 'Изтрий', deleted: 'Бонът е изтрит: 8,00 EUR от dm', restored: 'Бонът е върнат: 8,00 EUR от dm', notRestored: /^Бонът не можа да се върне: 8,00 EUR от dm\. Няма връзка/, gone: 'Този бон вече го няма.' },
    last: 'Последни цени',
    noPriceYet: 'Още няма цена. Тя идва от сканиран касов бон, чийто ред е свързан с този продукт, или я въведи.',
    rows: ['13,96 EUR/кг 28.12.2026 г. · dm · 3,49 EUR за 250 г', '11,96 EUR/кг 12.11.2026 г. · Billa · 2,99 EUR за 250 г'],
    flour: ['1,29 EUR 20.12.2026 г. · Billa', '2,58 EUR/кг 20.12.2026 г. · Billa · 1,29 EUR за 1 бр.', 'Брой като 1 бр.'],
    enter: 'Въведи покупка без касов бон',
    entered: ['Цената на Butter е запазена.', '12,00 EUR/кг 30.12.2026 г. · въведена на ръка · 6,00 EUR за 0,5 кг'],
    missing: ['Избери продукт.', 'Въведи количество.'],
  },
  es: {
    ...{ tabs: ['Compras y existencias', 'Gastos'], only: 'Aquí solo cuentan los tickets escaneados.', weeks: 'Semanas', again: 'Reintentar', undo: 'Deshacer', save: 'Guardar', close: 'Cerrar', cancel: 'Cancelar' },
    unsupported: 'Los gastos necesitan una versión más reciente de InventoryService.',
    unreachable: /^No se ha podido conectar con InventoryService\./,
    empty: 'Aún no hay tickets. Haz una foto de un ticket y guarda sus precios: lo pagado aparece aquí.',
    months: ['Este mes hasta ahora', '28,00 EUR', '2 tickets', 'Mes pasado', '40,00 EUR', '1 ticket'],
    less: '12,00 EUR menos que en todo el mes pasado.',
    first: 'Aún no hay un mes anterior con el que comparar.',
    soon: 'El primer gráfico llega el 1 feb 2027. Entonces habrá tres meses que comparar.',
    chart: ['Gastado por mes', 'Se ha gastado más el mes pasado que el mes anterior: 40,00 EUR en vez de 10,00 EUR.', 'noviembre de 2026: 40,00 EUR · 1 ticket'],
    chartOfWeeks: 'Gastado por semana',
    heads: ['Mes', 'Pagado', 'Tickets'],
    row: ['noviembre de 2026', '40,00 EUR', '1'],
    shops: ['Por tienda', 'Desde el 1 oct 2026 hasta hoy.', ['Billa', '60,00 EUR'], ['Tienda desconocida', '10,00 EUR'], ['dm', '8,00 EUR']],
    groups: ['Por grupo de alimentos', ['Fruta', '20,00 EUR'], ['Aceite y mantequilla', '6,48 EUR'], ['Sin clasificar', '39,52 EUR'], ['Envases, descuentos y líneas sin precio', '12,00 EUR']],
    each: 'Cada moneda se cuenta por separado.',
    lev: '5,00 BGN',
    prices: ['Precios que han cambiado', 'Más caro', 'Butter 13,96 EUR/kg, antes 11,96 en Billa (noviembre)', '+16,7 % · dm · 28 dic 2026', 'Más barato'],
    noPrices: 'Aún no hay nada que comparar. Un precio cuenta cuando su línea del ticket está vinculada a un producto.',
    ...{ receipts: 'Tickets', receipt: 'Ticket', older: 'Mostrar anteriores', dm: 'dm 28 dic 2026 8,00 EUR' },
    fields: { shop: 'Tienda', total: 'Total (EUR)', price: 'Precio (EUR)', quantity: 'Cantidad', item: 'Producto', paid: 'Pagado (EUR)', day: 'Cuándo' },
    notLinked: 'Sin vincular a un producto',
    sum: 'Los precios suman 6,00 EUR, no 8,00 EUR.',
    ...{ wrong: 'Escribe un importe con 2 decimales como máximo.', saved: 'Ticket guardado.', unsaved: 'El ticket ha cambiado y aún no está guardado.', discard: 'No guardar' },
    pack: ['¿Cuánto hay en un paquete?', 'Se pregunta solo una vez. Queda guardado para Flour.'],
    ...{ remove: 'Eliminar', deleted: 'Ticket eliminado: 8,00 EUR en dm', restored: 'El ticket ha vuelto: 8,00 EUR en dm', notRestored: /^No se ha podido recuperar el ticket: 8,00 EUR en dm\. No se ha podido conectar/, gone: 'Este ticket ya no existe.' },
    last: 'Últimos precios',
    noPriceYet: 'Aún no hay ningún precio. Viene de un ticket escaneado con una línea vinculada a este producto, o lo escribes tú.',
    rows: ['13,96 EUR/kg 28 dic 2026 · dm · 3,49 EUR por 250 g', '11,96 EUR/kg 12 nov 2026 · Billa · 2,99 EUR por 250 g'],
    flour: ['1,29 EUR 20 dic 2026 · Billa', '2,58 EUR/kg 20 dic 2026 · Billa · 1,29 EUR por 1 ud.', 'Contar como 1 ud.'],
    enter: 'Añadir una compra sin ticket',
    entered: ['El precio de Butter está guardado.', '12,00 EUR/kg 30 dic 2026 · escrito a mano · 6,00 EUR por 0,5 kg'],
    missing: ['Elige un producto.', 'Escribe la cantidad.'],
  },
} as const;

const butter = stockItem(1, 'Butter', { baseUnit: 'g' });
const flour = stockItem(2, 'Flour', { baseUnit: 'g' });
const bought = (day: string, total: number, lines: ReceiptRequest['lines'], shop?: string, currency = 'EUR'): ReceiptRequest => ({ day, currency, total, lines, ...(shop !== undefined && { shop }) });
const dm = bought('2026-12-28', 8, [{ name: 'BUTTER 250G', quantity: 250, unit: 'g', paid: 3.49, itemId: 1 }, { name: 'SHAMPOO', paid: 2.51 }], 'dm');
const receipts: readonly ReceiptRequest[] = [
  bought('2026-10-03', 10, []),
  bought('2026-11-12', 40, [{ name: 'BUTTER 250G', quantity: 250, unit: 'g', paid: 2.99, itemId: 1 }, { name: 'CHAIR', paid: 37.01 }], 'Billa'),
  bought('2026-12-10', 20, [{ name: 'APPLES', paid: 20 }], 'Billa'),
  dm,
];
const groups = { APPLES: 'fruit', 'BUTTER 250G': 'fats', FISH: 'fish' } as const;
const dearer = {
  ...{ itemId: 1, name: 'Butter', currency: 'EUR', priceUnit: 'kg', changePercent: 16.72 },
  now: { receiptId: 4, lineId: 400, day: '2026-12-28', shop: 'dm', unitPrice: 13.96 },
  before: { receiptId: 2, lineId: 200, day: '2026-11-12', shop: 'Billa', unitPrice: 11.96 },
};

beforeAll(async () => {
  await Promise.all([import('./InventorySection'), import('./InsightsScreen'), import('./PricesCard'), ...languages.map(loadLanguage), ...languages.map(loadInsightsTexts)]);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each(languages)('“Spending” in %s', (language) => {
  const w = words[language];
  const comma = language !== 'en';
  const typed = (amount: string) => (comma ? amount.replace('.', ',') : amount);
  const user = userEvent.setup();
  const plain = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim();
  const button = (name: string) => screen.findByRole('button', { name });
  const text = (wanted: string) => screen.findByText((_, x) => x?.tagName === 'P' && plain(x.textContent) === wanted);
  const table = async (name: string) => [...(await screen.findByRole('table', { name })).querySelectorAll('tbody tr')].map((row) => [...row.children].map((x) => plain(x.textContent)));
  /** Texts of the parts of a row, with a space between them. */
  const parts = (row: Element) => {
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (walker.nextNode()) {
      found.push(walker.currentNode.textContent ?? '');
    }
    return plain(found.join(' '));
  };
  const list = async (name: string) => within(await screen.findByRole('list', { name })).getAllByRole('listitem');
  const dialog = () => screen.findByRole('dialog');
  const line = async (name: string) => within(await dialog()).findByRole('button', { name: new RegExp(`^${name}`) });
  const field = async (label: string) => within(await dialog()).getByLabelText(label);

  function open(api: FakeInventoryApi, hash = '#/inventory/insights/spending') {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/${hash}`);
    return render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
  }
  const shop = (extra: ConstructorParameters<typeof FakeInventoryApi>[0] = {}) => new FakeInventoryApi({ receipts, items: [butter, flour], ...extra });
  async function openReceipt(): Promise<void> {
    await user.click((await list(w.receipts))[0].querySelector('[role="button"]') as Element);
    await line('BUTTER 250G');
  }
  const pick = async (item: string) => {
    await user.click(within(await dialog()).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: item }));
  };

  it('compares this month with the last, and shows the months in a chart and a table, by shop and by food group', async () => {
    const api = shop({ spending: { groups } });
    open(api);
    await text(w.less);
    expect(api.spendingAsked).toEqual([{ by: 'month', from: '2026-06-01' }]);
    expect(screen.getByRole('tab', { name: w.tabs[1] })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: w.tabs[0] })).toHaveAttribute('href', '#/inventory/insights');
    expect(screen.getByText(w.only)).toBeInTheDocument();
    expect([...document.querySelectorAll('dt, dd')].map((x) => plain(x.textContent))).toEqual(w.months);

    await text(w.chart[1]);
    expect(plain(screen.getByRole('slider', { name: w.chart[0] }).getAttribute('aria-valuetext'))).toBe(w.chart[2]);
    expect([...screen.getByRole('table', { name: w.chart[0] }).querySelectorAll('thead th')].map((x) => x.textContent)).toEqual(w.heads);
    expect((await table(w.chart[0]))[1]).toEqual(w.row);

    const [shops, since, ...ofShops] = w.shops;
    expect(await table(shops)).toEqual(ofShops);
    expect(screen.getAllByText((_, x) => x?.tagName === 'P' && plain(x.textContent) === since)).toHaveLength(2);
    const [byGroup, ...ofGroups] = w.groups;
    expect(await table(byGroup)).toEqual(ofGroups);
    expect(screen.queryByText(w.each)).not.toBeInTheDocument();
  });

  it('has no food groups where they are switched off, and goes back to the other tab', async () => {
    open(shop());
    await text(w.less);
    expect(screen.queryByRole('table', { name: w.groups[0] })).not.toBeInTheDocument();
    window.location.hash = '#/inventory/insights';
    await waitFor(() => expect(screen.getByRole('tab', { name: w.tabs[0] })).toHaveAttribute('aria-selected', 'true'));
    expect(screen.queryByText(w.only)).not.toBeInTheDocument();
  });

  it('compares weeks as well; this month stays a month', async () => {
    const api = shop();
    open(api);
    await user.click(await button(w.weeks));
    expect(await table(w.chartOfWeeks)).toHaveLength(14); // from the week of the first receipt
    await text(w.less);
    expect(api.spendingAsked.slice(1)).toEqual([{ by: 'week', from: '2026-06-29' }, { by: 'month', from: '2026-11-01' }]);
  });

  it('says so while there are no receipts yet; a purchase can be entered all the same', async () => {
    open(shop({ receipts: [] }));
    expect(await screen.findByText(w.empty)).toBeInTheDocument();
    expect(screen.getByText(w.only)).toBeInTheDocument();
    expect(await button(w.enter)).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('has one month only: nothing to compare with, and no chart yet', async () => {
    open(shop({ receipts: [dm] }));
    expect(await screen.findByText(w.first)).toBeInTheDocument();
    await text(w.soon);
    expect(document.querySelectorAll('dt')).toHaveLength(1);
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(await table(w.shops[0])).toEqual([w.shops[4]]);
    expect(screen.getByText(w.noPrices)).toBeInTheDocument();
  });

  it('shows two currencies one below the other, and never adds them', async () => {
    open(shop({ receipts: [...receipts, bought('2026-12-29', 5, [], 'dm', 'BGN')] }));
    expect(await screen.findByText(w.each)).toBeInTheDocument();
    const euro = await screen.findByRole('region', { name: 'EUR' });
    const lev = screen.getByRole('region', { name: 'BGN' });
    expect(euro.compareDocumentPosition(lev) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(euro).queryByText(/BGN/)).toBeNull();
    expect(within(lev).queryByText(/EUR/)).toBeNull();
    expect(plain(euro.querySelector('dd')?.textContent)).toBe(w.months[1]);
    expect(plain(lev.querySelector('dd')?.textContent)).toBe(w.lev);
    expect(within(euro).getAllByRole('slider')).toHaveLength(1);
    expect(within(lev).getAllByRole('table')).toHaveLength(2);
    // Every part has a name of its own.
    const ids = [...document.querySelectorAll('[id]')].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('names the prices that changed; one leads to its receipt', async () => {
    open(shop({ spending: { priceChanges: { up: [dearer], down: [] } } }));
    const [title, up, now, about, down] = w.prices;
    expect(await screen.findByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    const [row] = await list(up);
    expect(parts(row)).toBe(`${now} ${about}`);
    expect(screen.queryByText(down)).not.toBeInTheDocument();
    await user.click(within(row).getByRole('button'));
    expect(await dialog()).toHaveAccessibleName(w.receipt);
    expect(await line('BUTTER 250G')).toBeInTheDocument();
  });

  it('lists the receipts, newest first, and older ones on request', async () => {
    const many = Array.from({ length: 21 }, (_, i) => bought(`2026-12-${String(i + 1).padStart(2, '0')}`, 1, [], `Shop ${i + 1}`));
    open(shop({ receipts: [...many, dm] }));
    const rows = await list(w.receipts);
    expect(rows).toHaveLength(20);
    expect(parts(rows[0])).toBe(w.dm);
    await user.click(await button(w.older));
    await waitFor(async () => expect(await list(w.receipts)).toHaveLength(22));
    expect(screen.queryByRole('button', { name: w.older })).not.toBeInTheDocument();
  });

  it('puts a receipt right: what is wrong is said at its field, and only what changed is sent', async () => {
    const api = shop();
    open(api);
    await openReceipt();
    expect(plain((await dialog()).textContent)).toContain(w.sum);
    expect(plain((await line('SHAMPOO')).textContent)).toContain(w.notLinked);
    await user.click(await line('SHAMPOO'));
    const price = await field(w.fields.price);
    await user.clear(price);
    await user.type(price, '1.234');
    await user.click(await line('SHAMPOO')); // closed again
    await user.click(await button(w.save));
    expect(await screen.findByText(w.wrong)).toBeInTheDocument();
    await waitFor(async () => expect(await field(w.fields.price)).toHaveFocus());
    expect(api.receiptChanges).toEqual([]);
    await user.clear(await field(w.fields.price));
    await user.type(await field(w.fields.price), typed('4.51'));
    const total = await field(w.fields.total);
    await user.clear(total);
    await user.type(total, '10{Enter}');
    expect(await screen.findByText(w.saved)).toBeInTheDocument();
    expect(api.receiptChanges).toEqual([{ receiptId: 4, change: { total: 10, lines: [{ id: 401, paid: 4.51 }] } }]);
    await waitFor(() => expect(plain(document.querySelector('dd')?.textContent)).toBe(w.months[1].replace('28', '30')));
  });

  it('asks before what was typed is lost', async () => {
    const api = shop();
    open(api);
    await openReceipt();
    await user.type(await field(w.fields.shop), '!');
    await user.click(await button(w.cancel));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(w.unsaved);
    await user.click(await button(w.discard));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.receiptChanges).toEqual([]);
  });

  it('links a line to an item, and asks once how much is in a pack', async () => {
    const again = bought('2026-12-29', 1.29, [{ name: 'FLOUR T500', paid: 1.29, quantity: 1, unit: 'pcs' }, { name: 'FLOUR T405', paid: 1.39 }], 'Billa');
    const api = shop({ receipts: [again] });
    open(api);
    await user.click((await list(w.receipts))[0].querySelector('[role="button"]') as Element);
    await user.click(await line('FLOUR T500'));
    expect(screen.queryByText(w.pack[0])).not.toBeInTheDocument();
    await pick('Flour');
    const pack = await screen.findByRole('group', { name: w.pack[0] });
    expect(within(pack).getByText(w.pack[1])).toBeInTheDocument();
    await user.type(within(pack).getByLabelText(w.fields.quantity), '500');
    await user.click(await button(w.save));
    expect(await within(pack).findByRole('alert')).toBeInTheDocument(); // 500 of what
    await user.click(within(pack).getAllByRole('button')[0]);
    await user.click(await button(w.save));
    expect(await screen.findByText(w.saved)).toBeInTheDocument();
    expect(api.packSizes.get(2)).toEqual([{ unit: 'pcs', unitAmount: 1, baseAmount: 500 }]);
    expect(api.receiptChanges).toEqual([{ receiptId: 1, change: { lines: [{ id: 100, itemId: 2 }] } }]);

    // The next line of it is not asked about: it was one.
    await user.click((await list(w.receipts))[0].querySelector('[role="button"]') as Element);
    await user.click(await line('FLOUR T405'));
    await pick('Flour');
    expect(await field(w.fields.quantity)).toHaveValue('1');
    expect(screen.queryByText(w.pack[0])).not.toBeInTheDocument();
    await user.click(await button(w.save));
    await waitFor(() => expect(api.receiptChanges.at(-1)).toEqual({ receiptId: 1, change: { lines: [{ id: 101, itemId: 2, quantity: 1, unit: 'pcs' }] } }));
  });

  it('deletes a receipt, and brings it back with one tap, also when that fails at first', async () => {
    const api = shop();
    open(api);
    await openReceipt();
    await user.click(await button(w.remove));
    const snack = await screen.findByRole('alert');
    expect(plain(snack.querySelector('.MuiSnackbarContent-message')?.textContent)).toBe(w.deleted);
    await waitFor(async () => expect(await list(w.receipts)).toHaveLength(3));
    api.failNext.set('createReceipt', { ok: false, status: 0 });
    await user.click(await button(w.undo));
    await waitFor(() => expect(plain(document.querySelector('.MuiSnackbarContent-message')?.textContent)).toMatch(w.notRestored));
    await user.click(await button(w.again));
    await waitFor(() => expect(plain(document.querySelector('.MuiSnackbarContent-message')?.textContent)).toBe(w.restored));
    await waitFor(async () => expect(await list(w.receipts)).toHaveLength(4));
    const [first, second] = api.receiptCalls;
    expect(second).toEqual(first);
    expect(first.request).toEqual(dm);
  });

  it('says when the receipt is gone, does not load, or cannot be saved', async () => {
    const api = shop();
    open(api);
    api.failNext.set('readReceipt', { ok: false, status: 0 });
    await user.click((await list(w.receipts))[0].querySelector('[role="button"]') as Element);
    expect(await within(await dialog()).findByText(w.unreachable)).toBeInTheDocument();
    await user.click(await button(w.again));
    await line('BUTTER 250G');
    await user.type(await field(w.fields.shop), '!');
    api.failNext.set('changeReceipt', { ok: false, status: 0 });
    await user.click(await button(w.save));
    expect(await within(await dialog()).findByText(w.unreachable)).toBeInTheDocument();
    api.receipts = api.receipts?.slice(0, 3);
    await user.click(await button(w.save));
    expect(await within(await dialog()).findByText(w.gone)).toBeInTheDocument();
    await user.click(await button(w.close));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(async () => expect(await list(w.receipts)).toHaveLength(3));
  });

  it('needs an InventoryService that knows receipts, and an answer', async () => {
    const page = open(new FakeInventoryApi({ items: [butter] }));
    expect(await screen.findByText(w.unsupported)).toBeInTheDocument();
    page.unmount();
    const api = shop();
    api.failNext.set('getReceipts', { ok: false, status: 0 });
    open(api);
    expect(await screen.findByText(w.unreachable)).toBeInTheDocument();
    await user.click(await button(w.again));
    await text(w.less);
  });

  it('enters a purchase without a receipt from here, which is no spending', async () => {
    const api = shop();
    open(api);
    await user.click(await button(w.enter));
    await user.click(await button(w.save));
    for (const problem of [...w.missing, w.wrong]) {
      expect(await screen.findByText(problem)).toBeInTheDocument();
    }
    await pick('Butter');
    await user.type(await field(w.fields.quantity), typed('0.5'));
    await user.click(within(await dialog()).getAllByRole('button', { pressed: false })[1]);
    await user.type(await field(w.fields.paid), '6');
    await user.click(await button(w.save));
    expect(await screen.findByText(w.entered[0])).toBeInTheDocument();
    expect(api.entered.get(1)).toEqual({ paid: 6, quantity: 0.5, unit: 'kg', day: '2026-12-30' });
    expect(plain(document.querySelector('dd')?.textContent)).toBe(w.months[1]);
  });

  describe('on an item', () => {
    async function openItem(api: FakeInventoryApi, name: string) {
      const page = open(api, '#/inventory/stock');
      await user.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }));
      return page;
    }

    it('shows its last prices, and takes a purchase without a receipt', async () => {
      const api = shop();
      await openItem(api, 'Butter');
      expect((await list(w.last)).map(parts)).toEqual(w.rows);
      await user.click(await button(w.enter));
      expect(within(await dialog()).getByText('Butter')).toBeInTheDocument();
      await user.type(await field(w.fields.quantity), typed('0.5'));
      await user.click(within(await dialog()).getAllByRole('button', { pressed: false })[1]);
      await user.type(await field(w.fields.paid), '6{Enter}');
      expect(await screen.findByText(w.entered[0])).toBeInTheDocument();
      expect((await list(w.last)).map(parts)).toEqual([w.entered[1], ...w.rows]);
    });

    it('asks once how much is in a pack when a line gives no price', async () => {
      const lines = [{ name: 'FLOUR', paid: 1.29, itemId: 2 }];
      const api = shop({ receipts: [bought('2026-12-19', 1.29, lines, 'Billa'), bought('2026-12-20', 1.29, lines, 'Billa')] });
      await openItem(api, 'Flour');
      expect(parts((await list(w.last))[0])).toBe(`${w.flour[0]} ${w.pack[0]}`);
      await user.click((await screen.findAllByRole('button', { name: w.pack[0] }))[0]);
      await user.type(await field(w.fields.quantity), typed('0.5'));
      await user.click(within(await dialog()).getAllByRole('button', { pressed: false })[1]);
      await user.click(await button(w.save));
      await waitFor(async () => expect(parts((await list(w.last))[0])).toBe(w.flour[1]));
      expect(api.packSizes.get(2)).toEqual([{ unit: 'pcs', unitAmount: 1, baseAmount: 500 }]);
      // The size is known now: the other line needs a tap only.
      expect(screen.queryByRole('button', { name: w.pack[0] })).not.toBeInTheDocument();
      await user.click(await button(w.flour[2]));
      await waitFor(() => expect(screen.queryByRole('button', { name: w.flour[2] })).not.toBeInTheDocument());
      expect(api.receiptChanges).toHaveLength(2);
    });

    it('says when there is none yet, and nothing at all with an older InventoryService', async () => {
      const api = shop({ receipts: [] });
      const page = await openItem(api, 'Butter');
      expect(await screen.findByText(w.noPriceYet)).toBeInTheDocument();
      page.unmount();
      const old = new FakeInventoryApi({ items: [butter] });
      await openItem(old, 'Butter');
      await waitFor(() => expect(old.calls).toContain('getPrices'));
      await waitFor(() => expect(screen.queryByRole('heading', { name: w.last })).not.toBeInTheDocument());
    });
  });
});
