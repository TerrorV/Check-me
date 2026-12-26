/// <reference lib="dom" />
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { textProblems } from './textProblems.ts';

// CM-097: signing in and out against the real gateway with test sign-in (scripts/e2e.sh). The app cannot make lists of
// a household yet (CM-099), so the tests register them with the calls of accounts-v1.md.

const origin = process.env.CHECKME_E2E_ACCOUNTS_URL;
if (origin === undefined || origin === '') {
  throw new Error('CHECKME_E2E_ACCOUNTS_URL is not set; run the end-to-end tests with scripts/e2e.sh');
}
test.use({ baseURL: origin });

const shots = process.env.CHECKME_E2E_SHOTS;
let people = 0;
/** The same name is the same account, so every test uses names of its own. */
const person = (name: string): string => `${name} ${Date.now().toString(36)}${++people}`;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const rows = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

async function openPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: origin });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByLabel('Add or search')).toBeVisible();
  // From here on the service worker answers page loads; signing in has to get past it.
  await page.evaluate(() => navigator.serviceWorker.ready);
  return page;
}

/** From the open sign-in dialog, through the provider's page, back to the app. */
async function throughProvider(page: Page, name: string): Promise<void> {
  await button(page, 'Test sign-in').click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(button(page, 'Account')).toBeVisible();
}

async function signIn(page: Page, name: string): Promise<void> {
  await button(page, 'Sign in').click();
  await throughProvider(page, name);
}

async function menu(page: Page, item: string): Promise<void> {
  await button(page, 'Account').click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function add(page: Page, name: string): Promise<void> {
  const field = page.getByLabel('Add or search');
  await field.fill(name);
  await field.press('Enter');
  await expect(rows(page, name)).toHaveCount(1);
}

/** A call as the person signed in in this browser. */
async function call(context: BrowserContext, method: string, path: string, data?: unknown): Promise<unknown> {
  const response = await context.request.fetch(path, { method, data, headers: { Origin: origin as string } });
  expect(response.ok(), `${method} ${path}: ${response.status()}`).toBe(true);
  const text = await response.text();
  return text === '' ? null : JSON.parse(text);
}

async function createHousehold(page: Page, name: string): Promise<string> {
  await menu(page, 'New household');
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await button(page, 'Create').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const me = (await call(page.context(), 'GET', '/accounts/v1/me')) as { parties: { id: string; name: string }[] };
  return me.parties.find((party) => party.name === name)?.id ?? '';
}

/** A list that only the household's members can open, on screen. */
async function openHouseholdList(page: Page, householdId: string): Promise<string> {
  const listId = crypto.randomUUID();
  await call(page.context(), 'PUT', `/accounts/v1/parties/${householdId}/documents/${listId}`, {
    kind: 'list',
    name: 'Groceries',
    access: 'members',
    feedsInventory: false,
  });
  await call(page.context(), 'POST', '/api/v2/lists', { id: listId });
  await goToList(page, listId);
  return listId;
}

async function goToList(page: Page, listId: string): Promise<void> {
  await expect(page).toHaveURL(/#\/l\//);
  await page.evaluate((id) => (window.location.hash = `#/l/${id}`), listId);
}

async function namesOnServer(page: Page, listId: string): Promise<string[]> {
  const list = (await call(page.context(), 'GET', `/api/v2/lists/${listId}`)) as { items: { name: string }[] };
  return list.items.map((item) => item.name).sort();
}

/** Everything the page can find in the browser's storage, as one text. */
function storage(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const found: unknown[] = [{ ...localStorage }, { ...sessionStorage }];
    for (const { name = '' } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      found.push(name);
      for (const store of db.objectStoreNames) {
        found.push(
          await new Promise((resolve) => {
            const request = db.transaction(store).objectStore(store).getAll();
            request.onsuccess = () => resolve(request.result);
          }),
        );
      }
      db.close();
    }
    for (const name of await caches.keys()) {
      found.push((await (await caches.open(name)).keys()).map((request) => request.url));
    }
    return JSON.stringify(found);
  });
}

