/// <reference lib="dom" />
import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

// What the tests of accounts share: signing in at the real gateway with test sign-in (scripts/e2e.sh).

const url = process.env.CHECKME_E2E_ACCOUNTS_URL;
if (url === undefined || url === '') {
  throw new Error('CHECKME_E2E_ACCOUNTS_URL is not set; run the end-to-end tests with scripts/e2e.sh');
}
/** The gateway with accounts and test sign-in. */
export const origin: string = url;

let people = 0;
/** The same name is the same account, so every test uses names of its own. */
export const person = (name: string): string => `${name} ${Date.now().toString(36)}${++people}`;

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export async function openPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: origin });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByLabel('Add or search')).toBeVisible();
  // From here on the service worker answers page loads; signing in has to get past it.
  await page.evaluate(() => navigator.serviceWorker.ready);
  return page;
}

/** From an open dialog with the ways to sign in, to the provider's page and back. */
export async function atProvider(page: Page, name: string): Promise<void> {
  await button(page, 'Test sign-in').click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** From the open sign-in dialog, through the provider's page, back to the app. */
export async function throughProvider(page: Page, name: string): Promise<void> {
  await atProvider(page, name);
  // Nothing shows before the app knows who came back. The question whether to copy the lists of the device may be over it.
  await expect(page.locator('nav')).toBeVisible();
}

/** Goes to one of the main places by its name in the bar. */
export async function goTo(page: Page, place: string): Promise<void> {
  const link = page.getByRole('navigation').getByRole('link', { name: place, exact: true });
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
}

/** The page with what is set once: household, account, language; whatever the language is. */
export async function openHousehold(page: Page): Promise<void> {
  await page.locator('nav a[href="#/household"]').click();
  await expect(page).toHaveURL(/#\/household$/);
}

/** To the open list, or to those of the household when none is, also from under a dialog. */
export async function leaveHousehold(page: Page): Promise<void> {
  await page.evaluate(() => (window.location.hash = '#/'));
  await expect(page).toHaveURL(/#\/(l\/|lists$)/);
}

/** All lists and stores of the household: from another place "Lists" leads to the open list first. */
export async function openLists(page: Page): Promise<void> {
  await goTo(page, 'Lists');
  await page.getByRole('navigation').getByRole('link', { name: 'Lists', exact: true }).click();
  await expect(page).toHaveURL(/#\/lists$/);
}

/** A line of the inventory's block above the lists, opened by a tap. */
export async function openLine(page: Page, name: string): Promise<Locator> {
  const line = page.getByRole('region', { name, exact: true });
  await line.locator('button[aria-expanded="false"]').click();
  return line;
}

export async function signIn(page: Page, name: string): Promise<void> {
  await openHousehold(page);
  await button(page, 'Sign in').click();
  await throughProvider(page, name);
  await leaveHousehold(page);
}

/** Nobody is signed in, and the server is known to have accounts. */
export async function isSignedOut(page: Page): Promise<void> {
  await openHousehold(page);
  await expect(button(page, 'Sign in')).toBeVisible();
  await goTo(page, 'Lists');
}

/** Something on the page with what is set once. */
export async function choose(page: Page, name: string): Promise<void> {
  await openHousehold(page);
  await button(page, name).click();
}

/** A call as the person signed in in this browser. */
export async function call(context: BrowserContext, method: string, path: string, data?: unknown): Promise<unknown> {
  const response = await context.request.fetch(path, { method, data, headers: { Origin: origin } });
  expect(response.ok(), `${method} ${path}: ${response.status()}`).toBe(true);
  const text = await response.text();
  return text === '' ? null : JSON.parse(text);
}

export async function createHousehold(page: Page, name: string): Promise<string> {
  await choose(page, 'New household');
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await button(page, 'Create').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await goTo(page, 'Lists');
  const me = (await call(page.context(), 'GET', '/accounts/v1/me')) as { parties: { id: string; name: string }[] };
  return me.parties.find((party) => party.name === name)?.id ?? '';
}

/** Everything the page can find in the browser's storage, as one text. */
export function storage(page: Page): Promise<string> {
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
