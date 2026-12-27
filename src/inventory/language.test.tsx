// Every inventory screen in Bulgarian and Spanish (CM-077): its main path, and each error it words itself. What
// describeFailure says is in failures.test.ts. Names stay as typed; units and numbers are sent as the API wants them.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, proposal, stockItem, suggestion } from '../test/fakeInventory';
import type { IntakeEntry, Recipe } from './client';
import { inventorySettingsKey } from './settings';

const code = '4006381333931';
const fridge = { id: 10, name: 'Хладилник' };
const milk = stockItem(1, 'Мляко', { baseUnit: 'l', amount: 2, defaultConsumptionUnit: 'ml', locations: [fridge] });
const eggs = stockItem(2, 'Яйца', { amount: 6 });
const pancakes: Recipe = { id: 20, name: 'Палачинки', servings: 4, lines: [{ id: 1, itemId: 1, quantity: 300, unit: 'ml' }] };

const entry = (extra: Partial<IntakeEntry> = {}): IntakeEntry => ({
  id: 1,
  name: 'мляко',
  quantity: 1.5,
  unit: 'l',
  barcode: null,
  createdAt: '2026-12-14T08:00:00Z',
  suggestedItemId: 1,
  ...extra,
});

const words = {
  bg: {
    unreachable: /^Няма връзка с InventoryService\./,
    tryAgain: 'Опитай пак',
    details: 'Подробности',
    general: 'Не се получи: InventoryService върна грешка 400.',
    quantity: 'Количество',
    unit: 'Мерна единица',
    decimals: 'Въведи число с най-много 3 знака след запетаята.',
    quantityMissing: 'Въведи количество.',
    title: 'Наличности',
    back: 'Назад към наличностите',
    leave: 'Към списъка за пазаруване',
    tabs: ['Прибиране', 'Запаси', 'Изразходване', 'Докупуване'],
    settings: {
      title: 'Настройки на наличностите',
      notSet: 'Първо въведи адреса на InventoryService и API ключа.',
      address: 'Адрес на InventoryService',
      key: 'API ключ',
      save: 'Запази',
      forget: 'Забрави',
      addressWrong: 'Въведи адрес като http://server:5190, без нищо след него.',
      keyMissing: 'Въведи API ключа.',
      connected: 'Запазено. Има връзка с InventoryService.',
      refused: 'InventoryService не приема API ключа. Провери настройките.',
    },
    intake: {
      empty: 'Няма покупки за прибиране.',
      bought: 'Купено: 1,5 л',
      item: 'Продукт',
      sameName: 'Предложено: същото име',
      putIn: 'Къде го прибираш?',
      submit: 'Прибери',
      done: 'Прибрано: Мляко, 1,5 л.',
      dismiss: 'Пропусни',
      dismissed: 'Пропусната покупка: мляко.',
      unit: 'Продуктът „Мляко“ не може да се мери в бр. Избери мл или л.',
      pcs: 'бр.',
      wasAssigned: 'Покупката „мляко“ вече е прибрана.',
      wasDismissed: 'Покупката „мляко“ вече е пропусната.',
      gone: 'Покупката „мляко“ вече не чака прибиране.',
      barcodeTaken: `Баркодът ${code} е на продукта „Кисело мляко“. Избери него.`,
      newItem: 'Нов продукт',
      newName: 'Име на новия продукт',
      nameMissing: 'Въведи име.',
      scan: 'Избери продукта със сканиране',
      number: 'Баркод',
      unknownBarcode: `Още няма продукт с баркод ${code}. Сканирай друг или затвори и избери продукта от списъка.`,
      scanned: 'Избрано по баркода',
    },
    stock: {
      items: 'Продукти',
      row: 'МлякоХладилник2 л',
      search: 'Търси продукт',
      noMatch: 'Няма продукт, който съвпада с „хляб“.',
      empty: 'Още няма продукти. Прибери покупка, за да добавиш първия.',
      keptIn: 'Място: Хладилник',
      amount: 'Налично количество',
      noHistory: 'Още няма промени.',
      history: 'История',
      reasons: ['Използвано', 'Продадено', 'Добавено', 'Корекция'],
      submit: 'Запиши',
      done: 'Използвано: Мляко, −250,5 мл. Сега има 1,75 л.',
      row1: /^Използвано −250,5 мл14\.12\.2026 г\., \d{1,2}:\d\d · наличност: 1,75 л$/,
      short: 'Няма достатъчно от „Мляко“: има 2 л, а трябва 5 л.',
      litre: 'л',
      gone: 'Продуктът „Мляко“ вече не е в InventoryService.',
    },
    deduction: {
      title: 'Ръчно изразходване',
      line: 'Мляко · има 2 л',
      confirm: 'Потвърди',
      reject: 'Отхвърли',
      save: 'Запази промените',
      saved: 'Промените са запазени.',
      confirmed: 'Потвърдено: „Ръчно изразходване“. Изразходвано: Мляко 0,5 л, Яйца 2 бр.',
      rejected: 'Отхвърлено: „Ръчно изразходване“. Нищо не е изразходвано.',
      empty: 'Няма нищо за потвърждаване.',
      shortBoth: '2 продукта не стигат. Нищо не е изразходвано.',
      shortOne: '1 продукт не стига. Нищо не е изразходвано.',
      shortMilk: 'Не стига: има 0,1 л, а трябва 0,5 л.',
      noLines: 'Тук вече няма продукти, защото са изтрити. Отхвърли това изразходване.',
      wasConfirmed: 'Изразходването „Ръчно изразходване“ вече е потвърдено от друго място.',
      wasRejected: 'Изразходването „Ръчно изразходване“ вече е отхвърлено от друго място.',
      gone: 'Изразходването „Ръчно изразходване“ вече не е в InventoryService.',
      unit: 'Продуктът „Мляко“ не може да се мери в л. Избери мл.',
    },
    recipe: {
      form: 'По рецепта',
      option: 'Палачинки (4 порции)',
      servings: 'Порции',
      wrong: 'Въведи цяло число, 1 или повече.',
      submit: 'Предложи',
      proposed: 'Предложено: Палачинки за 1 порция. Провери продуктите и потвърди.',
      card: 'Палачинки за 1 порция',
      noLines: 'В рецептата „Палачинки“ вече няма продукти, защото са изтрити.',
      gone: 'Рецептата „Палачинки“ вече не е в InventoryService.',
    },
    reorder: {
      sections: ['Чакат решение', 'Чакат добавяне в списъка', 'В списъка за пазаруване'],
      ranLow: 'Количеството падна до 0,5 л; минимумът е 1 л. Сега има 0,5 л.',
      notYet: 'Още не е в списъка за пазаруване: няма връзка със списъка. InventoryService ще опита пак при следващата проверка.',
      itemNotYet:
        'Продуктът „Мляко“ още не е в списъка за пазаруване: няма връзка със списъка. InventoryService ще опита пак при следващата проверка.',
      accept: 'Добави в списъка',
      added: 'Добавено в списъка за пазаруване: Мляко.',
      dismiss: 'Пропусни',
      dismissed: 'Пропуснато предложение: Мляко. Ще се появи пак, ако количеството мине над минимума и отново падне.',
      alreadyAdded: 'Продуктът „Мляко“ вече е в списъка за пазаруване.',
      wasDismissed: 'Предложението за „Мляко“ вече е пропуснато от друго място.',
      closed: 'Количеството на „Мляко“ отново е над минимума. Няма нужда от докупуване.',
      gone: 'Предложението за „Мляко“ вече не е в InventoryService.',
      empty: /^Няма нищо за докупуване\./,
      form: 'Докупуване',
      open: 'Минимум',
      level: 'Минимално количество',
      wrong: 'Въведи 0 или повече, с най-много 3 знака след запетаята.',
      missing: 'За „Автоматично“ трябва да има минимум.',
      modes: ['Изключено', 'Предлагай', 'Автоматично'],
      save: 'Запази докупуването',
      saved: 'Запазено. При 0,75 л или по-малко продуктът „Мляко“ се добавя автоматично в списъка за пазаруване.',
    },
  },
  es: {
    unreachable: /^No se ha podido conectar con InventoryService\./,
    tryAgain: 'Reintentar',
    details: 'Detalles',
    general: 'No ha funcionado: InventoryService ha respondido con el error 400.',
    quantity: 'Cantidad',
    unit: 'Unidad',
    decimals: 'Escribe un número con 3 decimales como máximo.',
    quantityMissing: 'Escribe la cantidad.',
    title: 'Inventario',
    back: 'Volver al inventario',
    leave: 'Volver a la lista de la compra',
    tabs: ['Colocar', 'Existencias', 'Consumo', 'Reposición'],
    settings: {
      title: 'Ajustes del inventario',
      notSet: 'Primero indica la dirección de InventoryService y la clave API.',
      address: 'Dirección de InventoryService',
      key: 'Clave API',
      save: 'Guardar',
      forget: 'Olvidar',
      addressWrong: 'Escribe una dirección como http://server:5190, sin nada detrás.',
      keyMissing: 'Escribe la clave API.',
      connected: 'Guardado. Conectado con InventoryService.',
      refused: 'InventoryService no acepta la clave API. Revisa los ajustes.',
    },
    intake: {
      empty: 'No hay nada que colocar.',
      bought: 'Comprado: 1,5 l',
      item: 'Producto',
      sameName: 'Sugerencia: mismo nombre',
      putIn: '¿Dónde lo pones?',
      submit: 'Colocar',
      done: 'Colocado: Мляко, 1,5 l.',
      dismiss: 'Descartar',
      dismissed: 'Compra descartada: мляко.',
      unit: 'El producto «Мляко» no se puede medir en uds. Usa ml o l.',
      pcs: 'uds.',
      wasAssigned: 'La compra «мляко» ya estaba colocada.',
      wasDismissed: 'La compra «мляко» ya estaba descartada.',
      gone: 'La compra «мляко» ya no está pendiente de colocar.',
      barcodeTaken: `El código de barras ${code} es del producto «Кисело мляко». Elige ese producto.`,
      newItem: 'Producto nuevo',
      newName: 'Nombre del producto nuevo',
      nameMissing: 'Escribe un nombre.',
      scan: 'Escanear para elegir el producto',
      number: 'Código',
      unknownBarcode: `Ningún producto tiene todavía el código de barras ${code}. Escanea otro, o cierra y elige el producto de la lista.`,
      scanned: 'Elegido por el código de barras',
    },
    stock: {
      items: 'Productos',
      row: 'МлякоХладилник2 l',
      search: 'Buscar productos',
      noMatch: 'Ningún producto coincide con «хляб».',
      empty: 'Todavía no hay productos. Coloca una compra para añadir el primero.',
      keptIn: 'Lugar: Хладилник',
      amount: 'Cantidad disponible',
      noHistory: 'Todavía no hay movimientos.',
      history: 'Historial',
      reasons: ['Usado', 'Vendido', 'Añadido', 'Corrección'],
      submit: 'Registrar',
      done: 'Usado: Мляко, −250,5 ml. Ahora hay 1,75 l.',
      row1: /^Usado −250,5 ml14 dic 2026, \d{1,2}:\d\d · existencias: 1,75 l$/,
      short: 'No hay suficiente de «Мляко»: hay 2 l y esto requiere 5 l.',
      litre: 'l',
      gone: 'El producto «Мляко» ya no está en InventoryService.',
    },
    deduction: {
      title: 'Consumo manual',
      line: 'Мляко · hay 2 l',
      confirm: 'Confirmar',
      reject: 'Rechazar',
      save: 'Guardar cambios',
      saved: 'Cambios guardados.',
      confirmed: 'Confirmado: «Consumo manual». Gastado: Мляко 0,5 l, Яйца 2 uds.',
      rejected: 'Rechazado: «Consumo manual». No se ha gastado nada.',
      empty: 'No hay nada que confirmar.',
      shortBoth: 'No hay suficiente de 2 productos. No se ha gastado nada.',
      shortOne: 'No hay suficiente de 1 producto. No se ha gastado nada.',
      shortMilk: 'No alcanza: hay 0,1 l y esto requiere 0,5 l.',
      noLines: 'Aquí ya no quedan productos porque se han eliminado. Rechaza este consumo.',
      wasConfirmed: 'El consumo «Consumo manual» ya se ha confirmado en otro sitio.',
      wasRejected: 'El consumo «Consumo manual» ya se ha rechazado en otro sitio.',
      gone: 'El consumo «Consumo manual» ya no está en InventoryService.',
      unit: 'El producto «Мляко» no se puede medir en l. Usa ml.',
    },
    recipe: {
      form: 'A partir de una receta',
      option: 'Палачинки (4 raciones)',
      servings: 'Raciones',
      wrong: 'Escribe un número entero, 1 o más.',
      submit: 'Proponer',
      proposed: 'Propuesto: Палачинки para 1 ración. Revisa los productos y confirma.',
      card: 'Палачинки para 1 ración',
      noLines: 'En la receta «Палачинки» ya no quedan productos porque se han eliminado.',
      gone: 'La receta «Палачинки» ya no está en InventoryService.',
    },
    reorder: {
      sections: ['Por decidir', 'Pendientes de añadir a la lista', 'En la lista de la compra'],
      ranLow: 'La cantidad bajó a 0,5 l; el mínimo es 1 l. Ahora hay 0,5 l.',
      notYet:
        'Todavía no está en la lista de la compra: no se ha podido conectar con la lista. InventoryService lo intentará de nuevo en la próxima comprobación.',
      itemNotYet:
        'El producto «Мляко» todavía no está en la lista de la compra: no se ha podido conectar con la lista. InventoryService lo intentará de nuevo en la próxima comprobación.',
      accept: 'Añadir a la lista',
      added: 'Añadido a la lista de la compra: Мляко.',
      dismiss: 'Descartar',
      dismissed: 'Sugerencia descartada: Мляко. Volverá a aparecer si la cantidad supera el mínimo y baja de nuevo.',
      alreadyAdded: 'El producto «Мляко» ya está en la lista de la compra.',
      wasDismissed: 'La sugerencia para «Мляко» ya se ha descartado en otro sitio.',
      closed: 'La cantidad de «Мляко» vuelve a estar por encima del mínimo. No hace falta reponer.',
      gone: 'La sugerencia para «Мляко» ya no está en InventoryService.',
      empty: /^No hay nada que reponer\./,
      form: 'Reposición',
      open: 'Mínimo',
      level: 'Cantidad mínima',
      wrong: 'Escribe 0 o más, con 3 decimales como máximo.',
      missing: 'Para «Automático» hace falta un mínimo.',
      modes: ['Desactivado', 'Sugerir', 'Automático'],
      save: 'Guardar reposición',
      saved: 'Guardado. Con 0,75 l o menos, «Мляко» se añade automáticamente a la lista de la compra.',
    },
  },
} as const;

