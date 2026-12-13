import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

// CM-037: two browsers on one list, against the real API (scripts/e2e.sh). Each browser context
// has its own IndexedDB, outbox and event stream, like two devices.

interface ServerItem {
  readonly name: string;
  readonly state: string;
}

async function serverItems(request: APIRequestContext, listId: string): Promise<ServerItem[]> {
  const response = await request.get(`/api/v2/lists/${listId}`);
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { items: ServerItem[] };
  return body.items;
}

async function namesOnServer(request: APIRequestContext, listId: string, name: string): Promise<number> {
  return (await serverItems(request, listId)).filter((item) => item.name === name).length;
}

/** The checkbox rows named `name` anywhere on the list screen (outstanding and done). */
function rows(page: Page, name: string) {
  return page.getByRole('checkbox', { name, exact: true });
}

async function add(page: Page, name: string): Promise<void> {
  const field = page.getByLabel('Add or search');
  await field.fill(name);
  await field.press('Enter');
  await expect(field).toHaveValue('');
}

/** Uncaught errors in any page; the test fails if there are any. */
const pageErrors: string[] = [];

async function openBrowser(browser: Browser, path: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(path);
  return page;
}

test('two browsers share a list; an offline add arrives once after reconnecting', async ({ browser, request }) => {
  // Browser A starts with no list: the app creates one and puts its ID in the location hash.
  const a = await openBrowser(browser, '/');
  await expect(a).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
  const listId = new URL(a.url()).hash.replace('#/l/', '');
  await expect(a.getByText('Nothing left to get.')).toBeVisible();
  await expect.poll(() => serverItems(request, listId)).toEqual([]);

  // Browser B opens the share link.
  const b = await openBrowser(browser, `/#/l/${listId}`);
  await expect(b.getByText('Nothing left to get.')).toBeVisible();

  // Add in one, see it in the other (event stream, no reload).
  await add(a, 'milk');
  await expect(rows(a, 'milk')).toHaveCount(1);
  await expect(rows(b, 'milk')).toHaveCount(1);
  await expect.poll(() => namesOnServer(request, listId, 'milk')).toBe(1);

  // And the other way round.
  await add(b, 'bread');
  await expect(rows(a, 'bread')).toHaveCount(1);

  // B goes offline and adds: shown in B at once, queued in its outbox, not on the server.
  await b.context().setOffline(true);
  await add(b, 'eggs');
  await expect(rows(b, 'eggs')).toHaveCount(1);
  // Give a working connection time to deliver it, so "not on the server" means something.
  await b.waitForTimeout(3_000);
  expect(await namesOnServer(request, listId, 'eggs')).toBe(0);
  await expect(rows(a, 'eggs')).toHaveCount(0);

  // B comes back: the outbox is sent, A sees the item, and everyone has it exactly once.
  await b.context().setOffline(false);
  await expect(rows(a, 'eggs')).toHaveCount(1);
  await expect.poll(() => namesOnServer(request, listId, 'eggs')).toBe(1);
  await expect(rows(b, 'eggs')).toHaveCount(1);

  // Still once after both reload (state from IndexedDB, then catch-up from the server).
  await Promise.all([a.reload(), b.reload()]);
  for (const page of [a, b]) {
    await expect(rows(page, 'milk')).toHaveCount(1);
    await expect(rows(page, 'bread')).toHaveCount(1);
    await expect(rows(page, 'eggs')).toHaveCount(1);
  }
  const items = await serverItems(request, listId);
  expect(items.map((item) => item.name).sort()).toEqual(['bread', 'eggs', 'milk']);
  expect(items.every((item) => item.state === 'outstanding')).toBe(true);
  expect(pageErrors).toEqual([]);
});