test('signs in, keeps the chosen household, and leaves nothing behind after signing out', async ({ browser }) => {
  const page = await openPage(browser);
  const ana = person('Ana');
  await signIn(page, ana);
  const home = await createHousehold(page, 'Our home');
  await createHousehold(page, 'The cabin');
  await button(page, 'Account').click();
  await expect(page.getByRole('menuitemradio', { name: 'The cabin' })).toBeChecked();
  await page.getByRole('menuitemradio', { name: 'Our home' }).click();
  await page.reload();
  await button(page, 'Account').click();
  await expect(page.getByRole('menuitemradio', { name: 'Our home' })).toBeChecked();
  await page.keyboard.press('Escape');

  const listId = await openHouseholdList(page, home);
  await add(page, 'oat milk');
  await expect.poll(() => namesOnServer(page, listId)).toEqual(['oat milk']);
  const { id: accountId } = (await call(page.context(), 'GET', '/accounts/v1/me')) as { id: string };
  const traces = [ana, accountId, 'Our home', home, 'The cabin', listId, 'oat milk'];
  const before = await storage(page);
  expect(traces.filter((x) => !before.includes(x))).toEqual([]);

  // Another tab of the same browser holds the same databases open.
  const tab = await page.context().newPage();
  await tab.goto(`/#/l/${listId}`);
  await expect(rows(tab, 'oat milk')).toHaveCount(1);

  await menu(page, 'Sign out');
  await expect(page.getByRole('alertdialog', { name: 'Sign out?' })).toBeVisible();
  await expect(page.getByText(/not been sent/)).toHaveCount(0);
  await button(page, 'Sign out').click();
  await expect(button(page, 'Sign in')).toBeVisible();
  await expect(button(tab, 'Sign in')).toBeVisible();
  await expect(rows(tab, 'oat milk')).toHaveCount(0);
  await expect.poll(async () => {
    const after = await storage(page);
    return traces.filter((x) => after.includes(x));
  }).toEqual([]);
  expect((await page.context().request.get('/accounts/v1/me')).status()).toBe(401);
  await page.reload();
  await expect(button(page, 'Sign in')).toBeVisible();
  await expect(rows(page, 'oat milk')).toHaveCount(0);
});

test('says first what is unsent before signing out', async ({ browser }) => {
  const page = await openPage(browser);
  await signIn(page, person('Ana'));
  const listId = await openHouseholdList(page, await createHousehold(page, 'Our home'));
  await add(page, 'milk');
  await expect.poll(() => namesOnServer(page, listId)).toEqual(['milk']);

  await page.context().setOffline(true);
  await add(page, 'eggs');
  await add(page, 'tea');
  await menu(page, 'Sign out');
  await expect(page.getByText('2 changes have not been sent yet and will be lost.')).toBeVisible();
  await button(page, 'Sign out').click();
  await expect(page.getByText('The server cannot be reached. Check the connection and try again.')).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(rows(page, 'eggs')).toHaveCount(1);

  // Back online they are sent, and the warning goes.
  await page.context().setOffline(false);
  await expect.poll(() => namesOnServer(page, listId)).toEqual(['eggs', 'milk', 'tea']);
  await menu(page, 'Sign out');
  await expect(button(page, 'Sign out')).toBeEnabled();
  await expect(page.getByText(/not been sent/)).toHaveCount(0);
});

