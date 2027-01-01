/// <reference lib="dom" />
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, choose, createHousehold, goTo, openHousehold, openLine, openLists, openPage, origin, person, signIn, storage } from './accountPages.ts';
import { textProblems } from './textProblems.ts';

// CM-100: the inventory of a household, against the real gateway and the real InventoryService (scripts/e2e.sh).

test.use({ baseURL: origin });

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory, 'this brand has the inventory section switched off');
test.skip((process.env.CHECKME_E2E_INVENTORY ?? '') === '', 'InventoryService is not checked out beside this repository');

const shots = process.env.CHECKME_E2E_SHOTS;
const feeds = 'Ticked items go to the inventory';
const settingsKey = 'checkme.inventory.settings';
const rows = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });
const stock = (page: Page) => page.getByRole('list', { name: 'Items' }).getByRole('button');

const createItem = (context: BrowserContext, household: string, name: string, amount: number) =>
  call(context, 'POST', `/parties/${household}/inventory/api/Items`, { name, amount });

async function add(page: Page, name: string): Promise<void> {
  const field = page.getByLabel('Add or search');
  await field.fill(name);
  await field.press('Enter');
  await expect(rows(page, name)).toHaveCount(1);
}

async function tick(page: Page, name: string, done: number): Promise<void> {
  await rows(page, name).click();
  await expect(button(page, `Done (${done})`)).toBeVisible();
}

/** A list of the household that feeds its inventory. */
async function feedingList(context: BrowserContext, household: string, name: string): Promise<string> {
  const id = crypto.randomUUID();
  await call(context, 'PUT', `/accounts/v1/parties/${household}/documents/${id}`, { kind: 'list', name, access: 'members', feedsInventory: true });
  await call(context, 'POST', '/api/v2/lists', { id });
  return id;
}

async function switchTo(page: Page, household: string): Promise<void> {
  await choose(page, household);
  await expect(page.getByRole('heading', { name: household })).toBeVisible();
}

async function openStock(page: Page): Promise<void> {
  await goTo(page, 'Inventory');
  await page.getByRole('tab', { name: 'Stock' }).click();
}

test('switching households switches the stock, with nothing left over from the other', async ({ browser }) => {
  const page = await openPage(browser);
  // Entered on this device before there were accounts.
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ baseUrl: 'http://127.0.0.1:9', apiKey: 'old-household-key' })), settingsKey);
  const asked: { readonly path: string; readonly key: boolean }[] = [];
  page.context().on('request', (request) => asked.push({ path: new URL(request.url()).pathname, key: 'x-api-key' in request.headers() }));
  await signIn(page, person('Ana'));
  const home = await createHousehold(page, 'Our home');
  await createItem(page.context(), home, 'Homemade jam', 3);
  const cabin = await createHousehold(page, 'Cabin');
  await createItem(page.context(), cabin, 'Firewood', 40);

  await switchTo(page, 'Our home');
  await openStock(page);
  await expect(stock(page)).toHaveText(['Homemade jamNo location3 pcs']);
  await stock(page).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText('by Ana');

  await goTo(page, 'Lists');
  await switchTo(page, 'Cabin');
  asked.length = 0;
  await openStock(page);
  await expect(stock(page)).toHaveText(['FirewoodNo location40 pcs']);
  const left = async (): Promise<string[]> => {
    const all = `${(await page.locator('body').textContent()) ?? ''} ${await storage(page)}`;
    return ['Homemade jam', 'old-household-key', settingsKey].filter((x) => all.includes(x));
  };
  expect(await left()).toEqual([]);
  await expect(page.getByText('Our home')).toHaveCount(0);
  // Also after a reload, and at the address the settings had.
  await page.reload();
  await expect(stock(page)).toHaveText(['FirewoodNo location40 pcs']);
  await page.goto('/#/inventory/settings');
  await expect(page.getByText('Nothing to put away.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(button(page, 'Inventory settings')).toHaveCount(0);
  expect(await left()).toEqual([]);
  expect(asked.filter(({ path }) => path.includes('/inventory')).length).toBeGreaterThan(0);
  expect(asked.filter(({ path, key }) => key || (path.includes('/inventory') && !path.startsWith(`/parties/${cabin}/inventory/`)))).toEqual([]);

  await goTo(page, 'Lists');
  await switchTo(page, 'Our home');
  await openStock(page);
  await expect(stock(page)).toHaveText(['Homemade jamNo location3 pcs']);
});

