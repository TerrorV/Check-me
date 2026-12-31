import { expect, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, goTo, person } from './accountPages.ts';
import { test } from './offline.ts';
import { isFine as looksFine, openCounter } from './portalPages.ts';

// CM-137: the stock of a business through the gateway and the real InventoryService: fifty materials brought in from a file as
// Excel saves it in Bulgaria, a wrong row put right before and an item after; staff; and its screens measured and looked at by axe.

const { business, features } = loadBrand(brandNameFromEnv());
test.skip(business === undefined || !features.inventory, 'this brand has no portal for businesses');
test.skip(!process.env.CHECKME_E2E_INVENTORY, 'InventoryService is not checked out');

const isFine = (page: Page, name: string): Promise<void> => looksFine(page, `stock-${name}`);
const atDesk = { viewport: { width: 1280, height: 800 }, hasTouch: false } as const;

interface Item {
  readonly id: number;
  readonly name: string;
  readonly amount: number;
  readonly baseUnit: string;
  readonly locations: readonly { readonly name: string }[];
  readonly reorderThreshold: number | null;
}

async function openBusiness(page: Page, name = 'Rye and Co'): Promise<{ readonly id: string; readonly inventory: string }> {
  const { id } = (await call(page.context(), 'POST', '/accounts/v1/parties', { name, kind: 'business' })) as { id: string };
  return { id, inventory: `/parties/${id}/inventory/api` };
}
const itemsOf = async (page: Page, inventory: string): Promise<Item[]> => (await call(page.context(), 'GET', `${inventory}/Items`)) as Item[];

/** Flour and beans, a muffin made of the flour that is sold, and jam that is bought and sold. */
async function fill(page: Page, inventory: string): Promise<void> {
  const context = page.context();
  const add = async (path: string, data: object): Promise<number> => ((await call(context, 'POST', `${inventory}/${path}`, data)) as { id: number }).id;
  const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const flour = await add('Items', { name: 'Flour', amount: 2000, baseUnit: 'g', reorderThreshold: 2500, reorderMode: 'suggest' });
  await add('Items', { name: 'Milk', amount: 6, baseUnit: 'l', expiresAt: soon });
  const muffin = await add('Items', { name: 'Muffin', amount: 40, sellingPrice: 1.5 });
  await add('Items', { name: 'Strawberryraspberryblackcurrantjam with a very long name of its own', amount: 1234.5, baseUnit: 'g', sellingPrice: 12 });
  await call(context, 'PUT', `${inventory}/Items/${flour}/price`, { paid: 8, quantity: 10, unit: 'kg', date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Sofia' }) });
  await add('recipes', { name: 'Muffins', servings: 1, product: { itemId: muffin, quantity: 12, unit: 'pcs', mode: 'forStock' }, lines: [{ itemId: flour, quantity: 500, unit: 'g' }] });
}

/** As Excel in Bulgaria saves a sheet as CSV: semicolons, decimal commas, and the letters of Windows-1251. */
function inWindows1251(text: string): Buffer {
  return Buffer.from([...text].map((letter) => {
    const code = letter.codePointAt(0) ?? 0;
    return code < 0x80 ? code : code - 0x410 + 0xc0;
  }));
}

const row = (page: Page, name: string): Locator => page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });

