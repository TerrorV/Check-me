/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { button, call, choose, createHousehold, goTo, isSignedOut, leaveHousehold, openHousehold, openPage, origin, person, signIn, storage, throughProvider } from './accountPages.ts';
import { textProblems } from './textProblems.ts';

// CM-097: signing in and out against the real gateway with test sign-in (scripts/e2e.sh). The lists of a
// household are registered with the calls of accounts-v1.md; making them in the app is documents.e2e.ts.

test.use({ baseURL: origin });

const shots = process.env.CHECKME_E2E_SHOTS;
const rows = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

async function add(page: Page, name: string): Promise<void> {
  const field = page.getByLabel('Add or search');
  await field.fill(name);
  await field.press('Enter');
  await expect(rows(page, name)).toHaveCount(1);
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
  await expect(page).toHaveURL(/#\/(l\/|lists$)/);
  await page.evaluate((id) => (window.location.hash = `#/l/${id}`), listId);
}

async function namesOnServer(page: Page, listId: string): Promise<string[]> {
  const list = (await call(page.context(), 'GET', `/api/v2/lists/${listId}`)) as { items: { name: string }[] };
  return list.items.map((item) => item.name).sort();
}

test('signs in, keeps the chosen household, and leaves nothing behind after signing out', async ({ browser }) => {
  const page = await openPage(browser);
  const ana = person('Ana');
  await signIn(page, ana);
  const home = await createHousehold(page, 'Our home');
  await createHousehold(page, 'The cabin');
  await openHousehold(page);
  await expect(button(page, 'The cabin')).toHaveAttribute('aria-current', 'true');
  await button(page, 'Our home').click();
  await expect(page).toHaveURL(/#\/lists$/);
  await page.reload();
  await openHousehold(page);
  await expect(button(page, 'Our home')).toHaveAttribute('aria-current', 'true');
  await leaveHousehold(page);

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

  await choose(page, 'Sign out');
  await expect(page.getByRole('alertdialog', { name: 'Sign out?' })).toBeVisible();
  await expect(page.getByText(/not been sent/)).toHaveCount(0);
  await button(page, 'Sign out').click();
  await isSignedOut(page);
  await isSignedOut(tab);
  await expect(rows(tab, 'oat milk')).toHaveCount(0);
  await expect.poll(async () => {
    const after = await storage(page);
    return traces.filter((x) => after.includes(x));
  }).toEqual([]);
  expect((await page.context().request.get('/accounts/v1/me')).status()).toBe(401);
  await page.reload();
  await isSignedOut(page);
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
  await choose(page, 'Sign out');
  await expect(page.getByText('2 changes have not been sent yet and will be lost.')).toBeVisible();
  await button(page, 'Sign out').click();
  // The household's page behind the dialog says the same: it cannot be read either.
  const dialog = page.getByRole('alertdialog', { name: 'Sign out?' });
  await expect(dialog.getByText('The server cannot be reached. Check the connection and try again.')).toBeVisible();
  await button(page, 'Cancel').click();
  await goTo(page, 'Lists');
  await expect(rows(page, 'eggs')).toHaveCount(1);

  // Back online they are sent, and the warning goes.
  await page.context().setOffline(false);
  await expect.poll(() => namesOnServer(page, listId)).toEqual(['eggs', 'milk', 'tea']);
  await choose(page, 'Sign out');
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
  await choose(page, 'Sign out');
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

for (const { code, signIn: signInLabel, again, items } of [
  { code: 'en', signIn: 'Sign in', again: 'Sign in again', items: ['New household', 'Change your name', 'Delete account', 'Sign out'] },
  { code: 'bg', signIn: 'Вход', again: 'Влез отново', items: ['Ново домакинство', 'Смени името си', 'Изтрий профила', 'Изход'] },
  { code: 'es', signIn: 'Iniciar sesión', again: 'Volver a iniciar sesión', items: ['Hogar nuevo', 'Cambiar tu nombre', 'Eliminar cuenta', 'Cerrar sesión'] },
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
    await openHousehold(page);
    await fits('signed-out');
    await button(page, signInLabel).click();
    await fits('sign-in');
    await button(page, 'Test sign-in').click();
    await page.getByRole('textbox', { name: 'Name' }).fill(`${person('Ana')} Strawberryraspberryblackcurrantjam`);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(button(page, items[3])).toBeVisible();
    for (const name of ['Home', 'Grandmother and grandfather by the sea']) {
      await call(context, 'POST', '/accounts/v1/parties', { name });
    }
    await leaveHousehold(page);
    await page.reload();
    await expect(page.locator('nav')).toBeVisible();
    await fits('app-bar');
    expect((await page.getByRole('heading', { level: 1 }).boundingBox())?.height).toBeLessThan(40); // one line
    await openHousehold(page);
    await expect(page.locator('main button[aria-current]')).toHaveCount(2);
    await fits('place');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await fits('place-end');
    for (const item of items) {
      await button(page, item).click();
      const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
      await expect(dialog).toBeVisible();
      if (item === items[2]) {
        await expect(dialog.getByRole('button', { name: item })).toBeEnabled();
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
