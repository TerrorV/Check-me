// "Sold" and "Made a batch" (CM-125), in every language: what is sent, what is said afterwards, not enough in stock, a lost
// answer, undoing, and the list of the last ones.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import type { Batch, Recipe, Sale } from './client';
import { inventorySettingsKey } from './settings';

const flour = stockItem(1, 'Flour', { baseUnit: 'kg', amount: 5, defaultConsumptionUnit: 'g' });
const eggs = stockItem(2, 'Eggs', { amount: 30 });
const muffin = stockItem(3, 'Muffin', { amount: 17 });
const milk = stockItem(4, 'Milk', { baseUnit: 'ml', amount: 1000 });
const latte = stockItem(5, 'Latte');
const cocoa = stockItem(6, 'Cocoa');

const muffins: Recipe = {
  ...{ id: 20, name: 'Muffins', servings: 1 },
  lines: [
    { id: 1, itemId: 1, quantity: 500, unit: 'g' },
    { id: 2, itemId: 2, quantity: 2, unit: 'pcs' },
  ],
  product: { itemId: 3, quantity: 12, unit: 'pcs', mode: 'forStock' },
};
const lattes: Recipe = {
  ...{ id: 21, name: 'Latte', servings: 1, lines: [{ id: 3, itemId: 4, quantity: 250, unit: 'ml' }] },
  product: { itemId: 5, quantity: 1, unit: 'pcs', mode: 'toOrder' },
};
const cocoas: Recipe = {
  ...{ id: 22, name: 'Cocoa', servings: 1, lines: [{ id: 4, itemId: 4, quantity: 100, unit: 'ml' }] },
  product: { itemId: 6, quantity: 1, unit: 'pcs', mode: 'toOrder' },
};

