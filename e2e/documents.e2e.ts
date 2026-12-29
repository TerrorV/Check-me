/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, leaveHousehold, openHousehold, openLists, openPage, origin, person, signIn, storage } from './accountPages.ts';
import { photograph, withCamera } from './scanPicture.ts';
import { textProblems } from './textProblems.ts';

// CM-099: the household's lists and stores, and a list shared with someone who has no account, against the real gateway
// (scripts/e2e.sh).

test.use({ baseURL: origin });

const { features } = loadBrand(brandNameFromEnv());
const shots = process.env.CHECKME_E2E_SHOTS;
const rows = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

async function add(page: Page, name: string): Promise<void> {
  const field = page.getByLabel('Add or search');
  await field.fill(name);
  await field.press('Enter');
  await expect(rows(page, name)).toHaveCount(1);
}

async function fillName(page: Page, name: string): Promise<void> {
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill(name);
}

async function option(page: Page, name: string, chosen: string): Promise<void> {
  await button(page, `Options for ${name}`).click();
  await page.getByRole('menuitem', { name: chosen }).click();
}

/** Makes a list for an event and gives its link; the dialog with the code stays open. */
async function shareForEvent(page: Page, name: string): Promise<string> {
  await openLists(page);
  await button(page, 'Share for an event').click();
  await fillName(page, name);
  await button(page, 'Create and share').click();
  await expect(page.getByRole('dialog', { name })).toBeVisible();
  return (await page.getByTestId('document-link').textContent()) ?? '';
}

test('a guest without an account ticks an item off, the member sees it, ends the list, and the guest is told', async ({ browser }) => {
  const member = await openPage(browser);
  const ana = person('Ana');
  await signIn(member, ana);
  await createHousehold(member, 'Our home');
  const link = await shareForEvent(member, 'Birthday');
  await button(member, 'Close').click();
  await expect(member.getByRole('heading', { name: 'Birthday' })).toBeVisible();
  await add(member, 'cake');
  await add(member, 'candles');

  // The guest has never been here and never signs in.
  const context = await browser.newContext({ baseURL: origin });
  const guest = await context.newPage();
  const asked: string[] = [];
  context.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await guest.goto(link);
  await rows(guest, 'cake').click();
  await expect(guest.getByRole('button', { name: 'Done (1)' })).toBeVisible();
  await expect(member.getByRole('button', { name: 'Done (1)' })).toBeVisible();
  await add(guest, 'balloons');
  await expect(rows(member, 'balloons')).toHaveCount(1);
  // The list and nothing else: no name of it, of the household or of a member, no other list, no store.
  const body = (await guest.locator('body').textContent()) ?? '';
  expect(['Birthday', 'Our home', ana, 'All lists'].filter((x) => body.includes(x))).toEqual([]);
  await expect(guest.getByRole('navigation')).toHaveCount(0);
  await expect(guest.getByRole('link')).toHaveCount(0);
  expect(asked.filter((path) => path.includes('/parties'))).toEqual([]);
  const id = link.split('#/l/')[1];
  expect(asked.filter((path) => path.startsWith('/api/') && !path.startsWith(`/api/v2/lists/${id}`))).toEqual([]);

  await openLists(member);
  await option(member, 'Birthday', 'End list');
  await member.getByRole('alertdialog').getByRole('button', { name: 'End list' }).click();
  await expect(member.getByText('No lists yet.')).toBeVisible();
  // The next thing the guest does gets no further, and says why.
  await rows(guest, 'candles').click();
  await expect(guest.getByText(/^This list has ended\. Someone from its household closed it/)).toBeVisible();
  await expect(guest.getByRole('checkbox')).toHaveCount(0);
  expect(await storage(guest)).not.toContain('candles');
  expect((await context.request.get(`/api/v2/lists/${id}`)).status()).toBe(404);
  await guest.reload();
  await expect(guest.getByText(/^This list has ended\./)).toBeVisible();
});

