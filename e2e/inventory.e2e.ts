/// <reference lib="dom" />
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, choose, createHousehold, goTo, openHousehold, openPage, origin, person, signIn, storage } from './accountPages.ts';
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
  await tick(page, 'milk', 1);

  await goTo(page, 'Inventory');
  await page.getByRole('alert').getByRole('link', { name: 'Lists and stores' }).click();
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
    await expect(main.getByRole('combobox')).toHaveCount(3);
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
    await expect(page.locator('main').getByRole('alert')).toBeVisible();
    await fits('no-list');
    await page.goto('/#/inventory/stock');
    await page.locator('main').getByRole('list').getByRole('button').click();
    await expect(page.locator('main').getByRole('listitem')).toContainText('Ana');
    await page.setViewportSize({ width: 360, height: 1600 }); // the whole page: scrolled, texts are under the app bar
    await fits('history');
  });
}
