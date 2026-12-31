import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, goTo, origin, person } from './accountPages.ts';
import { test } from './offline.ts';
import { isFine as looksFine, openCounter } from './portalPages.ts';

// CM-138, the gate of M23: a bakery and a 3D printing shop are set up, sell, make and see their day and their money, through the
// gateway and the real services, and a member of staff sees no price anywhere; and the pages Today, Money and Team measured and
// looked at by axe. CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { business, features } = loadBrand(brandNameFromEnv());
test.skip(business === undefined || !features.inventory, 'this brand has no portal for businesses');
test.skip(!process.env.CHECKME_E2E_INVENTORY, 'InventoryService is not checked out');

const isFine = (page: Page, name: string): Promise<void> => looksFine(page, `day-${name}`);
const today = new Date().toLocaleDateString('sv-SE');
const inDays = (days: number): string => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv-SE');
const card = (page: Page, name: string): Locator => page.getByRole('region', { name, exact: true });

interface Bakery {
  readonly id: string;
  readonly inventory: string;
}

/** Flour, milk and coffee beans with what they cost, rolls made ahead and coffee made to order. */
async function openBakery(page: Page, name = 'Rye and Co'): Promise<Bakery> {
  const context = page.context();
  const { id } = (await call(context, 'POST', '/accounts/v1/parties', { name, kind: 'business' })) as { id: string };
  const inventory = `/parties/${id}/inventory/api`;
  const add = async (path: string, data: object): Promise<number> => ((await call(context, 'POST', `${inventory}/${path}`, data)) as { id: number }).id;
  const flour = await add('Items', { name: 'Flour', amount: 2000, baseUnit: 'g', reorderThreshold: 3000, reorderMode: 'suggest' });
  const beans = await add('Items', { name: 'Coffee beans', amount: 500, baseUnit: 'g', reorderThreshold: 1000, reorderMode: 'suggest' });
  await add('Items', { name: 'Milk', amount: 6, baseUnit: 'l', expiresAt: inDays(2) });
  const roll = await add('Items', { name: 'Roll', amount: 12, sellingPrice: 1.37, reorderThreshold: 20, reorderMode: 'suggest' });
  const coffee = await add('Items', { name: 'Coffee', amount: 0, sellingPrice: 2.93 });
  await call(context, 'PUT', `${inventory}/Items/${flour}/price`, { paid: 8.19, quantity: 10, unit: 'kg', date: today });
  await call(context, 'PUT', `${inventory}/Items/${beans}/price`, { paid: 17.79, quantity: 1, unit: 'kg', date: today });
  await add('recipes', { name: 'Rolls', servings: 1, otherCost: 0.11, product: { itemId: roll, quantity: 20, unit: 'pcs', mode: 'forStock' }, lines: [{ itemId: flour, quantity: 1500, unit: 'g' }] });
  await add('recipes', { name: 'Coffee', servings: 1, product: { itemId: coffee, quantity: 1, unit: 'pcs', mode: 'toOrder' }, lines: [{ itemId: beans, quantity: 18, unit: 'g' }] });
  return { id, inventory };
}

/** As the app does it: with a key of its own for each. */
async function record(page: Page, path: string, data: object): Promise<void> {
  const response = await page.context().request.post(path, { data, headers: { Origin: origin, 'Idempotency-Key': crypto.randomUUID() } });
  expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBe(true);
}

const tile = (page: Page, name: string): Locator => page.getByRole('main').getByRole('listitem').getByRole('button', { name: new RegExp(`^${name} (\\d|None|Enough)`) });
const onList = async (page: Page, id: string): Promise<string[]> => ((await call(page.context(), 'GET', `/api/v2/lists/${id}`)) as { items: { name: string }[] }).items.map(({ name }) => name).sort();

/** Asks the photos of the business of the fake provider, which reads every one as the same receipt. */
const readReceipts = (page: Page, inventory: string): Promise<unknown> =>
  call(page.context(), 'PUT', `${inventory}/recognition/settings`, { modes: { receipt: { engine: 'provider', model: 'receipt' } }, usesKey: 'own' });