test('what is ticked on a list goes to the inventory of its household once that is switched on; movements say who', async ({ browser }) => {
  const page = await openPage(browser);
  const ana = person('Ana');
  await signIn(page, ana);
  const cabin = await createHousehold(page, 'Cabin');
  const home = await createHousehold(page, 'Our home');
  await button(page, 'New list').click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Groceries');
  await button(page, 'Create').click();
  await expect(page.getByRole('heading', { name: 'Groceries' })).toBeVisible();
  for (const name of ['milk', 'bread', 'salt']) {
    await add(page, name);
  }
  // A new list has it on (addItem.e2e.ts); here it starts without.
  await openLists(page);
  await button(page, 'Options for Groceries').click();
  await page.getByRole('menuitem', { name: 'Inventory' }).click();
  await page.getByRole('switch', { name: feeds }).uncheck();
  await button(page, 'Save').click();
  await expect(page.getByRole('link', { name: /^Groceries/ })).not.toContainText(feeds);
  await page.getByRole('link', { name: /^Groceries/ }).click();
  await tick(page, 'milk', 1);

  await goTo(page, 'Inventory');
  await expect(button(page, 'Connect “Groceries”')).toBeVisible();
  await openLists(page); // where it is switched off again below; the button: addItem.e2e.ts
  await button(page, 'Options for Groceries').click();
  await page.getByRole('menuitem', { name: 'Inventory' }).click();
  await page.getByRole('switch', { name: feeds }).check();
  await button(page, 'Save').click();
  await expect(page.getByRole('link', { name: /^Groceries/ })).toContainText(feeds);
  await page.getByRole('link', { name: /^Groceries/ }).click();
  await tick(page, 'bread', 2);

  // As the dialog says, also what was ticked before.
  const pending = async (household: string): Promise<string[]> =>
    ((await call(page.context(), 'GET', `/parties/${household}/inventory/api/intake?status=pending`)) as { name: string }[]).map((x) => x.name).sort();
  await expect.poll(() => pending(home), { timeout: 30_000 }).toEqual(['bread', 'milk']);
  expect(await pending(cabin)).toEqual([]);
  await goTo(page, 'Inventory');
  await expect(page.getByRole('alert')).toHaveCount(0);
  const bread = page.getByRole('region', { name: 'bread' });
  await bread.getByLabel('Quantity').fill('2');
  await bread.getByRole('button', { name: 'Put away' }).click();
  await expect(page.getByText(/^Put away bread/)).toBeVisible();

  // Another member uses some of it, and sees who put it there.
  const { token } = (await call(page.context(), 'POST', `/accounts/v1/parties/${home}/invitations`)) as { token: string };
  const other = await openPage(browser);
  const boris = person('Boris');
  await signIn(other, boris);
  await call(other.context(), 'POST', '/accounts/v1/invitations/accept', { token });
  await other.reload();
  await openStock(other);
  await stock(other).filter({ hasText: 'bread' }).click();
  const history = other.getByRole('list', { name: 'History' }).getByRole('listitem');
  await expect(history).toHaveText([new RegExp(`by ${ana}$`)]);
  await other.getByLabel('Quantity').fill('1');
  await button(other, 'Record').click();
  await expect(history).toHaveText([new RegExp(`by ${boris} \\(you\\)$`), new RegExp(`by ${ana}$`)]);

  // Switched off again, nothing more arrives.
  await goTo(page, 'Lists');
  await page.getByRole('link', { name: 'All lists' }).click();
  await button(page, 'Options for Groceries').click();
  await page.getByRole('menuitem', { name: 'Inventory' }).click();
  await page.getByRole('switch', { name: feeds }).uncheck();
  await button(page, 'Save').click();
  await expect(page.getByRole('link', { name: /^Groceries/ })).not.toContainText(feeds);
  await page.waitForTimeout(1_500); // the gateway has told InventoryService
  await page.getByRole('link', { name: /^Groceries/ }).click();
  await tick(page, 'salt', 3);
  await page.waitForTimeout(3_000); // it asks for changes every second
  expect(await pending(home)).toEqual(['milk']);

  // Someone who is no longer in the household is not named any more.
  await call(page.context(), 'DELETE', `/accounts/v1/parties/${home}/members/${((await call(other.context(), 'GET', '/accounts/v1/me')) as { id: string }).id}`);
  await openStock(page);
  await stock(page).filter({ hasText: 'bread' }).click();
  await expect(page.getByRole('list', { name: 'History' }).getByRole('listitem')).toHaveText([/by a former member$/, /\(you\)$/]);
  await other.reload();
  await expect(other.getByText(/^You are not in a household\./)).toBeVisible();
  await expect(other.getByText('bread')).toHaveCount(0);
});

