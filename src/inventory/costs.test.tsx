// What something costs to make (CM-130) in every language: on the item, after a batch, and what is left of the sales in "Insights".
// Today is Wednesday, 30 December 2026; prices, receipts and sales are made up.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import type { ReceiptLineRequest, ReceiptRequest, Recipe, StockItem } from './client';
import type { SentSpending } from './insightsClient';
import { loadInsightsTexts } from './insightsTexts';
import { inventorySettingsKey } from './settings';

const words = {
  en: {
    ...{ title: 'What it costs to make', madeOf: 'What it is made of', save: 'Save', cancel: 'Cancel', again: 'Try again', undo: 'Undo', add: 'Enter other costs and selling price', change: 'Change other costs and selling price' },
    stand: [['Cost per piece', '1.10 EUR'], ['Selling price per piece', '3.00 EUR'], ['Left per piece', '1.90 EUR (63.3% of the price)']],
    standParts: [['For 1 pcs', 'Cost'], ['Filament 45 g', '0.90 EUR'], ['Other costs', '0.20 EUR']],
    muffin: ['at least 0.04 EUR, the price of Eggs is missing', '0.08 EUR'],
    muffinParts: [['For 12 pcs', 'Cost'], ['Flour 500 g', '0.45 EUR'], ['Eggs 2 pcs', 'no price yet']],
    together: ['Together at least 0.45 EUR for 12 pcs.', 'Together 0.95 EUR for 12 pcs.'],
    atMost: 'at most 0.96 EUR (96% of the price)',
    ...{ enterEggs: 'Enter the price of Eggs', eggs: '0.50 EUR', eggsSaved: 'The price of Eggs is saved.' },
    unknown: 'not known yet, the prices of Flour and Eggs are missing',
    fields: { other: 'Other costs per piece (EUR)', price: 'Selling price per piece (EUR)', quantity: 'Quantity', paid: 'Paid (EUR)' },
    help: 'Packaging, electricity, work: what it costs besides the material.',
    ...{ wrong: 'Enter an amount with up to 2 decimals.', saved: 'Other costs and selling price saved.', unsaved: 'The amounts are not saved yet.', discard: 'Do not save' },
    loss: ['-0.10 EUR (-10% of the price)', 'It costs more than it sells for.'],
    pack: 'Flour: How much is in a pack?',
    count: 'Flour: Count as 1 pcs',
    lev: 'Flour was paid for in BGN. Only prices in EUR count here.',
    empty: 'The recipe for Filling has nothing in it any more.',
    unit: 'Flour: the unit in the recipe no longer suits this item. Put the recipe right.',
    unreachable: /^Could not reach InventoryService\./,
    recipe: { change: 'Change what goes into it', name: 'Name' },
    perKilo: 'Cost per kg',
    batch: { open: 'Made a batch', good: 'How many good ones (pcs)', some: 'Some failed', failed: 'How many failed (pcs)', record: 'Record the batch' },
    batches: [
      'This batch cost 4.40 EUR: 1.47 EUR per good piece. One failed piece cost 1.10 EUR.',
      'This batch cost 5.50 EUR: 1.83 EUR per good piece. What failed (2 pcs) cost 2.20 EUR.',
      'This batch cost at least 0.45 EUR: at least 0.04 EUR per piece. A price is missing.',
      'This batch cost 2.20 EUR.',
    ],
    sales: 'What is left from sales',
    overview: 'This is an overview, not bookkeeping and not a receipt for customers.',
    since: 'Sales recorded from Oct 1, 2026 until today.',
    sum: 'Sold for 36.00 EUR, which cost 13.20 EUR: 22.80 EUR left.',
    products: [
      'Phone stand Sold: 12 pcs Turnover 36.00 EUR Cost 13.20 EUR Left 22.80 EUR (63.3%) Unknown: 2 pcs sold without a selling price or without a known cost. Not counted here.',
      'Muffin Unknown: 7 pcs sold without a selling price or without a known cost. Not counted here.',
    ],
    chart: 'November 2026: Phone stand Turnover 30.00 EUR · Cost 11.00 EUR · Left 19.00 EUR',
    heads: ['Month', 'Phone stand: Turnover', 'Phone stand: Cost', 'Phone stand: Left'],
    none: 'No sale has both a selling price and a known cost yet. Enter them on the item, under “What it is made of”.',
    lossOfAll: 'Sold for 1.00 EUR, but it cost 3.30 EUR: 2.30 EUR more than came in.',
    noReceipts: 'No receipts yet. Take a photo of a receipt and keep its prices: what was paid shows here.',
    all: 'Show all (7)',
  },
  bg: {
    ...{ title: 'Колко струва направата', madeOf: 'От какво се прави', save: 'Запази', cancel: 'Отказ', again: 'Опитай пак', undo: 'Отмени', add: 'Въведи други разходи и продажна цена', change: 'Промени други разходи и продажна цена' },
    stand: [['Разход на брой', '1,10 EUR'], ['Продажна цена на брой', '3,00 EUR'], ['Остава на брой', '1,90 EUR (63,3% от цената)']],
    standParts: [['За 1 бр.', 'Разход'], ['Filament 45 г', '0,90 EUR'], ['Други разходи', '0,20 EUR']],
    muffin: ['най-малко 0,04 EUR, липсва цената на Eggs', '0,08 EUR'],
    muffinParts: [['За 12 бр.', 'Разход'], ['Flour 500 г', '0,45 EUR'], ['Eggs 2 бр.', 'още няма цена']],
    together: ['Общо най-малко 0,45 EUR за 12 бр.', 'Общо 0,95 EUR за 12 бр.'],
    atMost: 'най-много 0,96 EUR (96% от цената)',
    ...{ enterEggs: 'Въведи цената на Eggs', eggs: '0,50 EUR', eggsSaved: 'Цената на Eggs е запазена.' },
    unknown: 'още не се знае, липсват цените на Flour и Eggs',
    fields: { other: 'Други разходи на брой (EUR)', price: 'Продажна цена на брой (EUR)', quantity: 'Количество', paid: 'Платено (EUR)' },
    help: 'Опаковка, ток, труд: каквото струва освен материалите.',
    ...{ wrong: 'Въведи сума с най-много 2 знака след запетаята.', saved: 'Другите разходи и продажната цена са запазени.', unsaved: 'Сумите още не са запазени.', discard: 'Не запазвай' },
    loss: ['-0,10 EUR (-10% от цената)', 'Направата струва повече от продажната цена.'],
    pack: 'Flour: Колко има в една опаковка?',
    count: 'Flour: Брой като 1 бр.',
    lev: 'Flour: платено е в BGN. Тук се броят само цени в EUR.',
    empty: 'В рецептата за Filling вече няма нищо.',
    unit: 'Flour: мерната единица в рецептата вече не е подходяща. Поправи рецептата.',
    unreachable: /^Няма връзка с InventoryService\./,
    recipe: { change: 'Промени от какво се прави', name: 'Име' },
    perKilo: 'Разход на кг',
    batch: { open: 'Направена партида', good: 'Колко са добрите (бр.)', some: 'Има неуспешни', failed: 'Колко са неуспешните (бр.)', record: 'Запиши партидата' },
    batches: [
      'Тази партида струва 4,40 EUR: 1,47 EUR на брой от добрите. Един неуспешен брой струва 1,10 EUR.',
      'Тази партида струва 5,50 EUR: 1,83 EUR на брой от добрите. Неуспешното (2 бр.) струва 2,20 EUR.',
      'Тази партида струва най-малко 0,45 EUR: най-малко 0,04 EUR на брой. Липсва цена.',
      'Тази партида струва 2,20 EUR.',
    ],
    sales: 'Какво остава от продажбите',
    overview: 'Това е преглед, а не счетоводство и не касов бон за клиенти.',
    since: 'Записаните продажби от 1.10.2026 г. до днес.',
    sum: 'Продадено за 36,00 EUR, при разход 13,20 EUR: остават 22,80 EUR.',
    products: [
      'Phone stand Продадено: 12 бр. Оборот 36,00 EUR Разход 13,20 EUR Остава 22,80 EUR (63,3%) Неизвестно: 2 бр., продадено без продажна цена или без известен разход. Не се брои тук.',
      'Muffin Неизвестно: 7 бр., продадено без продажна цена или без известен разход. Не се брои тук.',
    ],
    chart: 'ноември 2026 г.: Phone stand Оборот 30,00 EUR · Разход 11,00 EUR · Остава 19,00 EUR',
    heads: ['Месец', 'Phone stand: Оборот', 'Phone stand: Разход', 'Phone stand: Остава'],
    none: 'Още никоя продажба няма и продажна цена, и известен разход. Въведи ги при продукта, в „От какво се прави“.',
    lossOfAll: 'Продадено за 1,00 EUR, а е струвало 3,30 EUR: с 2,30 EUR повече от полученото.',
    noReceipts: 'Още няма касови бонове. Снимай бон и запази цените му: платеното се показва тук.',
    all: 'Покажи всички (7)',
  },
  es: {
    ...{ title: 'Cuánto cuesta hacerlo', madeOf: 'De qué está hecho', save: 'Guardar', cancel: 'Cancelar', again: 'Reintentar', undo: 'Deshacer', add: 'Añadir otros gastos y precio de venta', change: 'Cambiar otros gastos y precio de venta' },
    stand: [['Coste por unidad', '1,10 EUR'], ['Precio de venta por unidad', '3,00 EUR'], ['Queda por unidad', '1,90 EUR (63,3 % del precio)']],
    standParts: [['Para 1 ud.', 'Coste'], ['Filament 45 g', '0,90 EUR'], ['Otros gastos', '0,20 EUR']],
    muffin: ['al menos 0,04 EUR, falta el precio de Eggs', '0,08 EUR'],
    muffinParts: [['Para 12 uds.', 'Coste'], ['Flour 500 g', '0,45 EUR'], ['Eggs 2 uds.', 'aún sin precio']],
    together: ['En total, al menos 0,45 EUR para 12 uds.', 'En total, 0,95 EUR para 12 uds.'],
    atMost: 'como mucho 0,96 EUR (96 % del precio)',
    ...{ enterEggs: 'Añadir el precio de Eggs', eggs: '0,50 EUR', eggsSaved: 'El precio de Eggs está guardado.' },
    unknown: 'aún no se sabe, faltan los precios de Flour y Eggs',
    fields: { other: 'Otros gastos por unidad (EUR)', price: 'Precio de venta por unidad (EUR)', quantity: 'Cantidad', paid: 'Pagado (EUR)' },
    help: 'Embalaje, electricidad, trabajo: lo que cuesta aparte del material.',
    ...{ wrong: 'Escribe un importe con 2 decimales como máximo.', saved: 'Otros gastos y precio de venta guardados.', unsaved: 'Los importes aún no se han guardado.', discard: 'No guardar' },
    loss: ['-0,10 EUR (-10 % del precio)', 'Cuesta más que el precio de venta.'],
    pack: 'Flour: ¿Cuánto hay en un paquete?',
    count: 'Flour: Contar como 1 ud.',
    lev: 'Flour: se pagó en BGN. Aquí solo cuentan los precios en EUR.',
    empty: 'La receta de Filling ya no lleva nada.',
    unit: 'Flour: la unidad de la receta ya no sirve para este producto. Corrige la receta.',
    unreachable: /^No se ha podido conectar con InventoryService\./,
    recipe: { change: 'Cambiar qué lleva', name: 'Nombre' },
    perKilo: 'Coste por kg',
    batch: { open: 'Tanda hecha', good: 'Cuánto ha salido bien (uds.)', some: 'Algo ha salido mal', failed: 'Cuánto ha salido mal (uds.)', record: 'Registrar la tanda' },
    batches: [
      'Esta tanda ha costado 4,40 EUR: 1,47 EUR por unidad de lo que ha salido bien. Una unidad que ha salido mal ha costado 1,10 EUR.',
      'Esta tanda ha costado 5,50 EUR: 1,83 EUR por unidad de lo que ha salido bien. Lo que ha salido mal (2 uds.) ha costado 2,20 EUR.',
      'Esta tanda ha costado al menos 0,45 EUR: al menos 0,04 EUR por unidad. Falta un precio.',
      'Esta tanda ha costado 2,20 EUR.',
    ],
    sales: 'Lo que queda de las ventas',
    overview: 'Esto es un resumen, no contabilidad ni un ticket para clientes.',
    since: 'Ventas registradas desde el 1 oct 2026 hasta hoy.',
    sum: 'Vendido por 36,00 EUR, con un coste de 13,20 EUR: quedan 22,80 EUR.',
    products: [
      'Phone stand Vendido: 12 uds. Ingresos 36,00 EUR Coste 13,20 EUR Queda 22,80 EUR (63,3 %) Desconocido: 2 uds., vendido sin precio de venta o sin coste conocido. No cuenta aquí.',
      'Muffin Desconocido: 7 uds., vendido sin precio de venta o sin coste conocido. No cuenta aquí.',
    ],
    chart: 'noviembre de 2026: Phone stand Ingresos 30,00 EUR · Coste 11,00 EUR · Queda 19,00 EUR',
    heads: ['Mes', 'Phone stand: Ingresos', 'Phone stand: Coste', 'Phone stand: Queda'],
    none: 'Ninguna venta tiene aún precio de venta y coste conocido. Añádelos en el producto, en «De qué está hecho».',
    lossOfAll: 'Vendido por 1,00 EUR, pero ha costado 3,30 EUR: 2,30 EUR más de lo que ha entrado.',
    noReceipts: 'Aún no hay tickets. Haz una foto de un ticket y guarda sus precios: lo pagado aparece aquí.',
    all: 'Mostrar todo (7)',
  },
} as const;