test('fifty materials are brought in from a file, one row put right before and one item after', async ({ browser }) => {
  const page = await openCounter(browser, person('Ana'), atDesk);
  const { inventory } = await openBusiness(page);
  await page.reload();
  await goTo(page, 'Stock');
  await expect(page.getByText('There is nothing in stock yet.')).toBeVisible();
  await isFine(page, 'empty');
  await page.getByRole('link', { name: 'Bring in a spreadsheet' }).click();
  await isFine(page, 'in-source');

  const lines = Array.from({ length: 50 }, (_, i) => `Материал ${i + 1};${i === 6 ? 'много' : `${i + 1},5`};кг;${i % 2 === 0 ? 'Мазе' : 'Рафт'};2;0,${String(i + 10)}`);
  await page.getByLabel('Choose a file').setInputFiles({ name: 'materials.csv', mimeType: 'text/csv', buffer: inWindows1251(['Наименование;Количество;Мярка;Място;Минимум;Ед. цена', ...lines].join('\r\n')) });
  await expect(page.getByText('50 rows in materials.csv.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Letters' })).toHaveText('Cyrillic (Windows-1251)');
  await expect(page.getByRole('combobox', { name: 'Name', exact: true })).toHaveText('Наименование');
  await isFine(page, 'in-columns');
  await button(page, 'Look at the rows').click();

  await expect(page.getByText('1 of 50 rows is wrong.')).toBeVisible();
  const rows = page.getByRole('list', { name: 'Rows' }).getByRole('listitem');
  await expect(rows).toHaveCount(50);
  await expect(rows.first()).toContainText('“много” does not work here.');
  await expect(button(page, 'Bring in 49 rows')).toBeDisabled();
  expect(await itemsOf(page, inventory)).toHaveLength(0);
  await isFine(page, 'in-wrong');
  await rows.first().getByRole('button').click();
  const dialog = page.getByRole('dialog', { name: 'Row 8' });
  await dialog.getByRole('textbox', { name: 'Amount now' }).fill('7,5');
  await isFine(page, 'in-row');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Nothing is written yet. 50 of 50 rows change something.')).toBeVisible();
  await button(page, 'Bring in 50 rows').click();
  await expect(page.getByText('Brought in: 50 items are new or changed.')).toBeVisible();
  const brought = await itemsOf(page, inventory);
  expect(brought).toHaveLength(50);
  expect(brought.find(({ name }) => name === 'Материал 7')).toMatchObject({ amount: 7.5, baseUnit: 'kg', reorderThreshold: 2, locations: [{ name: 'Мазе' }] });
  await expect(row(page, 'Материал 7')).toContainText(/7\.5\skg.*2\skg.*Мазе.*0\.16\sEUR\/kg/);
  await isFine(page, 'fifty');

  // One of them was counted wrong. With the keyboard alone, from the search on.
  const search = page.getByRole('searchbox', { name: 'Search by name or place' });
  await search.fill('Материал 1');
  await expect(page.getByRole('table').getByRole('link')).toHaveCount(11);
  await page.getByRole('button', { name: 'Cost', exact: true }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Материал 10', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  const side = page.getByRole('dialog', { name: 'Материал 10' });
  await expect(side.getByRole('heading', { name: 'History' })).toBeVisible();
  await side.getByRole('button', { name: 'Correction' }).click();
  await side.getByRole('textbox', { name: 'Quantity' }).fill('1.5');
  await side.getByRole('button', { name: 'Record' }).click();
  await expect(side.getByLabel('In stock')).toHaveText(/^9\skg$/);
  await isFine(page, 'corrected');
  await page.keyboard.press('Escape');
  await expect(side).toHaveCount(0);
  await expect(row(page, 'Материал 10')).toContainText(/9\skg/);
  expect((await itemsOf(page, inventory)).find(({ name }) => name === 'Материал 10')?.amount).toBe(9);

  // The same file once more changes only what was put right here.
  await page.getByRole('link', { name: 'Bring in a spreadsheet' }).click();
  await page.getByLabel('Choose a file').setInputFiles({ name: 'materials.csv', mimeType: 'text/csv', buffer: inWindows1251(['Наименование;Количество;Мярка;Място;Минимум;Ед. цена', ...lines].join('\r\n')) });
  await button(page, 'Look at the rows').click();
  await expect(button(page, 'As it is (48)')).toBeVisible();
  await expect(button(page, 'Changed (1)')).toBeVisible();
});

test('a yes to one lower amount lowers no other that changed meanwhile', async ({ browser }) => {
  const page = await openCounter(browser, person('Ana'), atDesk);
  const { inventory } = await openBusiness(page);
  await call(page.context(), 'POST', `${inventory}/Items`, { name: 'Jam', amount: 3 });
  await call(page.context(), 'POST', `${inventory}/Items`, { name: 'Screw', amount: 200 });
  const amounts = async (): Promise<number[]> => (await itemsOf(page, inventory)).sort((a, b) => a.id - b.id).map(({ amount }) => amount);
  await page.reload();
  await goTo(page, 'Stock');
  await page.getByRole('link', { name: 'Bring in a spreadsheet' }).click();
  await page.getByRole('textbox', { name: 'Or paste the cells here' }).fill('Name\tAmount\nJam\t1\nScrew\t300');
  await button(page, 'Use these cells').click();
  await button(page, 'Look at the rows').click();
  await page.getByRole('checkbox', { name: '1 item will have less than now. That is right.' }).check();
  await call(page.context(), 'POST', `${inventory}/Items/import`, { rows: [{ name: 'Screw', amount: 500 }], apply: true }); // on another device
  await button(page, 'Bring in 2 rows').click();
  await expect(page.getByText('The stock has changed in the meantime, and nothing was written.')).toBeVisible();
  expect(await amounts()).toEqual([3, 500]);
  const both = page.getByRole('checkbox', { name: '2 items will have less than now. That is right.' });
  await expect(both).not.toBeChecked();
  await expect(button(page, 'Bring in 2 rows')).toBeDisabled();
  await both.check();
  await button(page, 'Bring in 2 rows').click();
  await expect(page.getByText('Brought in: 2 items are new or changed.')).toBeVisible();
  expect(await amounts()).toEqual([1, 300]);
});