test('a bakery sells, makes and sees its day on a phone, and staff the same without a price', async ({ browser }) => {
  const page = await openCounter(browser, person('Ana'));
  const { id } = await openBakery(page);
  await page.reload();
  await expect(card(page, 'Sold today')).toContainText('Nothing has been sold yet today.');
  await expect(card(page, 'What to use soon')).toContainText('Milk');

  // Vera joins as staff, on another phone, and sells and makes.
  const { token } = (await call(page.context(), 'POST', `/accounts/v1/parties/${id}/invitations`, { role: 'staff' })) as { token: string };
  const vera = await openCounter(browser, person('Vera'), {}, `/business/#/join/${token}`);
  const seen: string[] = [];
  const refused: string[] = [];
  vera.on('response', (response) => {
    if (response.url().startsWith(origin) && /\/(parties|accounts|api)\//.test(response.url())) {
      void response.text().then((text) => seen.push(text), () => undefined);
      if (response.status() >= 400) {
        refused.push(`${response.status()} ${response.url()}`);
      }
    }
  });
  await button(vera, 'Join').tap();
  await goTo(vera, 'Sell');
  await tile(vera, 'Roll').tap();
  await tile(vera, 'Roll').tap();
  await tile(vera, 'Coffee').tap();
  await button(vera, 'Sold').tap();
  await expect(vera.getByRole('status').filter({ hasText: 'Sold: Roll 2 pcs, Coffee 1 pcs.' })).toBeVisible();
  await goTo(vera, 'Make');
  await tile(vera, 'Roll').tap();
  const dialog = vera.getByRole('dialog');
  await dialog.getByLabel('How many good ones (pcs)').fill('18');
  await button(vera, 'Some failed').tap();
  await dialog.getByLabel('How many failed (pcs)').fill('2');
  await button(vera, 'Record the batch').tap();
  await expect(vera.getByRole('status').filter({ hasText: 'Made: ' })).toBeVisible();

  // The same day for both: with money for the owner, without for staff.
  await goTo(vera, 'Today');
  await expect(card(vera, 'Sold today')).toContainText(/Coffee1\spcs|Coffee1/);
  await expect(card(vera, 'Made today')).toContainText('Roll2 failed18');
  await expect(card(vera, 'What to buy')).toContainText('Flour');
  await expect(card(vera, 'What to buy').getByRole('button')).toHaveCount(0);
  await isFine(vera, 'staff-today');
  await page.reload();
  await expect(card(page, 'Sold today')).toContainText(/5\.67\sEUR came in\./);
  await expect(card(page, 'Sold today')).toContainText(/Roll2\.74\sEUR2/);
  await expect(card(page, 'Made today')).toContainText('Roll2 failed18');
  await expect(card(page, 'What to buy')).toContainText(/Flour500\sg left/);
  await isFine(page, 'owner-today');

  // One tap, and it is on the list; which opens in the first app.
  await button(page, 'Put all 2 items on the list').tap();
  await expect(page.getByText(/^On the list “Shopping list”: /)).toBeVisible();
  await isFine(page, 'owner-on-the-list');
  const documents = (await call(page.context(), 'GET', `/accounts/v1/parties/${id}/documents`)) as { id: string; name: string; access: string; feedsInventory: boolean }[];
  expect(documents).toMatchObject([{ name: 'Shopping list', access: 'members', feedsInventory: true }]);
  expect(await onList(page, documents[0].id)).toEqual(['Coffee beans', 'Flour']);
  await page.getByRole('link', { name: 'Open the list' }).tap();
  await expect(page).toHaveURL(`${origin}/#/l/${documents[0].id}`);
  await expect(page.getByRole('checkbox', { name: 'Flour' })).toBeVisible();
  await page.goBack();
  await expect(card(page, 'What to buy')).toContainText('All of it is on the list “Shopping list”.');

  // What is left, and who did what.
  await goTo(page, 'Money');
  await expect(page.getByText('This is an overview, not bookkeeping and not a cash register.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'By product' })).toContainText(/Roll.*2\.74\sEUR/);
  await isFine(page, 'owner-money');
  await goTo(page, 'Team');
  await expect(card(page, 'Who did what lately')).toContainText(/Vera .*1 sale · 1 batch|Vera .*1 sale.*1 batch/);
  await isFine(page, 'owner-team');

  // Every place of staff, and nothing the server told this browser, has a price; nor does it ask for what is refused.
  for (const place of ['Sell', 'Make', 'Stock', 'Team', 'Today']) {
    await goTo(vera, place);
    await expect(vera.getByRole('main').getByRole('progressbar')).toHaveCount(0);
    await expect(vera.getByRole('main')).toContainText(/Roll|Vera/);
    await expect(vera.locator('body')).not.toContainText(/EUR|1\.37|2\.93|2\.74|0\.11|8\.19|17\.79/);
  }
  await isFine(vera, 'staff-again');
  await expect(vera.getByRole('navigation').getByRole('link', { name: 'Money' })).toHaveCount(0);
  for (const hash of ['#/money', '#/money/files', '#/stock/import']) {
    await vera.evaluate((to) => (window.location.hash = to), hash);
    await expect(vera.getByRole('main')).toContainText('Roll');
    await expect(vera.locator('body')).not.toContainText('EUR');
  }
  expect(seen.length).toBeGreaterThan(5);
  expect(seen.join()).not.toMatch(/sellingPrice":[^n]|otherCost":[^n]|"cost":[^n]|turnover/);
  expect(seen.join()).not.toMatch(/:"?(1\.37|2\.93|2\.74|0\.11|8\.19|17\.79)[",}]/); // as a value: a time has such digits too
  // The dialog of a batch asks for the last best-before date, which staff may not read (CM-136); it does without.
  expect(refused.filter((one) => !/^403 .+\/movements$/.test(one))).toEqual([]);
});