const words = {
  en: {
    ...{ sold: 'Sold', made: 'Made a batch', log: 'Last sales and batches', logTitle: 'Sales and batches', back: 'Back to stock' },
    ...{ quantity: 'Quantity', cancel: 'Cancel', close: 'Close', again: 'Try again', undo: 'Undo', save: 'Save', search: 'Search items' },
    more: (name: string) => `${name}: more`,
    less: (name: string) => `${name}: less`,
    yours: 'What you make',
    rest: 'Everything else',
    toOrder: 'made when it is ordered',
    recordSale: 'Record the sale',
    nothingSold: 'Pick what was sold first.',
    decimals: /^Use a number/,
    saleDone: 'Sold: Muffin 3 pcs, Latte 2 pcs. Used: Milk 500 ml.',
    saleUndone: 'The sale was undone: Muffin 3 pcs, Latte 2 pcs.',
    short: ['Not enough in stock', 'Milk: 500 ml missing, 100 ml in stock.', 'Record it anyway'],
    shortDone: 'Sold: Latte 2 pcs, Cocoa 1 pcs. Used: Milk 100 ml. Missing: Milk 500 ml.',
    gone: 'Muffin is no longer in InventoryService.',
    noLines: 'Latte has no lines left: their items were deleted.',
    unanswered: 'It is not known whether this was recorded. “Try again” counts it only once.',
    closeUnanswered: ['Close without knowing?', 'It is not known whether this was recorded. Look under “Last sales and batches” before you enter it again.'],
    unsavedSale: 'The sale is not recorded yet.',
    unsavedBatch: 'The batch is not recorded yet.',
    discard: 'Do not save',
    product: 'What you made',
    good: 'How many good ones (pcs)',
    someFailed: 'Some failed',
    failed: 'How many failed (pcs)',
    failedHelp: 'They used up what goes into them and add nothing to the stock.',
    used: 'What was used',
    grams: 'Flour (g)',
    eggs: 'Eggs (pcs)',
    aDate: 'A date',
    expires: 'Best before',
    expiresWrong: 'Enter a whole date, today or later.',
    nothingMade: 'Enter how many you made.',
    quantityMissing: 'Enter the quantity.',
    recordBatch: 'Record the batch',
    batchDone: 'Made: Muffin 20 pcs. Used: Flour 833.333 g, Eggs 3.333 pcs.',
    batchFailed: 'Made: Muffin 20 pcs, 4 pcs failed. Used: Flour 1,000.5 g, Eggs 4 pcs.',
    batchUndone: 'The batch was undone: Muffin 20 pcs.',
    batchShort: 'Flour: 0.3 kg missing, 0.2 kg in stock.',
    correct: 'Correct the stock of Flour',
    correction: 'Correct the stock of Flour',
    says: 'The inventory says 0.2 kg.',
    unknown: 'It is not certain what the inventory says now. “Save” reads it again first, so that nothing counts twice.',
    really: 'How much is really there (kg)',
    none: 'Nothing is made ahead for stock yet. Note in a recipe what goes into a product and what it makes, and choose “I make it ahead, for stock”.',
    recipes: 'Add or change recipes',
    recipeGone: 'Muffin is no longer made ahead for stock: the recipe was changed or deleted elsewhere.',
    recipeChanged: 'The recipe for Muffin was changed elsewhere. Check the amounts and record the batch again.',
    undoShort: 'This batch cannot be undone: of Muffin only 17 pcs are left, and 20 pcs would be taken back.',
    undoDeleted: 'This batch cannot be undone: Muffin was deleted from the inventory.',
    unreachable: /^Could not reach InventoryService\./,
    empty: 'No sales or batches yet.',
    row: /^Made: Muffin 20 pcs\..* · best before Jan 31, 2027Used: Flour 1 kg\.Undo$/,
    rowUndone: /^Sold: Latte 1 pcs\..*Missing: Milk 50 ml\.Undone Dec 30, 2026/,
    undoThis: 'Undo – Made: Muffin 20 pcs.',
    undoBatch: ['Undo this batch?', 'What it used goes back into the stock, and what it made is taken out again.'],
    undoThisSale: 'Undo – Sold: Muffin 1 pcs.',
    undoSale: ['Undo this sale?', 'What it took goes back into the stock.'],
    older: 'Show older ones',
  },
  bg: {
    ...{ sold: 'Продадено', made: 'Направена партида', log: 'Последни продажби и партиди', logTitle: 'Продажби и партиди', back: 'Назад към запасите' },
    ...{ quantity: 'Количество', cancel: 'Отказ', close: 'Затвори', again: 'Опитай пак', undo: 'Отмени', save: 'Запази', search: 'Търси продукт' },
    more: (name: string) => `${name}: още`,
    less: (name: string) => `${name}: по-малко`,
    yours: 'Това, което правиш',
    rest: 'Всичко останало',
    toOrder: 'прави се при поръчка',
    recordSale: 'Запиши продажбата',
    nothingSold: 'Първо избери какво е продадено.',
    decimals: /^Въведи число/,
    saleDone: 'Продадено: Muffin 3 бр., Latte 2 бр. Изразходвано: Milk 500 мл.',
    saleUndone: 'Продажбата е отменена: Muffin 3 бр., Latte 2 бр.',
    short: ['Наличното не стига', 'Milk: не достигат 500 мл, има 100 мл.', 'Запиши въпреки това'],
    shortDone: 'Продадено: Latte 2 бр., Cocoa 1 бр. Изразходвано: Milk 100 мл. Не достигнаха: Milk 500 мл.',
    gone: 'Продуктът „Muffin“ вече не е в InventoryService.',
    noLines: 'В рецептата „Latte“ вече няма продукти, защото са изтрити.',
    unanswered: 'Не е ясно дали това е записано. С „Опитай пак“ ще се отчете само веднъж.',
    closeUnanswered: ['Да се затвори ли, без да е ясно?', 'Не е ясно дали това е записано. Погледни в „Последни продажби и партиди“, преди да го въведеш отново.'],
    unsavedSale: 'Продажбата още не е записана.',
    unsavedBatch: 'Партидата още не е записана.',
    discard: 'Не запазвай',
    product: 'Какво направи',
    good: 'Колко са добрите (бр.)',
    someFailed: 'Има неуспешни',
    failed: 'Колко са неуспешните (бр.)',
    failedHelp: 'Изразходвали са това, от което се правят, но не увеличават запаса.',
    used: 'Какво е изразходвано',
    grams: 'Flour (г)',
    eggs: 'Eggs (бр.)',
    aDate: 'Дата',
    expires: 'Най-добър до',
    expiresWrong: 'Въведи цяла дата, днес или по-късно.',
    nothingMade: 'Въведи колко направи.',
    quantityMissing: 'Въведи количество.',
    recordBatch: 'Запиши партидата',
    batchDone: 'Направено: Muffin 20 бр. Изразходвано: Flour 833,333 г, Eggs 3,333 бр.',
    batchFailed: 'Направено: Muffin 20 бр., неуспешни: 4 бр. Изразходвано: Flour 1000,5 г, Eggs 4 бр.',
    batchUndone: 'Партидата е отменена: Muffin 20 бр.',
    batchShort: 'Flour: не достигат 0,3 кг, има 0,2 кг.',
    correct: 'Коригирай запаса: Flour',
    correction: 'Корекция на запаса: Flour',
    says: 'Отбелязано е, че има 0,2 кг.',
    unknown: 'Не е сигурно какво е отбелязано сега. С „Запази“ то първо ще се прочете отново, за да не се отчете нищо два пъти.',
    really: 'Колко има наистина (кг)',
    none: 'Още нищо не се прави предварително за запас. Запиши в рецепта от какво се прави продуктът и какво се получава и избери „Правя го предварително, за запас“.',
    recipes: 'Добави или промени рецепти',
    recipeGone: 'Продуктът „Muffin“ вече не се прави предварително за запас: рецептата е променена или изтрита от друго място.',
    recipeChanged: 'Рецептата за „Muffin“ е променена от друго място. Провери количествата и запиши партидата отново.',
    undoShort: 'Тази партида не може да се отмени: от „Muffin“ има само 17 бр., а трябва да се извадят 20 бр.',
    undoDeleted: 'Тази партида не може да се отмени: продуктът „Muffin“ е изтрит от наличностите.',
    unreachable: /^Няма връзка с InventoryService\./,
    empty: 'Още няма продажби и партиди.',
    row: /^Направено: Muffin 20 бр\..* · най-добър до 31\.01\.2027 г\.Изразходвано: Flour 1 кг\.Отмени$/,
    rowUndone: /^Продадено: Latte 1 бр\..*Не достигнаха: Milk 50 мл\.Отменено на 30\.12\.2026/,
    undoThis: 'Отмени – Направено: Muffin 20 бр.',
    undoBatch: ['Да се отмени ли тази партида?', 'Изразходваното се връща в запаса, а направеното се вади от него.'],
    undoThisSale: 'Отмени – Продадено: Muffin 1 бр.',
    undoSale: ['Да се отмени ли тази продажба?', 'Каквото е извадено за нея, се връща в запаса.'],
    older: 'Покажи по-стари',
  },
  es: {
    ...{ sold: 'Vendido', made: 'Tanda hecha', log: 'Últimas ventas y tandas', logTitle: 'Ventas y tandas', back: 'Volver a las existencias' },
    ...{ quantity: 'Cantidad', cancel: 'Cancelar', close: 'Cerrar', again: 'Reintentar', undo: 'Deshacer', save: 'Guardar', search: 'Buscar productos' },
    more: (name: string) => `${name}: más`,
    less: (name: string) => `${name}: menos`,
    yours: 'Lo que haces tú',
    rest: 'Todo lo demás',
    toOrder: 'se hace por encargo',
    recordSale: 'Registrar la venta',
    nothingSold: 'Primero elige qué se ha vendido.',
    decimals: /^Usa un número|^Escribe un número/,
    saleDone: 'Vendido: Muffin 3 uds., Latte 2 uds. Gastado: Milk 500 ml.',
    saleUndone: 'Venta deshecha: Muffin 3 uds., Latte 2 uds.',
    short: ['No hay suficiente', 'Milk: faltan 500 ml, hay 100 ml.', 'Registrar de todos modos'],
    shortDone: 'Vendido: Latte 2 uds., Cocoa 1 ud. Gastado: Milk 100 ml. Faltaba: Milk 500 ml.',
    gone: 'El producto «Muffin» ya no está en InventoryService.',
    noLines: 'En la receta «Latte» ya no quedan productos porque se han eliminado.',
    unanswered: 'No se sabe si esto se ha registrado. Con «Reintentar» se cuenta solo una vez.',
    closeUnanswered: ['¿Cerrar sin saberlo?', 'No se sabe si esto se ha registrado. Mira en «Últimas ventas y tandas» antes de volver a introducirlo.'],
    unsavedSale: 'La venta aún no se ha registrado.',
    unsavedBatch: 'La tanda aún no se ha registrado.',
    discard: 'No guardar',
    product: 'Qué has hecho',
    good: 'Cuánto ha salido bien (uds.)',
    someFailed: 'Algo ha salido mal',
    failed: 'Cuánto ha salido mal (uds.)',
    failedHelp: 'Ha gastado lo que lleva y no aumenta las existencias.',
    used: 'Qué se ha gastado',
    grams: 'Flour (g)',
    eggs: 'Eggs (uds.)',
    aDate: 'Una fecha',
    expires: 'Consumo preferente',
    expiresWrong: 'Escribe una fecha completa, de hoy en adelante.',
    nothingMade: 'Escribe cuánto has hecho.',
    quantityMissing: 'Escribe la cantidad.',
    recordBatch: 'Registrar la tanda',
    batchDone: 'Hecho: Muffin 20 uds. Gastado: Flour 833,333 g, Eggs 3,333 uds.',
    batchFailed: 'Hecho: Muffin 20 uds., 4 uds. han salido mal. Gastado: Flour 1000,5 g, Eggs 4 uds.',
    batchUndone: 'Tanda deshecha: Muffin 20 uds.',
    batchShort: 'Flour: faltan 0,3 kg, hay 0,2 kg.',
    correct: 'Corregir las existencias de Flour',
    correction: 'Corregir las existencias de Flour',
    says: 'Según el inventario hay 0,2 kg.',
    unknown: 'No es seguro lo que dice ahora el inventario. Con «Guardar» se vuelve a leer primero, para que nada se cuente dos veces.',
    really: 'Cuánto hay de verdad (kg)',
    none: 'Todavía no se hace nada con antelación. Anota en una receta qué lleva un producto y qué se obtiene, y elige «Lo hago con antelación, para tener existencias».',
    recipes: 'Añadir o cambiar recetas',
    recipeGone: 'El producto «Muffin» ya no se hace con antelación: la receta se ha cambiado o eliminado en otro sitio.',
    recipeChanged: 'La receta de «Muffin» se ha cambiado en otro sitio. Revisa las cantidades y registra la tanda otra vez.',
    undoShort: 'Esta tanda no se puede deshacer: de «Muffin» solo quedan 17 uds. y habría que restar 20 uds.',
    undoDeleted: 'Esta tanda no se puede deshacer: el producto «Muffin» se ha eliminado del inventario.',
    unreachable: /^No se ha podido conectar con InventoryService\./,
    empty: 'Todavía no hay ventas ni tandas.',
    row: /^Hecho: Muffin 20 uds\..* · consumo preferente: 31 ene 2027Gastado: Flour 1 kg\.Deshacer$/,
    rowUndone: /^Vendido: Latte 1 ud\..*Faltaba: Milk 50 ml\.Deshecho el 30 dic 2026/,
    undoThis: 'Deshacer – Hecho: Muffin 20 uds.',
    undoBatch: ['¿Deshacer esta tanda?', 'Lo gastado vuelve a las existencias y lo que se hizo se resta de ellas.'],
    undoThisSale: 'Deshacer – Vendido: Muffin 1 ud.',
    undoSale: ['¿Deshacer esta venta?', 'Lo que se restó vuelve a las existencias.'],
    older: 'Mostrar anteriores',
  },
} as const;