test('a list is for members only until it is opened to anyone, and again after that', async ({ browser }) => {
  const member = await openPage(browser);
  await signIn(member, person('Ana'));
  const home = await createHousehold(member, 'Our home');
  await button(member, 'New list').click();
  await fillName(member, 'Groceries');
  await button(member, 'Create').click();
  await expect(member.getByRole('heading', { name: 'Groceries' })).toBeVisible();
  await add(member, 'milk');
  const link = member.url();

  const guest = await (await browser.newContext({ baseURL: origin })).newPage();
  await guest.goto(link);
  await expect(guest.getByText(/^This list is only for members of its household\./)).toBeVisible();
  await expect(rows(guest, 'milk')).toHaveCount(0);

  await member.getByRole('link', { name: 'All lists' }).click();
  await option(member, 'Groceries', 'Who can open it');
  await member.getByRole('radio', { name: 'Anyone with the link' }).check();
  await button(member, 'Save').click();
  await expect(member.getByRole('link', { name: /^Groceries/ })).toContainText('Anyone with the link can see and change it');
  await guest.reload();
  await expect(rows(guest, 'milk')).toHaveCount(1);

  await option(member, 'Groceries', 'Who can open it');
  await member.getByRole('radio', { name: 'Members only' }).check();
  await button(member, 'Save').click();
  await expect(member.getByRole('link', { name: /^Groceries/ })).toContainText('Members only');
  await guest.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(guest.getByText(/^This list is only for members of its household\./)).toBeVisible();

  // Another member, on a new device, finds it without a link.
  const { token } = (await call(member.context(), 'POST', `/accounts/v1/parties/${home}/invitations`)) as { token: string };
  const other = await openPage(browser);
  await signIn(other, person('Boris'));
  await call(other.context(), 'POST', '/accounts/v1/invitations/accept', { token });
  await other.reload();
  await openLists(other);
  await other.getByRole('link', { name: /^Groceries/ }).click();
  await expect(rows(other, 'milk')).toHaveCount(1);
});

test('a list from before is added to the household and renamed; a store is made and ended', async ({ browser }) => {
  const page = await openPage(browser);
  // Made before there were accounts: it has no household, and anyone with its link can open it. The gateway takes no
  // such list any more, so it is one that an account without a household cannot send either.
  await signIn(page, person('Ana'));
  await add(page, 'milk');
  await add(page, 'bread');
  await expect(page.getByText(/^Only this device has this list\./)).toBeVisible();
  await createHousehold(page, 'Our home');
  await openLists(page);
  await button(page, 'Add: milk and bread').click();
  await fillName(page, 'Groceries');
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await option(page, 'Groceries', 'Rename');
  await fillName(page, 'Food');
  await button(page, 'Save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Not in the household' })).toHaveCount(0);
  await page.getByRole('link', { name: /^Food/ }).click();
  await expect(page).toHaveURL(/#\/l\//);
  const id = page.url().split('#/l/')[1];
  const { items } = (await call(page.context(), 'GET', `/api/v2/lists/${id}`)) as { items: { name: string }[] };
  expect(items.map((x) => x.name)).toEqual(['milk', 'bread']);

  if (!features.stores) {
    return;
  }
  await openLists(page);
  await button(page, 'New store').click();
  await fillName(page, 'Corner shop');
  await button(page, 'Create').click();
  await expect(page.getByRole('heading', { name: 'Corner shop' })).toBeVisible();
  const storeId = page.url().split('#/s/')[1];
  await expect.poll(async () => (await page.context().request.get(`/api/v2/stores/${storeId}`)).status()).toBe(200);
  await page.goto('/#/lists');
  await option(page, 'Corner shop', 'End store');
  await page.getByRole('alertdialog').getByRole('button', { name: 'End store' }).click();
  await expect(page.getByText('No stores yet.')).toBeVisible();
  expect((await page.context().request.get(`/api/v2/stores/${storeId}`)).status()).toBe(404);
});

test('a second phone scans the code of an event and is on the list, without signing in', async ({ browser, playwright }) => {
  test.skip(!features.scan, 'this brand has scanning switched off');
  const first = await openPage(browser);
  await first.setViewportSize({ width: 360, height: 740 });
  await signIn(first, person('Ana'));
  await createHousehold(first, 'Our home');
  await shareForEvent(first, 'Birthday');
  const code = first.getByRole('img', { name: 'QR code with the link to this list' });
  await code.scrollIntoViewIfNeeded();
  await first.waitForTimeout(400); // the dialog has faded in
  const picture = await photograph(first, code);
  await button(first, 'Close').click();
  await add(first, 'cake');

  await withCamera(playwright, origin, picture, async (second) => {
    await second.getByRole('button', { name: 'Open list' }).click();
    await second.getByRole('button', { name: 'Scan a code' }).click();
    await expect(rows(second, 'cake')).toHaveCount(1, { timeout: 60_000 });
    await expect(button(second, 'Sign in')).toBeVisible();
  });
});

