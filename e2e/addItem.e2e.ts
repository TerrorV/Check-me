/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, goTo, openPage, person, signIn } from './accountPages.ts';
import { openCounter, isFine } from './portalPages.ts';
import { textProblems } from './textProblems.ts';

// CM-146: how something gets into the inventory, through the gateway and the real InventoryService, at 360 px: a new household
// adds an item by hand, connects a list from "Put away", ticks something off and puts it away; the same at the portal for
// businesses, with somebody of the staff. A list that is made in the app feeds the inventory from the start, and says once where
// what was ticked off is (CM-149). CHECKME_E2E_SHOTS=<folder> keeps pictures, also in the other languages.

const { business, features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory, 'this brand has the inventory section switched off');
test.skip(!process.env.CHECKME_E2E_INVENTORY, 'InventoryService is not checked out');

const inOtherLanguages = {
  bg: { add: 'Добави продукт', connect: 'Свържи „Groceries“' },
  es: { add: 'Añadir producto', connect: 'Conectar «Groceries»' },
} as const;

/** That something ticked off waits in the inventory; the last one is what the page ends in. */
const arrived = { bg: '1 продукт чака в наличностите', es: '1 producto espera en el inventario', en: '1 item is waiting in the inventory' } as const;

async function fits(page: Page, name: string): Promise<void> {
  if (process.env.CHECKME_E2E_SHOTS !== undefined) {
    await page.waitForTimeout(400); // animations
    await page.screenshot({ path: `${process.env.CHECKME_E2E_SHOTS}/real-${name}.png`, fullPage: true });
  }
  await expect(async () => expect(await textProblems(page)).toEqual([])).toPass({ timeout: 3_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
}

interface Item {
  readonly id: number;
  readonly name: string;
  readonly amount: number;
  readonly baseUnit: string;
  readonly locations: readonly { readonly name: string }[];
}
const itemsOf = async (page: Page, party: string): Promise<readonly Item[]> => (await call(page.context(), 'GET', `/parties/${party}/inventory/api/Items`)) as Item[];
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Add item' });
const rows = (page: Page) => page.getByRole('list', { name: 'Items' }).getByRole('button');

/** Reads again until what was ticked off has arrived: the gateway asks for it every second. */
async function arrives(page: Page, name: string): Promise<void> {
  await expect(async () => {
    await button(page, 'Refresh').click();
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
}

test('a new household adds an item by hand, connects a list from "Put away", ticks an item and puts it away', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openPage(browser);
  await page.setViewportSize({ width: 360, height: 800 });
  const ana = person('Ana');
  await signIn(page, ana);
  const home = await createHousehold(page, 'Our home');

  await goTo(page, 'Inventory');
  await page.getByRole('tab', { name: 'Stock' }).click();
  await expect(page.getByText('Nothing is in stock yet. Tap “Add item” and enter what you have.')).toBeVisible();
  await fits(page, 'en-empty');
  await button(page, 'Add item').click();
  const dialog = dialogOf(page);
  await dialog.getByLabel('Name').fill('Rice');
  await dialog.getByLabel('Quantity').fill('1,5');
  await dialog.getByRole('button', { name: 'kg', exact: true }).click();
  await dialog.getByRole('button', { name: 'A month', exact: true }).click();
  await dialog.getByLabel('Place (optional)').fill('Pantry');
  await fits(page, 'en-add');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/^In stock now: Rice, 1\.5\skg\.$/)).toBeVisible();
  await expect(rows(page)).toHaveText([/^RicePantry1\.5\skg$/]);
  await page.getByRole('searchbox', { name: 'Search items' }).fill('ric');
  await expect(rows(page)).toHaveCount(1);
  await fits(page, 'en-added');
  await rows(page).first().click();
  await expect(page.getByRole('list', { name: 'History' }).getByRole('listitem')).toHaveText([new RegExp(`^Added \\+1\\.5\\skg.*by ${ana} \\(you\\)$`)]);
  await button(page, 'All items').click();

  // The same name once more goes to the same item.
  await button(page, 'Add item').click();
  await dialog.getByLabel('Name').fill('rice');
  await dialog.getByLabel('Quantity').fill('500');
  await dialog.getByRole('button', { name: 'g', exact: true }).click();
  await expect(dialog.getByText(/^Rice is in stock already/)).toBeVisible();
  await fits(page, 'en-same-name');
  await dialog.getByRole('button', { name: 'Add to this item' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rows(page)).toHaveText([/^RicePantry2\skg$/]);

  // No list yet: one is made and connected with one button. Then there is one that is not connected, as from before CM-149.
  await page.getByRole('tab', { name: 'Put away' }).click();
  await expect(button(page, 'Make the list “Shopping”')).toBeVisible();
  await fits(page, 'en-no-list');
  const id = crypto.randomUUID();
  await call(page.context(), 'PUT', `/accounts/v1/parties/${home}/documents/${id}`, { kind: 'list', name: 'Groceries', access: 'members', feedsInventory: false });
  await call(page.context(), 'POST', '/api/v2/lists', { id });
  const list = `/#/l/${id}`;
  for (const [language, words] of Object.entries(inOtherLanguages)) {
    await page.evaluate((to) => localStorage.setItem('checkme.language', to), language);
    await page.goto('/#/inventory');
    await page.reload();
    await expect(button(page, words.connect)).toBeVisible();
    await fits(page, `${language}-connect`);
    await page.goto('/#/inventory/stock');
    await button(page, words.add).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await fits(page, `${language}-add`);
  }
  await page.evaluate(() => localStorage.setItem('checkme.language', 'en'));
  await page.goto('/#/inventory');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Connect a list' })).toBeVisible();
  await fits(page, 'en-connect');
  await button(page, 'Connect “Groceries”').click();
  await expect(page.getByText(/^“Groceries” is connected\./)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Connect a list' })).toHaveCount(0);
  await fits(page, 'en-connected');

  await page.goto(list);
  const field = page.getByLabel('Add or search');
  await field.fill('milk');
  await field.press('Enter');
  await page.getByRole('checkbox', { name: 'milk', exact: true }).click();
  await expect(button(page, 'Done (1)')).toBeVisible();
  await goTo(page, 'Inventory');
  await arrives(page, 'milk');
  const milk = page.getByRole('region', { name: 'milk', exact: true });
  await milk.getByLabel('Quantity').fill('2');
  await milk.getByRole('button', { name: 'Put away' }).click();
  await expect(page.getByText(/^Put away milk/)).toBeVisible();
  await page.getByRole('tab', { name: 'Stock' }).click();
  await expect(rows(page)).toHaveText([/^milkNo location2\spcs$/, /^RicePantry2\skg$/]);
  expect(await itemsOf(page, home)).toHaveLength(2);
});

test('a new household makes a list, ticks an item and finds it in "Put away" without touching a setting', async ({ browser }) => {
  const page = await openPage(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, person('Ana'));
  await createHousehold(page, 'Our home');
  await button(page, 'New list').click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Groceries');
  await button(page, 'Create').click();
  await expect(page.getByRole('heading', { name: 'Groceries' })).toBeVisible();
  const field = page.getByLabel('Add or search');
  for (const name of ['milk', 'bread']) {
    await field.fill(name);
    await field.press('Enter');
  }
  await page.getByRole('checkbox', { name: 'milk', exact: true }).click();
  const line = page.getByRole('status').filter({ hasText: '1 item is waiting in the inventory' });
  await expect(line).toBeVisible({ timeout: 30_000 });
  await fits(page, 'en-arrived');
  for (const [language, words] of Object.entries(arrived)) {
    await page.evaluate((to) => {
      localStorage.setItem('checkme.language', to);
      // As on a device that has not said it yet.
      Object.keys(localStorage).filter((key) => key.startsWith('checkme.arrivalsTold')).forEach((key) => localStorage.removeItem(key));
    }, language);
    await page.reload();
    await expect(page.getByText(words)).toBeVisible({ timeout: 30_000 });
    await fits(page, `${language}-arrived`);
  }
  await page.getByRole('status').getByRole('link').click();
  await expect(page).toHaveURL(/#\/inventory$/);
  await expect(page.getByRole('region', { name: 'milk', exact: true })).toBeVisible();
  await expect(page.getByRole('region')).toHaveCount(1);

  // Said once: not with the next one.
  await page.goBack();
  await page.getByRole('checkbox', { name: 'bread', exact: true }).click();
  await page.waitForTimeout(6_000);
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('a list is made and connected from "Put away" where there is none', async ({ browser }) => {
  const page = await openPage(browser);
  await signIn(page, person('Ana'));
  const home = await createHousehold(page, 'Our home');
  await goTo(page, 'Inventory');
  await button(page, 'Make the list “Shopping”').click();
  await expect(page.getByText(/^“Shopping” is connected\./)).toBeVisible();
  const answer = JSON.stringify(await call(page.context(), 'GET', `/accounts/v1/parties/${home}/documents`));
  expect(answer).toContain('"name":"Shopping"');
  expect(answer).toContain('"feedsInventory":true');
  await goTo(page, 'Lists');
  await expect(page.getByLabel('Add or search').or(page.getByRole('link', { name: /^Shopping/ })).first()).toBeVisible();
});

test('a business adds an item and connects a list at the portal, and staff put away what was ticked off', async ({ browser }) => {
  test.skip(business === undefined, 'this brand has no portal for businesses');
  test.setTimeout(120_000);
  const page = await openCounter(browser, person('Ana'));
  const context = page.context();
  const { id: bakery } = (await call(context, 'POST', '/accounts/v1/parties', { name: 'Rye and Co', kind: 'business' })) as { id: string };
  const list = crypto.randomUUID();
  await call(context, 'PUT', `/accounts/v1/parties/${bakery}/documents/${list}`, { kind: 'list', name: 'Supplies', access: 'members', feedsInventory: false });
  await call(context, 'POST', '/api/v2/lists', { id: list });
  await page.reload();
  await goTo(page, 'Stock');
  await button(page, 'Add item').click();
  const dialog = dialogOf(page);
  await dialog.getByLabel('Name').fill('Flour');
  await dialog.getByLabel('Quantity').fill('5');
  await dialog.getByRole('button', { name: 'kg', exact: true }).click();
  await dialog.getByLabel('Place (optional)').fill('Cellar');
  await isFine(page, 'addItem-dialog');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog', { name: 'Flour' })).toBeVisible();
  expect(await itemsOf(page, bakery)).toEqual([expect.objectContaining({ name: 'Flour', amount: 5, baseUnit: 'kg', locations: [expect.objectContaining({ name: 'Cellar' })] })]);
  await page.goto('/business/#/stock');
  await isFine(page, 'addItem-stock');

  await page.getByRole('link', { name: 'Put away' }).click();
  await isFine(page, 'addItem-connect');
  await button(page, 'Connect “Supplies”').click();
  await expect(page.getByText(/^“Supplies” is connected\./)).toBeVisible();
  await isFine(page, 'addItem-connected');

  const { token } = (await call(context, 'POST', `/accounts/v1/parties/${bakery}/invitations`, { role: 'staff' })) as { token: string };
  const vera = await openCounter(browser, person('Vera'));
  await call(vera.context(), 'POST', '/accounts/v1/invitations/accept', { token });
  await vera.goto('/business/#/stock/putaway');
  await vera.reload();
  await expect(vera.getByText('ask an owner or a member to connect a list', { exact: false })).toBeVisible();
  await isFine(vera, 'addItem-staff-empty');
  const itemId = crypto.randomUUID();
  const ops = [
    { opId: crypto.randomUUID(), type: 'add', itemId, name: 'flour' },
    { opId: crypto.randomUUID(), type: 'setState', itemId, state: 'done' },
  ];
  await call(context, 'POST', `/api/v2/lists/${list}/ops`, { ops });
  await arrives(vera, 'flour');
  const card = vera.getByRole('region', { name: 'flour', exact: true });
  await card.getByLabel('Quantity').fill('2');
  await isFine(vera, 'addItem-staff');
  await card.getByRole('button', { name: 'Put away' }).click();
  await expect(vera.getByText(/^Put away flour/i)).toBeVisible();
  expect(await itemsOf(page, bakery)).toEqual([expect.objectContaining({ name: 'Flour', amount: 7 })]);
});