const record = { memberId: null, undoneAt: null, undoneByMemberId: null };
const batchOf = (id: number, extra: Partial<Batch> = {}): Batch => ({
  ...{ ...record, id, createdAt: '2026-12-30T09:00:00Z', recipeName: 'Muffins', itemId: 3, good: 20, failed: 0, unit: 'pcs', expiresOn: null },
  lines: [{ itemId: 1, quantity: 1, unit: 'kg' }],
  ...extra,
});
const saleOf = (id: number, name: string, extra: Partial<Sale> = {}): Sale => ({
  ...{ ...record, id, createdAt: '2026-12-30T08:00:00Z', missing: [] },
  items: [
    {
      ...{ itemId: 3, name, quantity: 1, unit: 'pcs', recipeId: null },
      lines: [{ itemId: 3, quantity: 1, unit: 'pcs', baseUnit: 'pcs', taken: 1, missing: 0 }],
    },
  ],
  ...extra,
});

const button = (name: string | RegExp, inside: HTMLElement = document.body) => within(inside).getByRole('button', { name });
const status = (text: string) => waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const amounts = (api: FakeInventoryApi) => Object.fromEntries(api.items.map(({ name, amount }) => [name, amount]));

beforeAll(() => Promise.all([import('./InventorySection'), ...languages.map(loadLanguage)]));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

