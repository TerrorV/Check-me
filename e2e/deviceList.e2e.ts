/// <reference lib="dom" />
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { button, call, createHousehold, menu, openPage, origin, person, signIn } from './accountPages.ts';
import { newContext, setOffline } from './offline.ts';
import { textProblems } from './textProblems.ts';

// CM-101: a list without a server (PLAN.md D24). At the origin with accounts, someone who is not signed in has a list on
// the device only: it works without a connection from the first visit on, and the server is never asked about it.

test.use({ baseURL: origin });

const shots = process.env.CHECKME_E2E_SHOTS;
const rows = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

async function add(page: Page, name: string): Promise<void> {
  const field = page.getByLabel('Add or search');
  await field.fill(name);
  await field.press('Enter');
  await expect(rows(page, name)).toHaveCount(1);
}

/** Creates, edits, ticks off and removes. */
async function useList(page: Page): Promise<void> {
  for (const name of ['milk', 'bread', 'tea']) {
    await add(page, name);
  }
  await button(page, 'Edit milk').click();
  await page.getByRole('textbox', { name: 'Name' }).fill('oat milk');
  await page.getByLabel('Quantity').fill('2');
  await button(page, 'Save').click();
  await rows(page, 'bread').click();
  await button(page, 'Edit tea').click();
  await button(page, 'Remove').click();
  await isAllThere(page);
}

async function isAllThere(page: Page): Promise<void> {
  await expect(rows(page, 'oat milk 2 pcs')).not.toBeChecked();
  await expect(rows(page, 'bread')).toBeChecked();
  await expect(page.getByRole('checkbox')).toHaveCount(2);
}

/** Notes every request of these pages about lists and stores, the service worker's and event streams included. */
function documentRequests(context: BrowserContext): string[] {
  const found: string[] = [];
  context.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) {
      found.push(`${request.method()} ${pathname}`);
    }
  });
  return found;
}

/** The app was installed, but no call to the server ever got an answer. */
async function installedWithoutServer(browser: Browser): Promise<BrowserContext> {
  const context = await newContext(browser, { baseURL: origin });
  await context.route(/\/(api|accounts)\//, (route) => route.abort('connectionrefused'));
  const page = await context.newPage();
  // Only the files: the page is a plain one of the same origin, so that the app itself starts for the first time below.
  await page.goto('/robots.txt');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.close();
  await setOffline(context, true);
  return context;
}

test('with the server down from the first visit on, a list can be made, edited and is there after a reload', async ({ browser }) => {
  const context = await installedWithoutServer(browser);
  const page = await context.newPage();
  await page.goto('/');
  await useList(page);
  const address = page.url();
  expect(address).toMatch(/#\/l\/[0-9a-f-]{36}$/);
  await page.reload();
  await isAllThere(page);
  await page.close();

  // A new page finds it without its address.
  const again = await context.newPage();
  await again.goto('/');
  await isAllThere(again);
  expect(again.url()).toBe(address);
  await button(again, 'Open list').click();
  await expect(again.getByText(/^This list is only on this device\./)).toBeVisible();
  await expect(again.getByTestId('share-link')).toHaveCount(0);
  await again.keyboard.press('Escape');

  // The server is there again, and has accounts: the list stays where it is.
  const asked = documentRequests(context);
  await context.unroute(/\/(api|accounts)\//);
  await setOffline(context, false);
  await expect(button(again, 'Sign in')).toBeVisible();
  await add(again, 'eggs');
  await again.reload();
  await expect(rows(again, 'eggs')).toHaveCount(1);
  await expect(button(again, 'Sign in')).toBeVisible();
  expect(asked).toEqual([]);
  expect((await context.request.get(`/api/v2/lists/${address.split('#/l/')[1]}`)).status()).toBe(404);
});

test('no request is made about it, and sharing says that it needs an account', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: origin });
  const asked = documentRequests(context);
  const page = await context.newPage();
  await page.goto('/');
  await expect(button(page, 'Sign in')).toBeVisible();
  await useList(page);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.reload();
  await isAllThere(page);
  await expect(button(page, 'Sign in')).toBeVisible();
  await page.waitForTimeout(3000); // longer than the first retries of a failed call
  expect(asked).toEqual([]);

  await button(page, 'New list').click();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await button(page, 'Open list').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('This list is only on this device. To share lists, you need an account.')).toBeVisible();
  await expect(page.getByTestId('share-link')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'oat milk and bread' }).click();
  await isAllThere(page);
  expect(asked).toEqual([]);

  // Signing in from there works, and the list is still on the device after signing out.
  await button(page, 'Open list').click();
  await dialog.getByRole('button', { name: 'Sign in' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await signIn(page, person('Ana'));
  await button(page, 'Not now').click(); // to copying it, see below
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await button(page, 'Account').click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await button(page, 'Sign out').click();
  await isAllThere(page);
});