for (const { code, signIn: signInLabel, options, event, open } of [
  { code: 'en', signIn: 'Sign in', options: /^Options for/, event: 'Share for an event', open: 'Open list' },
  { code: 'bg', signIn: 'Вход', options: /^Възможности за/, event: 'Сподели за събитие', open: 'Отвори списък' },
  { code: 'es', signIn: 'Iniciar sesión', options: /^Opciones de/, event: 'Compartir para un evento', open: 'Abrir lista' },
]) {
  test(`the household's lists fit a 360 px screen in ${code}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
    await context.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    const page = await context.newPage();
    const fits = async (name: string, on = page): Promise<void> => {
      await on.waitForTimeout(400); // the dialog has faded in, the menu has opened
      if (shots !== undefined && shots !== '') {
        await on.screenshot({ path: `${shots}/documents-${name}-${code}.png` });
      }
      expect(await textProblems(on), name).toEqual([]);
      expect(await on.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(360);
    };
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
    const closeDialog = async (): Promise<void> => {
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    };

    await page.goto('/');
    await openHousehold(page);
    await button(page, signInLabel).click();
    await button(page, 'Test sign-in').click();
    await page.getByRole('textbox', { name: 'Name' }).fill(person('Ana'));
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('nav')).toBeVisible();
    await leaveHousehold(page);
    const field = page.locator('main input').first();
    for (const name of ['milk', 'strawberryraspberryblackcurrantjam', 'bread', 'tea', 'salt']) {
      await field.fill(name);
      await field.press('Enter');
    }
    await expect(page.locator('main').getByRole('alert')).toBeVisible();
    await fits('no-household');
    const home = crypto.randomUUID();
    await call(context, 'POST', '/accounts/v1/parties', { id: home, name: 'Grandmother and grandfather by the sea' });
    await call(context, 'POST', '/accounts/v1/parties', { name: 'Home' });
    const list = crypto.randomUUID();
    for (const [id, kind, name, access] of [
      [list, 'list', 'Groceries for the long weekend by the sea', 'members'],
      [crypto.randomUUID(), 'list', 'Strawberryraspberryblackcurrantgooseberryjam', 'link'],
      [crypto.randomUUID(), 'store', 'Corner shop', 'link'],
    ]) {
      await call(context, 'PUT', `/accounts/v1/parties/${home}/documents/${id}`, { kind, name, access, ...(kind === 'list' && { feedsInventory: false }) });
    }
    await call(context, 'POST', '/api/v2/lists', { id: list });
    await page.reload();
    await expect(page.locator('main').getByRole('alert').getByRole('button')).toBeVisible();
    await fits('only-here');
    await page.locator('main').getByRole('alert').getByRole('button').click();
    await fits('add');
    await closeDialog();
    await button(page, open).click();
    await fits('open-only-here');
    await closeDialog();

    await page.goto('/#/lists');
    await expect(page.getByRole('button', { name: options })).toHaveCount(features.stores ? 3 : 2);
    await fits('overview');
    for (const [index, name] of ['share', 'access', ...(features.inventory ? ['inventory'] : []), 'rename', 'end'].entries()) {
      await page.getByRole('button', { name: options }).first().click();
      if (index === 0) {
        await fits('options');
      }
      await page.getByRole('menuitem').nth(index).click();
      await expect(dialog).toBeVisible();
      if (name === 'share') {
        await expect(dialog.locator('svg[role="img"]')).toBeInViewport({ ratio: 1 }); // to be scanned without scrolling
      }
      await fits(name);
      await closeDialog();
    }
    await button(page, event).click();
    await fits('event');
    await dialog.locator('button[type="submit"]').click();
    await expect(page.getByTestId('document-link')).toBeVisible();
    await expect(dialog.locator('svg[role="img"]')).toBeInViewport({ ratio: 1 });
    await fits('event-code');
    const link = (await page.getByTestId('document-link').textContent()) ?? '';
    await closeDialog();
    await expect(page).toHaveURL(link);
    await fits('heading');
    await page.goto(`/#/l/${list}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Groceries for the long weekend by the sea' })).toBeVisible();
    await button(page, open).click();
    await fits('open-members');
    await closeDialog();

    const guestContext = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    await guestContext.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    const guest = await guestContext.newPage();
    const told = guest.locator('main').getByRole('alert');
    await guest.goto(`/#/l/${list}`);
    await expect(told).toBeVisible();
    await fits('members-only', guest);
    await guest.goto(`/#/l/${crypto.randomUUID()}`);
    await expect(guest.locator('main').getByRole('button')).toHaveCount(0);
    await expect(told).toBeVisible();
    await fits('missing', guest);
    await guest.goto(link);
    await expect(told).toHaveCount(0);
    await fits('guest', guest);
    await call(context, 'DELETE', `/accounts/v1/parties/${home}/documents/${link.split('#/l/')[1]}`);
    await guest.reload();
    await expect(told).toBeVisible();
    await fits('ended', guest);
  });
}