/** Answers from something on the way to InventoryService. */
const notAbout = [
  { status: 401, code: 'signed_out', title: 'Sign in first.' },
  { status: 403, code: 'bad_origin', title: 'The call does not come from this app.' },
  { status: 404, code: 'not_found', title: 'Not found.' },
  { status: 408 },
  { status: 429, code: 'rate_limited', title: 'Too many requests.' },
  { status: 400 },
];

const everything = () => ({ items: [flour, eggs, muffin, milk, latte, cocoa], recipes: [muffins, lattes, cocoas] });

describe.each(languages)('in %s', (language) => {
  const w = words[language];

  function open(api: FakeInventoryApi, page = '/stock') {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/#/inventory${page}`);
    const user = userEvent.setup();
    render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
    return user;
  }
  type User = ReturnType<typeof open>;

  const field = (name: string) => screen.getByRole('textbox', { name });
  const row = (name: string) => screen.getByRole('group', { name });
  async function start(user: User, name: string): Promise<HTMLElement> {
    await user.click(await screen.findByRole('button', { name }));
    return screen.findByRole('dialog', { name });
  }
  async function startBatch(user: User): Promise<HTMLElement> {
    const dialog = await start(user, w.made);
    await screen.findByRole('textbox', { name: w.good });
    return dialog;
  }
  async function fill(user: User, name: string, value: string): Promise<void> {
    await user.clear(field(name));
    if (value !== '') {
      await user.type(field(name), value);
    }
  }
  async function sell(user: User, picks: Readonly<Record<string, number>>): Promise<void> {
    await start(user, w.sold);
    for (const [name, count] of Object.entries(picks)) {
      for (let i = 0; i < count; i++) {
        await user.click(button(w.more(name)));
      }
    }
  }

  describe('what was sold', () => {
    it('is picked with plus and minus, recorded once and can be undone', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      const dialog = await start(user, w.sold);
      expect(within(within(dialog).getByRole('list', { name: w.yours })).getAllByRole('group').map((x) => x.getAttribute('aria-label'))).toEqual(['Cocoa', 'Latte', 'Muffin']);
      expect(within(within(dialog).getByRole('list', { name: w.rest })).getAllByRole('group')).toHaveLength(3);
      expect(row('Latte')).toHaveTextContent(w.toOrder);
      for (let i = 0; i < 4; i++) {
        await user.click(button(w.more('Muffin')));
      }
      await user.click(button(w.less('Muffin')));
      expect(within(row('Muffin')).getByRole('textbox', { name: w.quantity })).toHaveValue('3');
      // Down to none: the field goes, and the focus stays in the row.
      await user.click(button(w.more('Cocoa')));
      await user.click(button(w.less('Cocoa')));
      expect(within(row('Cocoa')).queryByRole('textbox')).not.toBeInTheDocument();
      expect(button(w.more('Cocoa'))).toHaveFocus();
      // What is picked stays picked while something else is looked for.
      await user.type(screen.getByRole('searchbox', { name: w.search }), 'lat{Enter}');
      expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
      await user.click(button(w.more('Latte')));
      await user.clear(within(row('Latte')).getByRole('textbox'));
      await user.type(within(row('Latte')).getByRole('textbox'), '2');
      await user.dblClick(button(w.recordSale));
      await status(w.saleDone);
      await noDialog();
      expect(api.sold.map(({ request }) => request)).toEqual([
        {
          items: [
            { itemId: 3, quantity: 3, unit: 'pcs' },
            { itemId: 5, quantity: 2, unit: 'pcs' },
          ],
          recordShort: false,
        },
      ]);
      expect(amounts(api)).toMatchObject({ Muffin: 14, Milk: 500, Latte: 0 });
      await waitFor(() => expect(button(/^Muffin/)).toHaveTextContent('14'));

      api.failNext.set('undoSale', { ok: false, status: 0 });
      await user.click(button(w.undo));
      expect(await screen.findByText(w.unreachable)).toBeInTheDocument();
      await user.click(button(w.undo));
      await status(w.saleUndone);
      expect(screen.queryByText(w.unreachable)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: w.undo })).not.toBeInTheDocument();
      expect(amounts(api)).toMatchObject({ Muffin: 17, Milk: 1000 });
      await waitFor(() => expect(button(/^Muffin/)).toHaveTextContent('17'));
      await user.click(button(w.close));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('says what is wrong before anything is sent', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await start(user, w.sold);
      await user.click(button(w.recordSale));
      expect(screen.getByRole('alert')).toHaveTextContent(w.nothingSold);
      await user.click(button(w.more('Muffin')));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      const quantity = within(row('Muffin')).getByRole('textbox');
      await user.type(quantity, 'x');
      await user.type(screen.getByRole('searchbox'), 'latte');
      await user.click(button(w.recordSale));
      const shown = within(row('Muffin')).getByRole('textbox'); // the search no longer hides it
      expect(shown).toHaveAccessibleDescription(w.decimals);
      expect(shown).toHaveFocus();
      expect(api.sold).toEqual([]);
    });

    it('that stock does not cover says what is missing, and is recorded only when that is wanted', async () => {
      const api = new FakeInventoryApi({ ...everything(), items: [{ ...milk, amount: 100 }, latte, cocoa] });
      const user = open(api);
      await sell(user, { Latte: 2, Cocoa: 1 });
      await user.click(button(w.recordSale));
      const alert = await screen.findByRole('alert');
      // 600 ml for both: the cocoa alone would find enough, but not after the lattes.
      expect(alert).toHaveTextContent(w.short[0]);
      expect(within(alert).getByRole('listitem')).toHaveTextContent(w.short[1]);
      expect(amounts(api)).toMatchObject({ Milk: 100 });
      expect(api.sales).toEqual([]);
      await user.click(button(w.less('Cocoa'))); // changed: it has to be looked at again
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await user.click(button(w.more('Cocoa')));
      await user.click(button(w.recordSale));
      await user.click(await screen.findByRole('button', { name: w.short[2] }));
      await status(w.shortDone);
      expect(api.sold.at(-1)?.request.recordShort).toBe(true);
      expect(new Set(api.sold.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(3);
      expect(amounts(api)).toMatchObject({ Milk: 0 });
    });

    it('says which item or recipe is no longer there', async () => {
      const api = new FakeInventoryApi({ ...everything(), recipes: [{ ...lattes, lines: [] }] });
      const user = open(api);
      await sell(user, { Muffin: 1, Latte: 1 });
      api.items = api.items.filter(({ name }) => name !== 'Muffin');
      await user.click(button(w.recordSale));
      expect(await screen.findByText(w.gone)).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Muffin' })).not.toBeInTheDocument();
      await user.click(button(w.recordSale));
      expect(await screen.findByText(w.noLines)).toBeInTheDocument();
      expect(api.sales).toEqual([]);
    });

    it('counts once when the answer was lost: until then nothing can be changed', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await sell(user, { Muffin: 3 });
      api.loseNext.add('createSale');
      await user.click(button(w.recordSale));
      expect(await screen.findByText(new RegExp(w.unanswered.replace(/[.?]/g, '\\$&')))).toBeInTheDocument();
      expect(within(row('Muffin')).getByRole('textbox')).toBeDisabled();
      expect(button(w.more('Muffin'))).toBeDisabled();
      expect(button(w.again)).toHaveFocus();
      await user.keyboard('{Escape}');
      const question = await screen.findByRole('alertdialog', { name: w.closeUnanswered[0] });
      expect(question).toHaveAccessibleDescription(w.closeUnanswered[1]);
      await user.click(button(w.cancel, question));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      await user.click(button(w.again));
      await noDialog();
      expect(screen.getByRole('status')).toHaveTextContent('Muffin 3');
      expect(api.sold).toHaveLength(2);
      expect(api.sold[1]).toEqual(api.sold[0]);
      expect(api.sales).toHaveLength(1);
      expect(amounts(api)).toMatchObject({ Muffin: 14 });
    });

    it.each(notAbout)('stays shut when trying again is answered $status, which does not say whether it is recorded', async (failure) => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await sell(user, { Muffin: 3 });
      api.loseNext.add('createSale');
      await user.click(button(w.recordSale));
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(w.unanswered));
      const reason = screen.getByRole('alert').textContent;
      api.failNext.set('createSale', { ok: false, ...failure });
      await user.click(button(w.again));
      await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(reason));
      expect(screen.getByRole('alert')).toHaveTextContent(w.unanswered);
      expect(button(w.more('Muffin'))).toBeDisabled();
      expect(screen.queryByRole('button', { name: w.recordSale })).not.toBeInTheDocument();
      await user.click(button(w.cancel));
      const question = await screen.findByRole('alertdialog', { name: w.closeUnanswered[0] });
      await user.click(button(w.cancel, question));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      await user.click(button(w.again));
      await noDialog();
      expect(api.sold).toHaveLength(3);
      expect(new Set(api.sold.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(1);
      expect(api.sales).toHaveLength(1);
      expect(amounts(api)).toMatchObject({ Muffin: 14 });
    });

    it('can be changed again once InventoryService says that it is not recorded', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await sell(user, { Muffin: 3 });
      api.failNext.set('createSale', { ok: false, status: 504 }); // it never arrived
      await user.click(button(w.recordSale));
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(w.unanswered));
      api.items = api.items.map((x) => (x.name === 'Muffin' ? { ...x, amount: 2 } : x));
      await user.click(button(w.again));
      await screen.findByRole('button', { name: w.short[2] });
      await user.click(button(w.less('Muffin')));
      await user.click(button(w.recordSale));
      await noDialog();
      expect(api.sold[2].idempotencyKey).not.toBe(api.sold[1].idempotencyKey);
      expect(api.sales).toHaveLength(1);
      expect(amounts(api)).toMatchObject({ Muffin: 0 });
    });

    it('is not dropped without a word when it is not recorded', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await start(user, w.sold);
      await user.click(button(w.cancel)); // nothing picked
      await noDialog();
      await sell(user, { Muffin: 1 });
      window.history.back();
      const question = await screen.findByRole('alertdialog');
      expect(question).toHaveAccessibleDescription(w.unsavedSale);
      await user.click(button(w.discard, question));
      await noDialog();
      expect(api.sold).toEqual([]);
      await sell(user, { Muffin: 1 });
      await user.keyboard('{Escape}');
      await user.click(button(w.save, await screen.findByRole('alertdialog')));
      await noDialog();
      expect(api.sales).toHaveLength(1);
    });

    it('starts from the item itself, in the unit it is used in', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await user.click(await screen.findByRole('button', { name: /^Flour/ }));
      expect(screen.queryByRole('button', { name: w.made })).not.toBeInTheDocument(); // nobody makes it here
      const dialog = await start(user, w.sold);
      const own = within(row('Flour'));
      expect(own.getByRole('textbox')).toHaveValue('100');
      await user.click(button(w.more('Flour')));
      expect(within(dialog).getAllByRole('button', { pressed: true })).toHaveLength(1);
      await user.click(button(w.recordSale));
      await noDialog();
      expect(api.sold[0].request.items).toEqual([{ itemId: 1, quantity: 200, unit: 'g' }]);
      expect(amounts(api)).toMatchObject({ Flour: 4.8 });
    });
  });

  describe('a batch', () => {
    it('takes what the recipe says for it, and can be undone', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api, '/deductions');
      await startBatch(user);
      expect(screen.getByRole('combobox', { name: w.product })).toHaveDisplayValue('Muffin');
      expect(field(w.good)).toHaveValue('12');
      expect(field(w.grams)).toHaveValue('500');
      expect(screen.queryByRole('textbox', { name: w.failed })).not.toBeInTheDocument();
      await fill(user, w.good, '20');
      expect(field(w.grams)).toHaveValue(language === 'en' ? '833.333' : '833,333');
      await user.dblClick(button(w.recordBatch));
      await status(w.batchDone);
      await noDialog();
      expect(api.made.map(({ request }) => request)).toEqual([{ recipeId: 20, good: 20, failed: 0, expiresOn: null, lines: null }]);
      expect(amounts(api)).toMatchObject({ Muffin: 37, Flour: 4.167 });
      await user.click(button(w.undo));
      await status(w.batchUndone);
      expect(amounts(api)).toMatchObject({ Muffin: 17, Flour: 5 });
    });

    it('has failed ones, amounts that were different and an expiry date when wanted', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await user.click(await screen.findByRole('button', { name: /^Muffin/ }));
      await startBatch(user);
      await fill(user, w.good, '20');
      await user.click(button(w.someFailed));
      await waitFor(() => expect(field(w.failed)).toHaveFocus());
      expect(field(w.failed)).toHaveAccessibleDescription(w.failedHelp);
      await user.type(field(w.failed), '4');
      expect(field(w.grams)).toHaveValue('1000');
      await fill(user, w.grams, language === 'en' ? '1000.5' : '1000,5');
      expect(field(w.eggs)).toHaveValue('4'); // still from the recipe
      await user.click(button(w.aDate));
      const expires = screen.getByLabelText(w.expires);
      fireEvent.change(expires, { target: { value: '2020-01-31' } });
      await user.click(button(w.recordBatch));
      expect(expires).toHaveAccessibleDescription(w.expiresWrong);
      expect(expires).toHaveFocus();
      expect(api.made).toEqual([]);
      fireEvent.change(expires, { target: { value: '2099-01-31' } });
      await user.click(button(w.recordBatch));
      await status(w.batchFailed);
      expect(api.made[0].request).toEqual({
        ...{ recipeId: 20, good: 20, failed: 4, expiresOn: '2099-01-31' },
        lines: [
          { itemId: 1, quantity: 1000.5, unit: 'g' },
          { itemId: 2, quantity: 4, unit: 'pcs' },
        ],
      });
      expect(amounts(api)).toMatchObject({ Muffin: 37, Eggs: 26 });
    });

    it('says what is wrong before anything is sent; 0 is nothing used', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await startBatch(user);
      await fill(user, w.good, '0');
      await user.click(button(w.recordBatch));
      expect(field(w.good)).toHaveAccessibleDescription(w.nothingMade);
      expect(field(w.good)).toHaveFocus();
      await fill(user, w.good, '12');
      await fill(user, w.grams, '');
      await user.click(button(w.recordBatch));
      expect(field(w.grams)).toHaveAccessibleDescription(w.quantityMissing);
      expect(api.made).toEqual([]);
      await user.type(field(w.grams), '0');
      await user.click(button(w.recordBatch));
      await noDialog();
      expect(api.made[0].request.lines).toEqual([{ itemId: 2, quantity: 2, unit: 'pcs' }]);
    });

    it('that stock does not cover is not recorded, and leads to correcting the stock', async () => {
      const api = new FakeInventoryApi({ ...everything(), items: [{ ...flour, amount: 0.2 }, eggs, muffin] });
      const user = open(api);
      await startBatch(user);
      await user.click(button(w.recordBatch));
      const alert = await screen.findByRole('alert');
      expect(within(alert).getByRole('listitem')).toHaveTextContent(w.batchShort);
      expect(within(alert).queryByRole('button', { name: w.short[2] })).not.toBeInTheDocument();
      expect(api.batches).toEqual([]);

      await user.click(button(w.correct));
      let count = await screen.findByRole('dialog', { name: w.correction });
      expect(count).toHaveTextContent(w.says);
      await user.click(button(w.save, count));
      expect(field(w.really)).toHaveAccessibleDescription(w.quantityMissing);
      api.failNext.set('recordMovement', { ok: false, status: 0 });
      await user.type(field(w.really), '2{Enter}');
      expect(await within(count).findByText(w.unreachable)).toBeInTheDocument();
      expect(api.made).toHaveLength(1); // Enter was for this dialog alone
      await user.click(button(w.save, count));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: w.correction })).not.toBeInTheDocument());
      count = screen.getByRole('dialog', { name: w.made });
      expect(api.recorded.map(({ request }) => request)).toEqual(Array(2).fill({ quantity: 1.8, unit: 'kg', reason: 'correction' }));
      expect(api.recorded[1].idempotencyKey).toBe(api.recorded[0].idempotencyKey);
      expect(within(count).queryByRole('alert')).not.toBeInTheDocument();
      await user.click(button(w.recordBatch));
      await noDialog();
      expect(amounts(api)).toMatchObject({ Flour: 1.5, Muffin: 29 });
    });

    /** A correction of the flour from 0.2 to 2 kg that is written, but its answer is lost. */
    async function loseCorrection(api: FakeInventoryApi, user: User): Promise<HTMLElement> {
      await startBatch(user);
      await user.click(button(w.recordBatch));
      await user.click(await screen.findByRole('button', { name: w.correct }));
      const count = await screen.findByRole('dialog', { name: w.correction });
      api.loseNext.add('recordMovement');
      await user.type(field(w.really), '2{Enter}');
      expect(await within(count).findByText(w.unknown)).toBeInTheDocument();
      expect(within(count).queryByText(w.says)).not.toBeInTheDocument();
      expect(within(count).getByRole('alert')).toHaveTextContent(w.unreachable);
      expect(amounts(api)).toMatchObject({ Flour: 2 });
      return count;
    }
    const noCount = () => waitFor(() => expect(screen.queryByRole('dialog', { name: w.correction })).not.toBeInTheDocument());
    const shortOfFlour = () => new FakeInventoryApi({ ...everything(), items: [{ ...flour, amount: 0.2 }, eggs, muffin] });

    it('counts a correction once when its answer was lost and the stock could not be read, also when it is opened again', async () => {
      const api = shortOfFlour();
      const user = open(api);
      const count = await loseCorrection(api, user);
      api.failNext.set('getItems', { ok: false, status: 0 });
      await user.click(button(w.cancel, count));
      await noCount();
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent(w.unreachable);
      await user.click(button(w.correct));
      const again = await screen.findByRole('dialog', { name: w.correction });
      expect(again).toHaveTextContent(w.unknown);
      // Nothing is sent as long as the stock cannot be read.
      api.failNext.set('getItems', { ok: false, status: 0 });
      await user.type(field(w.really), '2{Enter}');
      expect(await within(again).findByText(w.unreachable)).toBeInTheDocument();
      expect(api.recorded).toHaveLength(1);
      await user.click(button(w.save, again));
      await noCount();
      expect(api.recorded).toHaveLength(1);
      expect(amounts(api)).toMatchObject({ Flour: 2 });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('counts another number from what is there after a correction whose answer was lost', async () => {
      const api = shortOfFlour();
      const user = open(api);
      const count = await loseCorrection(api, user);
      await fill(user, w.really, '3');
      await user.click(button(w.save, count));
      await noCount();
      expect(api.recorded.map(({ request }) => request.quantity)).toEqual([1.8, 1]);
      expect(api.recorded[1].idempotencyKey).not.toBe(api.recorded[0].idempotencyKey);
      expect(amounts(api)).toMatchObject({ Flour: 3 });
    });

    it('does not count a correction again when only the stock could not be read after it', async () => {
      const api = shortOfFlour();
      const user = open(api);
      await startBatch(user);
      await user.click(button(w.recordBatch));
      await user.click(await screen.findByRole('button', { name: w.correct }));
      await screen.findByRole('dialog', { name: w.correction });
      await user.type(field(w.really), '2');
      const getItems = api.getItems.bind(api);
      let reads = 0;
      api.getItems = async () => (++reads === 2 ? { ok: false, status: 0 } : getItems());
      await user.keyboard('{Enter}');
      await noCount();
      expect(amounts(api)).toMatchObject({ Flour: 2 });
      await user.click(button(w.correct));
      expect(await screen.findByRole('dialog', { name: w.correction })).toHaveTextContent(w.unknown);
      await user.type(field(w.really), '2{Enter}');
      await noCount();
      expect(api.recorded).toHaveLength(1);
      expect(amounts(api)).toMatchObject({ Flour: 2 });
    });

    it('corrects nothing that is gone, or is counted in another unit now', async () => {
      const api = shortOfFlour();
      const user = open(api);
      await startBatch(user);
      await user.click(button(w.recordBatch));
      await user.click(await screen.findByRole('button', { name: w.correct }));
      const count = await screen.findByRole('dialog', { name: w.correction });
      await user.type(field(w.really), '2');
      api.items = [{ ...flour, baseUnit: 'g', amount: 200 }, eggs, muffin];
      await user.keyboard('{Enter}');
      await waitFor(() => expect(within(count).getByRole('textbox')).toHaveAccessibleDescription(w.quantityMissing));
      expect(within(count).getByRole('textbox')).toHaveValue('');
      expect(within(count).queryByRole('textbox', { name: w.really })).not.toBeInTheDocument();
      api.items = [eggs, muffin];
      await user.type(within(count).getByRole('textbox'), '2000{Enter}');
      expect(await within(count).findByRole('alert')).toHaveTextContent(w.gone.replace('Muffin', 'Flour'));
      expect(api.recorded).toEqual([]);
    });

    it.each(notAbout)('stays shut when trying again is answered $status, which does not say whether it is recorded', async (failure) => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await startBatch(user);
      api.loseNext.add('createBatch');
      await user.click(button(w.recordBatch));
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(w.unanswered));
      const reason = screen.getByRole('alert').textContent;
      api.failNext.set('createBatch', { ok: false, ...failure });
      await user.click(button(w.again));
      await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(reason));
      expect(screen.getByRole('alert')).toHaveTextContent(w.unanswered);
      expect(field(w.good)).toBeDisabled();
      await user.click(button(w.again));
      await noDialog();
      expect(api.made).toHaveLength(3);
      expect(new Set(api.made.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(1);
      expect(api.batches).toHaveLength(1);
      expect(amounts(api)).toMatchObject({ Muffin: 29 });
    });

    it('counts once when the answer was lost', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await startBatch(user);
      api.loseNext.add('createBatch');
      await user.click(button(w.recordBatch));
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(w.unanswered));
      expect(field(w.good)).toBeDisabled();
      await user.click(button(w.again));
      await noDialog();
      expect(api.made[1]).toEqual(api.made[0]);
      expect(api.batches).toHaveLength(1);
      expect(amounts(api)).toMatchObject({ Muffin: 29 });
    });

    it('is asked about before it is dropped', async () => {
      const user = open(new FakeInventoryApi(everything()));
      await startBatch(user);
      await fill(user, w.good, '13');
      await user.click(button(w.cancel));
      const question = await screen.findByRole('alertdialog');
      expect(question).toHaveAccessibleDescription(w.unsavedBatch);
      await user.click(button(w.discard, question));
      await noDialog();
    });

    it('needs a recipe that makes something for stock, and leads there', async () => {
      const user = open(new FakeInventoryApi({ ...everything(), recipes: [lattes] }));
      const dialog = await start(user, w.made);
      expect(await within(dialog).findByText(w.none)).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: w.recordBatch })).not.toBeInTheDocument();
      await user.click(button(w.recipes, dialog));
      await waitFor(() => expect(window.location.hash).toBe('#/inventory/recipes'));
      await noDialog();
    });

    it('says when the recipe was changed or deleted meanwhile', async () => {
      const api = new FakeInventoryApi(everything());
      const user = open(api);
      await startBatch(user);
      await fill(user, w.grams, '900');
      api.recipes = [{ ...muffins, lines: [{ id: 9, itemId: 1, quantity: 600, unit: 'g' }] }];
      api.items = api.items.filter(({ name }) => name !== 'Eggs');
      await user.click(button(w.recordBatch));
      expect(await screen.findByText(w.recipeChanged)).toBeInTheDocument();
      expect(field(w.grams)).toHaveValue('600');
      api.recipes = [];
      await user.click(button(w.recordBatch));
      expect(await screen.findByText(w.recipeGone)).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: w.good })).not.toBeInTheDocument();
      expect(api.batches).toEqual([]);
    });
  });

  describe('the last sales and batches', () => {
    it('say what, when and what was missing, and each can be undone', async () => {
      const undone = saleOf(1, 'Latte', { undoneAt: '2026-12-30T10:00:00Z', missing: [{ itemId: 4, quantity: 50, unit: 'ml' }] });
      const api = new FakeInventoryApi({ ...everything(), sales: [saleOf(2, 'Muffin'), undone], batches: [batchOf(3, { expiresOn: '2027-01-31' })] });
      const user = open(api);
      await user.click(await screen.findByRole('link', { name: w.log }));
      expect(await screen.findByRole('heading', { level: 1, name: w.logTitle })).toBeInTheDocument();
      const list = await screen.findByRole('list', { name: w.logTitle });
      const rows = within(list).getAllByRole('listitem');
      expect(rows).toHaveLength(3);
      expect(rows[0].textContent).toMatch(w.row);
      expect(rows[2].textContent).toMatch(w.rowUndone);
      expect(within(rows[2]).queryByRole('button')).not.toBeInTheDocument();

      // 17 of 20 are left.
      await user.click(button(w.undoThis));
      const question = await screen.findByRole('alertdialog', { name: w.undoBatch[0] });
      expect(question).toHaveTextContent(w.undoBatch[1]);
      await user.click(button(w.undo, question));
      expect(await within(question).findByText(w.undoShort)).toBeInTheDocument();
      api.items = api.items.filter(({ name }) => name !== 'Muffin');
      await user.click(button(w.undo, question));
      expect(await within(question).findByText(w.undoDeleted)).toBeInTheDocument();
      await user.click(button(w.cancel, question));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());

      api.items = [...api.items, muffin];
      await user.click(button(w.undoThisSale));
      const sale = await screen.findByRole('alertdialog', { name: w.undoSale[0] });
      expect(sale).toHaveTextContent(w.undoSale[1]);
      await user.click(button(w.undo, sale));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(amounts(api)).toMatchObject({ Muffin: 18 });
      expect(screen.queryByRole('button', { name: w.undoThisSale })).not.toBeInTheDocument();
      await user.click(button(w.back));
      expect(window.location.hash).toBe('#/inventory/stock');
    });

    it('show the older ones on request, and say when there are none', async () => {
      const api = new FakeInventoryApi({ ...everything(), sales: Array.from({ length: 60 }, (_, i) => saleOf(i + 1, `Muffin ${i}`)) });
      const user = open(api, '/sales');
      const list = await screen.findByRole('list', { name: w.logTitle });
      expect(within(list).getAllByRole('listitem')).toHaveLength(50);
      await user.click(button(w.older));
      expect(within(list).getAllByRole('listitem')).toHaveLength(60);
      expect(screen.queryByRole('button', { name: w.older })).not.toBeInTheDocument();
    });

    it('can be tried again when they did not load', async () => {
      const api = new FakeInventoryApi(everything());
      api.failNext.set('getBatches', { ok: false, status: 0 });
      const user = open(api, '/sales');
      expect(await screen.findByText(w.unreachable)).toBeInTheDocument();
      await user.click(button(w.again));
      expect(await screen.findByText(w.empty)).toBeInTheDocument();
    });
  });
});

it('nothing of it is offered without an inventory, or with nothing in it', async () => {
  window.history.replaceState(null, '', '/#/inventory/sales');
  const { unmount } = render(<App store={new MemoryListStore()} inventoryApi={() => new FakeInventoryApi()} />);
  expect(await screen.findByText('Set the InventoryService address and API key first.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Sales and batches' })).not.toBeInTheDocument();
  unmount();
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  window.history.replaceState(null, '', '/#/inventory/stock');
  render(<App store={new MemoryListStore()} inventoryApi={() => new FakeInventoryApi()} />);
  expect(await screen.findByText(/^Nothing is in stock yet/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sold' })).not.toBeInTheDocument();
});