// CM-124: a bakery with a mouse, a workshop with the keyboard alone.
test('what something is made of: a muffin from flour and eggs, and a printed part of filament and a magnet', async ({ browser }) => {
  const page = await openPage(browser);
  await signIn(page, person('Ana'));
  const home = await createHousehold(page, 'Our workshop');
  await call(page.context(), 'POST', `/parties/${home}/inventory/api/Items`, { name: 'Flour', amount: 5, baseUnit: 'kg', defaultConsumptionUnit: 'g' });
  await createItem(page.context(), home, 'Eggs', 30);
  await createItem(page.context(), home, 'Muffin', 0);
  type Saved = { name: string; servings: number; lines: { quantity: number; unit: string }[]; product: { quantity: number; unit: string; mode: string } | null };
  const recipes = async (): Promise<unknown[]> =>
    ((await call(page.context(), 'GET', `/parties/${home}/inventory/api/recipes`)) as Saved[]).map(({ name, lines, product }) => [
      name,
      lines.map(({ quantity, unit }) => `${quantity} ${unit}`),
      product === null ? null : `${product.quantity} ${product.unit} ${product.mode}`,
    ]);
  const dialog = page.getByRole('dialog');
  const pick = async (group: string, name: string, option = name): Promise<void> => {
    await dialog.getByRole('group', { name: group, exact: true }).getByRole('combobox').fill(name);
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const amount = async (group: string, quantity: string): Promise<void> =>
    dialog.getByRole('group', { name: group, exact: true }).getByLabel('Quantity').fill(quantity);

  // From the item itself.
  await openStock(page);
  await stock(page).filter({ hasText: 'Muffin' }).click();
  await button(page, 'Note what goes into it').click();
  await expect(dialog.getByLabel('Name')).toHaveValue('Muffin');
  await pick('Line 1', 'Flour');
  await amount('Flour', '500');
  await button(page, 'Add another item').click();
  await pick('Line 2', 'Eggs');
  await amount('Eggs', '2');
  await dialog.getByLabel('How many').fill('12');
  await dialog.getByRole('radio', { name: 'I make it ahead, for stock' }).check();
  await button(page, 'Save').click();
  await expect(dialog).toHaveCount(0);
  const madeOf = page.getByRole('region', { name: 'What it is made of' });
  await expect(madeOf).toContainText('Flour 500 g, Eggs 2 pcs');
  await expect(madeOf).toContainText('Makes Muffin: 12 pcs · made ahead, for stock');
  expect(await recipes()).toEqual([['Muffin', ['500 g', '2 pcs'], '12 pcs forStock']]);

  // From the recipes, with items that are not there yet.
  await page.getByRole('tab', { name: 'Deductions' }).click();
  await page.getByRole('link', { name: 'Add or change recipes' }).click();
  await expect(page.getByRole('list', { name: 'Recipes' })).toContainText('Muffin');
  await button(page, 'New recipe').focus();
  const press = async (...keys: string[]): Promise<void> => {
    for (const key of keys) {
      await page.keyboard.press(key);
    }
  };
  await press('Enter');
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await page.keyboard.type('Phone stand');
  await press('Tab');
  await page.keyboard.type('Filament');
  await expect(page.getByRole('option', { name: 'Add “Filament” as a new item' })).toBeVisible();
  await press('Enter');
  const filament = dialog.getByRole('group', { name: 'Filament', exact: true });
  const tabTo = async (what: ReturnType<Page['getByLabel']>): Promise<void> => {
    for (let i = 0; i < 12 && !(await what.evaluate((x) => x === document.activeElement)); i++) {
      await press('Tab');
    }
    await expect(what).toBeFocused();
  };
  await tabTo(filament.getByLabel('Quantity'));
  await page.keyboard.type('45');
  await tabTo(filament.getByRole('button', { name: 'pcs', exact: true }));
  await press('ArrowRight', 'Space');
  await expect(filament.getByRole('button', { name: 'g', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await tabTo(button(page, 'Add another item'));
  await press('Enter');
  await page.keyboard.type('Magnet');
  await expect(page.getByRole('option', { name: 'Add “Magnet” as a new item' })).toBeVisible();
  await press('Enter');
  const magnet = dialog.getByRole('group', { name: 'Magnet', exact: true });
  await tabTo(magnet.getByLabel('Quantity'));
  await page.keyboard.type('1');
  await tabTo(magnet.getByRole('button', { name: 'pcs', exact: true }));
  await press('Space');
  const product = dialog.getByRole('region', { name: 'What it makes (optional)' });
  await tabTo(product.getByRole('combobox'));
  await press('ArrowDown');
  await expect(page.getByRole('option', { name: 'Add “Phone stand” as a new item' })).toBeVisible();
  await page.keyboard.type('Phone');
  await page.keyboard.type(' stand');
  await press('Enter');
  await tabTo(product.getByLabel('How many'));
  await page.keyboard.type('1');
  await tabTo(dialog.getByRole('radio').first());
  await press('Space');
  await press('Enter');
  await expect(page.getByRole('status')).toHaveText('Saved the recipe “Phone stand”.');
  await expect(page.getByRole('list', { name: 'Recipes' })).toContainText('Filament 45 g, Magnet 1 pcsMakes Phone stand: 1 pcs · made when it is ordered');
  expect(await recipes()).toEqual([
    ['Muffin', ['500 g', '2 pcs'], '12 pcs forStock'],
    ['Phone stand', ['45 g', '1 pcs'], '1 pcs toOrder'],
  ]);

  // The service itself refuses a second recipe for the muffin, and a name that is taken.
  await button(page, 'New recipe').click();
  await dialog.getByLabel('Name').fill('muffin');
  await pick('Line 1', 'Flour');
  await amount('Flour', '1');
  await button(page, 'Save').click();
  await expect(dialog.getByText('There is already a recipe called “muffin”.')).toBeVisible();
  await dialog.getByLabel('Name').fill('Big muffin');
  await product.getByRole('combobox').fill('Muffin');
  await page.getByRole('option', { name: 'Muffin', exact: true }).click();
  await dialog.getByLabel('How many').fill('6');
  await dialog.getByRole('radio').first().check();
  await button(page, 'Save').click();
  await expect(dialog.getByText('The recipe “Muffin” already makes Muffin. Change that one, or pick another item here.')).toBeVisible();
  await page.goBack();
  await button(page, 'Do not save').click();
  await expect(dialog).toHaveCount(0);

  // A name that is typed and not picked is not dropped: the first tap on a button counts, though more fields appear.
  await page.getByRole('button', { name: /^Muffin/ }).click();
  await button(page, 'Add another item').click();
  await dialog.getByRole('group', { name: 'Line 3', exact: true }).getByRole('combobox').fill('Yeast');
  await button(page, 'Cancel').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Keep editing' }).click();
  const yeast = dialog.getByRole('group', { name: 'Yeast', exact: true });
  await expect(yeast.getByText('New item.')).toBeVisible();
  await button(page, 'Add another item').click();
  await dialog.getByRole('group', { name: 'Line 4', exact: true }).getByRole('combobox').fill('Sugar');
  await button(page, 'Save').click();
  await expect(yeast.getByText('Choose a unit.')).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Sugar', exact: true }).getByText('Choose a unit.')).toBeVisible();
  await dialog.getByRole('group', { name: 'Flour', exact: true }).getByRole('combobox').fill('Spelt flour');
  await button(page, 'Add another item').click();
  await expect(dialog.getByRole('group', { name: 'Line 5', exact: true })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Spelt flour', exact: true }).getByText('New item.')).toBeVisible();
  await button(page, 'Cancel').click();
  await button(page, 'Do not save').click();
  await expect(dialog).toHaveCount(0);
  expect((await recipes())[0]).toEqual(['Muffin', ['500 g', '2 pcs'], '12 pcs forStock']);
  await button(page, 'New recipe').click();
  await dialog.getByRole('group', { name: 'Line 1', exact: true }).getByRole('combobox').fill('Yeast');
  await page.keyboard.press('Escape'); // the options lie over the button
  await button(page, 'Add another item').click();
  await expect(dialog.getByRole('group', { name: 'Line 2', exact: true }).getByRole('combobox')).toBeFocused();
  await expect(yeast.getByLabel('Quantity')).toBeVisible();
  await button(page, 'Cancel').click();
  await button(page, 'Do not save').click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: /^Muffin/ }).click();
  await button(page, 'Delete').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('status')).toHaveText('Deleted the recipe “Muffin”.');
  await openStock(page);
  await expect(stock(page)).toHaveText(['EggsNo location30 pcs', 'FilamentNo location0 g', 'FlourNo location5 kg', 'MagnetNo location0 pcs', 'MuffinNo location0 pcs', 'Phone standNo location0 pcs']);
  await stock(page).filter({ hasText: 'Muffin' }).click();
  await expect(button(page, 'Note what goes into it')).toBeVisible();
});

// CM-125: a bakery that makes muffins ahead and lattes when they are ordered.
test('a batch of 20, 3 sold from stock, 2 made to order, a sale short of stock, a lost answer and undoing', async ({ browser }) => {
  const page = await openPage(browser);
  const ana = person('Ana');
  await signIn(page, ana);
  const home = await createHousehold(page, 'Our bakery');
  const inventory = `/parties/${home}/inventory/api`;
  const add = async (item: object): Promise<number> => ((await call(page.context(), 'POST', `${inventory}/Items`, item)) as { id: number }).id;
  const flour = await add({ name: 'Flour', amount: 1, baseUnit: 'kg', defaultConsumptionUnit: 'g' });
  const eggs = await add({ name: 'Eggs', amount: 30 });
  const milk = await add({ name: 'Milk', amount: 1, baseUnit: 'l', defaultConsumptionUnit: 'ml' });
  const muffin = await add({ name: 'Muffin', amount: 0 });
  const latte = await add({ name: 'Latte', amount: 0 });
  await call(page.context(), 'POST', `${inventory}/recipes`, {
    ...{ name: 'Muffins', servings: 1, product: { itemId: muffin, quantity: 12, unit: 'pcs', mode: 'forStock' } },
    lines: [
      { itemId: flour, quantity: 500, unit: 'g' },
      { itemId: eggs, quantity: 2, unit: 'pcs' },
    ],
  });
  await call(page.context(), 'POST', `${inventory}/recipes`, {
    ...{ name: 'Latte', servings: 1, product: { itemId: latte, quantity: 1, unit: 'pcs', mode: 'toOrder' } },
    lines: [{ itemId: milk, quantity: 250, unit: 'ml' }],
  });
  const amounts = async (): Promise<unknown> =>
    Object.fromEntries(((await call(page.context(), 'GET', `${inventory}/Items`)) as { name: string; amount: number }[]).map((x) => [x.name, x.amount]));
  const count = async (what: string): Promise<number> => ((await call(page.context(), 'GET', `${inventory}/${what}`)) as unknown[]).length;
  const dialog = page.getByRole('dialog');
  const status = page.getByRole('status');

  // A batch of 20, two more failed; there is more flour than was thought.
  await openStock(page);
  await button(page, 'Made a batch').click();
  await dialog.getByLabel('How many good ones (pcs)').fill('20');
  await expect(dialog.getByLabel('Flour (g)')).toHaveValue('833.333');
  await button(page, 'Some failed').click();
  await expect(dialog.getByLabel('How many failed (pcs)')).toBeFocused();
  await page.keyboard.type('10');
  await button(page, 'Record the batch').click();
  await expect(dialog.getByRole('alert')).toContainText('Flour: 0.25 kg missing, 1 kg in stock.');
  await expect(button(page, 'Record it anyway')).toHaveCount(0);
  await button(page, 'Correct the stock of Flour').click();
  // The correction is written, its answer is lost, and the stock cannot be read either: entered again it counts once.
  const flourThere = page.getByLabel('How much is really there (kg)');
  await flourThere.fill('5');
  await page.route('**/movements', async (route) => {
    await route.fetch();
    await route.abort();
    await page.context().setOffline(true);
  });
  await button(page, 'Save').click();
  const correction = page.getByRole('dialog', { name: 'Correct the stock of Flour' });
  await expect(correction).toContainText('It is not certain what the inventory says now.');
  await page.unroute('**/movements');
  await correction.getByRole('button', { name: 'Cancel' }).click();
  await expect(correction).toHaveCount(0);
  await page.context().setOffline(false);
  await button(page, 'Correct the stock of Flour').click();
  await flourThere.fill('5');
  await button(page, 'Save').click();
  await expect(correction).toHaveCount(0);
  expect(await amounts()).toMatchObject({ Flour: 5 });
  await expect(page.getByRole('dialog', { name: 'Made a batch' })).toBeVisible();
  await dialog.getByLabel('How many failed (pcs)').fill('0');
  await dialog.getByRole('group', { name: 'Best before (optional)' }).getByRole('button', { name: 'A date' }).click();
  await dialog.getByLabel('Best before', { exact: true }).fill('2099-01-31');
  await button(page, 'Record the batch').click();
  await expect(status).toContainText('Made: Muffin 20 pcs. Used: Flour 833.333 g, Eggs 3.333 pcs.');
  await expect(dialog).toHaveCount(0);
  await expect(stock(page).filter({ hasText: 'Muffin' })).toContainText('20 pcs');
  expect(await amounts()).toEqual({ Flour: 4.167, Eggs: 26.667, Milk: 1, Muffin: 20, Latte: 0 });

  // 3 from stock and 2 made to order. The answer is lost on the way back: it counts once all the same.
  await button(page, 'Sold').click();
  for (const name of ['Muffin', 'Muffin', 'Muffin', 'Latte', 'Latte']) {
    await button(page, `${name}: more`).click();
  }
  await page.route('**/api/sales', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fetch();
    await route.abort();
  });
  await button(page, 'Record the sale').click();
  await expect(dialog.getByRole('alert')).toContainText('It is not known whether this was recorded.');
  await expect(button(page, 'Muffin: more')).toBeDisabled();
  await page.unroute('**/api/sales');
  // The session is over before the second try, which says nothing about the first.
  const cookies = await page.context().cookies();
  await page.context().clearCookies();
  await button(page, 'Try again').click();
  await expect(dialog.getByRole('alert')).toContainText('You are no longer signed in.');
  await expect(dialog.getByRole('alert')).toContainText('It is not known whether this was recorded.');
  await expect(button(page, 'Record the sale')).toHaveCount(0);
  await page.context().addCookies(cookies);
  await button(page, 'Try again').click();
  await expect(status).toContainText('Sold: Muffin 3 pcs, Latte 2 pcs. Used: Milk 500 ml.');
  expect(await amounts()).toEqual({ Flour: 4.167, Eggs: 26.667, Milk: 0.5, Muffin: 17, Latte: 0 });
  expect(await count('sales')).toBe(1);

  // Three more need 750 ml, and there are 500.
  await stock(page).filter({ hasText: 'Latte' }).click();
  await button(page, 'Sold').click();
  await button(page, 'Latte: more').click();
  await button(page, 'Latte: more').click();
  await button(page, 'Record the sale').click();
  await expect(dialog.getByRole('alert')).toContainText('Milk: 0.25 l missing, 0.5 l in stock.');
  expect(await count('sales')).toBe(1);
  await button(page, 'Record it anyway').dblclick();
  await expect(status).toContainText('Sold: Latte 3 pcs.');
  await expect(status).toContainText('Missing: Milk 0.25 l.');
  expect(await count('sales')).toBe(2);
  expect(await amounts()).toMatchObject({ Milk: 0 });
  await button(page, 'Undo').click();
  await expect(status).toContainText('The sale was undone: Latte 3 pcs.');
  expect(await amounts()).toMatchObject({ Milk: 0.5 });

  // Another member sees who did it, and cannot undo a batch of which some was sold.
  const { token } = (await call(page.context(), 'POST', `/accounts/v1/parties/${home}/invitations`)) as { token: string };
  const other = await openPage(browser);
  const boris = person('Boris');
  await signIn(other, boris);
  await call(other.context(), 'POST', '/accounts/v1/invitations/accept', { token });
  await other.reload();
  await openStock(other);
  await expect(button(other, 'Sold')).toBeVisible();
  await other.getByRole('link', { name: 'Last sales and batches' }).click();
  const log = other.getByRole('list', { name: 'Sales and batches' }).getByRole('listitem');
  await expect(log).toHaveCount(3);
  await expect(log.nth(0)).toContainText('Sold: Latte 3 pcs.');
  await expect(log.nth(0)).toContainText(new RegExp(`Undone .* by ${ana}$`));
  await expect(log.nth(1)).toContainText(`by ${ana}`);
  await expect(log.nth(2)).toContainText('best before Jan 31, 2099');
  await button(other, 'Undo – Made: Muffin 20 pcs.').click();
  const question = other.getByRole('alertdialog');
  await question.getByRole('button', { name: 'Undo' }).click();
  await expect(question).toContainText('of Muffin only 17 pcs are left, and 20 pcs would be taken back.');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await button(other, 'Undo – Sold: Muffin 3 pcs, Latte 2 pcs.').click();
  await question.getByRole('button', { name: 'Undo' }).click();
  await expect(log.nth(1)).toContainText(new RegExp(`Undone .* by ${boris} \\(you\\)$`));
  await button(other, 'Undo – Made: Muffin 20 pcs.').click();
  await question.getByRole('button', { name: 'Undo' }).click();
  await expect(log.nth(2)).toContainText('Undone');
  expect(await amounts()).toEqual({ Flour: 5, Eggs: 30, Milk: 1, Muffin: 0, Latte: 0 });
});

// CM-127: a bakery in its first week, and then as if that had been last week, because nothing can be recorded for earlier ones.
test('"Insights": when there will be a chart, then what was bought, sold and made, and the stock of an item', async ({ browser }) => {
  const page = await openPage(browser);
  await signIn(page, person('Ana'));
  const home = await createHousehold(page, 'Our bakery');
  const inventory = `/parties/${home}/inventory/api`;
  const send = (method: string, path: string, data: object) => call(page.context(), method, `${inventory}/${path}`, data);
  const list = await feedingList(page.context(), home, 'Groceries');
  await page.goto(`/#/l/${list}`);
  await page.reload();
  for (const [i, name] of ['Apples', 'Chocolate'].entries()) {
    await add(page, name);
    await tick(page, name, i + 1);
  }
  const intake = async (): Promise<number> => ((await call(page.context(), 'GET', `${inventory}/intake?status=pending`)) as unknown[]).length;
  await expect.poll(intake, { timeout: 30_000 }).toBe(2);
  await send('PUT', 'insights/groups', { groups: [{ name: 'Apples', group: 'fruit' }, { name: 'Chocolate', group: 'sweets' }] });
  await send('PUT', 'insights/settings', { enabled: true });
  const item = async (data: object): Promise<number> => ((await send('POST', 'Items', data)) as { id: number }).id;
  const milk = await item({ name: 'Milk', amount: 2, baseUnit: 'l', defaultConsumptionUnit: 'ml' });
  const muffin = await item({ name: 'Muffin', amount: 0 });
  const latte = await item({ name: 'Latte', amount: 0 });
  const product = { quantity: 1, unit: 'pcs' };
  await send('POST', 'recipes', { name: 'Muffins', servings: 1, product: { ...product, itemId: muffin, mode: 'forStock' }, lines: [{ itemId: milk, quantity: 10, unit: 'ml' }] });
  await send('POST', 'recipes', { name: 'Latte', servings: 1, product: { ...product, itemId: latte, mode: 'toOrder' }, lines: [{ itemId: milk, quantity: 250, unit: 'ml' }] });

  await openStock(page);
  const dialog = page.getByRole('dialog');
  await button(page, 'Made a batch').click();
  await dialog.getByLabel('How many good ones (pcs)').fill('20');
  await button(page, 'Some failed').click();
  await dialog.getByLabel('How many failed (pcs)').fill('5');
  await button(page, 'Record the batch').click();
  await expect(dialog).toHaveCount(0);
  await button(page, 'Sold').click();
  await button(page, 'Latte: more').click();
  await button(page, 'Latte: more').click();
  await button(page, 'Record the sale').click();
  await expect(dialog).toHaveCount(0);

  // 2 l, of which 250 ml went into muffins and 500 ml into lattes.
  await stock(page).filter({ hasText: 'Milk' }).click();
  await page.locator('main').getByRole('link', { name: 'Insights' }).click();
  await expect(page.getByText(/^The first chart comes on .*\. Then there are three weeks to compare\.$/)).toHaveCount(2);
  await expect(page.getByRole('combobox', { name: 'Item' })).toHaveValue('Milk');
  await expect(page.getByRole('slider')).toHaveCount(0);

  type Week = { start: string; groups: unknown[]; unsorted: string[] };
  const weekLater = (start: string, weeks: number): string => new Date(Date.parse(start) + weeks * 7 * 86_400_000).toISOString().slice(0, 10);
  const lastWeek = <T extends object>(line: T): T => Object.fromEntries(Object.entries(line).map(([key, x]) => [key, Array.isArray(x) ? [0, x.at(-1), 0] : x])) as T;
  await page.route('**/insights/trends?*', async (route) => {
    const response = await route.fetch();
    const { periods, items, products, ...rest } = (await response.json()) as { periods: { start: string; purchases: number }[]; items: object[]; products: object[] };
    const { start, purchases } = periods.at(-1) as (typeof periods)[number];
    const three = [-2, -1, 0].map((x) => ({ start: weekLater(start, x), purchases: x === -1 ? purchases : 0 }));
    await route.fulfill({ response, json: { ...rest, periods: three, items: items.map(lastWeek), products: products.map(lastWeek) } });
  });
  await page.route('**/insights/basket?*', async (route) => {
    const response = await route.fetch();
    const basket = (await response.json()) as { weeks: Week[] };
    const weeks = basket.weeks.map(({ start }, i) => ({ ...(basket.weeks[i + 1] ?? { groups: [], unsorted: [] }), start }));
    await route.fulfill({ response, json: { ...basket, weeks } });
  });
  await page.route('**/history?*', async (route) => {
    const response = await route.fetch();
    const history = (await response.json()) as { periods: { start: string; stock: number }[] };
    const { start, stock: now } = history.periods.at(-1) as { start: string; stock: number };
    await route.fulfill({ response, json: { ...history, averageUsePerWeek: 0.75, periods: [3, 2, now].map((x, i) => ({ start: weekLater(start, i - 2), stock: x })) } });
  });
  await page.reload();
  const value = (name: string) => expect(page.getByRole('slider', { name }));
  await expect(page.getByText('More purchases last week than the week before: 2 instead of 0.')).toBeVisible();
  await value('Purchases per week').toHaveAttribute('aria-valuetext', /^Week from .*: 2 purchases$/);
  await value('Products of each food group per week').toHaveAttribute('aria-valuetext', /: Fruit 1; Sweets 1$/);
  await expect(page.getByRole('table', { name: 'Bought most often' }).getByRole('row')).toHaveCount(3);
  // The lattes themselves, not the milk that went into them.
  await expect(page.getByText('More “Latte” sold last week than the week before: 2 pcs instead of 0 pcs.')).toBeVisible();
  await value('Sold per week').toHaveAttribute('aria-valuetext', /: Latte 2 pcs$/);
  await value('Batches per week: good and failed').toHaveAttribute('aria-valuetext', /: Muffin 20 pcs, 5 pcs failed$/);
  await expect(page.getByText('Less in stock now than at the end of last week: 1.25 l instead of 2 l.')).toBeVisible();
  await expect(page.getByText('Used or sold: about 750 ml a week.')).toBeVisible();

  // The tap on a bar, and the arrow keys.
  const chart = page.getByRole('slider', { name: 'Purchases per week' });
  await chart.locator('svg').click({ position: { x: 5, y: 40 } });
  await expect(chart.getByText('0 purchases')).toBeVisible();
  await chart.press('End');
  await expect(chart.getByText('This week so far')).toBeVisible();
});

// CM-126: names are sorted by RecognitionService with its fake engine, which knows a few that start with "Sample".
test('"Our basket": switched on, sorted, corrected, an idea on the list, and a card once a week', async ({ browser }) => {
  test.skip((process.env.CHECKME_E2E_RECOGNITION ?? '') === '', 'RecognitionService is not checked out beside this repository');
  const page = await openPage(browser);
  await signIn(page, person('Ana'));
  const home = await createHousehold(page, 'Our home');
  const list = await feedingList(page.context(), home, 'Groceries');
  await page.goto(`/#/l/${list}`);
  await page.reload();
  const bought = ['Sample apples', 'Sample milk', 'Sample bread', 'Washing powder'];
  for (const name of bought) {
    await add(page, name);
  }
  for (const [i, name] of bought.entries()) {
    await tick(page, name, i + 1);
  }
  const pending = async (): Promise<number> => ((await call(page.context(), 'GET', `/parties/${home}/inventory/api/intake?status=pending`)) as unknown[]).length;
  await expect.poll(pending, { timeout: 30_000 }).toBe(4);

  await goTo(page, 'Inventory');
  await page.getByRole('link', { name: 'Our basket' }).click();
  await expect(page.getByText(/their names go to the provider of photo recognition\.$/)).toBeVisible();
  await button(page, 'Switch on for the household').click();
  const all = page.getByRole('region', { name: 'The last four weeks' });
  const group = (name: string) => all.getByRole('list', { name, exact: true }).getByRole('button');
  await expect(group('Fruit')).toHaveText(['Sample apples'], { timeout: 20_000 });
  await expect(group('Eggs and dairy')).toHaveText(['Sample milk']);
  await expect(group('Other grains and potatoes')).toHaveText(['Sample bread']);
  await expect(group('Not sorted yet')).toHaveText(['Washing powder']);
  await expect(all.getByText('Not seen: Vegetables, Whole grain, Beans, lentils and nuts, and Fish.')).toBeVisible();
  await expect(page.getByText('So far it is 1 week.')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);

  // One that it does not know, and one that it has wrong; also after a reload.
  for (const [name, right] of [['Washing powder', 'Not food'], ['Sample bread', 'Whole grain']]) {
    await all.getByRole('button', { name, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: right, exact: true }).click();
    await expect(group(right)).toHaveText([name]);
  }
  await page.reload();
  await expect(group('Not food')).toHaveText(['Washing powder']);
  await expect(group('Whole grain')).toHaveText(['Sample bread']);
  await expect(all.getByText('Not sorted yet')).toHaveCount(0);

  // Another member has not seen it this week.
  const { token } = (await call(page.context(), 'POST', `/accounts/v1/parties/${home}/invitations`)) as { token: string };
  const other = await openPage(browser);
  await signIn(other, person('Boris'));
  await call(other.context(), 'POST', '/accounts/v1/invitations/accept', { token });
  await other.reload();
  await openLists(other);
  const card = other.getByRole('region', { name: 'Our basket' });
  await openLine(other, 'Our basket');
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);
  const asked: string[] = [];
  other.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await other.reload();
  await expect(other.getByRole('link', { name: /^Groceries/ })).toBeVisible();
  await other.waitForTimeout(1_000);
  await expect(card).toHaveCount(0);
  expect(asked.filter((path) => path.includes('/insights/'))).toEqual([]);

  // Purchases cannot be entered for earlier weeks: the answer says that there were some in three.
  await page.route('**/insights/basket?*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...((await response.json()) as object), weeksWithPurchases: 3 } });
  });
  await page.reload();
  const ideas = page.getByRole('article');
  await expect(ideas).toHaveCount(3);
  const names = await ideas.evaluateAll((all) => all.map((x) => x.getAttribute('aria-label') ?? ''));
  await ideas.first().getByRole('button', { name: 'Not for us' }).click();
  await expect(page.getByRole('article', { name: names[0], exact: true })).toHaveCount(0);
  const idea = page.getByRole('article', { name: names[1], exact: true });
  await idea.getByRole('button', { name: 'Add to the list' }).click();
  await expect(page.getByText(`Added to “Groceries”: ${names[1]}.`)).toBeVisible();
  await expect(idea.getByRole('button', { name: 'On the list' })).toBeDisabled();
  await page.reload();
  await expect(idea).toBeVisible();
  await expect(page.getByRole('article', { name: names[0], exact: true })).toHaveCount(0);
  await other.getByRole('link', { name: /^Groceries/ }).click();
  await expect(rows(other, names[1])).not.toBeChecked();

  await button(page, 'Switch off “Our basket”').click();
  await expect(button(page, 'Switch on for the household')).toBeVisible();
  expect(await call(other.context(), 'GET', `/parties/${home}/inventory/api/insights/settings`)).toMatchObject({ enabled: false });
});

