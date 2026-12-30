/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, goTo, origin, person } from './accountPages.ts';
import { newContext, setOffline, test } from './offline.ts';
import { textProblems } from './textProblems.ts';

// CM-136: selling and making at the counter of a business, by finger, through the gateway and the real InventoryService: ten sales
// in a row, two of them without a connection, and a batch; staff; and every screen of it measured and looked at by axe.
// CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { business, features } = loadBrand(brandNameFromEnv());
test.skip(business === undefined || !features.inventory, 'this brand has no portal for businesses');
test.skip(!process.env.CHECKME_E2E_INVENTORY, 'InventoryService is not checked out');

const shots = process.env.CHECKME_E2E_SHOTS;
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const barcode = '4006381333931';

interface Bakery {
  readonly id: string;
  readonly inventory: string;
  readonly items: { readonly flour: number; readonly beans: number; readonly muffin: number; readonly coffee: number; readonly bread: number };
}
interface Stock {
  readonly id: number;
  readonly amount: number;
}
interface SaleList {
  readonly id: number;
  readonly items: readonly { readonly itemId: number; readonly quantity: number }[];
}

async function openCounter(browser: Browser, name: string, options: BrowserContextOptions = {}, address = '/business/'): Promise<Page> {
  const context = await newContext(browser, { baseURL: origin, viewport: { width: 360, height: 740 }, hasTouch: true, ...options });
  const page = await context.newPage();
  await page.goto(address);
  await page.evaluate(() => navigator.serviceWorker.ready); // signing in has to get past it
  await button(page, 'Test sign-in').click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/business\//);
  return page;
}

/** A bakery with flour, beans, muffins and bread made ahead, and coffee made to order. */
async function openBakery(page: Page, name = 'Rye and Co'): Promise<Bakery> {
  const context = page.context();
  const { id } = (await call(context, 'POST', '/accounts/v1/parties', { name, kind: 'business' })) as { id: string };
  const inventory = `/parties/${id}/inventory/api`;
  const add = async (path: string, data: object): Promise<number> => ((await call(context, 'POST', `${inventory}/${path}`, data)) as { id: number }).id;
  const items = {
    flour: await add('Items', { name: 'Flour', amount: 2000, baseUnit: 'g' }),
    beans: await add('Items', { name: 'Coffee beans', amount: 200, baseUnit: 'g' }),
    muffin: await add('Items', { name: 'Muffin', amount: 40, sellingPrice: 1.5 }),
    coffee: await add('Items', { name: 'Coffee', amount: 0, sellingPrice: 2 }),
    bread: await add('Items', { name: 'Rye bread', amount: 3, sellingPrice: 4.2 }),
  };
  await call(context, 'PUT', `${inventory}/Items/${items.bread}/barcodes/${barcode}`);
  const recipe = (of: string, itemId: number, quantity: number, mode: string, line: number, used: number) =>
    add('recipes', { name: of, servings: 1, product: { itemId, quantity, unit: 'pcs', mode }, lines: [{ itemId: line, quantity: used, unit: 'g' }] });
  await recipe('Muffins', items.muffin, 12, 'forStock', items.flour, 500);
  await recipe('Rye bread', items.bread, 10, 'forStock', items.flour, 5000);
  await recipe('Coffee', items.coffee, 1, 'toOrder', items.beans, 18);
  return { id, inventory, items };
}

const tile = (page: Page, name: string): Locator => page.getByRole('main').getByRole('listitem').getByRole('button', { name: new RegExp(`^${name} (\\d|None|Enough)`) });
const order = (page: Page): Locator => page.getByRole('region', { name: 'Order' });
const strip = (page: Page): Locator => page.getByRole('status').filter({ hasText: /^\d+ sales? waits? on this device\./ });

/** What a finger is meant to hit and is smaller than 48 px in one direction. A field is hit anywhere in its frame. */
function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]')].at(-1) ?? document.body;
    const found = new Set<Element>();
    for (const one of root.querySelectorAll('a[href], button, input, textarea, select, summary, [role="button"], [role="menuitem"], [role="combobox"]')) {
      const target = one.closest('.MuiInputBase-root, .MuiCheckbox-root, .MuiRadio-root, .MuiSwitch-root') ?? one;
      if (target.checkVisibility()) {
        found.add(target);
      }
    }
    return [...found].flatMap((target) => {
      const { width, height } = target.getBoundingClientRect();
      return width === 0 || (width >= 47.9 && height >= 47.9) ? [] : [`${target.getAttribute('aria-label') ?? target.textContent}: ${width} x ${height}`];
    });
  });
}