const makes = (recipeId: number, recipeName: string): Pick<StockItem, 'madeBy'> => ({ madeBy: { recipeId, recipeName, mode: 'forStock' } });
const flour = stockItem(1, 'Flour', { baseUnit: 'g', amount: 5000 });
const eggs = stockItem(2, 'Eggs', { amount: 30 });
const muffin = stockItem(3, 'Muffin', makes(20, 'Muffins'));
const filament = stockItem(4, 'Filament', { baseUnit: 'g', amount: 1000 });
const stand = stockItem(5, 'Phone stand', makes(21, 'Phone stand'));
const filling = stockItem(6, 'Filling', { baseUnit: 'g', ...makes(22, 'Filling') });
const items = [flour, eggs, muffin, filament, stand];

const forStock = (itemId: number, quantity: number, unit = 'pcs') => ({ itemId, quantity, unit, mode: 'forStock' }) as const;
const muffins: Recipe = {
  ...{ id: 20, name: 'Muffins', servings: 1, product: forStock(3, 12) },
  lines: [{ id: 1, itemId: 1, quantity: 500, unit: 'g' }, { id: 2, itemId: 2, quantity: 2, unit: 'pcs' }],
};
const stands: Recipe = { id: 21, name: 'Phone stand', servings: 1, product: forStock(5, 1), lines: [{ id: 3, itemId: 4, quantity: 45, unit: 'g' }], otherCost: 0.2 };