test('a member may not read or change the settings of photo recognition, and the app does not try', async ({ browser }) => {
  test.skip(!features.recognition, 'this brand has photo recognition switched off');
  const page = await openPage(browser);
  await signIn(page, person('Ana'));
  const home = await createHousehold(page, 'Our home');
  await openHousehold(page);
  await page.getByRole('link', { name: 'Photo recognition settings' }).click();
  await expect(page.getByLabel('Admin key')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('alert').or(page.getByRole('radio', { name: 'My own key' })).first()).toBeVisible();

  const { token } = (await call(page.context(), 'POST', `/accounts/v1/parties/${home}/invitations`)) as { token: string };
  const other = await openPage(browser);
  await signIn(other, person('Boris'));
  await call(other.context(), 'POST', '/accounts/v1/invitations/accept', { token });
  const asked: string[] = [];
  other.context().on('request', (request) => asked.push(new URL(request.url()).pathname));
  await other.goto('/#/inventory/recognition');
  await other.reload();
  await expect(other.getByText(/^Photo recognition (is ready|does not work at the moment)/)).toBeVisible();
  await expect(other.getByRole('textbox')).toHaveCount(0);
  expect(asked.filter((path) => path.endsWith('/api/capabilities'))).not.toEqual([]);
  expect(asked.filter((path) => path.includes('/api/recognition'))).toEqual([]);
});

