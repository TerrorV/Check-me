// What something is made of (CM-124), in every language: entering, changing and deleting a recipe, from the recipes and
// from the item, and each refusal of InventoryService.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import type { InventoryFailure, Recipe } from './client';
import { inventorySettingsKey } from './settings';

const flour = stockItem(1, 'Flour', { baseUnit: 'kg', amount: 5, defaultConsumptionUnit: 'g' });
const eggs = stockItem(2, 'Eggs', { amount: 30 });
const muffin = stockItem(3, 'Muffin');
const bun = stockItem(4, 'Bun');

const muffins: Recipe = {
  id: 20,
  name: 'Muffins',
  servings: 1,
  lines: [
    { id: 1, itemId: 1, quantity: 500, unit: 'g' },
    { id: 2, itemId: 2, quantity: 2, unit: 'pcs' },
  ],
  product: { itemId: 3, quantity: 12, unit: 'pcs', mode: 'forStock' },
};
const pancakes: Recipe = { id: 21, name: 'Pancakes', servings: 4, lines: [{ id: 3, itemId: 1, quantity: 1.5, unit: 'kg' }], product: null };

const words = {
  en: {
    ...{ pcs: 'pcs', name: 'Name', item: 'Item', quantity: 'Quantity', unit: 'Unit', howMany: 'How many', save: 'Save', cancel: 'Cancel' },
    ...{ title: 'Recipes', back: 'Back to deductions', open: 'Add or change recipes', add: 'New recipe', change: 'Change recipe' },
    empty: /^No recipes yet\. A recipe says what something is made of/,
    rows: ['MuffinsFlour 500 g, Eggs 2 pcsMakes Muffin: 12 pcs · made ahead, for stock', 'PancakesFlour 1.5 kg'],
    noLines: 'Nothing goes into it any more: the items were deleted.',
    madeOf: 'What it is made of',
    line: (n: number) => `Line ${n}`,
    addLine: 'Add another item',
    remove: (name: string) => `Remove ${name}`,
    newItem: (name: string) => `Add “${name}” as a new item`,
    isNew: 'New item. “Save” adds it to the inventory, with nothing in stock.',
    servings: 'Servings',
    product: 'What it makes (optional)',
    toOrder: ['I make it when it is ordered', 'None are kept ready: each sale uses up what goes into it.'],
    forStock: ['I make it ahead, for stock', 'A batch uses up what goes into it and adds to the stock; a sale takes from that stock.'],
    nameMissing: 'Enter a name.',
    itemMissing: 'Pick an item, or type a name to add a new one.',
    quantityMissing: 'Enter the quantity.',
    unitMissing: 'Choose a unit.',
    servingsWrong: 'Use a whole number of 1 or more.',
    modeMissing: 'Choose one of the two.',
    itself: '“Muffin” is what this makes, so it cannot go into it.',
    nameTaken: 'There is already a recipe called “Muffins”.',
    productTaken: 'The recipe “Muffins” already makes Muffin. Change that one, or pick another item here.',
    unitRefused: 'Eggs cannot be measured in pcs. Use g or kg.',
    itemGone: 'This item is no longer in the inventory. Pick another one.',
    itemNotAdded: 'Magnet could not be added to the inventory.',
    wasDeleted: 'This recipe was deleted elsewhere. “Save” adds it again.',
    general: 'That did not work: InventoryService answered with error 400.',
    details: 'Details',
    unreachable: /^Could not reach InventoryService\./,
    saved: (name: string) => `Saved the recipe “${name}”.`,
    delete: 'Delete',
    deleteTitle: 'Delete the recipe “Muffins”?',
    deleted: 'Deleted the recipe “Muffins”.',
    unsaved: ['Save the changes?', 'The recipe was changed and is not saved yet.', 'Do not save'],
    ask: 'Do you make this yourself? Then note what goes into it.',
    itemAdd: 'Note what goes into it',
    itemChange: 'Change what goes into it',
    made: 'Made +12 pcs',
    history: 'History',
  },
  bg: {
    ...{ pcs: 'бр.', name: 'Име', item: 'Продукт', quantity: 'Количество', unit: 'Мерна единица', howMany: 'Колко', save: 'Запази', cancel: 'Отказ' },
    ...{ title: 'Рецепти', back: 'Назад към изразходването', open: 'Добави или промени рецепти', add: 'Нова рецепта', change: 'Промяна на рецепта' },
    empty: /^Още няма рецепти\. Рецептата казва от какво се прави нещо/,
    rows: ['MuffinsFlour 500 г, Eggs 2 бр.Получава се: Muffin, 12 бр. · прави се предварително, за запас', 'PancakesFlour 1,5 кг'],
    noLines: 'Вече не се прави от нищо, защото продуктите са изтрити.',
    madeOf: 'От какво се прави',
    line: (n: number) => `Ред ${n}`,
    addLine: 'Добави още един продукт',
    remove: (name: string) => `Премахни „${name}“`,
    newItem: (name: string) => `Добави „${name}“ като нов продукт`,
    isNew: 'Нов продукт. „Запази“ го добавя към наличностите с количество 0.',
    servings: 'Порции',
    product: 'Какво се получава (по желание)',
    toOrder: ['Правя го при поръчка', 'Няма готови бройки: всяка продажба изразходва това, от което се прави.'],
    forStock: [
      'Правя го предварително, за запас',
      'Партидата изразходва това, от което се прави, и увеличава запаса, а продажбата вади от него.',
    ],
    nameMissing: 'Въведи име.',
    itemMissing: 'Избери продукт или напиши име, за да добавиш нов.',
    quantityMissing: 'Въведи количество.',
    unitMissing: 'Избери мерна единица.',
    servingsWrong: 'Въведи цяло число, 1 или повече.',
    modeMissing: 'Избери едното от двете.',
    itself: 'Тук се получава „Muffin“, затова не може и да се прави от него.',
    nameTaken: 'Вече има рецепта с име „Muffins“.',
    productTaken: 'Продуктът „Muffin“ вече се прави по рецептата „Muffins“. Промени нея или избери друг продукт тук.',
    unitRefused: 'Продуктът „Eggs“ не може да се мери в бр. Избери г или кг.',
    itemGone: 'Този продукт вече го няма в наличностите. Избери друг.',
    itemNotAdded: 'Продуктът „Magnet“ не можа да се добави към наличностите.',
    wasDeleted: 'Тази рецепта е изтрита от друго място. „Запази“ я добавя отново.',
    general: 'Не се получи: InventoryService върна грешка 400.',
    details: 'Подробности',
    unreachable: /^Няма връзка с InventoryService\./,
    saved: (name: string) => `Запазена рецепта: „${name}“.`,
    delete: 'Изтрий',
    deleteTitle: 'Да се изтрие ли рецептата „Muffins“?',
    deleted: 'Изтрита рецепта: „Muffins“.',
    unsaved: ['Да се запазят ли промените?', 'Рецептата е променена, но още не е запазена.', 'Не запазвай'],
    ask: 'Ако го правиш ти, запиши от какво.',
    itemAdd: 'Запиши от какво се прави',
    itemChange: 'Промени от какво се прави',
    made: 'Направено +12 бр.',
    history: 'История',
  },
  es: {
    ...{ pcs: 'uds.', name: 'Nombre', item: 'Producto', quantity: 'Cantidad', unit: 'Unidad', howMany: 'Cuánto', save: 'Guardar', cancel: 'Cancelar' },
    ...{ title: 'Recetas', back: 'Volver al consumo', open: 'Añadir o cambiar recetas', add: 'Nueva receta', change: 'Cambiar la receta' },
    empty: /^Todavía no hay recetas\. Una receta dice de qué está hecho algo/,
    rows: ['MuffinsFlour 500 g, Eggs 2 uds.Se obtiene: Muffin, 12 uds. · se hace con antelación, para tener existencias', 'PancakesFlour 1,5 kg'],
    noLines: 'Ya no lleva nada porque los productos se han eliminado.',
    madeOf: 'De qué está hecho',
    line: (n: number) => `Línea ${n}`,
    addLine: 'Añadir otro producto',
    remove: (name: string) => `Quitar «${name}»`,
    newItem: (name: string) => `Añadir «${name}» como producto nuevo`,
    isNew: 'Producto nuevo. «Guardar» lo añade al inventario, sin existencias.',
    servings: 'Raciones',
    product: 'Qué se obtiene (opcional)',
    toOrder: ['Lo hago por encargo', 'No hay unidades preparadas: cada venta gasta lo que lleva.'],
    forStock: [
      'Lo hago con antelación, para tener existencias',
      'Cada tanda gasta lo que lleva y aumenta las existencias; la venta se resta de ellas.',
    ],
    nameMissing: 'Escribe un nombre.',
    itemMissing: 'Elige un producto o escribe un nombre para añadir uno nuevo.',
    quantityMissing: 'Escribe la cantidad.',
    unitMissing: 'Elige una unidad.',
    servingsWrong: 'Escribe un número entero, 1 o más.',
    modeMissing: 'Elige una de las dos opciones.',
    itself: 'Aquí se obtiene «Muffin», así que no puede estar hecho de sí mismo.',
    nameTaken: 'Ya hay una receta con el nombre «Muffins».',
    productTaken: 'El producto «Muffin» ya se hace con la receta «Muffins». Cambia esa o elige otro producto aquí.',
    unitRefused: 'El producto «Eggs» no se puede medir en uds. Usa g o kg.',
    itemGone: 'Este producto ya no está en el inventario. Elige otro.',
    itemNotAdded: 'No se ha podido añadir el producto «Magnet» al inventario.',
    wasDeleted: 'Esta receta se ha eliminado en otro sitio. «Guardar» la añade de nuevo.',
    general: 'No ha funcionado: InventoryService ha respondido con el error 400.',
    details: 'Detalles',
    unreachable: /^No se ha podido conectar con InventoryService\./,
    saved: (name: string) => `Receta guardada: «${name}».`,
    delete: 'Eliminar',
    deleteTitle: '¿Eliminar la receta «Muffins»?',
    deleted: 'Receta eliminada: «Muffins».',
    unsaved: ['¿Guardar los cambios?', 'Has cambiado la receta y aún no se ha guardado.', 'No guardar'],
    ask: '¿Lo haces tú? Entonces anota qué lleva.',
    itemAdd: 'Anotar qué lleva',
    itemChange: 'Cambiar qué lleva',
    made: 'Hecho +12 uds.',
    history: 'Historial',
  },
} as const;