test('a 3D printing shop is set up in the portal, sells, makes, and takes its numbers away', async ({ browser }) => {
  const page = await openCounter(browser, person('Boris'), { viewport: { width: 1280, height: 800 }, hasTouch: false });
  await button(page, 'New business').click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Layer by Layer');
  await page.getByRole('radio', { name: 'Workshop or 3D printing' }).check();
  await button(page, 'Create').click();
  await expect(page.getByText('There is nothing to sell yet. Add your products to the stock first.')).toBeVisible();
  await isFine(page, 'shop-empty');
  const { parties } = (await call(page.context(), 'GET', '/accounts/v1/me')) as { parties: { id: string }[] };
  const inventory = `/parties/${parties[0].id}/inventory/api`;

  // Its materials come from a spreadsheet; what it sells is made of them.
  await page.getByRole('link', { name: 'Open the stock' }).click();
  await page.getByRole('link', { name: 'Bring in a spreadsheet' }).click();
  await page.getByRole('textbox', { name: 'Or paste the cells here' }).fill('Name\tAmount\tUnit\tMinimum\tCost\nPLA filament black\t2.4\tkg\t2\t19.90\nMagnets\t40\tpcs\t50\t0.12\nPhone stand\t0\tpcs\t5\t');
  await button(page, 'Use these cells').click();
  await button(page, 'Look at the rows').click();
  await button(page, 'Bring in 3 rows').click();
  await expect(page.getByText('Brought in: 3 items are new or changed.')).toBeVisible();
  await page.getByRole('tab', { name: /^Materials/ }).click();
  await page.getByRole('link', { name: 'Phone stand', exact: true }).click();
  const side = page.getByRole('dialog', { name: 'Phone stand' });
  await side.getByRole('button', { name: 'Note what goes into it' }).click();
  const recipe = page.getByRole('dialog', { name: 'New recipe' });
  await recipe.getByRole('combobox', { name: 'Item' }).first().fill('PLA');
  await page.getByRole('option', { name: 'PLA filament black' }).click();
  await recipe.getByRole('textbox', { name: 'Quantity' }).first().fill('0.06');
  await button(page, 'Add another item').click();
  await recipe.getByRole('combobox', { name: 'Item' }).nth(1).fill('Magn');
  await page.getByRole('option', { name: 'Magnets' }).click();
  await recipe.getByRole('textbox', { name: 'Quantity' }).nth(1).fill('2');
  await recipe.getByRole('textbox', { name: 'How many' }).fill('1');
  await recipe.getByRole('radio', { name: /^I make it ahead, for stock/ }).check();
  await isFine(page, 'shop-recipe');
  await recipe.getByRole('button', { name: 'Save' }).click();
  await expect(recipe).toHaveCount(0);
  await side.getByRole('button', { name: 'Enter other costs and selling price' }).click();
  const costs = page.getByRole('dialog', { name: 'Other costs and selling price' });
  await costs.getByRole('textbox', { name: /^Selling price/ }).fill('9.50');
  await costs.getByRole('button', { name: 'Save' }).click();
  await expect(costs).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(side).toHaveCount(0);

  // Today says to make some; ten come well out of twelve, and three are sold.
  await goTo(page, 'Today');
  await expect(card(page, 'What to make next')).toContainText('Phone stand');
  await expect(card(page, 'What to buy')).toContainText(/Magnets40\spcs left/);
  await goTo(page, 'Make');
  await tile(page, 'Phone stand').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('How many good ones (pcs)').fill('10');
  await button(page, 'Some failed').click();
  await dialog.getByLabel('How many failed (pcs)').fill('2');
  await button(page, 'Record the batch').click();
  await expect(page.getByRole('status').filter({ hasText: 'Made: ' })).toBeVisible();
  await goTo(page, 'Sell');
  for (let i = 0; i < 3; i++) {
    await tile(page, 'Phone stand').click();
  }
  await button(page, 'Sold').click();
  await expect(page.getByRole('status').filter({ hasText: 'Sold: Phone stand 3 pcs.' })).toBeVisible();
  await goTo(page, 'Today');
  await expect(card(page, 'Sold today')).toContainText(/28\.50\sEUR came in\./);
  await expect(card(page, 'Made today')).toContainText('Phone stand2 failed10');
  await expect(card(page, 'What to buy')).toContainText(/PLA filament black1\.68\skg left/);
  await isFine(page, 'shop-today');

  // Its money: by product, and as a file.
  await goTo(page, 'Money');
  await expect(page.getByRole('table', { name: 'By product' })).toContainText(/Phone stand.*3\spcs.*28\.50\sEUR/);
  await isFine(page, 'shop-money');
  await page.getByRole('tab', { name: 'Files' }).click();
  await isFine(page, 'shop-files');
  const get = async (name: string): Promise<{ readonly name: string; readonly text: string }> => {
    const [download] = await Promise.all([page.waitForEvent('download'), button(page, `Download: ${name}`).click()]);
    await expect(page.getByText(`Downloaded: ${download.suggestedFilename()}`)).toBeVisible();
    return { name: download.suggestedFilename(), text: await readFile(await download.path(), 'utf8') };
  };
  const sales = await get('Sales');
  expect(sales.name).toBe(`sales-${today.slice(0, 8)}01-${today}.csv`);
  expect(sales.text.charCodeAt(0)).toBe(0xfeff);
  expect(sales.text).toMatch(/Phone stand.*9\.50/);
  await page.getByRole('combobox', { name: 'How your spreadsheet writes numbers' }).click();
  await page.getByRole('option', { name: '12,50, columns split by semicolons' }).click();
  expect((await get('Sales')).text).toMatch(/;.*Phone stand.*9,50/);
  expect((await get('Batches')).text).toMatch(/Phone stand/);
  expect((await get('Stock')).text).toMatch(/PLA filament black/);
  expect((await get('Receipts')).text.length).toBeGreaterThan(10);

  await goTo(page, 'Team');
  await expect(card(page, 'Who did what lately')).toContainText(/Phone stand 3\spcs/);
  await isFine(page, 'shop-team');
  expect(((await call(page.context(), 'GET', `${inventory}/Items`)) as { name: string; amount: number }[]).find(({ name }) => name === 'Phone stand')?.amount).toBe(7);
});