/** Photo recognition as an InventoryService with a RecognitionService answers an owner, with long names and numbers. */
async function fakeRecognition(context: BrowserContext, usesKey?: 'included'): Promise<void> {
  const model = 'a-model-with-a-long-name:32b-instruct-q4_K_M';
  const key = { last4: 'WXYZ', setAt: '2026-12-14T18:05:00Z', source: 'settings' };
  const answers: Record<string, unknown> = {
    'GET settings': {
      engines: [
        { name: 'claude', kind: 'anthropic', models: ['claude-haiku-5-5', 'claude-sonnet-5-6'], needsKey: true, key },
        { name: 'openai-compatible-server', kind: 'openai-compatible', models: [model], needsKey: true, key: null },
      ],
      modes: { item: { engine: 'openai-compatible-server', model } },
      ...{ monthlyPhotoLimit: 1000, monthlyCostLimit: 12.5, usesKey },
    },
    'GET usage': {
      ...{ month: '2026-12', photos: 1234, inputTokens: 1, outputTokens: 1, estimatedCost: 12.3456, photosWithoutCost: 12 },
      ...{ currency: 'USD', byCaller: [], byModel: [] },
    },
  };
  await context.route(/\/inventory\/api\/recognition\//, async (route) => {
    const answer = answers[`${route.request().method()} ${new URL(route.request().url()).pathname.split('/api/recognition/')[1]}`];
    await (answer === undefined
      ? route.fulfill({ status: 502, json: { title: 'Recognition failed.', status: 502, code: 'internal_error', detail: 'It answered 500.' } })
      : route.fulfill({ json: answer }));
  });
}

