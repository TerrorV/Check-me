/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { atProvider, button, call, createHousehold, menu, openPage, origin, person, signIn, storage } from './accountPages.ts';
import { photograph, withCamera } from './scanPicture.ts';
import { textProblems } from './textProblems.ts';

// CM-098: one browser invites, another one joins and sees the household, against the real gateway (scripts/e2e.sh).

test.use({ baseURL: origin });

const { features } = loadBrand(brandNameFromEnv());
const shots = process.env.CHECKME_E2E_SHOTS;
const member = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

/** Opens the chosen household and makes an invitation; the dialog with the link and its code stays open. */
async function invite(page: Page): Promise<string> {
  await menu(page, 'Household members');
  await button(page, 'Invite someone').click();
  return (await page.getByTestId('invitation-link').textContent()) ?? '';
}

test('one browser invites, a second one signs in, joins and sees the household', async ({ browser }) => {
  const [ana, boris] = [person('Ana'), person('Boris')];
  const first = await openPage(browser);
  await signIn(first, ana);
  const home = await createHousehold(first, 'Our home');
  const link = await invite(first);
  const token = link.split('#/join/')[1];
  expect(link).toBe(`${origin}/#/join/${token}`);
  expect(token.length).toBeGreaterThan(20);

  // Boris has never been here. No address the browser asks for has the token, nor has the page's own.
  const context = await browser.newContext({ baseURL: origin });
  const second = await context.newPage();
  const asked: string[] = [];
  context.on('request', (request) => asked.push(request.url()));
  await second.goto(link);
  await expect(second.getByRole('dialog', { name: 'Invitation to a household' })).toBeVisible();
  await expect(second.getByText(/^Sign in to see which household it is/)).toBeVisible();
  expect(second.url()).not.toContain(token);
  await second.reload(); // it is not lost
  await button(second, 'Test sign-in').click();
  await expect(second.getByRole('textbox', { name: 'Name' })).toBeVisible();
  expect(second.url()).not.toContain(token);
  await second.getByRole('textbox', { name: 'Name' }).fill(boris);
  await second.getByRole('button', { name: 'Sign in' }).click();

  await expect(second.getByText(`${ana} invites you to the household Our home.`)).toBeVisible();
  const parties = async () => ((await call(context, 'GET', '/accounts/v1/me')) as { parties: { id: string }[] }).parties.map((x) => x.id);
  expect(await parties()).toEqual([]); // nothing happens before he says so
  await button(second, 'Join').click();
  await expect(second.getByRole('heading', { name: 'Our home' })).toBeVisible();
  await expect(member(second, `${boris} (you)`)).toContainText('Member');
  await expect(member(second, ana)).toContainText('Owner');
  expect(await parties()).toEqual([home]);
  expect(second.url()).toBe(`${origin}/#/household`);
  expect(await storage(second)).not.toContain(token);
  expect(asked.filter((url) => url.includes(token))).toEqual([]);

  // Ana sees him, makes him an owner, and leaves; he sees that and is alone.
  await button(first, 'Close').click();
  await first.reload();
  await expect(first.getByText('For 19 more people')).toBeVisible();
  await button(first, `Options for ${boris}`).click();
  await first.getByRole('menuitem', { name: 'Make owner' }).click();
  await expect(member(first, boris)).toContainText('Owner');
  await button(first, 'Leave household').click();
  await first.getByRole('alertdialog').getByRole('button', { name: 'Leave household' }).click();
  await expect(first.getByLabel('Add or search')).toBeVisible();
  await button(first, 'Account').click();
  await expect(first.getByRole('menuitemradio')).toHaveCount(0);
  await second.reload();
  await expect(member(second, boris)).toContainText('Owner');
  await expect(member(second, ana)).toHaveCount(0);
});