const receipt = (lines: readonly ReceiptLineRequest[], currency = 'EUR'): ReceiptRequest => ({ day: '2026-12-20', currency, total: 1, lines });
const paidFlour: ReceiptLineRequest = { name: 'FLOUR', quantity: 1, unit: 'kg', paid: 0.9, itemId: 1 };
/** The receipt does not say how much it was. */
const noAmount: ReceiptLineRequest = { name: 'FLOUR', paid: 0.9, itemId: 1 };
const paidFilament: ReceiptLineRequest = { name: 'PLA', quantity: 1, unit: 'kg', paid: 20, itemId: 4 };
const shop = (extra: ConstructorParameters<typeof FakeInventoryApi>[0] = {}) =>
  new FakeInventoryApi({ items, recipes: [muffins, stands], receipts: [receipt([paidFlour, paidFilament])], ...extra });

type Sold = NonNullable<SentSpending['products']>[number];
const sold = (itemId: number, name: string, of: Partial<Sold>): Sold => ({ itemId, name, unit: 'pcs', currency: 'EUR', ...of });
const soldStands = sold(5, 'Phone stand', { quantity: [10, 2], turnover: [30, 6], cost: [11, 2.2], left: [19, 3.8], unknown: [0, 2] });
const soldMuffins = sold(3, 'Muffin', { unknown: [0, 7] });