async function axeProblems(page: Page): Promise<string[]> {
  await page.evaluate(axe);
  return page.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: { run: () => Promise<{ violations: { id: string; nodes: { html: string; failureSummary?: string }[] }[] }> } }).axe.run();
    return violations.flatMap(({ id, nodes }) => nodes.map(({ html, failureSummary }) => `${id}: ${html.slice(0, 200)} ${failureSummary ?? ''}`));
  });
}

/** The screen as it is: its picture, its texts, its width, what there is to tap, and what axe says. */
async function isFine(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400); // a dialog has faded in
  const { width = 0 } = page.viewportSize() ?? {};
  if (shots !== undefined && shots !== '') {
    await page.screenshot({ path: `${shots}/counter-${name}-${width}.png` });
  }
  expect.soft(await textProblems(page), name).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width);
  expect.soft(await smallTargets(page), name).toEqual([]);
  expect.soft(await axeProblems(page), name).toEqual([]);
}

test('ten sales in a row by tapping, two of them without a connection, and a batch', async ({ browser }) => {
  const page = await openCounter(browser, person('Ana'));
  const context = page.context();
  const { inventory, items } = await openBakery(page);
  const amounts = async (): Promise<Record<number, number>> =>
    Object.fromEntries(((await call(context, 'GET', `${inventory}/Items`)) as Stock[]).map(({ id, amount }) => [id, amount]));
  const sales = async (): Promise<number[][]> =>
    ((await call(context, 'GET', `${inventory}/sales`)) as SaleList[]).sort((a, b) => a.id - b.id).map((sale) => sale.items.flatMap(({ itemId, quantity }) => [itemId, quantity]));
  await page.reload();
  await goTo(page, 'Sell');
  await expect(tile(page, 'Muffin')).toHaveAccessibleName(/^Muffin 40 left 1\.50\sEUR$/);
  await expect(tile(page, 'Coffee')).toHaveAccessibleName(/^Coffee Enough for 11 2\.00\sEUR$/);
  await expect(tile(page, 'Flour')).toHaveCount(0); // it only goes into others
  await isFine(page, 'sell');

  const sell = async (...names: readonly string[]): Promise<void> => {
    for (const name of names) {
      await tile(page, name).tap();
    }
    await button(page, 'Sold').tap();
  };
  // Eight, one after the other, without waiting for what the server says.
  await sell('Muffin');
  await sell('Muffin', 'Coffee');
  await sell('Coffee', 'Coffee');
  await sell('Muffin', 'Muffin', 'Muffin');
  await sell('Rye bread');
  await sell('Coffee');
  await sell('Muffin', 'Coffee');
  await tile(page, 'Muffin').tap();
  await tile(page, 'Muffin').tap();
  await tile(page, 'Coffee').tap();
  await expect(order(page)).toContainText(/Total5\.00\sEUR/);
  await isFine(page, 'order');
  await button(page, 'Coffee: less').tap();
  await expect(order(page)).toContainText(/Total3\.00\sEUR/);
  await button(page, 'Sold').tap();
  await expect(order(page).getByRole('status')).toContainText('Sold: Muffin 2 pcs.');
  await expect.poll(sales).toHaveLength(8);
  await isFine(page, 'sold');

  // Two without a connection. They wait, visibly, also after the page was closed, and are sent in order.
  await setOffline(context, true);
  await sell('Coffee', 'Muffin');
  await sell('Rye bread', 'Rye bread');
  await expect(strip(page)).toContainText('2 sales wait on this device.');
  await expect(tile(page, 'Muffin')).toHaveAccessibleName(/^Muffin 31 left/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await button(page, 'Show').tap();
  await expect(page.getByRole('list', { name: 'Sales on this device' }).getByRole('listitem')).toHaveCount(2);
  await isFine(page, 'waiting');
  await page.reload();
  await expect(strip(page)).toContainText('2 sales wait on this device.');
  await expect(tile(page, 'Muffin')).toHaveAccessibleName(/^Muffin 31 left/);
  await goTo(page, 'Today');
  await expect(strip(page)).toContainText('2 sales wait on this device.');
  await goTo(page, 'Sell');
  await setOffline(context, false);
  await expect(strip(page)).toHaveCount(0);
  const { muffin, coffee, bread, beans, flour } = items;
  const line = (...pairs: readonly number[]) => [...pairs];
  expect(await sales()).toEqual([
    line(muffin, 1),
    line(muffin, 1, coffee, 1),
    line(coffee, 2),
    line(muffin, 3),
    line(bread, 1),
    line(coffee, 1),
    line(muffin, 1, coffee, 1),
    line(muffin, 2),
    line(coffee, 1, muffin, 1),
    line(bread, 2),
  ]);
  expect(await amounts()).toMatchObject({ [muffin]: 31, [bread]: 0, [beans]: 200 - 6 * 18, [flour]: 2000 });

  // One by its barcode, although there is none left; and back.
  await page.getByRole('searchbox', { name: 'Search or barcode' }).fill(barcode);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Added: Rye bread' })).toBeVisible();
  await button(page, 'Sold').tap();
  await expect(button(page, 'Record it anyway')).toBeVisible();
  await isFine(page, 'short');
  await button(page, 'Record it anyway').tap();
  await expect(order(page).getByRole('status')).toContainText('Sold: Rye bread 1 pcs.');
  expect(await sales()).toHaveLength(11);
  await button(page, 'Undo').tap();
  await expect(order(page).getByRole('status')).toContainText('The sale was undone: Rye bread 1 pcs.');
  expect(await amounts()).toMatchObject({ [bread]: 0, [muffin]: 31 });

  // The owner's order of the tiles stays on this device.
  await button(page, 'Arrange').tap();
  await button(page, 'Rye bread: to the front').tap();
  await isFine(page, 'arrange');
  await button(page, 'Done').tap();
  await page.reload();
  await expect(page.getByRole('list', { name: 'What you sell' }).getByRole('button').first()).toHaveAccessibleName(/^Rye bread/);

  // A batch: what is missing, how many good and failed, what was used, and until when it is good.
  await goTo(page, 'Make');
  await expect(tile(page, 'Rye bread')).toHaveAccessibleName(/For 10 more you still need 3,000 g of Flour\./);
  await isFine(page, 'make');
  await tile(page, 'Muffin').tap();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('How many good ones (pcs)').fill('60');
  await expect(dialog).toContainText(/For 60 more you still need 500 g of Flour\./);
  await isFine(page, 'batch-missing');
  await dialog.getByLabel('How many good ones (pcs)').fill('22');
  await expect(dialog).not.toContainText('you still need');
  await button(page, 'Some failed').tap();
  await dialog.getByLabel('How many failed (pcs)').fill('2');
  await dialog.getByLabel(/^Flour/).fill('1100');
  await isFine(page, 'batch');
  await button(page, 'Record the batch').tap();
  await expect(page.getByRole('status').filter({ hasText: 'Made: ' })).toContainText('Used: Flour 1,100 g.');
  await isFine(page, 'made');
  expect(await amounts()).toMatchObject({ [muffin]: 53, [flour]: 900 });
  await page.getByRole('link', { name: 'Last sales and batches' }).tap();
  await expect(page.getByRole('heading', { name: 'Sales and batches' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Muffin' }).first()).toBeVisible();
  await isFine(page, 'last');
});

test('a product added on another device is scanned with its price, and what comes back is added to the next order', async ({ browser }) => {
  const page = await openCounter(browser, person('Ana'));
  const context = page.context();
  const { inventory } = await openBakery(page);
  const { id: olives } = (await call(context, 'POST', `${inventory}/Items`, { name: 'Olives', amount: 200, baseUnit: 'g', sellingPrice: 12 })) as { id: number };
  await page.reload();
  await goTo(page, 'Sell');
  await expect(tile(page, 'Olives')).toBeVisible();

  const { id: cake } = (await call(context, 'POST', `${inventory}/Items`, { name: 'New cake', amount: 5, sellingPrice: 3 })) as { id: number };
  await call(context, 'PUT', `${inventory}/Items/${cake}/barcodes/96385074`);
  await expect(tile(page, 'New cake')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search or barcode' }).fill('96385074');
  await page.keyboard.press('Enter');
  await expect(order(page).getByRole('group', { name: 'New cake' })).toBeVisible();
  await expect(order(page)).toContainText(/Total3\.00\sEUR/);
  await expect(order(page)).not.toContainText('Without a price');
  await expect(tile(page, 'New cake')).toHaveAccessibleName(/^New cake 4 left 3\.00\sEUR/);
  await isFine(page, 'new-product');
  await button(page, 'Sold').tap();
  await expect(order(page).getByRole('status')).toContainText('Sold: New cake 1 pcs.');

  for (let i = 0; i < 3; i++) {
    await tile(page, 'Olives').tap();
  }
  await button(page, 'Sold').tap();
  const back = button(page, 'Back to the order');
  await expect(back).toBeVisible();
  await tile(page, 'Olives').tap();
  await order(page).getByRole('group', { name: 'Olives: Unit' }).getByRole('button', { name: 'kg' }).tap();
  const field = order(page).getByRole('textbox', { name: 'Olives: Quantity' });
  await field.fill('1x');
  await back.tap();
  await expect(field).toHaveAccessibleDescription('Use a number with up to 3 decimals.');
  await isFine(page, 'cannot-go-back');
  await field.fill('1');
  await back.tap();
  await expect(back).toHaveCount(0);
  await expect(field).toHaveValue('1300');
  await expect(order(page)).toContainText(/Total15\.60\sEUR/);
  await isFine(page, 'back');
  await button(page, 'Sold').tap();
  await button(page, 'Record it anyway').tap();
  await expect(order(page).getByRole('status')).toContainText(/Sold: Olives 1,300\sg\./);
  const [last] = ((await call(context, 'GET', `${inventory}/sales`)) as SaleList[]).sort((a, b) => b.id - a.id);
  expect(last.items).toMatchObject([{ itemId: olives, quantity: 1300 }]);
});

test('staff sell and make without seeing a price', async ({ browser }) => {
  const owner = await openCounter(browser, person('Ana'));
  const { id, inventory } = await openBakery(owner);
  const { token } = (await call(owner.context(), 'POST', `/accounts/v1/parties/${id}/invitations`, { role: 'staff' })) as { token: string };
  const page = await openCounter(browser, person('Vera'), {}, `/business/#/join/${token}`);
  const seen: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/inventory/api/')) {
      void response.text().then((text) => seen.push(text), () => undefined);
    }
  });
  await button(page, 'Join').tap();
  await goTo(page, 'Sell');
  await expect(tile(page, 'Muffin')).toHaveAccessibleName('Muffin 40 left');
  await tile(page, 'Muffin').tap();
  await tile(page, 'Coffee').tap();
  await expect(button(page, 'Arrange')).toHaveCount(0);
  await isFine(page, 'staff');
  await button(page, 'Sold').tap();
  await expect(order(page).getByRole('status')).toContainText('Sold: Muffin 1 pcs, Coffee 1 pcs.');
  await goTo(page, 'Make');
  await tile(page, 'Muffin').tap();
  await button(page, 'Record the batch').tap();
  await expect(page.getByRole('status').filter({ hasText: 'Made: ' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('EUR');
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.join()).not.toMatch(/sellingPrice":[^n]|"cost":[^n]/);
  expect(await call(owner.context(), 'GET', `${inventory}/sales`)).toHaveLength(1);
});

for (const code of ['en', 'bg', 'es']) {
  for (const [width, height] of [[360, 740], [1280, 800]]) {
    test(`the counter fits a screen of ${width} px in ${code}`, async ({ browser }) => {
      const page = await openCounter(browser, person('Ana'), { viewport: { width, height }, hasTouch: width === 360, colorScheme: width === 360 ? 'dark' : 'light' });
      const { inventory } = await openBakery(page, 'Grandmother and grandfather by the sea');
      await call(page.context(), 'POST', `${inventory}/Items`, { name: 'Strawberryraspberryblackcurrantjam with a very long name of its own', amount: 1234.5, baseUnit: 'g', sellingPrice: 0.01 });
      await page.evaluate((language) => localStorage.setItem('checkme.language', language), code);
      await page.reload();
      const tiles = page.getByRole('main').locator('ul').first().getByRole('button');
      const sold = page.getByRole('main').locator('section .MuiButton-contained');
      await page.locator('nav').getByRole('link').nth(1).click();
      await expect(tiles).toHaveCount(4);
      if (width === 1280) {
        const [grid, side] = [await tiles.first().boundingBox(), await sold.boundingBox()];
        expect((side?.x ?? 0) > (grid?.x ?? 0) + (grid?.width ?? 0), 'the order is at the side').toBe(true);
      }
      for (let i = 0; i < 4; i++) {
        await tiles.nth(i).click();
      }
      await isFine(page, `${code}-order`);
      await sold.click();
      await expect(page.getByRole('main').locator('section [role="status"]')).toBeVisible();
      await expect.poll(async () => ((await call(page.context(), 'GET', `${inventory}/sales`)) as unknown[]).length).toBe(1);
      await isFine(page, `${code}-sold`);
      await setOffline(page.context(), true);
      await tiles.first().click();
      await sold.click();
      const waiting = page.locator('.MuiAlert-root [aria-expanded]');
      await waiting.click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await isFine(page, `${code}-waiting`);
      await setOffline(page.context(), false);
      await expect(waiting).toHaveCount(0);
      await page.locator('nav').getByRole('link').nth(2).click();
      await expect(tiles).toHaveCount(2);
      await isFine(page, `${code}-make`);
      await tiles.first().click();
      await expect(page.getByRole('dialog').locator('input[inputmode="decimal"]').first()).toBeVisible();
      await page.getByRole('dialog').locator('input[inputmode="decimal"]').first().fill('500');
      await isFine(page, `${code}-batch`);
    });
  }
}