test('after the session ended, changes wait and are sent only by the same account', async ({ browser }) => {
  const [ana, boris] = [person('Ana'), person('Boris')];
  const page = await openPage(browser);
  await signIn(page, ana);
  const home = await createHousehold(page, 'Our home');
  const listId = await openHouseholdList(page, home);
  await add(page, 'milk');
  await expect.poll(() => namesOnServer(page, listId)).toEqual(['milk']);
  const { token } = (await call(page.context(), 'POST', `/accounts/v1/parties/${home}/invitations`)) as { token: string };

  // Boris is in the same household, on his own device.
  const other = await openPage(browser);
  await signIn(other, boris);
  await call(other.context(), 'POST', '/accounts/v1/invitations/accept', { token });

  // Ana signs out everywhere, on another device.
  const third = await openPage(browser);
  await signIn(third, ana);
  await call(third.context(), 'POST', '/accounts/v1/signout', { everywhere: true });

  await add(page, 'eggs');
  await expect(page.getByText(/^You are no longer signed in\./)).toBeVisible();
  await page.reload();
  await expect(rows(page, 'eggs')).toHaveCount(1);
  expect(await namesOnServer(other, listId)).toEqual(['milk']);

  // Boris signs in on Ana's device: he may write to that list, but her change is not his.
  await button(page, 'Sign in again').click();
  await expect(page.getByText(new RegExp(`^Sign in as ${ana}\\.`))).toBeVisible();
  await throughProvider(page, boris);
  await expect(page.getByText(new RegExp(`^1 change by ${ana} is still on this device\\.`))).toBeVisible();
  await goToList(page, listId);
  await expect(rows(page, 'milk')).toHaveCount(1);
  await expect(rows(page, 'eggs')).toHaveCount(0);
  await add(page, 'bread');
  await expect.poll(() => namesOnServer(other, listId)).toEqual(['bread', 'milk']);
  await menu(page, 'Sign out');
  await button(page, 'Sign out').click();

  await signIn(page, ana);
  await expect.poll(() => namesOnServer(other, listId)).toEqual(['bread', 'eggs', 'milk']);
});

test('a sign-in that failed says so', async ({ browser }) => {
  const page = await openPage(browser);
  // Where a provider's answer without a sign-in begun here leads (accounts-v1.md).
  await page.goto('/?signin=failed');
  await expect(page.getByText('Signing in did not work. Try again later.')).toBeVisible();
  await expect(page).toHaveURL(/^[^?]*$/);
});

for (const { code, account, signIn: signInLabel, again, items } of [
  { code: 'en', account: 'Account', signIn: 'Sign in', again: 'Sign in again', items: ['New household', 'Change your name', 'Delete account', 'Sign out'] },
  { code: 'bg', account: 'Профил', signIn: 'Вход', again: 'Влез отново', items: ['Ново домакинство', 'Смени името си', 'Изтрий профила', 'Изход'] },
  { code: 'es', account: 'Cuenta', signIn: 'Iniciar sesión', again: 'Volver a iniciar sesión', items: ['Hogar nuevo', 'Cambiar tu nombre', 'Eliminar cuenta', 'Cerrar sesión'] },
]) {
  test(`the account fits a 360 px screen in ${code}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    await context.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    const page = await context.newPage();
    const fits = async (name: string): Promise<void> => {
      await page.waitForTimeout(400); // the dialog has faded in, the menu has opened
      if (shots !== undefined && shots !== '') {
        await page.screenshot({ path: `${shots}/account-${name}-${code}.png` });
      }
      expect(await textProblems(page), name).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(360);
    };

    await page.goto('/');
    await button(page, signInLabel).click();
    await fits('sign-in');
    await button(page, 'Test sign-in').click();
    await page.getByRole('textbox', { name: 'Name' }).fill(`${person('Ana')} Strawberryraspberryblackcurrantjam`);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(button(page, account)).toBeVisible();
    for (const name of ['Home', 'Grandmother and grandfather by the sea']) {
      await call(context, 'POST', '/accounts/v1/parties', { name });
    }
    await page.reload();
    await fits('app-bar');
    expect((await page.getByRole('heading', { level: 1 }).boundingBox())?.height).toBeLessThan(40); // one line
    await button(page, account).click();
    await expect(page.getByRole('menuitemradio')).toHaveCount(2);
    await fits('menu');
    await page.keyboard.press('Escape');
    for (const item of items) {
      await button(page, account).click();
      await page.getByRole('menuitem', { name: item }).click();
      await expect(page.getByRole('menu')).toHaveCount(0);
      if (item === items[2]) {
        await expect(button(page, item)).toBeEnabled();
      }
      await fits(`dialog-${items.indexOf(item)}`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog').or(page.getByRole('alertdialog'))).toHaveCount(0);
    }
    await context.clearCookies();
    await page.reload();
    await expect(button(page, again)).toBeVisible();
    await fits('ended');
  });
}