const button = (name: string | RegExp, inside: HTMLElement = document.body) => within(inside).getByRole('button', { name });
const status = (text: string) => waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

beforeAll(() => Promise.all([import('./InventorySection'), ...languages.map(loadLanguage)]));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe.each(languages)('recipes in %s', (language) => {
  const w = words[language];

  function open(api: FakeInventoryApi, page = '/recipes') {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/#/inventory${page}`);
    const user = userEvent.setup();
    render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
    return user;
  }
  type User = ReturnType<typeof open>;

  const dialog = (name: string = w.add) => screen.findByRole('dialog', { name });
  const line = (name: string) => screen.getByRole('group', { name });
  const product = () => screen.getByRole('region', { name: w.product });
  const picker = (inside: HTMLElement) => within(inside).getByRole('combobox', { name: w.item });
  const quantity = (inside: HTMLElement, name: string = w.quantity) => within(inside).getByRole('textbox', { name });
  const units = (inside: HTMLElement) => within(within(inside).getByRole('group', { name: w.unit })).getAllByRole('button');
  const pressed = (inside: HTMLElement) => units(inside).filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.textContent);
  const save = (user: User) => user.click(button(w.save));

  async function pick(user: User, inside: HTMLElement, typed: string, option = typed): Promise<void> {
    await user.type(picker(inside), typed);
    await user.click(await screen.findByRole('option', { name: option }));
  }
  async function newRecipe(user: User, name: string): Promise<void> {
    await user.click(await screen.findByRole('button', { name: w.add }));
    await dialog();
    await user.type(screen.getByRole('textbox', { name: w.name }), name);
  }
  /** Flour, and Muffin as what it makes, ready to be saved. */
  async function fillIn(user: User, name: string): Promise<void> {
    await newRecipe(user, name);
    await pick(user, line(w.line(1)), 'Flour');
    await user.type(quantity(line('Flour')), '500');
    await pick(user, product(), 'Muffin');
    await user.type(quantity(product(), w.howMany), '12');
    await user.click(screen.getByRole('radio', { name: w.forStock[0] }));
  }

  it('are reached from the deductions and say what goes in and what comes out', async () => {
    const api = new FakeInventoryApi({ items: [flour, eggs, muffin], recipes: [pancakes, muffins] });
    const user = open(api, '/deductions');
    await user.click(await screen.findByRole('link', { name: w.open }));
    const list = await screen.findByRole('list', { name: w.title });
    expect(screen.getByRole('heading', { level: 1, name: w.title })).toBeInTheDocument();
    expect(within(list).getAllByRole('button').map((x) => x.textContent)).toEqual(w.rows);
    await user.click(button(w.back));
    expect(window.location.hash).toBe('#/inventory/deductions');
  });

  it('are entered with a product made ahead, and nothing is asked twice', async () => {
    const api = new FakeInventoryApi({ items: [flour, eggs, muffin] });
    const user = open(api);
    expect(await screen.findByText(w.empty)).toBeInTheDocument();
    await newRecipe(user, '  Muffins ');
    await pick(user, line(w.line(1)), 'fl', 'Flour');
    expect(units(line('Flour')).map((x) => x.textContent)).toHaveLength(2);
    expect(pressed(line('Flour'))).toEqual([language === 'bg' ? 'г' : 'g']); // what it is used in
    await user.type(quantity(line('Flour')), language === 'en' ? '500.5' : '500,5');
    await user.click(button(w.addLine));
    expect(picker(line(w.line(2)))).toHaveFocus();
    // The name typed in full is enough.
    await user.type(picker(line(w.line(2))), 'eggs');
    await user.tab();
    await user.type(quantity(line('Eggs')), '2');
    expect(pressed(line('Eggs'))).toEqual([w.pcs]);

    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    await pick(user, product(), 'Muffin');
    expect(screen.queryByRole('textbox', { name: w.servings })).not.toBeInTheDocument();
    for (const [label, help] of [w.toOrder, w.forStock]) {
      expect(screen.getByRole('radio', { name: label })).toHaveAccessibleDescription(help);
      expect(screen.getByRole('radio', { name: label })).not.toBeChecked();
    }
    await user.type(quantity(product(), w.howMany), '12');
    await user.click(screen.getByRole('radio', { name: w.forStock[0] }));
    await save(user);

    await status(w.saved('Muffins'));
    await noDialog();
    expect(api.recipes).toMatchObject([
      {
        name: 'Muffins',
        servings: 1,
        lines: [
          { itemId: 1, quantity: 500.5, unit: 'g' },
          { itemId: 2, quantity: 2, unit: 'pcs' },
        ],
        product: { itemId: 3, quantity: 12, unit: 'pcs', mode: 'forStock' },
      },
    ]);
    expect(await screen.findByRole('list', { name: w.title })).toHaveTextContent('Muffins');
  });

  it('are entered without a product, for some servings', async () => {
    const api = new FakeInventoryApi({ items: [flour] });
    const user = open(api);
    await newRecipe(user, 'Pancakes');
    await pick(user, line(w.line(1)), 'Flour');
    await user.type(quantity(line('Flour')), '300');
    const servings = screen.getByRole('textbox', { name: w.servings });
    await user.clear(servings);
    await user.type(servings, '0');
    await save(user);
    expect(servings).toHaveAccessibleDescription(w.servingsWrong);
    expect(servings).toHaveFocus();
    await user.clear(servings);
    await user.type(servings, '4{Enter}');
    await status(w.saved('Pancakes'));
    expect(api.recipes).toMatchObject([{ servings: 4, product: null }]);
  });

  it('add the items that are missing, also what is made, each once', async () => {
    const api = new FakeInventoryApi({ items: [] });
    const user = open(api);
    await newRecipe(user, 'Phone stand');
    await pick(user, line(w.line(1)), 'Filament', w.newItem('Filament'));
    const filament = line('Filament');
    expect(picker(filament)).toHaveAccessibleDescription(w.isNew);
    await user.type(quantity(filament), '45');
    await save(user);
    // What it is counted in from now on is not guessed.
    expect(within(filament).getByRole('alert')).toHaveTextContent(w.unitMissing);
    expect(units(filament)[0]).toHaveFocus();
    expect(api.calls).not.toContain('createItem');
    await user.click(units(filament)[1]); // g
    await user.click(button(w.addLine));
    await pick(user, line(w.line(2)), 'Magnet', w.newItem('Magnet'));
    await user.type(quantity(line('Magnet')), '1');
    await user.click(units(line('Magnet'))[0]);
    // What is made is offered under the name of the recipe.
    await user.click(picker(product()));
    await user.click(await screen.findByRole('option', { name: w.newItem('Phone stand') }));
    await user.type(quantity(product(), w.howMany), '1');
    await user.click(screen.getByRole('radio', { name: w.toOrder[0] }));
    await save(user);
    await status(w.saved('Phone stand'));
    expect(api.items.map(({ name, baseUnit, amount }) => [name, baseUnit, amount])).toEqual([
      ['Filament', 'g', 0],
      ['Magnet', 'pcs', 0],
      ['Phone stand', 'pcs', 0],
    ]);
    const [a, b, c] = api.items.map((x) => x.id);
    expect(api.recipes).toMatchObject([
      {
        lines: [
          { itemId: a, quantity: 45, unit: 'g' },
          { itemId: b, quantity: 1, unit: 'pcs' },
        ],
        product: { itemId: c, quantity: 1, unit: 'pcs', mode: 'toOrder' },
      },
    ]);
  });

  it('say what is missing before anything is sent, and go to the first of it', async () => {
    const api = new FakeInventoryApi({ items: [flour, muffin] });
    const user = open(api);
    await user.click(await screen.findByRole('button', { name: w.add }));
    await dialog();
    await save(user);
    const name = screen.getByRole('textbox', { name: w.name });
    expect(name).toHaveAccessibleDescription(w.nameMissing);
    expect(name).toHaveFocus();
    expect(picker(line(w.line(1)))).toHaveAccessibleDescription(w.itemMissing);
    await user.type(name, 'Buns');
    await pick(user, line(w.line(1)), 'Muffin');
    await pick(user, product(), 'Muffin');
    await save(user);
    expect(picker(line('Muffin'))).toHaveAccessibleDescription(w.itself);
    expect(quantity(line('Muffin'))).toHaveAccessibleDescription(w.quantityMissing);
    expect(quantity(product(), w.howMany)).toHaveAccessibleDescription(w.quantityMissing);
    expect(within(product()).getByRole('alert')).toHaveTextContent(w.modeMissing);
    expect(api.calls.filter((call) => /Recipe$|createItem/.test(call))).toEqual([]);
  });

  it('are changed: a line goes, the product changes, and servings stay', async () => {
    const api = new FakeInventoryApi({ items: [flour, eggs, muffin, bun], recipes: [{ ...muffins, servings: 6 }] });
    const user = open(api);
    await user.click(await screen.findByRole('button', { name: /^Muffins/ }));
    await dialog(w.change);
    expect(quantity(line('Flour'))).toHaveValue('500');
    expect(screen.getByRole('textbox', { name: w.servings })).toHaveValue('6');
    await user.click(button(w.remove('Eggs')));
    expect(button(w.addLine)).toHaveFocus();
    expect(screen.queryByRole('button', { name: w.remove('Flour') })).not.toBeInTheDocument(); // the last one
    await user.clear(picker(product()));
    await pick(user, product(), 'Bun');
    await user.click(screen.getByRole('radio', { name: w.toOrder[0] }));
    await save(user);
    await status(w.saved('Muffins'));
    expect(api.recipes).toMatchObject([
      { id: 20, servings: 6, lines: [{ itemId: 1 }], product: { itemId: 4, quantity: 12, unit: 'pcs', mode: 'toOrder' } },
    ]);
    expect(api.recipes[0].lines).toHaveLength(1);
  });

  it('are deleted after a question', async () => {
    const api = new FakeInventoryApi({ items: [flour, eggs, muffin], recipes: [muffins] });
    const user = open(api);
    await user.click(await screen.findByRole('button', { name: /^Muffins/ }));
    await user.click(button(w.delete, await dialog(w.change)));
    const question = await screen.findByRole('alertdialog', { name: w.deleteTitle });
    api.failNext.set('deleteRecipe', { ok: false, status: 0 });
    await user.click(button(w.delete, question));
    expect(await within(question).findByText(w.unreachable)).toBeInTheDocument();
    await user.click(button(w.delete, question));
    await status(w.deleted);
    expect(api.recipes).toEqual([]);
    expect(await screen.findByText(w.empty)).toBeInTheDocument();
  });

  it('are not dropped without a word when something is not saved', async () => {
    const user = open(new FakeInventoryApi({ items: [flour] }));
    await user.click(await screen.findByRole('button', { name: w.add }));
    await dialog();
    await user.keyboard('{Escape}'); // nothing typed
    await noDialog();
    await newRecipe(user, 'Buns');
    await user.keyboard('{Escape}');
    const question = await screen.findByRole('alertdialog', { name: w.unsaved[0] });
    expect(question).toHaveAccessibleDescription(w.unsaved[1]);
    await user.click(button(w.unsaved[2], question));
    await noDialog();
  });

  describe('with a name that is typed and not picked', () => {
    const bread: Recipe = { ...pancakes, id: 22, name: 'Bread', servings: 1, lines: [{ id: 1, itemId: 1, quantity: 500, unit: 'g' }] };
    async function openBread(): Promise<{ api: FakeInventoryApi; user: User }> {
      const api = new FakeInventoryApi({ items: [flour, eggs], recipes: [bread] });
      const user = open(api);
      await user.click(await screen.findByRole('button', { name: /^Bread/ }));
      await dialog(w.change);
      return { api, user };
    }
    /** It is shown as a new item, and nothing was sent; its unit is still to be chosen. */
    function expectNew(api: FakeInventoryApi, inside: HTMLElement, name: string): void {
      expect(picker(inside)).toHaveValue(name);
      expect(picker(inside)).toHaveAccessibleDescription(w.isNew);
      expect(pressed(inside)).toEqual([]);
      expect(within(inside).getAllByRole('alert')[0]).toHaveTextContent(w.unitMissing);
      expect(api.calls.filter((call) => /Recipe$|createItem/.test(call))).toEqual([]);
    }

    it.each(['a tap on Save', 'Enter'])('take it as a new item in place of another: %s', async (how) => {
      const { api, user } = await openBread();
      const field = picker(line('Flour'));
      await user.clear(field);
      await user.type(field, 'Spelt flour');
      if (how === 'Enter') {
        await user.keyboard('{Escape}{Enter}'); // the options closed: the field is not left
      } else {
        await save(user);
      }
      expectNew(api, line('Spelt flour'), 'Spelt flour');
      await user.click(units(line('Spelt flour'))[1]); // g
      await save(user);
      await status(w.saved('Bread'));
      expect(api.recipes).toMatchObject([{ lines: [{ itemId: api.items.find((x) => x.name === 'Spelt flour')?.id, quantity: 500, unit: 'g' }] }]);
    });

    it('take it typed over the name that was there', async () => {
      const { api, user } = await openBread();
      await user.type(picker(line('Flour')), ' type 2', { initialSelectionStart: 5, initialSelectionEnd: 5 });
      await save(user);
      expectNew(api, line('Flour type 2'), 'Flour type 2');
    });

    it('take it in a new line', async () => {
      const { api, user } = await openBread();
      await user.click(button(w.addLine));
      await user.type(picker(line(w.line(2))), 'Yeast');
      await save(user);
      expectNew(api, line('Yeast'), 'Yeast');
      expect(quantity(line('Yeast'))).toHaveAccessibleDescription(w.quantityMissing);
      expect(quantity(line('Yeast'))).toHaveFocus();
      await user.type(quantity(line('Yeast')), '7');
      await user.click(units(line('Yeast'))[1]);
      await save(user);
      await status(w.saved('Bread'));
      expect(api.recipes).toMatchObject([{ lines: [{ itemId: 1 }, { quantity: 7, unit: 'g' }] }]);
    });

    it('take it as what is made', async () => {
      const { api, user } = await openBread();
      await user.type(picker(product()), 'Loaf');
      await save(user);
      expectNew(api, product(), 'Loaf');
      await user.type(quantity(product(), w.howMany), '1');
      await user.click(units(product())[0]);
      await user.click(screen.getByRole('radio', { name: w.toOrder[0] }));
      await save(user);
      await status(w.saved('Bread'));
      expect(api.recipes).toMatchObject([{ product: { itemId: api.items.find((x) => x.name === 'Loaf')?.id, quantity: 1, unit: 'pcs' } }]);
    });

    it('take the item that is called so, also with Enter', async () => {
      const { api, user } = await openBread();
      await user.click(button(w.addLine));
      await user.type(picker(line(w.line(2))), 'eggs');
      await user.keyboard('{Escape}{Enter}');
      await user.type(quantity(line('Eggs')), '2{Enter}');
      await status(w.saved('Bread'));
      expect(api.recipes).toMatchObject([{ lines: [{ itemId: 1 }, { itemId: 2, quantity: 2, unit: 'pcs' }] }]);
      expect(api.items).toHaveLength(2);
    });

    it.each([
      ['Cancel', (user: User) => user.click(button(w.cancel))],
      ['Escape', (user: User) => user.keyboard('{Escape}{Escape}')], // the first is for the options
      ['Back', () => Promise.resolve(window.history.back())],
    ])('ask before it is dropped: %s', async (_, leave) => {
      const { api, user } = await openBread();
      await user.click(button(w.addLine));
      await user.type(picker(line(w.line(2))), 'Yeast');
      await leave(user);
      const question = await screen.findByRole('alertdialog', { name: w.unsaved[0] });
      await user.click(button(w.save, question));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expectNew(api, line('Yeast'), 'Yeast');
      await user.click(button(w.cancel));
      await user.click(button(w.unsaved[2], await screen.findByRole('alertdialog')));
      await noDialog();
      expect(api.recipes).toEqual([bread]);
    });

    it('do not ask when it is the name that was there', async () => {
      const { user } = await openBread();
      await user.type(picker(line('Flour')), '{Backspace}r', { initialSelectionStart: 5, initialSelectionEnd: 5 });
      expect(picker(line('Flour'))).toHaveValue('Flour');
      await user.click(button(w.cancel));
      await noDialog();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });

  describe('when InventoryService refuses one', () => {
    it('says that the name is taken', async () => {
      const user = open(new FakeInventoryApi({ items: [flour, eggs, muffin], recipes: [{ ...muffins, product: null }] }));
      await fillIn(user, 'Muffins');
      await save(user);
      const name = screen.getByRole('textbox', { name: w.name });
      await waitFor(() => expect(name).toHaveAccessibleDescription(w.nameTaken));
      expect(name).toHaveFocus();
    });

    it('says which recipe makes the item already', async () => {
      const user = open(new FakeInventoryApi({ items: [flour, eggs, muffin], recipes: [muffins] }));
      await fillIn(user, 'Other muffins');
      await save(user);
      await waitFor(() => expect(picker(product())).toHaveAccessibleDescription(w.productTaken));
      expect(picker(product())).toHaveFocus();
    });

    it('names the item also when it was new here and somebody else added it meanwhile', async () => {
      const api = new FakeInventoryApi({ items: [flour] });
      const user = open(api);
      await newRecipe(user, 'Mine');
      await pick(user, line(w.line(1)), 'Flour');
      await user.type(quantity(line('Flour')), '500');
      await pick(user, product(), 'Muffin', w.newItem('Muffin'));
      await user.type(quantity(product(), w.howMany), '12');
      await user.click(screen.getByRole('radio', { name: w.forStock[0] }));
      api.items = [...api.items, muffin];
      api.recipes = [muffins];
      await save(user);
      await waitFor(() => expect(picker(product())).toHaveAccessibleDescription(w.productTaken));
    });

    it('shows which item takes other units now, and which one is gone', async () => {
      const api = new FakeInventoryApi({ items: [flour, eggs, muffin], recipes: [muffins] });
      const user = open(api);
      await user.click(await screen.findByRole('button', { name: /^Muffins/ }));
      await dialog(w.change);
      api.items = [{ ...eggs, baseUnit: 'g', allowedUnits: ['g', 'kg'] }, flour, muffin];
      await save(user);
      expect(await within(line('Eggs')).findByRole('alert')).toHaveTextContent(w.unitRefused);
      expect(units(line('Eggs'))).toHaveLength(3); // the old one stays to be seen
      await user.click(units(line('Eggs'))[0]);
      api.items = api.items.filter((item) => item.id !== 1);
      await save(user);
      await waitFor(() => expect(picker(line(w.line(1)))).toHaveAccessibleDescription(w.itemGone));
      expect(api.recipes).toEqual([muffins]);
    });

    it('offers to add one again that was deleted elsewhere', async () => {
      const api = new FakeInventoryApi({ items: [flour, eggs, muffin], recipes: [muffins] });
      const user = open(api);
      await user.click(await screen.findByRole('button', { name: /^Muffins/ }));
      await dialog(w.change);
      api.recipes = [];
      await save(user);
      expect(await screen.findByText(w.wasDeleted)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: w.delete })).not.toBeInTheDocument();
      await save(user);
      await status(w.saved('Muffins'));
      expect(api.recipes).toHaveLength(1);
    });

    it.each([
      [{ status: 400, title: 'Invalid recipe.', detail: 'No.' }, w.general],
      [{ status: 0 }, w.unreachable],
    ] as const)('keeps what was typed after anything else: %j', async (failure, text) => {
      const api = new FakeInventoryApi({ items: [flour, eggs, muffin] });
      const user = open(api);
      await fillIn(user, 'Muffins');
      api.failNext.set('createRecipe', { ok: false, ...failure } as InventoryFailure);
      await save(user);
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.queryAllByText(w.details)).toHaveLength(failure.status === 0 ? 0 : 1);
      await save(user);
      await status(w.saved('Muffins'));
    });

    it('does not add an item twice when the answer to that was lost', async () => {
      const api = new FakeInventoryApi({ items: [flour] });
      const user = open(api);
      await newRecipe(user, 'Stand');
      await pick(user, line(w.line(1)), 'Magnet', w.newItem('Magnet'));
      await user.type(quantity(line('Magnet')), '1');
      await user.click(units(line('Magnet'))[0]);
      api.failNext.set('createItem', { ok: false, status: 400, detail: 'No.' });
      await save(user);
      expect(await screen.findByText(w.itemNotAdded)).toBeInTheDocument();
      api.failNext.set('createItem', { ok: false, status: 0 });
      await save(user);
      expect(await screen.findByText(w.unreachable)).toBeInTheDocument();
      api.items = [...api.items, stockItem(9, 'magnet')]; // it had arrived
      await save(user);
      await status(w.saved('Stand'));
      expect(api.items).toHaveLength(2);
      expect(api.recipes).toMatchObject([{ lines: [{ itemId: 9 }] }]);
    });
  });

  it('are reached from the item itself, which says what it is made of', async () => {
    const api = new FakeInventoryApi({ items: [flour, eggs, muffin] });
    api.movements = [
      {
        ...{ id: 1, itemId: 3, delta: 12, enteredQuantity: 12, enteredUnit: 'pcs', reason: 'production', amountAfter: 12 },
        ...{ sourceRef: null, memberId: null, note: null, createdAt: '2026-12-14T12:00:00Z' },
      },
    ];
    const user = open(api, '/stock');
    await user.click(await screen.findByRole('button', { name: /^Muffin/ }));
    expect(await screen.findByRole('list', { name: w.history })).toHaveTextContent(w.made);
    const card = () => screen.getByRole('region', { name: w.madeOf });
    expect(card()).toHaveTextContent(w.ask);
    await user.click(button(w.itemAdd));
    await dialog();
    expect(screen.getByRole('textbox', { name: w.name })).toHaveValue('Muffin');
    expect(picker(product())).toHaveValue('Muffin');
    expect(picker(line(w.line(1)))).toHaveFocus();
    await pick(user, line(w.line(1)), 'Flour');
    await user.type(quantity(line('Flour')), '1');
    await user.type(quantity(product(), w.howMany), '12');
    await user.click(screen.getByRole('radio', { name: w.toOrder[0] }));
    await save(user);
    await status(w.saved('Muffin'));
    await noDialog();
    await waitFor(() => expect(card()).toHaveTextContent('Flour 1'));

    // Changed there, and deleted elsewhere.
    await user.click(button(w.itemChange));
    await dialog(w.change);
    await user.clear(quantity(line('Flour')));
    await user.type(quantity(line('Flour')), '3');
    await save(user);
    await noDialog();
    await waitFor(() => expect(card()).toHaveTextContent('Flour 3'));
    await user.click(button(w.itemChange));
    await user.click(button(w.delete, await dialog(w.change)));
    await user.click(button(w.delete, await screen.findByRole('alertdialog')));
    await waitFor(() => expect(card()).toHaveTextContent(w.ask));
  });
});