interface Op {
  readonly type: string;
  readonly itemId: string;
}

/** Gives an item of the device's list a barcode, as scanning does, and tells its ID and those of the items. */
function giveBarcode(page: Page, barcode: string): Promise<{ readonly listId: string; readonly itemIds: string[] }> {
  return page.evaluate(async (code) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('checkme');
      request.onsuccess = () => resolve(request.result);
    });
    const outbox = db.transaction('outbox', 'readwrite').objectStore('outbox');
    const records = await new Promise<{ listId: string; seq: number; at: string; op: Op & { itemId: string } }[]>((resolve) => {
      const request = outbox.getAll();
      request.onsuccess = () => resolve(request.result);
    });
    records.sort((x, y) => x.seq - y.seq);
    const [first] = records;
    const opId = crypto.randomUUID();
    const op = { opId, type: 'setBarcode', itemId: first.op.itemId, barcode: code };
    await new Promise((resolve) => {
      outbox.put({ ...first, opId, seq: 1000, op }).onsuccess = resolve;
    });
    db.close();
    return { listId: first.listId, itemIds: records.filter(({ op: x }) => x.type === 'add').map(({ op: x }) => x.itemId) };
  }, barcode);
}

// CM-102: after signing in, the lists of the device can be copied to a household.
test('a list of the device is copied to a household after signing in; a copy that broke off is finished', async ({ browser }) => {
  const [ana, boris] = [person('Ana'), person('Boris')];
  const elsewhere = await openPage(browser);
  await signIn(elsewhere, ana);
  const home = await createHousehold(elsewhere, 'Our home');

  const page = await openPage(browser);
  await useList(page);
  const { listId, itemIds } = await giveBarcode(page, '4006381333931');
  await page.reload();
  await isAllThere(page);
  await signIn(page, ana);
  const dialog = page.getByRole('dialog', { name: 'Copy the lists of this device?' });
  await expect(dialog.getByText(/Copied to Our home,/)).toBeVisible();
  await dialog.getByLabel('Name for: oat milk and bread').fill('Groceries');

  // The server gets the items, but its answer is lost, and then the page is gone.
  const context = page.context();
  await context.route('**/api/v2/lists/*/ops', async (route) => {
    const response = await route.fetch();
    if (response.ok()) {
      await context.setOffline(true);
      await route.abort('connectionreset');
    } else {
      await route.fulfill({ response });
    }
  });
  await button(page, 'Copy').click();
  await expect(dialog.getByText(/^The list is in the household, but not everything on it has been sent yet\./)).toBeVisible();
  await context.unroute('**/api/v2/lists/*/ops');
  await page.close();
  await context.setOffline(false);

  const again = await context.newPage();
  await again.goto('/#/lists');
  await expect(again.getByRole('link', { name: /^Groceries/ })).toBeVisible();
  await expect
    .poll(() => again.evaluate(() => localStorage.getItem('checkme.lastListId')))
    .toBeNull(); // the device dropped its own
  await expect(again.getByRole('dialog')).toHaveCount(0);
  await again.getByRole('link', { name: /^Groceries/ }).click();
  await isAllThere(again);

  const list = (await call(context, 'GET', `/api/v2/lists/${listId}`)) as { version: number; items: Record<string, unknown>[] };
  expect(list.items.map(({ updatedAt, ...item }) => (expect(updatedAt).toBeTruthy(), item))).toEqual([
    { id: itemIds[0], name: 'oat milk', state: 'outstanding', quantity: 2, unit: 'pcs', barcode: '4006381333931' },
    { id: itemIds[1], name: 'bread', state: 'done' },
  ]);
  expect(list.version).toBe(8); // three added, renamed, amount, ticked off, removed, barcode: each once
  expect(await call(context, 'GET', `/accounts/v1/parties/${home}/documents`)).toHaveLength(1);

  // The other device of the same account has it; whoever is not signed in here does not.
  await elsewhere.goto(`/#/l/${listId}`);
  await isAllThere(elsewhere);
  await menu(again, 'Sign out');
  await button(again, 'Sign out').click();
  await expect(button(again, 'Sign in')).toBeVisible();
  await expect(again.getByRole('checkbox')).toHaveCount(0);

  // Someone without a household makes one on the way. Nothing of Ana's is offered.
  await add(again, 'nails');
  await signIn(again, boris);
  const asked = again.getByRole('dialog', { name: 'Copy the lists of this device?' });
  await expect(asked.getByRole('checkbox')).toHaveCount(1);
  await asked.getByLabel('Name of the household').fill('Workshop');
  await button(again, 'Copy').click();
  await expect(again.getByRole('heading', { name: 'nails' })).toBeVisible();
  await expect(again.getByText('Members only', { exact: true })).toBeVisible();
  await expect(rows(again, 'nails')).toHaveCount(1);
  await again.reload();
  await expect(rows(again, 'nails')).toHaveCount(1);
  await expect(again.getByRole('dialog')).toHaveCount(0);
});