beforeAll(async () => {
  await Promise.all([import('./InventorySection'), import('./InsightsScreen'), import('./PricesCard'), import('./CostOfMaking'), import('./BatchCost')]);
  await Promise.all([...languages.map(loadLanguage), ...languages.map(loadInsightsTexts)]);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each(languages)('the cost of making something, in %s', (language) => {
  const w = words[language];
  const user = userEvent.setup();
  const plain = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim();
  const typed = (amount: string) => (language === 'en' ? amount : amount.replace('.', ','));
  const button = (name: string) => screen.findByRole('button', { name });
  const field = async (label: string) => within(await screen.findByRole('dialog')).getByLabelText(label);
  const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const parts = (row: Element) => {
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (walker.nextNode()) {
      found.push(walker.currentNode.textContent ?? '');
    }
    return plain(found.join(' '));
  };

  function open(api: FakeInventoryApi, hash: string) {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/${hash}`);
    return render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
  }
  async function openItem(api: FakeInventoryApi, name: string) {
    const page = open(api, '#/inventory/stock');
    await user.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }));
    return page;
  }
  const region = () => screen.findByRole('region', { name: w.title });
  /** Pairs of what is above and below. */
  const amounts = async () => [...(await region()).querySelectorAll('dl > div')].map((x) => [...x.children].map((y) => plain(y.textContent)));
  const table = async () => [...within(await region()).getByRole('table', { name: w.title }).querySelectorAll('tr')].map((row) => [...row.children].map((x) => plain(x.textContent)));
  const costs = (cost: string) => waitFor(async () => expect((await amounts())[0]?.[1]).toBe(cost));
  async function enter(label: string, value: string): Promise<void> {
    const input = await field(label);
    await user.clear(input);
    if (value !== '') {
      await user.type(input, value);
    }
  }

  describe('on the item', () => {
    it('shows each material, the other costs, one piece, the selling price and what is left', async () => {
      await openItem(shop({ items: items.map((x) => (x === stand ? { ...x, sellingPrice: 3 } : x)) }), 'Phone stand');
      expect(await within(await screen.findByRole('region', { name: w.madeOf })).findByRole('region', { name: w.title })).toBeInTheDocument();
      await costs(w.stand[0][1]);
      expect(await amounts()).toEqual(w.stand);
      expect(await table()).toEqual(w.standParts);
      expect(await button(w.change)).toBeInTheDocument();
    });

    it('says “at least” while a price is missing, names it, and takes it on the spot', async () => {
      const api = shop({ items: items.map((x) => (x === muffin ? { ...x, sellingPrice: 1 } : x)) });
      await openItem(api, 'Muffin');
      await costs(w.muffin[0]);
      expect((await amounts())[2][1]).toBe(w.atMost);
      expect(await table()).toEqual(w.muffinParts);
      expect(plain((await region()).textContent)).toContain(w.together[0]);
      await user.click(await button(w.enterEggs));
      expect(within(await screen.findByRole('dialog')).getByText('Eggs')).toBeInTheDocument();
      await enter(w.fields.quantity, '10');
      await enter(w.fields.paid, `${typed('2.5')}{Enter}`);
      expect(await screen.findByText(w.eggsSaved)).toBeInTheDocument();
      expect(api.entered.get(2)).toEqual({ paid: 2.5, quantity: 10, unit: 'pcs', day: '2026-12-30' });
      await costs(w.muffin[1]);
      expect((await table())[2][1]).toBe(w.eggs);
      expect(plain((await region()).textContent)).toContain(w.together[1]);
      expect(screen.queryByRole('button', { name: w.enterEggs })).not.toBeInTheDocument();
    });

    it('does not say 0 when no price is known at all', async () => {
      await openItem(shop({ receipts: [] }), 'Muffin');
      await costs(w.unknown);
    });

    it('takes the other costs and a selling price, both optional, for one piece', async () => {
      const api = shop({ recipes: [muffins, { ...stands, otherCost: undefined }] });
      await openItem(api, 'Phone stand');
      await costs(`${typed('0.90')} EUR`);
      await user.click(await button(w.add));
      expect(await field(w.fields.other)).toHaveAccessibleDescription(w.help);
      await enter(w.fields.other, '0.001');
      await user.click(await button(w.save));
      expect(await field(w.fields.other)).toHaveAccessibleDescription(w.wrong);
      expect(await field(w.fields.other)).toHaveFocus();
      await enter(w.fields.other, typed('0.2'));
      await enter(w.fields.price, '3');
      // The first is saved, the second is not: trying again sends only that one.
      api.failNext.set('setSellingPrice', { ok: false, status: 0 });
      await user.click(await button(w.save));
      expect(await within(await screen.findByRole('dialog')).findByText(w.unreachable)).toBeInTheDocument();
      await user.click(await button(w.save));
      expect(await screen.findByText(w.saved)).toBeInTheDocument();
      expect(api.calls.filter((x) => x === 'setOtherCost' || x === 'setSellingPrice')).toEqual(['setOtherCost', 'setSellingPrice', 'setSellingPrice']);
      await noDialog();
      await costs(w.stand[0][1]);
      expect(await amounts()).toEqual(w.stand);

      // Both can be taken away again, and nothing typed is lost without a question.
      await user.click(await button(w.change));
      expect(await field(w.fields.price)).toHaveValue(typed('3.00'));
      await enter(w.fields.other, '');
      await user.click(await button(w.cancel));
      expect(await screen.findByRole('alertdialog')).toHaveTextContent(w.unsaved);
      await user.click(await button(w.discard));
      await noDialog();
      await user.click(await button(w.change));
      await enter(w.fields.other, '0');
      await enter(w.fields.price, '');
      await user.click(await button(w.save));
      await noDialog();
      await waitFor(async () => expect(await amounts()).toHaveLength(1));
      expect(api.recipes.find(({ id }) => id === 21)?.otherCost).toBeUndefined();
      expect(api.items.find(({ id }) => id === 5)?.sellingPrice).toBeUndefined();
      expect(await button(w.add)).toBeInTheDocument();
    });

    it('says when it sells for less than it costs', async () => {
      await openItem(shop({ items: items.map((x) => (x === stand ? { ...x, sellingPrice: 1 } : x)) }), 'Phone stand');
      expect(await screen.findByText(w.loss[1])).toBeInTheDocument();
      expect((await amounts())[2][1]).toBe(w.loss[0]);
    });

    it('keeps the other costs when what goes into it is changed', async () => {
      const api = shop();
      await openItem(api, 'Phone stand');
      await costs(w.stand[0][1]);
      await user.click(await button(w.recipe.change));
      await enter(w.recipe.name, 'Stand');
      await user.click(await button(w.save));
      await noDialog();
      expect(api.recipes.find(({ id }) => id === 21)).toMatchObject({ name: 'Stand', otherCost: 0.2 });
    });

    it('asks how much is in a pack when the receipt does not say how much was bought', async () => {
      const api = shop({ receipts: [receipt([noAmount])] });
      await openItem(api, 'Muffin');
      await user.click(await button(w.pack));
      await enter(w.fields.quantity, '500');
      await user.click(within(await screen.findByRole('dialog')).getAllByRole('button', { pressed: false })[0]);
      await user.click(await button(w.save));
      await waitFor(async () => expect((await table())[1][1]).toBe(plain(`${typed('0.90')} EUR`)));
      expect(api.packSizes.get(1)).toEqual([{ unit: 'pcs', unitAmount: 1, baseAmount: 500 }]);
      expect(api.receiptChanges).toEqual([{ receiptId: 1, change: { lines: [{ id: 100, quantity: 1, unit: 'pcs' }] } }]);
    });

    it('takes what a receipt says for one pack with a tap when the size is known', async () => {
      const api = shop({ items: items.map((x) => (x === flour ? { ...x, allowedUnits: ['pcs', 'g', 'kg'] as const } : x)), receipts: [receipt([noAmount])] });
      api.packSizes.set(1, [{ unit: 'pcs', unitAmount: 1, baseAmount: 1000 }]);
      await openItem(api, 'Muffin');
      api.failNext.set('changeReceipt', { ok: false, status: 0 });
      await user.click(await button(w.count));
      expect(await within(await region()).findByText(w.unreachable)).toBeInTheDocument();
      await user.click(await button(w.count));
      await costs(w.muffin[0]);
      expect(within(await region()).queryByText(w.unreachable)).not.toBeInTheDocument();
    });

    it('says why another currency, an empty recipe or a unit gives no price', async () => {
      const api = shop({ receipts: [receipt([paidFlour], 'BGN')] });
      const page = await openItem(api, 'Muffin');
      expect(await screen.findByText(w.lev)).toBeInTheDocument();
      page.unmount();
      const nested: Recipe = { ...muffins, lines: [{ id: 1, itemId: 6, quantity: 10, unit: 'g' }, { id: 2, itemId: 1, quantity: 1, unit: 'pcs' }] };
      await openItem(shop({ items: [...items, filling], recipes: [nested, { id: 22, name: 'Filling', servings: 1, product: forStock(6, 1, 'kg'), lines: [] }] }), 'Muffin');
      expect(await screen.findByText(w.empty)).toBeInTheDocument();
      expect(screen.getByText(w.unit)).toBeInTheDocument();
    });

    it('is for a kilo where the product is measured in weight, and names a price missing in the recipe of a material', async () => {
      const fill: Recipe = { id: 22, name: 'Filling', servings: 1, product: forStock(6, 500, 'g'), lines: [{ id: 1, itemId: 2, quantity: 2, unit: 'pcs' }], otherCost: 1 };
      const withFilling: Recipe = { ...muffins, lines: [{ id: 1, itemId: 6, quantity: 100, unit: 'g' }] };
      const api = shop({ items: [...items, filling], recipes: [withFilling, fill], receipts: [] });
      const page = await openItem(api, 'Filling');
      await waitFor(async () => expect((await amounts())[0]?.[0]).toBe(w.perKilo));
      page.unmount();
      await openItem(api, 'Muffin');
      expect(await button(w.enterEggs)).toBeInTheDocument();
      expect((await table())[1][0]).toMatch(/^Filling 100/);
    });

    it('is not there with an older InventoryService, for staff, or without anything in the recipe', async () => {
      const old = shop({ receipts: undefined });
      const page = await openItem(old, 'Muffin');
      await waitFor(() => expect(old.calls).toContain('getRecipeCost'));
      await waitFor(() => expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument());
      expect(await button(w.recipe.change)).toBeInTheDocument();
      page.unmount();
      const api = shop({ recipes: [{ ...muffins, lines: [] }, stands] });
      const other = await openItem(api, 'Muffin');
      await waitFor(() => expect(api.calls).toContain('getRecipeCost'));
      await waitFor(() => expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument());
      other.unmount();
      const staff = shop();
      staff.failNext.set('getRecipeCost', { ok: false, status: 403, code: 'owner_or_member_only' });
      await openItem(staff, 'Muffin');
      await waitFor(() => expect(staff.calls).toContain('getRecipeCost'));
      await waitFor(() => expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument());
    });

    it('can be tried again when it did not load', async () => {
      const api = shop();
      api.failNext.set('getRecipeCost', { ok: false, status: 0 });
      await openItem(api, 'Phone stand');
      expect(await within(await region()).findByText(w.unreachable)).toBeInTheDocument();
      await user.click(within(await region()).getByRole('button', { name: w.again }));
      await costs(w.stand[0][1]);
    });
  });

  describe('after a batch', () => {
    async function make(api: FakeInventoryApi, name: string, good: string, failed?: string): Promise<HTMLElement> {
      await openItem(api, name);
      await user.click(await button(w.batch.open));
      await enter(w.batch.good, good);
      if (failed !== undefined) {
        await user.click(await button(w.batch.some));
        await enter(w.batch.failed, failed);
      }
      await user.click(await button(w.batch.record));
      await noDialog();
      return screen.findByRole('status');
    }

    it.each([
      ['Phone stand', '3', '1', 0],
      ['Phone stand', '3', '2', 1],
      ['Muffin', '12', undefined, 2],
      ['Phone stand', '0', '2', 3],
    ] as const)('says what it cost, failed ones included: %s, %s good and %s failed', async (name, good, failed, index) => {
      const status = await make(shop(), name, good, failed);
      await waitFor(() => expect(plain(status.querySelector('p')?.textContent)).toBe(w.batches[index]));
      await user.click(await button(w.undo));
      await waitFor(() => expect(screen.getByRole('status').querySelector('p')).toBeNull());
    });

    it('says nothing about it when no price is known', async () => {
      const status = await make(shop({ receipts: [] }), 'Muffin', '12');
      expect(status.querySelector('p')).toBeNull();
    });
  });

  describe('in “Insights”', () => {
    const spending = '#/inventory/insights/spending';
    const sales = () => screen.findByRole('region', { name: w.sales });
    const rows = async () => within(await sales()).getAllByRole('listitem').map(parts);

    it('shows turnover, cost and what is left per product, also without receipts, and names what is unknown', async () => {
      open(shop({ receipts: [], spending: { firstSale: '2026-10-05', products: [soldMuffins, soldStands] } }), spending);
      const section = await sales();
      expect(screen.getByText(w.noReceipts)).toBeInTheDocument();
      for (const text of [w.sum, w.since, w.overview]) {
        expect(within(section).getByText((_, x) => x?.tagName === 'P' && plain(x.textContent) === text)).toBeInTheDocument();
      }
      expect(await rows()).toEqual(w.products);
      // By month as well, with a table for screen readers; the muffins have nothing to draw.
      expect(plain(within(section).getByRole('slider').getAttribute('aria-valuetext'))).toBe(w.chart);
      const chart = within(section).getByRole('table', { name: w.sales });
      expect([...chart.querySelectorAll('thead th')].map((x) => x.textContent)).toEqual(w.heads);
      expect(chart.querySelectorAll('tbody tr')).toHaveLength(3);
    });

    it('is next to what was spent, and has no chart before there are three months', async () => {
      const recent = { ...receipt([paidFlour]), day: '2026-12-02' };
      open(shop({ receipts: [recent], spending: { products: [sold(5, 'Phone stand', { quantity: [3], turnover: [1], cost: [3.3], left: [-2.3], unknown: [0] })] } }), spending);
      expect(within(await sales()).getByText((_, x) => x?.tagName === 'P' && plain(x.textContent) === w.lossOfAll)).toBeInTheDocument();
      expect(within(await sales()).queryByRole('slider')).not.toBeInTheDocument();
      expect(screen.getByText(w.overview)).toBeInTheDocument();
    });

    it('says where to enter both when nothing sold has them, and is not there without sales', async () => {
      const page = open(shop({ spending: { products: [soldMuffins] } }), spending);
      expect(await screen.findByText(w.none)).toBeInTheDocument();
      expect(await rows()).toEqual([w.products[1]]);
      page.unmount();
      const api = shop();
      open(api, spending);
      await screen.findByRole('table', { name: /./ });
      expect(screen.queryByRole('region', { name: w.sales })).not.toBeInTheDocument();
      expect(screen.queryByText(w.overview)).not.toBeInTheDocument();
    });

    it('shows the products with the most turnover first, and the others on request', async () => {
      const products = Array.from({ length: 7 }, (_, i) => sold(50 + i, `Part ${i + 1}`, { quantity: [1], turnover: [i + 1], cost: [1], left: [i], unknown: [0] }));
      open(shop({ spending: { products } }), spending);
      expect((await rows()).map((x) => x?.slice(0, 6))).toEqual(['Part 7', 'Part 6', 'Part 5', 'Part 4', 'Part 3', 'Part 2']);
      await user.click(await button(w.all));
      expect(await rows()).toHaveLength(7);
    });
  });
});