test('someone who is removed is told so, and a withdrawn invitation is refused', async ({ browser }) => {
  const [ana, boris] = [person('Ana'), person('Boris')];
  const first = await openPage(browser);
  await signIn(first, ana);
  const home = await createHousehold(first, 'Our home');
  const link = await invite(first);
  await button(first, 'Close').click();
  const second = await openPage(browser);
  await signIn(second, boris);
  // In a page that is open already.
  await expect(second).toHaveURL(/#\/l\//);
  const before = second.url();
  await second.evaluate((hash) => (window.location.hash = hash), new URL(link).hash);
  await expect(button(second, 'Join')).toBeVisible();
  expect(second.url()).toBe(before);
  await button(second, 'Join').click();
  await expect(member(second, boris)).toBeVisible();

  await first.reload();
  await button(first, `Options for ${boris}`).click();
  await first.getByRole('menuitem', { name: 'Remove from household' }).click();
  await first.getByRole('alertdialog').getByRole('button', { name: 'Remove from household' }).click();
  await expect(member(first, boris)).toHaveCount(0);
  await expect(first.getByRole('heading', { name: 'Open invitations' })).toHaveCount(0);
  expect(await call(first.context(), 'GET', `/accounts/v1/parties/${home}/invitations`)).toEqual([]);

  await second.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(second.getByText('You are no longer a member of Our home.')).toBeVisible();
  await second.goto(link);
  await second.reload();
  await expect(second.getByText(/^This invitation is not valid\./)).toBeVisible();
});

test('a second phone scans the code of the invitation and joins', async ({ browser, playwright }) => {
  test.skip(!features.scan, 'this brand has scanning switched off');
  const [ana, boris] = [person('Ana'), person('Boris')];
  const first = await openPage(browser);
  await first.setViewportSize({ width: 360, height: 740 });
  await signIn(first, ana);
  await createHousehold(first, 'Our home');
  await invite(first);
  const code = first.getByRole('img', { name: 'QR code with the invitation' });
  await code.scrollIntoViewIfNeeded();
  await first.waitForTimeout(400); // the dialog has faded in
  const picture = await photograph(first, code);

  await withCamera(playwright, origin, picture, async (second) => {
    // Signed out: the code is read first, then he signs in.
    await second.getByRole('button', { name: 'Open list' }).click();
    await second.getByRole('button', { name: 'Scan a code' }).click();
    await expect(second.getByText(/^Sign in to see which household it is/)).toBeVisible({ timeout: 60_000 });
    await atProvider(second, boris);
    await expect(second.getByText(`${ana} invites you to the household Our home.`)).toBeVisible();
    await button(second, 'Join').click();
    await expect(member(second, `${boris} (you)`)).toContainText('Member');
  });
});

for (const { code, account, members, invite: inviteLabel, close, options, leave, notNow } of [
  { code: 'en', account: 'Account', members: 'Household members', invite: 'Invite someone', close: 'Close', options: /^Options for/, leave: 'Leave household', notNow: 'Not now' },
  { code: 'bg', account: 'Профил', members: 'Членове на домакинството', invite: 'Покани някого', close: 'Затвори', options: /^Възможности за/, leave: 'Напусни домакинството', notNow: 'Не сега' },
  { code: 'es', account: 'Cuenta', members: 'Miembros del hogar', invite: 'Invitar a alguien', close: 'Cerrar', options: /^Opciones de/, leave: 'Salir del hogar', notNow: 'Ahora no' },
]) {
  test(`the household and an invitation fit a 360 px screen in ${code}`, async ({ browser }) => {
    const owner = await openPage(browser);
    await signIn(owner, `${person('Ana')} Strawberryraspberryblackcurrantjam`);
    await createHousehold(owner, 'Grandmother and grandfather by the sea');
    const link = await invite(owner);

    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
    await context.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    const page = await context.newPage();
    const fits = async (name: string): Promise<void> => {
      await page.waitForTimeout(400); // the dialog has faded in, the menu has opened
      if (shots !== undefined && shots !== '') {
        await page.screenshot({ path: `${shots}/household-${name}-${code}.png` });
      }
      expect(await textProblems(page), name).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(360);
    };
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));

    await page.goto(link);
    await expect(button(page, 'Test sign-in')).toBeVisible();
    await fits('join-sign-in');
    await atProvider(page, `${person('Boris')} Gooseberryelderberryredcurrantjelly`);
    const join = dialog.locator('.MuiButton-contained');
    await expect(join).toBeVisible();
    await fits('join');
    await join.click();
    await expect(page.getByRole('listitem')).toHaveCount(2);
    await fits('member');

    // Made an owner by the other one.
    const [home] = ((await call(context, 'GET', '/accounts/v1/me')) as { parties: { id: string }[] }).parties;
    const { id } = (await call(context, 'GET', '/accounts/v1/me')) as { id: string };
    await call(owner.context(), 'PATCH', `/accounts/v1/parties/${home.id}/members/${id}`, { role: 'owner' });
    await page.reload();
    await expect(page.getByRole('listitem')).toHaveCount(3); // and the invitation
    await fits('owner');
    await button(page, inviteLabel).click();
    await expect(page.getByTestId('invitation-link')).toBeVisible();
    await expect(dialog.locator('svg[role="img"]')).toBeInViewport({ ratio: 1 }); // to be scanned without scrolling
    await fits('invite');
    await button(page, close).click();
    await expect(dialog).toHaveCount(0);
    for (const [index, item] of [[0, 1], [1, 0]]) {
      await page.getByRole('button', { name: options }).nth(index).click();
      await fits(`options-${index}`);
      await page.getByRole('menuitem').nth(item).click();
      await expect(dialog).toBeVisible();
      await fits(`confirm-${index}`);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }
    await button(page, leave).click();
    await fits('leave');
    await page.keyboard.press('Escape');

    await page.goto(`/#/join/${'x'.repeat(43)}`);
    await expect(dialog.getByRole('alert')).toBeVisible();
    await fits('join-invalid');
    await button(page, close).click();
    await page.evaluate(() => (window.location.hash = ''));
    await button(page, account).click();
    await expect(page.getByRole('menuitem', { name: members })).toBeVisible();
    await fits('menu');
    await expect(page.getByText(notNow)).toHaveCount(0);
  });
}