test('a receipt is scanned for a business, put right, and saved once', async ({ browser }) => {
  test.skip(!features.recognition || !process.env.CHECKME_E2E_RECOGNITION, 'RecognitionService is not checked out');
  const page = await openCounter(browser, person('Ana'));
  const { inventory } = await openBakery(page);
  await call(page.context(), 'POST', `${inventory}/Items`, { name: 'мляко', amount: 1, baseUnit: 'l' });
  await readReceipts(page, inventory);
  await page.reload();
  await goTo(page, 'Money');
  await page.getByRole('tab', { name: 'Spending' }).tap();
  await button(page, 'Scan a receipt').tap();
  await expect(button(page, 'Take a photo')).toBeVisible();
  await isFine(page, 'scan');
  const photo = { name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: await page.screenshot({ type: 'jpeg' }) };
  await page.getByLabel('Photo from this device').setInputFiles(photo);
  const dialog = page.getByRole('dialog', { name: 'Scan a receipt' });
  await expect(dialog.getByText('Compare this with the receipt before you save it.')).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Total (EUR)' })).toHaveValue('5.65');
  await expect(dialog.getByRole('listitem').first()).toContainText('мляко');
  await isFine(page, 'scan-read');
  await dialog.getByRole('textbox', { name: 'Shop' }).fill('Corner mill');
  await dialog.getByRole('button', { name: 'Save' }).tap();
  await expect(page.getByText('Receipt saved.')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Corner mill');
  await isFine(page, 'spending');
  const { receipts } = (await call(page.context(), 'GET', `${inventory}/receipts`)) as { receipts: { shop: string; day: string; total: number }[] };
  expect(receipts).toMatchObject([{ shop: 'Corner mill', day: '2026-12-28', total: 5.65 }]);
  expect(((await call(page.context(), 'GET', `${inventory}/Items`)) as { name: string; amount: number }[]).find(({ name }) => name === 'мляко')?.amount).toBe(1); // the stock stays
});

for (const code of ['en', 'bg', 'es']) {
  for (const [width, height] of [[360, 740], [1280, 800]]) {
    test(`the day, the money and the team fit a screen of ${width} px in ${code}`, async ({ browser }) => {
      const page = await openCounter(browser, person('Ana'), { viewport: { width, height }, hasTouch: width === 360, colorScheme: width === 360 ? 'dark' : 'light' });
      const context = page.context();
      const { inventory } = await openBakery(page, 'Grandmother and grandfather by the sea');
      const long = 'Strawberryraspberryblackcurrantjam with a very long name of its own';
      const { id: jam } = (await call(context, 'POST', `${inventory}/Items`, { name: long, amount: 1234.5, baseUnit: 'g', sellingPrice: 1234.56, reorderThreshold: 2000, reorderMode: 'suggest', expiresAt: inDays(-1) })) as { id: number };
      const items = (await call(context, 'GET', `${inventory}/Items`)) as { id: number; name: string }[];
      const roll = items.find(({ name }) => name === 'Roll')?.id;
      await record(page, `${inventory}/sales`, { items: [{ itemId: roll, quantity: 3, unit: 'pcs' }, { itemId: jam, quantity: 200, unit: 'g' }] });
      await record(page, `${inventory}/receipts`, { shop: long, day: today, currency: 'EUR', total: 1234.56, lines: [{ name: long, quantity: 1, unit: 'kg', paid: 1234.56 }] });
      if (features.recognition && process.env.CHECKME_E2E_RECOGNITION) {
        await readReceipts(page, inventory);
      }
      await page.evaluate((language) => localStorage.setItem('checkme.language', language), code);
      await page.reload();
      const main = page.getByRole('main');
      const place = async (index: number): Promise<void> => page.locator('nav').getByRole('link').nth(index).click();
      await expect(main.getByRole('region')).toHaveCount(5);
      await expect(main.getByRole('region').first()).toContainText('EUR');
      const put = main.getByRole('region').nth(3).locator('.MuiButton-contained');
      await expect(put).toBeEnabled();
      await isFine(page, `${code}-today`);
      await put.click();
      await expect(main.getByRole('status')).toBeVisible();
      await isFine(page, `${code}-on-the-list`);

      await place(4);
      await expect(main.getByRole('tabpanel')).toContainText(/4[.,]11\sEUR/);
      await isFine(page, `${code}-money`);
      await main.getByRole('tab').nth(1).click();
      await expect(main.getByRole('tabpanel')).toContainText(long);
      await isFine(page, `${code}-spending`);
      if (features.recognition && process.env.CHECKME_E2E_RECOGNITION) {
        const dialog = page.getByRole('dialog');
        await main.locator('.MuiButton-contained').first().click();
        await expect(dialog.locator('.MuiButton-contained')).toBeVisible();
        await isFine(page, `${code}-scan`);
        await page.locator('input[type=file]:not([capture])').setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: await page.screenshot({ type: 'jpeg' }) });
        await expect(dialog.locator('input[type=date]')).toHaveValue('2026-12-28');
        await dialog.locator('input').nth(2).fill('x');
        await dialog.getByRole('listitem').first().getByRole('button').first().click();
        await dialog.locator('.MuiDialogActions-root button').last().click();
        await expect(dialog.locator('[aria-invalid="true"]').first()).toBeVisible();
        await isFine(page, `${code}-scan-wrong`);
        await page.reload(); // nothing of it is kept
      }
      await main.getByRole('tab').nth(2).click();
      await main.locator('input[type=date]').last().fill('2020-01-01');
      await isFine(page, `${code}-files`);
      await place(5);
      await expect(main.getByRole('region').filter({ hasText: 'Roll' })).toBeVisible();
      await isFine(page, `${code}-team`);
    });
  }
}