test('staff see what there is and correct it, and no price reaches them', async ({ browser }) => {
  const owner = await openCounter(browser, person('Ana'));
  const { id, inventory } = await openBusiness(owner);
  await fill(owner, inventory);
  const { token } = (await call(owner.context(), 'POST', `/accounts/v1/parties/${id}/invitations`, { role: 'staff' })) as { token: string };
  const page = await openCounter(browser, person('Vera'), {}, `/business/#/join/${token}`);
  const seen: string[] = [];
  const refused: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/inventory/api/')) {
      void response.text().then((text) => seen.push(text), () => undefined);
      if (response.status() >= 400) {
        refused.push(`${response.status()} ${response.url()}`);
      }
    }
  });
  await button(page, 'Join').tap();
  await goTo(page, 'Stock');
  await page.getByRole('link', { name: /^Muffin/ }).tap();
  const side = page.getByRole('dialog', { name: 'Muffin' });
  await expect(side).toContainText(/Flour 500\sg/);
  await side.getByRole('textbox', { name: 'Quantity' }).fill('2');
  await isFine(page, 'staff-item');
  await side.getByRole('button', { name: 'Record' }).tap();
  await expect(side.getByLabel('In stock')).toHaveText(/^38\spcs$/);
  await side.getByRole('button', { name: 'Close' }).first().tap();
  await expect(side).toHaveCount(0);
  await isFine(page, 'staff');
  await expect(page.locator('body')).not.toContainText('EUR');
  await expect(page.getByRole('link', { name: 'Bring in a spreadsheet' })).toHaveCount(0);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.join()).not.toMatch(/sellingPrice":[^n]|"cost":[^n]/);
  expect(refused).toEqual([]);
});

for (const code of ['en', 'bg', 'es']) {
  for (const [width, height] of [[360, 740], [1280, 800]]) {
    test(`the stock fits a screen of ${width} px in ${code}`, async ({ browser }) => {
      const page = await openCounter(browser, person('Ana'), { viewport: { width, height }, hasTouch: width === 360 });
      const { inventory } = await openBusiness(page, 'Grandmother and grandfather by the sea');
      await fill(page, inventory);
      await page.evaluate((language) => localStorage.setItem('checkme.language', language), code);
      await page.reload();
      const main = page.getByRole('main');
      const dialog = page.getByRole('dialog');
      await page.locator('nav').getByRole('link').nth(3).click();
      await expect(width === 360 ? main.locator('ul') : main.getByRole('table')).toBeVisible();
      await expect(main).toContainText(/0[.,]03\sEUR/); // the costs are there
      await isFine(page, `${code}-products`);
      await main.getByRole('tab').nth(1).click();
      await expect(main).toContainText(/0[.,]80\sEUR/);
      await isFine(page, `${code}-materials`);

      await main.getByRole('checkbox', { name: /Flour/ }).check();
      await main.getByRole('checkbox', { name: /Milk/ }).check();
      await isFine(page, `${code}-picked`);
      await main.locator('section .MuiButton-contained').click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole('combobox').fill('Storeroom behind the kitchen');
      await isFine(page, `${code}-change`);
      await dialog.locator('.MuiButton-contained').click();
      await expect(dialog).toHaveCount(0);

      await main.getByRole('link', { name: /Flour/ }).click();
      await expect(dialog.getByRole('list').last()).toBeVisible();
      await isFine(page, `${code}-item`);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);

      await page.evaluate(() => (window.location.hash = '#/stock/import'));
      await expect(main.getByRole('textbox')).toBeVisible();
      await isFine(page, `${code}-in-source`);
      await main.getByRole('textbox').fill('Name\tAmount\tUnit\tPlace\tCost\tNote\nFlour\t1.500\tg\tShelf\t0,85\tx\nSalt\tmany\tkg\tCellar\t\tx\nMilk\t9\tl\t\t1,10\tx');
      await main.locator('.MuiButton-outlined').last().click();
      await expect(main.getByRole('radiogroup')).toBeVisible();
      await isFine(page, `${code}-in-columns`);
      await main.locator('.MuiButton-contained').click();
      await expect(main.locator('li')).toHaveCount(3);
      await isFine(page, `${code}-in-check`);
      await main.locator('li').first().getByRole('button').click();
      await expect(dialog).toBeVisible();
      await isFine(page, `${code}-in-row`);
    });
  }
}
