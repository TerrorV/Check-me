/// <reference lib="dom" />
import { expect, test, type Page, type Route } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { textProblems } from './textProblems.ts';

// CM-077, CM-087, CM-111: the inventory screens, the photo dialog, what is asked for before it without accounts, and the
// settings of photo recognition, "Our basket" (CM-126), "Insights" (CM-127), "Spending" (CM-129) and costs (CM-130), at the width of
// a small phone, in every language, with the longest texts open. InventoryService is not running here: the browser answers its calls from the data below.
// CHECKME_E2E_SHOTS=<folder> keeps a picture of every state that is measured.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory, 'this brand has the inventory section switched off');
// High enough that no dialog scrolls: what is scrolled away under its buttons would count as text over text.
test.use({ viewport: { width: 360, height: 1600 } });

const languages = {
  en: {
    products: ['Wholemeal bread', 'Semi-skimmed organic milk', 'Eggs'],
    places: ['Fridge', 'Pantry cupboard'],
    save: 'Save',
    forget: 'Forget',
    putAway: 'Put away',
    details: 'Details',
    record: 'Record',
    correction: 'Correction',
    confirm: 'Confirm',
    threshold: 'Threshold',
    dismiss: 'Dismiss',
    scan: 'Scan',
    take: 'Take a photo',
    photo: 'Scan a receipt or cart',
    recognition: 'Photo recognition settings',
    adminKey: 'Admin key',
    next: 'Continue',
    replace: 'Replace key',
    newKey: 'New API key',
    saveKey: 'Save key',
    test: 'Test',
    remove: 'Remove key',
    photos: 'Photos',
    cost: 'Estimated cost',
    saveChoices: 'Save choices',
    device: 'Photo from this device',
    edit: 'Edit ',
    tryAgain: 'Try again',
    sold: 'Sold',
    made: 'Made a batch',
    recordSale: 'Record the sale',
    recordBatch: 'Record the batch',
    someFailed: 'Some failed',
    undo: 'Undo',
    switchOn: 'Switch on for the household',
    addToList: 'Add to the list',
    notForUs: 'Not for us',
    months: 'Months',
    year: '12 months',
    aDate: 'A date',
    packKg: 'How much is 1 kg of it?',
    purchase: 'Enter a purchase without a receipt',
    otherCosts: 'Change other costs and selling price',
    deleteReceipt: 'Delete',
    addItem: 'Add item',
    addToIt: 'Add to this item',
  },
  bg: {
    products: ['Пълнозърнест хляб', 'Прясно мляко с намалена масленост', 'Яйца'],
    places: ['Хладилник', 'Шкаф в килера'],
    save: 'Запази',
    forget: 'Забрави',
    putAway: 'Прибери',
    details: 'Подробности',
    record: 'Запиши',
    correction: 'Корекция',
    confirm: 'Потвърди',
    threshold: 'Минимум',
    dismiss: 'Пропусни',
    scan: 'Сканирай',
    take: 'Направи снимка',
    photo: 'Сканирай бон или количка',
    recognition: 'Настройки за разпознаване',
    adminKey: 'Администраторски ключ',
    next: 'Продължи',
    replace: 'Смени ключа',
    newKey: 'Нов API ключ',
    saveKey: 'Запази ключа',
    test: 'Провери',
    remove: 'Премахни ключа',
    photos: 'Снимки',
    cost: 'Приблизителен разход',
    saveChoices: 'Запази избора',
    device: 'Снимка от това устройство',
    edit: 'Редактирай ',
    tryAgain: 'Опитай пак',
    sold: 'Продадено',
    made: 'Направена партида',
    recordSale: 'Запиши продажбата',
    recordBatch: 'Запиши партидата',
    someFailed: 'Има неуспешни',
    undo: 'Отмени',
    switchOn: 'Включи за домакинството',
    addToList: 'Добави в списъка',
    notForUs: 'Не е за нас',
    months: 'Месеци',
    year: '12 месеца',
    aDate: 'Дата',
    packKg: 'Колко е 1 кг от него?',
    purchase: 'Въведи покупка без касов бон',
    otherCosts: 'Промени други разходи и продажна цена',
    deleteReceipt: 'Изтрий',
    addItem: 'Добави продукт',
    addToIt: 'Добави към него',
  },
  es: {
    products: ['Pan de molde integral', 'Leche semidesnatada ecológica', 'Huevos'],
    places: ['Frigorífico', 'Armario de la despensa'],
    save: 'Guardar',
    forget: 'Olvidar',
    putAway: 'Colocar',
    details: 'Detalles',
    record: 'Registrar',
    correction: 'Corrección',
    confirm: 'Confirmar',
    threshold: 'Mínimo',
    dismiss: 'Descartar',
    scan: 'Escanear',
    take: 'Hacer una foto',
    photo: 'Escanear ticket o carrito',
    recognition: 'Ajustes del reconocimiento',
    adminKey: 'Clave de administrador',
    next: 'Continuar',
    replace: 'Cambiar clave',
    newKey: 'Nueva clave API',
    saveKey: 'Guardar clave',
    test: 'Probar',
    remove: 'Quitar clave',
    photos: 'Fotos',
    cost: 'Coste estimado',
    saveChoices: 'Guardar selección',
    device: 'Foto de este dispositivo',
    edit: 'Editar ',
    tryAgain: 'Reintentar',
    sold: 'Vendido',
    made: 'Tanda hecha',
    recordSale: 'Registrar la venta',
    recordBatch: 'Registrar la tanda',
    someFailed: 'Algo ha salido mal',
    undo: 'Deshacer',
    switchOn: 'Activar para el hogar',
    addToList: 'Añadir a la lista',
    notForUs: 'No es para nosotros',
    months: 'Meses',
    year: '12 meses',
    aDate: 'Una fecha',
    packKg: '¿Cuánto es 1 kg?',
    purchase: 'Añadir una compra sin ticket',
    otherCosts: 'Cambiar otros gastos y precio de venta',
    deleteReceipt: 'Eliminar',
    addItem: 'Añadir producto',
    addToIt: 'Añadir a este producto',
  },
} as const;