for (const { code, another, open, others } of [
  { code: 'en', another: 'New list', open: 'Open list', others: 'Other lists on this device' },
  { code: 'bg', another: 'Нов списък', open: 'Отвори списък', others: 'Други списъци на това устройство' },
  { code: 'es', another: 'Lista nueva', open: 'Abrir lista', others: 'Otras listas en este dispositivo' },
]) {
  test(`the explanation fits a 360 px screen in ${code}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    await context.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    const page = await context.newPage();
    await page.goto('/');
    const field = page.getByRole('combobox').or(page.getByRole('textbox')).first();
    for (const name of ['Strawberryraspberryblackcurrantjam', 'milk', 'bread', 'eggs']) {
      await field.fill(name);
      await field.press('Enter');
      await expect(rows(page, name)).toHaveCount(1);
    }
    await button(page, another).click();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await button(page, open).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    await expect(page.getByRole('list', { name: others }).getByRole('button')).toHaveCount(1);
    await page.waitForTimeout(400); // the dialog has faded in
    if (shots !== undefined && shots !== '') {
      await page.screenshot({ path: `${shots}/device-list-${code}.png` });
    }
    expect(await textProblems(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
}

for (const { code, enter, title } of [
  { code: 'en', enter: 'Sign in', title: 'Copy the lists of this device?' },
  { code: 'bg', enter: 'Вход', title: 'Да се копират ли списъците от това устройство?' },
  { code: 'es', enter: 'Iniciar sesión', title: '¿Copiar las listas de este dispositivo?' },
]) {
  test(`copying fits a 360 px screen in ${code}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    await context.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    const page = await context.newPage();
    const fits = async (name: string): Promise<void> => {
      await page.waitForTimeout(400); // the dialog has faded in
      if (shots !== undefined && shots !== '') {
        await page.screenshot({ path: `${shots}/copy-${name}-${code}.png` });
      }
      expect(await textProblems(page)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    };
    await page.goto('/');
    const field = page.getByRole('combobox').or(page.getByRole('textbox')).first();
    for (const name of ['Strawberryraspberryblackcurrantjam', 'milk', 'bread', 'eggs']) {
      await field.fill(name);
      await field.press('Enter');
      await expect(rows(page, name)).toHaveCount(1);
    }
    await page.evaluate(() => navigator.serviceWorker.ready);
    await button(page, enter).click();
    await page.getByRole('dialog').getByRole('button').first().click();
    await page.getByRole('textbox', { name: 'Name' }).fill(person('Ana'));
    await page.getByRole('button', { name: 'Sign in' }).click();
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    await fits('no-household');

    for (const name of ['Strawberryraspberryblackcurrantjam & Co', 'The cabin']) {
      await call(context, 'POST', '/accounts/v1/parties', { name });
    }
    await page.reload();
    await expect(dialog.getByRole('radio')).toHaveCount(2);
    await fits('households');
    await dialog.getByRole('button').first().click(); // not now
    await page.goto('/#/lists');
    await expect(page.locator('#device-only')).toBeVisible();
    await page.locator('#device-only').scrollIntoViewIfNeeded();
    await fits('later');
  });
}