describe('recipes', () => {
  const connect = (api: FakeInventoryApi, page: string) => {
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/#/inventory${page}`);
    render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
    return userEvent.setup();
  };

  it('are not offered without an inventory', async () => {
    window.history.replaceState(null, '', '/#/inventory/recipes');
    render(<App store={new MemoryListStore()} inventoryApi={() => new FakeInventoryApi()} />);
    expect(await screen.findByText('Set the InventoryService address and API key first.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New recipe' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Recipes' })).not.toBeInTheDocument();
  });

  it('can be tried again when they did not load', async () => {
    const api = new FakeInventoryApi({ items: [flour, eggs, muffin], recipes: [{ ...pancakes, lines: [] }] });
    api.failNext.set('getItems', { ok: false, status: 0 });
    const user = connect(api, '/recipes');
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Recipes' })).toHaveTextContent('PancakesNothing goes into it any more');
  });

  it('say on the item why its recipe did not load, and drop one that is gone', async () => {
    const api = new FakeInventoryApi({ items: [flour, eggs, muffin], recipes: [muffins] });
    api.failNext.set('getRecipe', { ok: false, status: 500 });
    const user = connect(api, '/stock');
    await user.click(await screen.findByRole('button', { name: /^Muffin/ }));
    const card = await screen.findByRole('region', { name: 'What it is made of' });
    expect(await within(card).findByText(/has a problem at the moment/)).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Try again' }));
    expect(await within(card).findByText('Flour 500 g, Eggs 2 pcs')).toBeInTheDocument();
    expect(within(card).getByText('Makes Muffin: 12 pcs · made ahead, for stock')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All items' }));
    api.recipes = [];
    await user.click(await screen.findByRole('button', { name: /^Muffin/ }));
    expect(await screen.findByText(/^Do you make this yourself\?/)).toBeInTheDocument();
  });
});
