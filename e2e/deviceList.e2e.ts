/// <reference lib="dom" />
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { button, origin, person, signIn } from './accountPages.ts';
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
  const context = await browser.newContext({ baseURL: origin });
  await context.route(/\/(api|accounts)\//, (route) => route.abort('connectionrefused'));
  const page = await context.newPage();
  // Only the files: the page is a plain one of the same origin, so that the app itself starts for the first time below.
  await page.goto('/robots.txt');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.close();
  await context.setOffline(true);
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
  await context.setOffline(false);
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
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await button(page, 'Account').click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await button(page, 'Sign out').click();
  await isAllThere(page);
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
