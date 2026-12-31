/// <reference lib="dom" />
import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, goTo, openHousehold, openPage, origin, person, signIn, storage } from './accountPages.ts';
import { newContext, setOffline, test } from './offline.ts';
import { textProblems } from './textProblems.ts';

// CM-135: the portal for businesses at /business/, next to the first app on one origin, behind the real gateway
// (scripts/e2e.sh).

const brand = loadBrand(brandNameFromEnv());
const { business } = brand;
test.skip(business === undefined, 'this brand has no portal for businesses');
const portalName = business?.name ?? '';
const shots = process.env.CHECKME_E2E_SHOTS;

const member = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });
const places = (page: Page) => page.locator('nav').getByRole('link').allTextContents();

async function openPortal(browser: Browser, options: BrowserContextOptions = {}, address = '/business/'): Promise<Page> {
  const context = await newContext(browser, { baseURL: origin, ...options });
  const page = await context.newPage();
  await page.goto(address);
  await expect(page).toHaveTitle(portalName);
  return page;
}

/** From the portal to the provider's page and back; nothing is asked of its language. */
async function signInThere(page: Page, name: string): Promise<void> {
  await button(page, 'Test sign-in').click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/business\//);
}

test('a business is made, and a second browser joins as staff', async ({ browser }) => {
  const [ana, vera] = [person('Ana'), person('Vera')];
  const first = await openPortal(browser);
  await expect(first.getByText(/^For small businesses such as a bakery/)).toBeVisible();
  await first.evaluate(() => navigator.serviceWorker.ready); // signing in has to get past it
  await signInThere(first, ana);
  await expect(first.getByText(/^You are not in a business yet\./)).toBeVisible();
  await button(first, 'New business').click();
  await first.getByRole('textbox', { name: 'Name' }).fill('Rye and Co');
  await first.getByRole('radio', { name: 'Café' }).check();
  await button(first, 'Create').click();
  await expect(first.getByRole('heading', { name: 'Today' })).toBeVisible();
  expect(await places(first)).toEqual(['Today', 'Sell', 'Make', 'Stock', 'Money', 'Team']);
  await goTo(first, 'Sell');
  await expect(first.getByText('For example: 2 coffees and a slice of cake.')).toBeVisible();
  const me = (await call(first.context(), 'GET', '/accounts/v1/me')) as { parties: { id: string; kind: string; role: string }[] };
  expect(me.parties).toMatchObject([{ name: 'Rye and Co', kind: 'business', role: 'owner' }]);

  await goTo(first, 'Team');
  await button(first, 'Invite someone').click();
  await expect(first.getByRole('radio', { name: /^Staff/ })).toBeChecked();
  await button(first, 'Make invitation').click();
  const link = (await first.getByTestId('invitation-link').textContent()) ?? '';
  const token = link.split('#/join/')[1];
  expect(link).toBe(`${origin}/business/#/join/${token}`);

  // Vera has never been here. No address the browser asks for has the token.
  const context = await newContext(browser, { baseURL: origin });
  const second = await context.newPage();
  const asked: string[] = [];
  context.on('request', (request) => asked.push(request.url()));
  await second.goto(link);
  await expect(second.getByRole('dialog', { name: 'Invitation to a business' })).toBeVisible();
  await signInThere(second, vera);
  await expect(second.getByText(`${ana} invites you to the business Rye and Co.`)).toBeVisible();
  await button(second, 'Join').click();
  await expect(button(second, 'Business: Rye and Co')).toBeVisible();
  expect(await places(second)).toEqual(['Today', 'Sell', 'Make', 'Stock', 'Team']);
  await goTo(second, 'Team');
  await expect(member(second, `${vera} (you)`)).toContainText('Staff');
  await expect(member(second, ana)).toContainText('Owner');
  await expect(button(second, 'Invite someone')).toHaveCount(0);
  expect(await storage(second)).not.toContain(token);
  expect(asked.filter((url) => url.includes(token))).toEqual([]);

  // In the first app it is where Vera works, and its lists are not hers to open.
  await second.goto('/');
  await expect(second).toHaveTitle(brand.name);
  await openHousehold(second);
  await expect(second.getByText(/^You are not in a household\./)).toBeVisible();
  await second.getByRole('list', { name: 'Where you work' }).getByRole('link', { name: /^Rye and Co/ }).click();
  await expect(button(second, 'Business: Rye and Co')).toBeVisible();

  // For Ana the first app opens on the page of the link, with the business as its household.
  await button(first, 'Close').click();
  await first.reload();
  await expect(member(first, vera)).toContainText('Staff');
  if (process.env.CHECKME_E2E_INVENTORY) {
    await call(first.context(), 'POST', `/parties/${me.parties[0].id}/inventory/api/Items`, { name: 'Flour', amount: 1, reorderThreshold: 2, reorderMode: 'suggest' });
    await goTo(first, 'Today');
    await button(first, 'Put on the list: Flour').click();
    await first.getByRole('link', { name: 'Open the list' }).click();
    await expect(first).toHaveURL(new RegExp(`^${origin}/#/l/[-0-9a-f]{36}$`));
    await expect(first.getByRole('checkbox', { name: 'Flour' })).toBeVisible();
  } else {
    await first.goto('/');
  }
  await openHousehold(first);
  await expect(first.getByRole('heading', { name: 'Rye and Co' })).toBeVisible();
  await first.getByRole('link', { name: `Open ${portalName}` }).click();
  await expect(button(first, 'Business: Rye and Co')).toBeVisible();

  // Signing out there is signing out of both.
  await goTo(first, 'Team');
  await button(first, 'Sign out').click();
  await first.getByRole('alertdialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(button(first, 'Test sign-in')).toBeVisible();
  expect(await storage(first)).not.toContain(me.parties[0].id);
  await first.goto('/');
  await openHousehold(first);
  await expect(button(first, 'Sign in')).toBeVisible();
});

test('a household goes on in the first app, and both apps start offline, each with its own worker', async ({ browser }) => {
  const name = person('Ana');
  const context = await newContext(browser, { baseURL: origin });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByLabel('Add or search')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now the first app's worker answers page loads
  await expect(page.getByLabel('Add or search')).toBeVisible();
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${origin}/sw.js`);
  await signIn(page, name);
  await call(context, 'POST', '/accounts/v1/parties', { name: 'Our home' });

  await page.goto('/business/');
  await expect(page).toHaveTitle(portalName);
  await expect(page.getByText(`Your household is in ${brand.name}: Our home.`)).toBeVisible();
  const scopes = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((x) => new URL(x.scope).pathname).sort());
  await expect.poll(scopes).toEqual(['/', '/business/']);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration('/business/'))?.active?.state)).toBe('activated');

  // A new worker of the first app takes over: what the portal keeps stays.
  const cached = () => page.evaluate(async () => Promise.all((await caches.keys()).filter((x) => x.includes('precache')).sort().map(async (x) => [new URL(x.slice(x.indexOf('http'))).pathname, (await (await caches.open(x)).keys()).length] as const)));
  const before = await cached();
  expect(before.map(([path]) => path)).toEqual(['/', '/business/']);
  await page.goto('/');
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration('/'))?.unregister());
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(cached).toEqual(before);

  await setOffline(context, true);
  await page.goto('/business/');
  await expect(page).toHaveTitle(portalName);
  await expect(page.getByText(/^You are not in a business yet\./)).toBeVisible();
  await page.goto('/');
  await expect(page).toHaveTitle(brand.name);
  await expect(page.locator('nav')).toBeVisible();
});

for (const code of ['en', 'bg', 'es']) {
  for (const [width, height] of [[360, 740], [1280, 800]]) {
    test(`the portal fits a screen of ${width} px in ${code}`, async ({ browser }) => {
      const owner = await openPage(browser);
      await signIn(owner, `${person('Ana')} Strawberryraspberryblackcurrantjam`);
      const make = async (name: string) =>
        (await call(owner.context(), 'POST', '/accounts/v1/parties', { name, kind: 'business' })) as { id: string };
      const bakery = await make('Grandmother and grandfather by the sea');
      const invite = async (role: string) =>
        ((await call(owner.context(), 'POST', `/accounts/v1/parties/${bakery.id}/invitations`, { role })) as { token: string }).token;

      const context = await newContext(browser, { baseURL: origin, viewport: { width, height }, colorScheme: width === 360 ? 'dark' : 'light' });
      await context.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
      const page = await context.newPage();
      const fits = async (name: string): Promise<void> => {
        await page.waitForTimeout(400); // the dialog has faded in, the menu has opened
        if (shots !== undefined && shots !== '') {
          await page.screenshot({ path: `${shots}/business-${name}-${width}-${code}.png` });
        }
        expect(await textProblems(page), name).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width);
      };
      const primary = page.getByRole('dialog').locator('.MuiButton-contained');

      await page.goto('/business/');
      await expect(button(page, 'Test sign-in')).toBeVisible();
      await fits('signed-out');
      await page.goto(`/business/#/join/${await invite('staff')}`);
      await page.reload();
      await expect(page.getByRole('dialog')).toBeVisible();
      await fits('join-sign-in');
      await signInThere(page, `${person('Vera')} Gooseberryelderberryredcurrantjelly`);
      await primary.click();
      await expect(page.locator('nav')).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await fits('staff');

      // Made an owner by the other one: all six places.
      const { id } = (await call(context, 'GET', '/accounts/v1/me')) as { id: string };
      await call(owner.context(), 'PATCH', `/accounts/v1/parties/${bakery.id}/members/${id}`, { role: 'owner' });
      await page.reload();
      const links = page.locator('nav').getByRole('link');
      await expect(links).toHaveCount(6);
      const bar = await page.locator('nav').boundingBox();
      expect(bar?.y === 0, 'the places are at the side').toBe(width > 360);
      for (const [i, place] of ['today', 'sell', 'make', 'stock', 'money', 'team'].entries()) {
        await links.nth(i).click();
        await expect(links.nth(i)).toHaveAttribute('aria-current', 'page');
        const own = page.getByRole('main');
        await expect(place === 'team' ? own.getByRole('listitem').first() : own.getByRole(place === 'money' ? 'tab' : 'link').first()).toBeVisible();
        await fits(place);
      }
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await fits('team-end');
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole('main').locator('.MuiButton-contained').click(); // invite
      await fits('invite-as');
      await primary.click();
      await expect(page.getByTestId('invitation-link')).toBeVisible();
      await fits('invite');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.locator('header').getByRole('button').click();
      await fits('businesses');
      await page.getByRole('menuitem').click();
      await expect(primary).toBeVisible();
      await fits('new');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);

      // Two businesses, none chosen on this device, and a household only.
      await call(context, 'POST', '/accounts/v1/parties', { name: 'Lamps', kind: 'business' });
      const forget = () => page.evaluate(() => Object.keys(localStorage).filter((x) => x.startsWith('checkme.business')).forEach((x) => localStorage.removeItem(x)));
      await forget();
      await page.goto('/business/');
      await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2);
      await fits('choose');
    });
  }
}