type Words = (typeof languages)[keyof typeof languages];

const at = '2026-12-14T18:05:00Z';
const detail = "Location 7 was not found. Check the request's locationIds.";

/** Answers every GET with data and every write with a problem. */
async function fakeInventory(page: Page, { products: [bread, milk, eggs], places }: Words): Promise<void> {
  const locations = places.map((name, i) => ({ id: i + 1, name }));
  const item = (id: number, name: string, baseUnit: string, amount: number, allowedUnits: string[], extra = {}) => ({
    ...{ id, name, baseUnit, amount, allowedUnits, locations, reorderMode: 'off' },
    ...extra,
  });
  const low = (threshold: number, reorderMode: string) => ({ reorderThreshold: threshold, reorderMode });
  const suggestion = (id: number, name: string, status: string, extra = {}) => ({
    ...{ id, itemId: id, name, baseUnit: 'pcs', amount: 1, threshold: 2, status, isOpen: true, createdAt: at },
    ...extra,
  });
  const movement = (id: number, reason: string, enteredQuantity: number, extra = {}) => ({
    ...{ id, itemId: 2, reason, enteredQuantity, enteredUnit: 'ml', amountAfter: 1234.5, createdAt: at },
    ...extra,
  });
  const recipe = {
    ...{ id: 1, name: `${bread} – ${milk}`, servings: 4 },
    lines: [
      { id: 1, itemId: 2, quantity: 12345.125, unit: 'ml' },
      { id: 2, itemId: 3, quantity: 12, unit: 'pcs' },
    ],
    product: { itemId: 1, quantity: 1234.5, unit: 'pcs', mode: 'forStock' },
  };
  const short = { title: 'Not enough stock.', status: 409, code: 'insufficient-stock' };
  const sale = (id: number, isUndone = false) => ({
    ...{ id, createdAt: at, undoneAt: isUndone ? at : null, missing: [{ itemId: 2, quantity: 0.125, baseUnit: 'l' }] },
    items: [
      { itemId: 1, itemName: bread, quantity: 1234.5, unit: 'pcs', recipeId: 1, lines: [{ itemId: 2, quantity: 1250.5, unit: 'ml', baseUnit: 'l', taken: 1.125, missing: 0.125 }] },
      { itemId: 3, itemName: eggs, quantity: 12, unit: 'pcs', recipeId: null, lines: [] },
    ],
  });
  const batch = {
    ...{ id: 1, createdAt: at, recipeName: recipe.name, itemId: 1, good: 1234.5, failed: 12, unit: 'pcs', expiresOn: '2027-01-31' },
    lines: recipe.lines,
  };
  const [line1, line2] = recipe.lines;
  const noPrice = { itemId: 3, itemName: eggs, reason: 'noPrice' };
  const pack = { source: 'receipt', receiptId: 1, lineId: 12, day: '2026-12-11', paid: 1.49, currency: 'EUR', quantity: 2, unit: 'kg', priceUnit: 'l', problem: 'unitNotAllowed' };
  const cost = {
    ...{ recipeId: 1, currency: 'EUR', quantity: 1234.5, unit: 'pcs', material: 12345.99, other: 1234.5, total: 13580.49, perPiece: 11.0, priceUnit: 'pcs', complete: false },
    lines: [
      { lineId: 1, itemId: 2, itemName: milk, quantity: line1.quantity, unit: line1.unit, cost: 12345.99, complete: false },
      { lineId: 2, itemId: 3, itemName: eggs, quantity: line2.quantity, unit: line2.unit, cost: null, complete: false },
    ],
    missing: [noPrice, { itemId: 2, itemName: milk, reason: 'unitNotAllowed', purchase: pack }, { itemId: 1, itemName: bread, reason: 'otherCurrency', purchase: { ...pack, currency: 'BGN' } }, { ...noPrice, reason: 'recipeUnitNotAllowed' }],
  };
  const engine = (name: string, models: string[], key: object) => ({ name, kind: 'anthropic', models, needsKey: true, key });
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString('sv-SE');
  const portions = [{ expiresAt: tomorrow, amount: 1000.5 }, { expiresAt: '2028-12-14', amount: 200 }, { expiresAt: null, amount: 34 }];
  const answers: Record<string, unknown> = {
    'GET /api/Locations': locations,
    'GET /api/Items': [
      item(1, bread, 'pcs', 1, ['pcs', 'g', 'kg'], { ...low(2, 'suggest'), madeBy: { recipeId: 1, recipeName: bread, mode: 'forStock' }, sellingPrice: 9.99 }),
      item(2, milk, 'l', 1234.5, ['pcs', 'ml', 'l'], { ...low(0.125, 'auto'), portions }),
      item(3, eggs, 'pcs', 12, ['pcs']),
    ],
    'GET /api/Items/2/movements': [
      movement(1, 'intake', 1500, { expiresAt: '2028-12-14' }),
      movement(3, 'consumption', -1250.5, { waste: true, expiresAt: '2026-12-13' }),
      movement(2, 'consumption', -250.5, { note: `${milk} for 6 servings`, sourceRef: 'consumption:3' }),
    ],
    'GET /api/Items/1/prices': { itemId: 1, current: null, prices: [] },
    'GET /api/Items/2/prices': {
      itemId: 2,
      prices: [
        { source: 'entered', day: '2026-12-13', paid: 12345.99, currency: 'EUR', quantity: 1234.5, unit: 'l', unitPrice: 10.0008, priceUnit: 'l' },
        { source: 'receipt', receiptId: 1, lineId: 11, day: '2026-12-12', shop: `${bread} ${milk}`, paid: 1.49, currency: 'EUR', priceUnit: 'l', problem: 'noQuantity' },
        { source: 'receipt', receiptId: 1, lineId: 12, day: '2026-12-11', shop: null, paid: 1.49, currency: 'EUR', quantity: 2, unit: 'kg', priceUnit: 'l', problem: 'unitNotAllowed' },
        { source: 'receipt', receiptId: 2, lineId: 21, day: '2026-12-10', shop: 'X', paid: null, currency: 'EUR', quantity: 2, unit: 'l', priceUnit: 'l', problem: 'noPrice' },
      ],
    },
    'GET /api/intake': [
      { id: 1, name: milk, quantity: 1.5, unit: 'l', barcode: '4006381333931', createdAt: at, suggestedItemId: 2 },
      { id: 2, name: bread, quantity: null, unit: null, createdAt: at },
    ],
    'GET /api/consumption/proposals': [
      {
        ...{ id: 1, kind: 'manual', note: null, status: 'proposed', createdAt: at },
        lines: [
          { id: 1, itemId: 1, quantity: 1234.5, unit: 'pcs' },
          { id: 2, itemId: 2, quantity: 1250.5, unit: 'l' },
        ],
      },
    ],
    'GET /api/recipes': [recipe, { id: 2, name: milk, servings: 4, lines: [], product: null }],
    'GET /api/recipes/1': recipe,
    'GET /api/recipes/1/cost': cost,
    'GET /api/reorder/suggestions': [
      suggestion(1, bread, 'suggested'),
      suggestion(2, milk, 'queued', { lastPushError: 'list_not_found' }),
      suggestion(3, eggs, 'pushed'),
    ],
    'GET /api/recognition/settings': {
      engines: [
        engine('claude', ['claude-haiku-5-5', 'claude-sonnet-5-6'], { last4: 'WXYZ', setAt: at, source: 'settings' }),
        engine('openai-compatible-server', ['a-model-with-a-long-name:32b-instruct-q4_K_M'], { last4: 'ABCD', source: 'configuration' }),
      ],
      modes: {
        item: { engine: 'claude', model: 'claude-haiku-5-5' },
        receipt: { engine: 'openai-compatible-server', model: 'a-model-with-a-long-name:32b-instruct-q4_K_M' },
      },
      ...{ monthlyPhotoLimit: 1000, monthlyCostLimit: 12.5 },
    },
    'GET /api/recognition/usage': {
      ...{ month: '2026-12', photos: 1234, inputTokens: 1, outputTokens: 1, estimatedCost: 12.3456, photosWithoutCost: 12 },
      ...{ currency: 'USD', byCaller: [], byModel: [] },
    },
    'POST /api/recognition/settings/engines/claude/test': { ok: false, code: 'model_unavailable' },
    'PUT /api/recognition/settings/engines/claude/key': { title: 'Recognition failed.', status: 502, code: 'unreachable', detail },
    'PUT /api/recognition/settings': { title: 'Invalid settings.', status: 400, code: 'bad_request', detail },
    'GET /api/capabilities': { recognition: true, productLookup: false },
    'POST /api/consumption/proposals/1/confirm': {
      ...{ title: 'Not enough stock.', status: 409, code: 'insufficient-stock', proposalStatus: 'proposed' },
      shortfalls: [
        { lineId: 1, itemId: 1, baseUnit: 'pcs', available: 1, required: 1234.5 },
        { lineId: 2, itemId: 2, baseUnit: 'l', available: 1234.5, required: 1250.5 },
      ],
    },
    'GET /api/sales': [sale(1, true), sale(2)],
    'POST /api/sales': { ...short, shortfalls: [{ itemId: 1, baseUnit: 'pcs', available: 1, required: 2 }] },
    'GET /api/batches': [batch],
    'POST /api/batches': { ...short, shortfalls: [{ itemId: 2, baseUnit: 'l', available: 1234.5, required: 12345.125 }] },
    'POST /api/batches/1/undo': { ...short, shortfalls: [{ itemId: 1, baseUnit: 'pcs', available: 1, required: 1234.5 }] },
    'POST /api/Items/2/movements': {
      ...{ title: 'Not enough stock.', status: 409, code: 'insufficient-stock' },
      ...{ baseUnit: 'l', available: 1234.5, required: 12345.5 },
    },
  };
  let photos = 0;
  await page.route(/\/api\/(?!v2\/)/, async (route) => {
    const call = `${route.request().method()} ${new URL(route.request().url()).pathname}`;
    if (call === 'POST /api/recognition') {
      photos += 1;
      const seen = (name: string, extra = {}) => ({ name, confidence: 1, ...extra });
      await (photos === 1
        ? route.fulfill({ status: 502, json: { title: 'Recognition failed.', status: 502, detail } })
        : route.fulfill({
            json: {
              items: [
                seen(milk, { quantity: 1234.5, unit: 'pcs', barcode: '4006381333931', confidence: 0.2 }),
                seen(bread, { quantity: 1.5, unit: 'kg', barcode: '96385074', confidence: 0.2 }),
                seen(`${milk} 1234567890`, { quantity: 1234.5, unit: 'pcs', barcode: '5449000000996' }),
              ],
              candidates: [{ index: 0, answer: 'unsure', item: 2 }],
            },
          }));
      return;
    }
    const answer = answers[call] ?? { title: 'Invalid request.', status: 400, detail };
    const { status = 200 } = answer as { status?: number };
    await route.fulfill({ status, json: answer });
  });
}