type User = ReturnType<typeof userEvent.setup>;

const press = (user: User, name: string, inside: HTMLElement = document.body) =>
  user.click(within(inside).getByRole('button', { name }));
const card = (name: string) => screen.findByRole('region', { name });
const status = (text: string) => waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));

beforeAll(async () => {
  await Promise.all([import('./InventorySection'), loadLanguage('bg'), loadLanguage('es')]);
});

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe.each(['bg', 'es'] as const)('in %s', (language) => {
  const w = words[language];

  function open(page: string, api: FakeInventoryApi, configured = true): User {
    localStorage.setItem(languageKey, language);
    if (configured) {
      localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    }
    window.history.replaceState(null, '', `/#/inventory${page}`);
    render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
    return userEvent.setup();
  }

  it('has the section\'s bar and tabs, and a load that failed', async () => {
    const api = new FakeInventoryApi();
    api.failNext.set('getItems', { ok: false, status: 0 });
    const user = open('/stock', api);
    expect(await screen.findByRole('heading', { level: 1, name: w.title })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(w.tabs);
    expect(screen.getByRole('button', { name: w.leave })).toBeInTheDocument();
    expect(await screen.findByText(w.unreachable)).toBeInTheDocument();
    await press(user, w.tryAgain);
    expect(await screen.findByText(w.stock.empty)).toBeInTheDocument();
    await press(user, w.settings.title);
    expect(await screen.findByRole('button', { name: w.back })).toBeInTheDocument();
  });

  it('has the settings', async () => {
    const api = new FakeInventoryApi();
    const user = open('', api, false);
    expect(await screen.findByText(w.settings.notSet)).toBeInTheDocument();
    await press(user, w.settings.save);
    expect(screen.getByText(w.settings.addressWrong)).toBeInTheDocument();
    expect(screen.getByText(w.settings.keyMissing)).toBeInTheDocument();

    window.location.hash = '#/inventory/settings';
    await screen.findByRole('heading', { name: w.settings.title });
    await user.type(screen.getByLabelText(w.settings.address), 'http://inventory.test:5190');
    await user.type(screen.getByLabelText(w.settings.key), 'key');
    await press(user, w.settings.save);
    expect(await screen.findByText(w.settings.connected)).toBeInTheDocument();
    api.failNext.set('getLocations', { ok: false, status: 401 });
    await press(user, w.settings.save);
    expect(await screen.findByText(w.settings.refused)).toBeInTheDocument();
    await press(user, w.settings.forget);
    expect(screen.getByLabelText(w.settings.key)).toHaveValue('');
  });

  it('puts a purchase away, with the amount written and read the language\'s way', async () => {
    const api = new FakeInventoryApi({ entries: [entry()], items: [milk], locations: [fridge] });
    const user = open('', api);
    const region = await card('мляко');
    expect(region).toHaveTextContent(w.intake.bought);
    expect(within(region).getByText(w.intake.sameName)).toBeInTheDocument();
    expect(within(region).getByLabelText(w.quantity)).toHaveValue('1,5');
    await press(user, 'Хладилник', within(region).getByRole('group', { name: w.intake.putIn }));
    await press(user, w.intake.submit, region);
    await status(w.intake.done);
    expect(api.assigned).toEqual([{ entryId: 1, request: { itemId: 1, quantity: 1.5, unit: 'l', locationIds: [10] } }]);
    expect(screen.getByText(w.intake.empty)).toBeInTheDocument();
  });

  it('dismisses a purchase', async () => {
    const user = open('', new FakeInventoryApi({ entries: [entry()], items: [milk] }));
    await press(user, w.intake.dismiss, await card('мляко'));
    await status(w.intake.dismissed);
  });

  it('says what is wrong with a purchase\'s unit, quantity, name or barcode', async () => {
    const api = new FakeInventoryApi({ entries: [entry()], items: [{ ...milk, allowedUnits: ['pcs', 'ml', 'l'] }] });
    const user = open('', api);
    const region = await card('мляко');
    await press(user, w.intake.pcs, region);
    api.failNext.set('assignIntake', { ok: false, status: 422, unit: 'pcs', allowedUnits: ['ml', 'l'] });
    await press(user, w.intake.submit, region);
    expect(await within(region).findByText(w.intake.unit)).toBeInTheDocument();

    api.failNext.set('assignIntake', {
      ok: false,
      status: 409,
      entryStatus: 'pending',
      code: 'barcode-taken',
      barcode: code,
      itemName: 'Кисело мляко',
    });
    await press(user, w.intake.submit, region);
    expect(await within(region).findByText(w.intake.barcodeTaken)).toBeInTheDocument();

    api.failNext.set('assignIntake', { ok: false, status: 400, title: 'Invalid assignment.', detail: 'locationIds has an unknown id.' });
    await press(user, w.intake.submit, region);
    expect(await within(region).findByText(w.general)).toBeInTheDocument();
    expect(within(region).getByText('locationIds has an unknown id.')).not.toBeVisible();
    await user.click(within(region).getByText(w.details));
    expect(within(region).getByText('locationIds has an unknown id.')).toBeVisible();

    await user.clear(within(region).getByLabelText(w.quantity));
    await press(user, w.intake.submit, region);
    expect(within(region).getByText(w.quantityMissing)).toBeInTheDocument();
    await user.click(within(region).getByRole('combobox', { name: w.intake.item }));
    await user.click(screen.getByRole('option', { name: w.intake.newItem }));
    await user.clear(within(region).getByLabelText(w.intake.newName));
    await user.type(within(region).getByLabelText(w.quantity), '1,2345');
    await press(user, w.intake.submit, region);
    expect(within(region).getByText(w.intake.nameMissing)).toBeInTheDocument();
    expect(within(region).getByText(w.decimals)).toBeInTheDocument();
  });

  it.each([
    [{ status: 409, entryStatus: 'assigned' }, w.intake.wasAssigned],
    [{ status: 409, entryStatus: 'dismissed' }, w.intake.wasDismissed],
    [{ status: 404 }, w.intake.gone],
  ] as const)('says that a purchase is no longer waiting: %j', async (failure, text) => {
    const api = new FakeInventoryApi({ entries: [entry()], items: [milk] });
    api.failNext.set('assignIntake', { ok: false, ...failure });
    const user = open('', api);
    await press(user, w.intake.submit, await card('мляко'));
    await status(text);
  });

  it('picks the item of a barcode', async () => {
    const api = new FakeInventoryApi({ entries: [entry({ suggestedItemId: null })], items: [milk] });
    const user = open('', api);
    const region = await card('мляко');
    await press(user, w.intake.scan, region);
    const number = await screen.findByRole('textbox', { name: w.intake.number });
    await user.type(number, `${code}{Enter}`);
    expect(await screen.findByText(w.intake.unknownBarcode)).toBeInTheDocument();
    api.barcodes = { [code]: 1 };
    await user.type(number, `${code}{Enter}`);
    expect(await within(region).findByText(w.intake.scanned)).toBeInTheDocument();
  });

  it('lists and searches the stock, and records a movement', async () => {
    const api = new FakeInventoryApi({ items: [milk, eggs] });
    const user = open('/stock', api);
    const rows = within(await screen.findByRole('list', { name: w.stock.items })).getAllByRole('button');
    expect(rows[0]).toHaveTextContent(w.stock.row);
    await user.type(screen.getByLabelText(w.stock.search), 'хляб');
    expect(screen.getByText(w.stock.noMatch)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(w.stock.search));
    await user.click(screen.getByRole('button', { name: /^Мляко/ }));

    const region = await card('Мляко');
    expect(within(region).getByLabelText(w.stock.amount)).toHaveTextContent(w.stock.litre);
    expect(region).toHaveTextContent(w.stock.keptIn);
    expect(await within(region).findByText(w.stock.noHistory)).toBeInTheDocument();
    for (const reason of w.stock.reasons) {
      expect(within(region).getByRole('button', { name: reason })).toBeInTheDocument();
    }
    const quantity = within(region).getByLabelText(w.quantity);
    await user.type(quantity, '250,5');
    await press(user, w.stock.submit, region);
    await status(w.stock.done);
    expect(api.recorded[0].request).toEqual({ quantity: -250.5, unit: 'ml', reason: 'consumption' });

    await press(user, w.stock.litre, within(region).getByRole('group', { name: w.unit }));
    api.failNext.set('recordMovement', {
      ok: false,
      status: 409,
      code: 'insufficient-stock',
      baseUnit: 'l',
      available: 2,
      required: 5,
    });
    await user.type(quantity, '5');
    await press(user, w.stock.submit, region);
    expect(await within(region).findByText(w.stock.short)).toBeInTheDocument();

    api.failNext.set('recordMovement', { ok: false, status: 404 });
    await press(user, w.stock.submit, region);
    await status(w.stock.gone);
  });

  it('has the history, with dates in the language', async () => {
    const api = new FakeInventoryApi({ items: [milk] });
    api.movements = [
      {
        id: 1,
        itemId: 1,
        delta: -0.2505,
        enteredQuantity: -250.5,
        enteredUnit: 'ml',
        reason: 'consumption',
        sourceRef: null,
        memberId: null,
        note: null,
        createdAt: '2026-12-14T12:00:00Z',
        amountAfter: 1.75,
      },
    ];
    const user = open('/stock', api);
    await user.click(await screen.findByRole('button', { name: /^Мляко/ }));
    const history = await screen.findByRole('list', { name: w.stock.history });
    expect(within(history).getByRole('listitem').textContent).toMatch(w.stock.row1);
  });

  const deduction = () =>
    proposal(
      1,
      [
        { itemId: 1, quantity: 1.5, unit: 'l' },
        { itemId: 2, quantity: 2, unit: 'pcs' },
      ],
      { kind: 'manual', note: null },
    );

  it('edits, saves and confirms a deduction', async () => {
    const api = new FakeInventoryApi({ items: [milk, eggs], proposals: [deduction()] });
    const user = open('/deductions', api);
    const region = await card(w.deduction.title);
    const line = within(region).getByRole('group', { name: 'Мляко' });
    expect(line).toHaveTextContent(w.deduction.line);
    const quantity = within(line).getByLabelText(w.quantity);
    expect(quantity).toHaveValue('1,5');
    expect(within(region).getByRole('button', { name: w.deduction.save })).toBeDisabled();
    await user.clear(quantity);
    await user.type(quantity, '0,5');
    await press(user, w.deduction.save, region);
    expect(await within(region).findByText(w.deduction.saved)).toBeInTheDocument();
    expect(quantity).toHaveValue('0,5');
    expect(within(region).getByRole('button', { name: w.deduction.save })).toBeDisabled();
    await press(user, w.deduction.confirm, region);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(w.deduction.confirmed));
    expect(api.items.map((x) => x.amount)).toEqual([1.5, 4]);
    expect(screen.getByText(w.deduction.empty)).toBeInTheDocument();
  });

  it('rejects a deduction', async () => {
    const user = open('/deductions', new FakeInventoryApi({ items: [milk, eggs], proposals: [deduction()] }));
    await press(user, w.deduction.reject, await card(w.deduction.title));
    await status(w.deduction.rejected);
  });

  it('says why a deduction was not confirmed', async () => {
    const api = new FakeInventoryApi({
      items: [{ ...milk, amount: 0.1 }, { ...eggs, amount: 1 }],
      proposals: [proposal(1, [{ itemId: 1, quantity: 0.5, unit: 'l' }, { itemId: 2, quantity: 2, unit: 'pcs' }], { kind: 'manual', note: null })],
    });
    const user = open('/deductions', api);
    const region = await card(w.deduction.title);
    await press(user, w.deduction.confirm, region);
    expect(await within(region).findByText(w.deduction.shortBoth)).toBeInTheDocument();
    expect(within(region).getByText(w.deduction.shortMilk)).toBeInTheDocument();
    api.items = [api.items[0], eggs];
    await press(user, w.deduction.confirm, region);
    expect(await within(region).findByText(w.deduction.shortOne)).toBeInTheDocument();

    api.failNext.set('confirmProposal', { ok: false, status: 422, unit: 'l', allowedUnits: ['ml'] });
    await press(user, w.deduction.confirm, region);
    expect(await within(region).findByText(w.deduction.unit)).toBeInTheDocument();
    api.failNext.set('confirmProposal', { ok: false, status: 409, code: 'proposal-empty' });
    await press(user, w.deduction.confirm, region);
    expect(await within(region).findByText(w.deduction.noLines)).toBeInTheDocument();
  });

  it.each([
    [{ status: 409, code: 'proposal-decided', proposalStatus: 'confirmed' }, w.deduction.wasConfirmed],
    [{ status: 409, code: 'proposal-decided', proposalStatus: 'rejected' }, w.deduction.wasRejected],
    [{ status: 404 }, w.deduction.gone],
  ] as const)('says that a deduction is no longer proposed: %j', async (failure, text) => {
    const api = new FakeInventoryApi({ items: [milk, eggs], proposals: [deduction()] });
    api.failNext.set('confirmProposal', { ok: false, ...failure });
    const user = open('/deductions', api);
    await press(user, w.deduction.confirm, await card(w.deduction.title));
    await status(text);
  });

  it('proposes a recipe, and titles the deduction in the language', async () => {
    const api = new FakeInventoryApi({ items: [milk], recipes: [pancakes] });
    const user = open('/deductions', api);
    const form = await screen.findByRole('form', { name: w.recipe.form });
    expect(within(form).getByRole('option').textContent).toBe(w.recipe.option);
    const servings = within(form).getByRole('textbox', { name: w.recipe.servings });
    await user.clear(servings);
    await user.type(servings, '0');
    await press(user, w.recipe.submit, form);
    expect(within(form).getByText(w.recipe.wrong)).toBeInTheDocument();
    await user.clear(servings);
    await user.type(servings, '1');
    await press(user, w.recipe.submit, form);
    await status(w.recipe.proposed);
    expect(await card(w.recipe.card)).toBeInTheDocument();

    api.failNext.set('proposeRecipe', { ok: false, status: 409, code: 'recipe-empty' });
    await press(user, w.recipe.submit, form);
    expect(await within(form).findByText(w.recipe.noLines)).toBeInTheDocument();
    api.failNext.set('proposeRecipe', { ok: false, status: 404 });
    await press(user, w.recipe.submit, form);
    await status(w.recipe.gone);
  });

  const low = { ...milk, amount: 0.5, reorderThreshold: 1, reorderMode: 'suggest' } as const;

  it('lists what to reorder and puts it on the shopping list', async () => {
    const api = new FakeInventoryApi({
      items: [low, eggs],
      suggestions: [
        suggestion(1, low),
        suggestion(2, eggs, { status: 'queued', lastPushError: 'source_unavailable' }),
        suggestion(3, stockItem(3, 'Сол'), { status: 'pushed' }),
      ],
    });
    api.pushToList = () => Promise.resolve('source_unavailable');
    const user = open('/reorder', api);
    const region = await card('Мляко');
    expect(screen.getAllByRole('heading', { level: 2 }).map((x) => x.textContent)).toEqual(w.reorder.sections);
    expect(region).toHaveTextContent(w.reorder.ranLow);
    expect(await card('Яйца')).toHaveTextContent(w.reorder.notYet);

    await press(user, w.reorder.accept, region);
    await status(w.reorder.itemNotYet);
    api.pushToList = () => Promise.resolve('added');
    await press(user, w.tryAgain, await card('Мляко'));
    await status(w.reorder.added);
  });

  it('dismisses a suggestion', async () => {
    const user = open('/reorder', new FakeInventoryApi({ items: [low], suggestions: [suggestion(1, low)] }));
    await press(user, w.reorder.dismiss, await card('Мляко'));
    await status(w.reorder.dismissed);
    expect(screen.getByText(w.reorder.empty)).toBeInTheDocument();
  });

  it.each([
    [{ status: 409, suggestionStatus: 'pushed', isOpen: true }, w.reorder.alreadyAdded],
    [{ status: 409, suggestionStatus: 'dismissed', isOpen: true }, w.reorder.wasDismissed],
    [{ status: 409, suggestionStatus: 'suggested', isOpen: false }, w.reorder.closed],
    [{ status: 404 }, w.reorder.gone],
  ] as const)('says that a suggestion has changed: %j', async (failure, text) => {
    const api = new FakeInventoryApi({ items: [low], suggestions: [suggestion(1, low)] });
    api.failNext.set('acceptReorderSuggestion', { ok: false, ...failure });
    const user = open('/reorder', api);
    await press(user, w.reorder.accept, await card('Мляко'));
    await status(text);
  });

  it('sets the threshold and mode', async () => {
    const api = new FakeInventoryApi({ items: [low], suggestions: [suggestion(1, low)] });
    const user = open('/reorder', api);
    await press(user, w.reorder.open, await card('Мляко'));
    const form = await screen.findByRole('form', { name: w.reorder.form });
    const level = within(form).getByLabelText(w.reorder.level);
    const modes = within(form).getAllByRole('button').slice(0, 3);
    expect(modes.map((x) => x.textContent)).toEqual(w.reorder.modes);
    await user.click(modes[2]);
    await user.clear(level);
    await press(user, w.reorder.save, form);
    expect(within(form).getByText(w.reorder.missing)).toBeInTheDocument();
    await user.type(level, '-1');
    await press(user, w.reorder.save, form);
    expect(within(form).getByText(w.reorder.wrong)).toBeInTheDocument();
    await user.clear(level);
    await user.type(level, '0,75');
    await press(user, w.reorder.save, form);
    await status(w.reorder.saved);
    expect(api.reorderUpdates).toEqual([{ itemId: 1, settings: { threshold: 0.75, mode: 'auto' } }]);
  });
});