for (const code of ['en', 'bg', 'es']) {
  test(`photo recognition of a household fits a 360 px screen in ${code}`, async ({ browser }) => {
    test.skip(!features.recognition, 'this brand has photo recognition switched off');
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 2600 } });
    const page = await context.newPage();
    await page.goto('/');
    await signIn(page, person('Ana'));
    const home = await createHousehold(page, 'Grandmother and grandfather by the sea');
    await createHousehold(page, 'Cabin');
    await switchTo(page, 'Grandmother and grandfather by the sea');
    await page.evaluate((language) => localStorage.setItem('checkme.language', language), code);
    const main = page.getByRole('main');
    const fits = async (name: string): Promise<void> => {
      await page.waitForTimeout(400);
      if (shots !== undefined && shots !== '') {
        await page.screenshot({ path: `${shots}/household-recognition-${name}-${code}.png`, fullPage: true });
      }
      expect(await textProblems(page), name).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(360);
    };
    const open = async (): Promise<void> => {
      await page.goto('/#/inventory/recognition');
      await page.reload();
      await expect(main.getByRole('button').first()).toBeVisible();
    };

    await page.goto('/#/inventory');
    await page.reload();
    await expect(page.getByRole('tab').first()).toBeVisible();
    await fits('tabs');
    await fakeRecognition(context);
    await open();
    const claude = page.getByRole('region', { name: 'claude', exact: true });
    await expect(claude).toBeVisible();
    await claude.getByRole('button').nth(1).click(); // test
    await expect(claude.getByRole('alert')).toBeVisible();
    await fits('owner');
    await claude.getByRole('button').first().click(); // replace the key
    await main.locator('button[aria-expanded]').last().click(); // more
    await expect(main.getByRole('combobox')).toHaveCount(4);
    await fits('owner-key');

    await context.unroute(/\/inventory\/api\/recognition\//);
    await fakeRecognition(context, 'included');
    const capabilities = /\/inventory\/api\/capabilities$/;
    for (const left of [7, 0]) {
      const recognitionAllowance = { plan: 'free', unlimited: false, photos: 10, left };
      await context.route(capabilities, (route) => route.fulfill({ json: { productLookup: false, recognition: left > 0, recognitionAllowance } }));
      await open();
      await expect(main.getByRole('radio')).toHaveCount(2);
      await fits(`owner-included-${left}`);
      await context.unroute(capabilities);
    }
    await main.getByRole('radio').last().click(); // a key of their own
    await expect(claude).toBeVisible();
    await main.locator('button[aria-expanded]').first().click(); // where one comes from
    await fits('owner-own');

    await context.unroute(/\/inventory\/api\/recognition\//);
    const { token } = (await call(context, 'POST', `/accounts/v1/parties/${home}/invitations`)) as { token: string };
    const other = await openPage(browser);
    await signIn(other, person('Boris'));
    await call(other.context(), 'POST', '/accounts/v1/invitations/accept', { token });
    const boris = ((await call(other.context(), 'GET', '/accounts/v1/me')) as { id: string }).id;
    const ana = ((await call(context, 'GET', '/accounts/v1/me')) as { id: string }).id;
    await call(context, 'PATCH', `/accounts/v1/parties/${home}/members/${boris}`, { role: 'owner' });
    await call(context, 'PATCH', `/accounts/v1/parties/${home}/members/${ana}`, { role: 'member' });
    for (const recognition of [false, true]) {
      await context.route(/\/inventory\/api\/capabilities$/, (route) => route.fulfill({ json: { productLookup: false, recognition } }));
      await open();
      await expect(main.getByRole('alert')).toBeVisible();
      await expect(main.getByRole('combobox')).toHaveCount(0);
      await fits(recognition ? 'member-ready' : 'member-off');
    }
  });

  test(`the inventory of a household fits a 360 px screen in ${code}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
    await context.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    const page = await context.newPage();
    const fits = async (name: string): Promise<void> => {
      await page.waitForTimeout(400);
      if (shots !== undefined && shots !== '') {
        await page.screenshot({ path: `${shots}/household-inventory-${name}-${code}.png` });
      }
      expect(await textProblems(page), name).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(360);
    };
    await page.goto('/#/inventory');
    const signInButton = page.locator('main').getByRole('button');
    await expect(signInButton).toBeVisible();
    await fits('signed-out');
    await signInButton.click();
    await button(page, 'Test sign-in').click();
    await page.getByRole('textbox', { name: 'Name' }).fill(person('Ana'));
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('main')).toBeVisible(); // back where the button was
    await expect(page).toHaveURL(/#\/inventory$/);
    await fits('no-household');
    const home = crypto.randomUUID();
    await call(context, 'POST', '/accounts/v1/parties', { id: home, name: 'Grandmother and grandfather by the sea' });
    await call(context, 'POST', '/accounts/v1/parties', { name: 'Home' });
    await createItem(context, home, 'Strawberryraspberryblackcurrantjam', 3);
    await page.reload();
    await expect(page.locator('main').getByRole('region')).toBeVisible(); // to connect a list; here there is none
    await fits('no-list');
    await page.goto('/#/inventory/stock');
    await page.locator('main').getByRole('list').getByRole('button').click();
    await expect(page.locator('main').getByRole('listitem')).toContainText('Ana');
    await page.setViewportSize({ width: 360, height: 1600 }); // the whole page: scrolled, texts are under the app bar
    await fits('history');

    await feedingList(context, home, 'Birthday party in the garden');
    await context.route('**/insights/settings', (route) => route.fulfill({ json: { enabled: true } }));
    await context.route('**/insights/basket?*', (route) => route.fulfill({ json: { weeks: [], weeksWithPurchases: 2, unsorted: [] } }));
    await page.goto('/#/lists');
    await page.reload();
    await page.locator('main button[aria-expanded="false"]').click();
    await expect(page.locator('main').getByRole('region').locator('a[href="#/inventory/basket"]')).toBeVisible();
    await fits('basket-card');
  });
}