for (const [language, words] of Object.entries(languages)) {
  test.describe(language, () => {
    /** Measures the page as it is now. */
    async function fits(page: Page, state: string): Promise<void> {
      const shots = process.env.CHECKME_E2E_SHOTS;
      if (shots !== undefined) {
        await page.waitForTimeout(400); // animations
        await page.screenshot({ path: `${shots}/${language}-${state}.png`, fullPage: true });
      }
      await expect(async () => expect(await textProblems(page)).toEqual([])).toPass({ timeout: 3_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${state}: wider than the screen`).toBe(360);
    }

    const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

    async function open(page: Page, hash: string): Promise<void> {
      await page.goto(`/${hash}`);
      await page.reload(); // another hash alone keeps the page, and what the last screen changed
      await expect(page.getByRole('progressbar')).toHaveCount(0);
    }

    test.beforeEach(async ({ page }) => {
      await fakeInventory(page, words);
      await page.addInitScript((chosen) => {
        localStorage.setItem('checkme.language', chosen);
        localStorage.setItem('checkme.inventory.settings', JSON.stringify({ baseUrl: location.origin, apiKey: 'key' }));
      }, language);
    });

    test(`the inventory screens fit a 360 px screen in ${language}`, async ({ page }) => {
      await open(page, '#/inventory/settings');
      await button(page, words.save).click();
      await expect(page.getByRole('alert')).not.toHaveCount(0);
      await fits(page, 'settings');
      await button(page, words.forget).click();
      await button(page, words.save).click();
      await fits(page, 'settings-empty');

      await open(page, '#/inventory');
      const purchase = page.getByRole('region', { name: words.products[1] });
      await expect(purchase).toBeVisible();
      const dates = purchase.getByRole('group').filter({ has: button(page, words.aDate) });
      await expect(dates.getByRole('button')).toHaveCount(5); // with the span from last time
      await fits(page, 'put-away');
      await dates.getByRole('button').first().click();
      await fits(page, 'put-away-span');
      await dates.getByRole('button').last().click();
      await button(page, words.putAway).first().click();
      await expect(purchase.locator('input[type="date"]')).toHaveAttribute('aria-invalid', 'true');
      await fits(page, 'put-away-date-wrong');
      await dates.getByRole('button').last().click();
      await button(page, words.putAway).first().click();
      await purchase.getByText(words.details).click();
      await fits(page, 'put-away-failed');

      await open(page, '#/inventory/stock');
      const row = page.getByRole('button', { name: words.products[1] });
      await expect(row).toBeVisible();
      await fits(page, 'stock');
      await row.click();
      await expect(page.getByRole('listitem')).toHaveCount(9);
      await fits(page, 'item');
      await button(page, words.packKg).click();
      await expect(page.getByRole('dialog').getByRole('textbox')).toBeVisible();
      await button(page, words.save).click();
      await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
      await fits(page, 'pack');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await button(page, words.correction).click();
      await page.getByRole('textbox').first().fill('12345,5');
      await button(page, words.record).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await fits(page, 'item-short');

      await open(page, '#/inventory/deductions');
      await expect(button(page, words.confirm)).toBeVisible();
      await fits(page, 'deductions');
      await button(page, words.confirm).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await fits(page, 'deductions-short');

      await open(page, '#/inventory/reorder');
      await button(page, words.threshold).nth(1).click();
      await fits(page, 'reorder');
      await button(page, words.dismiss).first().click();
      await expect(page.getByRole('alert')).toBeVisible();
      await fits(page, 'reorder-failed');
    });

    test(`what something is made of fits a 360 px screen in ${language}`, async ({ page }) => {
      const dialog = page.getByRole('dialog');
      const save = button(page, words.save);
      await open(page, '#/inventory/stock');
      await page.getByRole('button', { name: words.products[0] }).click();
      const history = page.getByRole('alert'); // the fake has none for this item
      await expect(history).toBeVisible();
      await expect(page.getByText(words.products[2])).toBeVisible();
      await expect(page.getByText(/13[.,\u00a0]?580[.,]49/)).toBeVisible();
      await fits(page, 'made-of');
      await button(page, words.otherCosts).click();
      await dialog.getByRole('textbox').first().fill('1,234');
      await dialog.getByRole('textbox').last().fill('x');
      await save.click();
      await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(2);
      await fits(page, 'costs-wrong');

      await open(page, '#/inventory/recipes');
      const rows = page.getByRole('main').getByRole('list').getByRole('button');
      await expect(rows).toHaveCount(2);
      await fits(page, 'recipes');
      await rows.first().click();
      await expect(dialog.getByRole('radio')).toHaveCount(2);
      await fits(page, 'recipe');
      await save.click();
      await dialog.getByText(words.details).click();
      await fits(page, 'recipe-failed');
      await dialog.getByRole('button').filter({ hasNotText: words.save }).last().click(); // cancel
      await expect(dialog).toHaveCount(0);

      // New, with everything wrong that can be, and an item that is not there yet.
      await page.getByRole('main').getByRole('button').first().click();
      await dialog.getByRole('combobox').first().fill('Strawberryraspberryblackcurrantjam');
      await page.getByRole('option').first().click();
      await fits(page, 'recipe-new-item');
      await dialog.getByRole('combobox').last().fill(words.products[0]);
      await page.getByRole('option').first().click();
      await save.click();
      await expect(dialog.getByRole('alert')).toHaveCount(2);
      await fits(page, 'recipe-wrong');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await fits(page, 'recipe-unsaved');
    });

    test(`adding an item fits a 360 px screen in ${language}`, async ({ page }) => {
      const dialog = page.getByRole('dialog');
      await open(page, '#/inventory/stock');
      await button(page, words.addItem).click();
      await fits(page, 'add');
      await button(page, words.save).click();
      await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(2);
      await dialog.getByRole('button', { name: words.aDate, exact: true }).click();
      await dialog.locator('input[type="date"]').fill('2020-01-31');
      await button(page, words.save).click();
      await fits(page, 'add-wrong');
      await dialog.locator('input[type="date"]').fill('2099-01-31');
      await dialog.getByRole('textbox').first().fill('Strawberryraspberryblackcurrantjam');
      await dialog.getByRole('textbox').nth(1).fill('12345,125');
      await button(page, words.save).click(); // which the fake refuses
      await expect(dialog.getByRole('alert')).toBeVisible();
      await fits(page, 'add-failed');
      await dialog.getByRole('textbox').first().fill(words.products[1]);
      await expect(button(page, words.addToIt)).toBeVisible();
      await fits(page, 'add-to-it');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await fits(page, 'add-unsaved');

      await page.route('**/api/Items', (route) => route.fulfill({ json: [] }));
      await open(page, '#/inventory/stock');
      await fits(page, 'stock-empty');
      await page.unroute('**/api/Items');
    });

    test(`what was sold and made fits a 360 px screen in ${language}`, async ({ page }) => {
      const dialog = page.getByRole('dialog');
      const question = page.getByRole('alertdialog');
      const [bread, milk] = words.products;
      await open(page, '#/inventory/stock');
      await button(page, words.sold).click();
      await fits(page, 'sale');
      await button(page, words.recordSale).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await fits(page, 'sale-nothing');
      for (const name of [bread, milk]) {
        await dialog.getByRole('group', { name, exact: true }).getByRole('button').click();
      }
      const quantities = dialog.getByRole('group').getByRole('textbox');
      await quantities.last().fill('1,2345');
      await button(page, words.recordSale).click();
      await fits(page, 'sale-wrong');
      await quantities.last().fill('12345,125');
      await button(page, words.recordSale).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await fits(page, 'sale-short');
      await page.route('**/api/sales', (route) => route.abort());
      await button(page, words.recordSale).click();
      await expect(button(page, words.tryAgain)).toBeVisible();
      await fits(page, 'sale-unanswered');
      await page.keyboard.press('Escape');
      await expect(question).toBeVisible();
      await fits(page, 'sale-unanswered-close');
      await page.unroute('**/api/sales');

      await open(page, '#/inventory/stock');
      const recorded = { id: 9, createdAt: at, items: [{ itemId: 1, itemName: bread, quantity: 1234.5, unit: 'pcs', recipeId: null, lines: [] }], missing: [{ itemId: 2, quantity: 0.125, baseUnit: 'l' }] };
      await page.route('**/api/sales', (route) => route.fulfill({ status: 201, json: recorded }));
      await button(page, words.sold).click();
      await dialog.getByRole('group', { name: bread, exact: true }).getByRole('button').click();
      await button(page, words.recordSale).click();
      await expect(dialog).toHaveCount(0);
      await button(page, words.undo).click(); // which the fake refuses
      await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
      await fits(page, 'sale-done');
      await page.unroute('**/api/sales');

      await button(page, words.made).click();
      await button(page, words.someFailed).click();
      await fits(page, 'batch');
      await button(page, words.aDate).click();
      await dialog.getByRole('textbox').first().fill('');
      await dialog.locator('input[type="date"]').fill('2020-01-31');
      await button(page, words.recordBatch).click();
      await fits(page, 'batch-wrong');
      await dialog.getByRole('textbox').first().fill('1234,5');
      await dialog.locator('input[type="date"]').fill('2099-01-31');
      await button(page, words.recordBatch).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await fits(page, 'batch-short');
      await dialog.getByRole('alert').getByRole('button').first().click();
      await expect(dialog.getByRole('textbox')).toHaveCount(1); // the dialog over it hides the batch
      await dialog.getByRole('textbox').fill('1');
      await button(page, words.save).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await fits(page, 'count');

      await open(page, '#/inventory/stock');
      const cost = { currency: 'EUR', total: 12345.99, perPiece: 1234.56, priceUnit: 'pcs', complete: false };
      const batch = { id: 9, createdAt: at, recipeName: bread, itemId: 1, good: 10, failed: 1234.5, unit: 'pcs', lines: [{ itemId: 2, quantity: 1250.5, unit: 'ml' }], cost };
      await page.route('**/api/batches', (route) => route.fulfill({ status: 201, json: batch }));
      await button(page, words.made).click();
      await button(page, words.recordBatch).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('status').getByRole('paragraph')).toBeVisible();
      await fits(page, 'batch-done');
      await page.unroute('**/api/batches');

      await open(page, '#/inventory/sales');
      await expect(page.getByRole('listitem')).toHaveCount(3);
      await fits(page, 'sales');
      await page.getByRole('listitem').getByRole('button').filter({ hasText: words.undo }).last().click();
      await fits(page, 'undo');
      await question.getByRole('button').last().click();
      await expect(question.getByRole('alert')).toBeVisible();
      await fits(page, 'undo-failed');
    });

    test(`"Our basket" fits a 360 px screen in ${language}`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 3600 }); // the notice at the bottom is over nothing
      const main = page.getByRole('main');
      const [bread, milk, eggs] = words.products;
      let settings: object = { enabled: false };
      let basket: object = { title: 'Failed.', status: 500, detail };
      let recognition: object = { recognition: true, recognitionModes: ['item', 'receipt', 'cart'] };
      const answer = (json: () => object) => async (route: Route) => {
        const { status = 200 } = json() as { status?: number };
        await route.fulfill({ status, json: json() });
      };
      const refusal = { title: 'Failed.', status: 500, detail };
      await page.route('**/api/capabilities', answer(() => recognition));
      await page.route('**/api/insights/basket?*', answer(() => basket));
      await page.route('**/api/insights/groups', answer(() => refusal));
      await page.route('**/api/insights/settings', (route) => answer(() => (route.request().method() === 'GET' ? settings : refusal))(route));
      const long = `${milk} ${bread} 1234567890`;
      const week = (weeksAgo: number, groups: Record<string, string[]>, unsorted: string[] = []) => {
        const monday = new Date();
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 7 * weeksAgo);
        const start = [monday.getFullYear(), monday.getMonth() + 1, monday.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
        return { start, groups: Object.entries(groups).map(([group, products]) => ({ group, products })), unsorted };
      };

      await open(page, '#/inventory/basket');
      await button(page, words.switchOn).click();
      await expect(main.getByRole('alert')).toBeVisible();
      await fits(page, 'basket-off');
      settings = { title: 'Not found.', status: 404 };
      await open(page, '#/inventory/basket');
      await expect(main.getByRole('alert')).toBeVisible();
      await fits(page, 'basket-unsupported');
      settings = { enabled: true };
      await open(page, '#/inventory/basket');
      await expect(main.getByRole('alert')).toBeVisible();
      await fits(page, 'basket-failed');
      basket = { weeks: [3, 2, 1, 0].map((x) => week(x, {})), weeksWithPurchases: 0, unsorted: [] };
      await open(page, '#/inventory/basket');
      await expect(main.getByRole('heading', { level: 2 })).toHaveCount(1);
      await fits(page, 'basket-empty');

      // Too little of it, and none of it sorted: by the service, or by hand only.
      basket = { weeks: [week(1, {}), week(0, {}, [bread, long])], weeksWithPurchases: 1, unsorted: [bread, long] };
      await open(page, '#/inventory/basket');
      await expect(main.getByRole('alert')).toBeVisible();
      await fits(page, 'basket-sorting');
      recognition = { recognition: false };
      await open(page, '#/inventory/basket');
      await expect(main.getByRole('alert')).toBeVisible();
      await fits(page, 'basket-by-hand');

      const full = { grains: [bread, `${bread} 2`], meat: ['Strawberryraspberryblackcurrantjamandhoney'], eggsDairy: [milk, eggs, long], sweets: ['Tiramisù'], notFood: ['X'] };
      basket = { weeks: [week(3, {}), week(2, full), week(1, full), week(0, full, ['4006381333931'])], weeksWithPurchases: 3, unsorted: ['4006381333931'] };
      await open(page, '#/inventory/basket');
      const ideas = main.getByRole('article');
      await expect(ideas).toHaveCount(3);
      await fits(page, 'basket');
      await ideas.first().getByRole('button', { name: words.notForUs }).click();
      await expect(main.getByRole('status')).toContainText(/./);
      await fits(page, 'basket-not-for-us');
      await ideas.last().getByRole('button', { name: words.addToList }).click();
      await expect(main.getByRole('status').getByRole('link')).toBeVisible();
      await fits(page, 'basket-added');
      for (const each of await main.locator('h3 button').all()) {
        await each.click();
      }
      await fits(page, 'basket-weeks');

      await open(page, '#/inventory/basket'); // the weeks closed: with them the page is longer than the screen
      await button(page, long).first().click();
      const dialog = page.getByRole('dialog');
      await fits(page, 'basket-group');
      await dialog.getByRole('listitem').getByRole('button').first().click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await fits(page, 'basket-group-failed');
      await page.route('**/api/insights/groups', (route) => route.fulfill({ status: 204 }));
      await dialog.getByRole('listitem').getByRole('button').first().click();
      await expect(dialog).toHaveCount(0);
      const notice = page.locator('.MuiSnackbar-root');
      await expect(notice).toBeVisible();
      const [below, bar] = [await notice.boundingBox(), await page.locator('nav').boundingBox()];
      expect((below?.y ?? 0) + (below?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
      await fits(page, 'basket-sorted');
    });

    test(`"Insights" fits a 360 px screen in ${language}, light and, where the brand has it, dark`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 3600 });
      const main = page.getByRole('main');
      const [bread, milk, eggs] = words.products;
      const day = (date: Date): string => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
      const startsOf = (by: string | null, count: number): string[] =>
        Array.from({ length: count }, (_, i) => {
          const [now, ago] = [new Date(), count - 1 - i];
          const monday = now.getDate() - ((now.getDay() + 6) % 7);
          return day(by === 'month' ? new Date(now.getFullYear(), now.getMonth() - ago, 1) : new Date(now.getFullYear(), now.getMonth(), monday - 7 * ago));
        });
      /** Null: as many periods as the span has. */
      let periods: number | null = 2;
      const wave = (count: number, high: number) => Array.from({ length: count }, (_, i) => Math.round(high * (1 + Math.sin(i * 1.7))));
      const long = `${milk} ${bread} 1234567890`;
      await page.route('**/api/insights/trends?*', async (route) => {
        const query = new URL(route.request().url()).searchParams;
        const by = query.get('by');
        const all = startsOf(by, 60).filter((start) => start >= day(new Date(Date.parse(`${query.get('from')}T00:00`))));
        const starts = periods === null ? all : all.slice(-periods);
        const n = starts.length;
        const names = [bread, long, 'Strawberryraspberryblackcurrantjamandhoneycake', eggs, 'X', 'Tiramisù', `${eggs} 2`, `${eggs} 3`];
        const products = names.map((name, i) => ({ itemId: i + 1, name, unit: i === 1 ? 'l' : 'pcs', sold: wave(n, 1200 / (i + 1)) }));
        const items = names.slice(0, 3).map((name, i) => ({ itemId: i + 1, name, unit: 'pcs', cameIn: [], used: [], sold: [], made: wave(n, 1234), failed: wave(n, 300).reverse() }));
        await route.fulfill({ json: { by, periods: starts.map((start, i) => ({ start, purchases: wave(n, 40)[i] })), items, products } });
      });
      await page.route('**/api/insights/basket?*', async (route) => {
        const weeks = startsOf('week', Number(new URL(route.request().url()).searchParams.get('weeks')));
        const groups = ['vegetables', 'fruit', 'wholegrain', 'grains', 'legumesNuts', 'fish', 'meat', 'eggsDairy', 'sweets', 'fats', 'drinks', 'otherFood', 'notFood'];
        const products = (week: number, i: number) => Array.from({ length: 1 + ((week * (i + 2)) % 5) }, (_, x) => (x === 0 ? `${long} ${i}` : `${eggs} ${i} ${x}`));
        const json = weeks.map((start, week) => ({ start, groups: groups.map((group, i) => ({ group, products: products(week, i) })), unsorted: [milk] }));
        await route.fulfill({ json: { weeks: json, weeksWithPurchases: weeks.length, unsorted: [milk] } });
      });
      await page.route('**/api/insights/settings', (route) => route.fulfill({ json: { enabled: true } }));
      await page.route('**/api/Items/*/history?*', async (route) => {
        const by = new URL(route.request().url()).searchParams.get('by');
        const starts = startsOf(by, periods ?? 60);
        await route.fulfill({ json: { itemId: 1, unit: 'l', by, averageUsePerWeek: periods === null ? 1234.5 : null, periods: starts.map((start, i) => ({ start, stock: wave(starts.length, 617)[i] + 0.125 })) } });
      });

      await open(page, '#/inventory/insights');
      await expect(main.getByRole('combobox')).toBeVisible();
      await expect(main.getByRole('slider')).toHaveCount(0);
      await main.getByRole('combobox').click();
      await page.getByRole('option').first().click();
      await expect(main.getByRole('progressbar')).toHaveCount(0);
      await fits(page, 'insights-too-little');

      for (const [name, count] of [['few', 3], ['some', 8], ['weeks', null]] as const) {
        periods = count;
        await open(page, '#/inventory/insights/1');
        await expect(main.getByRole('slider')).toHaveCount(5);
        await fits(page, `insights-${name}`);
      }
      // Dark only with a brand that has dark colours (BRAND=home); the default one stays light.
      await page.emulateMedia({ colorScheme: 'dark' });
      await button(page, words.year).click();
      await expect(main.getByRole('slider')).toHaveCount(5);
      await fits(page, 'insights-year-in-weeks');
      await button(page, words.months).click();
      await expect(main.getByRole('slider')).toHaveCount(5);
      await fits(page, 'insights-year-in-months');

      // A tap on the first bar and on the last one.
      const chart = main.getByRole('slider').first();
      const plot = chart.locator('svg');
      const { width, height } = (await plot.boundingBox()) ?? { width: 0, height: 0 };
      await plot.click({ position: { x: 3, y: height / 2 } });
      await expect(chart).toHaveAttribute('aria-valuenow', '0');
      await plot.click({ position: { x: width - 3, y: height / 2 } });
      await expect(chart).toHaveAttribute('aria-valuenow', '12');
      await fits(page, 'insights-tapped');
    });

    test(`"Spending" and a receipt fit a 360 px screen in ${language}, light and, where the brand has it, dark`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 7200 });
      const main = page.getByRole('main');
      const dialog = page.getByRole('dialog');
      const [bread, milk, eggs] = words.products;
      const long = `${milk} ${bread} 1234567890`;
      const monthAgo = (ago: number): string => {
        const now = new Date();
        return `${new Date(Date.UTC(now.getFullYear(), now.getMonth() - ago, 1)).toISOString().slice(0, 10)}`;
      };
      let isEmpty = true;
      const wave = (count: number, high: number) => Array.from({ length: count }, (_, i) => Math.round(high * 100 * (1.2 + Math.sin(i * 1.7))) / 100);
      const price = (day: string, unitPrice: number, shop: string | null = long) => ({ receiptId: 1, lineId: 11, day, shop, unitPrice });
      await page.route('**/api/insights/spending?*', async (route) => {
        const count = new URL(route.request().url()).searchParams.get('by') === 'month' ? 6 : 26;
        const periods = isEmpty ? [] : Array.from({ length: count }, (_, i) => ({ start: count === 6 ? monthAgo(5 - i) : new Date(Date.parse('2026-12-28') - (25 - i) * 7 * 86_400_000).toISOString().slice(0, 10) }));
        const currency = (name: string, high: number) => ({
          ...{ currency: name, total: wave(count, high), receipts: wave(count, 0.12).map((x) => Math.ceil(x * 100)) },
          shops: [long, null, 'Billa', eggs, 'dm', 'X', 'Y', 'Z'].map((shop, i) => ({ shop, total: wave(count, high / (i + 2)), receipts: wave(count, 1).map(Math.ceil) })),
          groups: ['vegetables', 'fruit', 'wholegrain', 'grains', 'legumesNuts', 'fish', 'meat', 'eggsDairy', 'sweets', 'fats', 'drinks', 'otherFood', 'notFood'].map((group, i) => ({ group, paid: wave(count, high / (i + 3)) })),
          ...{ unsorted: wave(count, 12), other: wave(count, -3) },
        });
        const changes = [
          { itemId: 1, name: long, currency: 'EUR', priceUnit: 'kg', changePercent: 123.4, now: price('2026-12-12', 1234.5), before: price('2025-11-12', 1000) },
          { itemId: 2, name: eggs, currency: 'EUR', priceUnit: 'pcs', changePercent: -12, now: price('2026-12-12', 0.0125, null), before: price('2026-12-02', 0.0142, null) },
        ];
        const product = (itemId: number, name: string, high: number) => ({
          ...{ itemId, name, unit: 'pcs', currency: 'EUR', quantity: wave(count, 12), turnover: wave(count, high), cost: wave(count, high / 2), left: wave(count, high / 2), unknown: wave(count, 3) },
        });
        const nothing = Array.from({ length: count }, () => 0);
        const products = [product(1, long, 9876), product(2, eggs, 1), { ...product(3, milk, 0), quantity: nothing }];
        await route.fulfill({
          json: { periods, currencies: isEmpty ? [] : [currency('EUR', 4321), currency('BGN', 8765)], priceChanges: isEmpty ? {} : { up: changes, down: [...changes].reverse() }, products: isEmpty ? [] : products },
        });
      });
      const summary = (id: number, shop: string | null) => ({ id, shop, day: '2026-12-12', currency: 'EUR', total: 12345.99, lineCount: 4 });
      await page.route('**/api/receipts?*', (route) =>
        route.fulfill({ json: { receipts: isEmpty ? [] : Array.from({ length: 20 }, (_, i) => summary(i + 1, [long, null, 'dm'][i % 3])), page: 1, pageSize: 20, count: isEmpty ? 0 : 21 } }),
      );
      const line = (id: number, name: string, extra: object) => ({ id, name, quantity: null, unit: null, paid: null, itemId: null, ...extra });
      const receipt = {
        ...summary(1, long),
        lines: [
          line(11, long.toUpperCase(), { paid: 1234.99, quantity: 1234.5, unit: 'pcs', itemId: 2 }),
          line(12, 'BREAD 500G', { paid: 1.99, quantity: 2, unit: 'l', itemId: 1 }),
          line(13, 'BAG', {}),
        ],
      };
      await page.route('**/api/receipts/1', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: receipt }) : route.fulfill({ status: 204 })));

      await open(page, '#/inventory/insights/spending');
      await expect(button(page, words.purchase)).toBeVisible();
      await fits(page, 'spending-empty');
      isEmpty = false;
      await page.reload();
      await expect(main.getByRole('slider')).toHaveCount(3); // two currencies, and what was sold
      await fits(page, 'spending');
      await page.emulateMedia({ colorScheme: 'dark' });
      await main.getByRole('button', { pressed: false }).first().click();
      await expect(main.getByRole('slider')).toHaveCount(3);
      await fits(page, 'spending-weeks');

      await button(page, words.purchase).click();
      await button(page, words.save).click();
      await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(3);
      await fits(page, 'purchase-wrong');
      await dialog.getByRole('combobox').click();
      await page.getByRole('option').nth(1).click();
      await button(page, words.save).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await fits(page, 'purchase');
      await open(page, '#/inventory/insights/spending');

      await main.getByRole('region').last().getByRole('listitem').first().getByRole('button').click();
      const lines = dialog.getByRole('listitem').getByRole('button', { expanded: false });
      await expect(lines).toHaveCount(3);
      await fits(page, 'receipt');
      for (let i = 0; i < 3; i += 1) {
        await lines.first().click();
      }
      await dialog.getByRole('textbox', { name: /EUR/ }).nth(1).fill('1,234');
      await button(page, words.save).click();
      await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(1);
      await fits(page, 'receipt-wrong');
      await button(page, words.deleteReceipt).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('alert').getByRole('button', { name: words.undo })).toBeVisible();
      await page.setViewportSize({ width: 360, height: 9600 }); // the message is below the page, not over it
      await fits(page, 'receipt-deleted');
    });

    test(`the photo dialog fits a 360 px screen in ${language}`, async ({ page }) => {
      test.skip(!features.recognition, 'this brand has photo recognition switched off');
      await open(page, '');
      const field = page.getByRole('search').getByRole('textbox');
      await field.fill(words.products[2]);
      await field.press('Enter');
      await expect(page.getByRole('checkbox', { name: words.products[2] })).toBeVisible();
      await button(page, words.scan).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('alert')).toBeVisible(); // this browser has no camera
      await dialog.locator('[aria-expanded="false"]').click();
      await fits(page, 'photo');
      const picture = await page.screenshot();
      await page.getByLabel(words.device).setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: picture });
      await expect(button(page, words.tryAgain)).toBeVisible();
      await fits(page, 'photo-failed');
      await button(page, words.tryAgain).click();
      await expect(dialog.locator('[data-question]')).toHaveCount(1);
      await dialog.getByRole('button', { name: words.edit + words.products[1] }).click();
      await fits(page, 'photo-confirm');
    });

    test(`what is missing for a photo without accounts fits a 360 px screen in ${language}`, async ({ page }) => {
      test.skip(!features.recognition, 'this brand has photo recognition switched off');
      await page.setViewportSize({ width: 360, height: 2400 });
      await page.route('**/api/capabilities', (route) => route.fulfill({ json: { recognition: false, productLookup: false } }));
      await page.addInitScript(() => localStorage.removeItem('checkme.inventory.settings'));
      await open(page, '');
      await button(page, words.scan).click();
      if (features.scan) {
        await button(page, words.take).click(); // barcodes work without
      }
      const dialog = page.getByRole('dialog', { name: words.photo });
      await expect(dialog.getByRole('textbox').first()).toBeVisible();
      await fits(page, 'photo-connection');
      await dialog.getByRole('textbox').first().fill(new URL(page.url()).origin);
      await dialog.locator('input').last().fill('key');
      await button(page, words.save).click();
      await button(page, words.next).click();
      await page.getByLabel(words.adminKey).fill('admin-key');
      await fits(page, 'photo-admin-key');
      await button(page, words.next).click();
      await expect(dialog.getByRole('region', { name: 'claude' })).toBeVisible();
      await fits(page, 'photo-settings');
    });

    test(`the settings of photo recognition fit a 360 px screen in ${language}`, async ({ page }) => {
      test.skip(!features.recognition, 'this brand has photo recognition switched off');
      await page.setViewportSize({ width: 360, height: 2400 });
      await open(page, '#/inventory/settings');
      await fits(page, 'settings-with-recognition');
      await button(page, words.recognition).click();
      await page.getByLabel(words.adminKey).fill('две думи');
      await button(page, words.next).click();
      await fits(page, 'recognition-refused');
      await page.getByLabel(words.adminKey).fill('admin-key');
      await button(page, words.next).click();
      const claude = page.getByRole('region', { name: 'claude' });
      await expect(claude).toBeVisible();
      await fits(page, 'recognition');

      await button(page, words.test).first().click();
      await expect(claude.getByRole('alert')).toBeVisible();
      await page.getByLabel(words.photos, { exact: true }).fill('1,5');
      await page.getByLabel(words.cost, { exact: true }).fill('1.000');
      await button(page, words.saveChoices).click();
      await fits(page, 'recognition-wrong');
      await page.getByLabel(words.photos, { exact: true }).fill('');
      await page.getByLabel(words.cost, { exact: true }).fill('0');
      await button(page, words.saveChoices).click();
      await button(page, words.replace).first().click();
      await page.getByLabel(words.newKey).fill('sk-test');
      await button(page, words.saveKey).click();
      for (const details of await page.getByText(words.details).all()) {
        await details.click();
      }
      await expect(page.getByText(detail)).toHaveCount(2);
      await fits(page, 'recognition-failed');
      await page.getByLabel(words.newKey).fill('две думи');
      await button(page, words.saveKey).click();
      await fits(page, 'recognition-key');
      await page.reload();
      await page.getByLabel(words.adminKey).fill('admin-key');
      await button(page, words.next).click();
      await button(page, words.remove).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await fits(page, 'recognition-remove');
    });
  });
}
