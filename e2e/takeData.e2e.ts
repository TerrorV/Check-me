/// <reference lib="dom" />
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, openHousehold, openPage, origin, person, signIn } from './accountPages.ts';
import { test } from './offline.ts';
import { isFine as looksFine, openCounter } from './portalPages.ts';
import { textProblems } from './textProblems.ts';
import { readZip } from './zip.ts';

// CM-142: an owner takes away everything of a household, and of a business, through the real gateway and services, and the ZIP
// file is opened; and a further household of the same owner says where the free photos are.

test.use({ baseURL: origin });

const { business, features } = loadBrand(brandNameFromEnv());
const hasInventory = features.inventory && !!process.env.CHECKME_E2E_INVENTORY;

const shots = process.env.CHECKME_E2E_SHOTS;

const title = 'Take your data with you';

/** Has the file made on the page that is open, comes back to it, and opens the file. */
async function takeAway(page: Page): Promise<Map<string, Buffer>> {
  const section = page.getByRole('region', { name: title });
  await button(page, 'Make the file').click();
  const dialog = page.getByRole('dialog', { name: title });
  await expect(dialog.getByText(/^The file gets about \d[\d.,]* kB large\./)).toBeVisible();
  await button(page, 'Start').click();
  await expect(dialog).toHaveCount(0);
  await page.reload(); // one can leave meanwhile
  await expect(section.getByText(/^The file is ready: \d[\d.,]* kB\./)).toBeVisible({ timeout: 60_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), section.getByRole('link', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^export-\d{4}-\d\d-\d\d\.zip$/);
  return readZip(await readFile(await download.path()));
}

const json = (files: Map<string, Buffer>, name: string): unknown => JSON.parse(files.get(name)?.toString('utf8') ?? 'null');

test('an owner takes the data of a household away and opens the file', async ({ browser }) => {
  const [ana, boris] = [person('Ana'), person('Boris')];
  const page = await openPage(browser);
  const context = page.context();
  await signIn(page, ana);
  const home = await createHousehold(page, 'Our home');
  const list = crypto.randomUUID();
  await call(context, 'PUT', `/accounts/v1/parties/${home}/documents/${list}`, { kind: 'list', name: 'Weekly', access: 'members', feedsInventory: false });
  await call(context, 'POST', '/api/v2/lists', { id: list });
  await page.goto(`/#/l/${list}`);
  await page.getByLabel('Add or search').fill('Мляко');
  await page.getByLabel('Add or search').press('Enter');
  await expect.poll(async () => ((await call(context, 'GET', `/api/v2/lists/${list}`)) as { items: unknown[] }).items.length).toBe(1);
  if (hasInventory) {
    await call(context, 'POST', `/parties/${home}/inventory/api/Items`, { name: 'Flour', amount: 2000, baseUnit: 'g' });
  }

  // Boris is a member: it is not his to take.
  const { token } = (await call(context, 'POST', `/accounts/v1/parties/${home}/invitations`)) as { token: string };
  const other = await openPage(browser);
  await signIn(other, boris);
  await call(other.context(), 'POST', '/accounts/v1/invitations/accept', { token });
  await other.reload();
  await openHousehold(other);
  await expect(button(other, 'Leave household')).toBeVisible();
  await expect(other.getByRole('region', { name: title })).toHaveCount(0);

  await openHousehold(page);
  const files = await takeAway(page);
  expect(files.get('README.txt')?.length).toBeGreaterThan(100);
  const party = json(files, 'party.json') as { name: string; members: { displayName: string }[] };
  expect(party.name).toBe('Our home');
  expect(party.members.map(({ displayName }) => displayName).sort()).toEqual([ana, boris].sort());
  expect(files.get('lists/001 Weekly.json')?.toString('utf8')).toContain('Мляко');
  expect(files.get('lists.csv')?.toString('utf8')).toContain('Мляко');
  if (hasInventory) {
    expect(JSON.stringify(json(files, 'inventory/items.json'))).toContain('Flour');
  }
  expect((await other.context().request.get(`/accounts/v1/parties/${home}/export/file`)).status()).toBe(403);
});

test('an owner takes the data of a business away in the portal', async ({ browser }) => {
  test.skip(business === undefined || !hasInventory, 'no portal, or InventoryService is not checked out');
  const page = await openCounter(browser, person('Ana'));
  const { id } = (await call(page.context(), 'POST', '/accounts/v1/parties', { name: 'Rye and Co', kind: 'business' })) as { id: string };
  await call(page.context(), 'POST', `/parties/${id}/inventory/api/Items`, { name: 'Roll', amount: 12, sellingPrice: 1.37 });
  await page.goto('/business/#/team');
  await page.reload();
  const files = await takeAway(page);
  expect(json(files, 'party.json')).toMatchObject({ name: 'Rye and Co', kind: 'business' });
  expect(files.get('inventory/items.csv')?.toString('utf8')).toContain('Roll');
});

test('a further household says that the free photos are in the first one', async ({ browser }) => {
  test.skip(!features.recognition || !hasInventory || !process.env.CHECKME_E2E_RECOGNITION, 'InventoryService or RecognitionService is not checked out');
  const page = await openPage(browser);
  await signIn(page, person('Ana'));
  await createHousehold(page, 'Our home');
  await page.goto('/#/inventory/recognition');
  await expect(page.getByText('2 of 2 included photos are left this month.')).toBeVisible();
  await createHousehold(page, 'Cabin');
  await page.goto('/#/inventory/recognition');
  await expect(page.getByText('There are no free photos here. They belong to your first household or business.')).toBeVisible();
  await expect(page.getByText(/next month/)).toHaveCount(0);
});

for (const code of ['en', 'bg', 'es']) {
  for (const [app, width] of [['family', 360], ['portal', 360], ['portal', 1280]] as const) {
    test(`taking the data away fits a screen of ${width} px in ${code}: ${app}`, async ({ browser }) => {
      test.skip(app === 'portal' && business === undefined, 'this brand has no portal for businesses');
      const isFine = async (name: string): Promise<void> => {
        if (app === 'portal') {
          return looksFine(page, `data-${app}-${code}-${name}`);
        }
        await page.waitForTimeout(400); // the dialog has faded in
        if (shots !== undefined && shots !== '') {
          await page.screenshot({ path: `${shots}/data-${app}-${code}-${name}-${width}.png` });
        }
        expect(await textProblems(page), name).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width);
      };
      const page = await openCounterOrHousehold(browser, app, width, code);
      const section = page.locator('section').filter({ hasText: 'ZIP' });
      await section.scrollIntoViewIfNeeded();
      await section.getByRole('button').click();
      const start = page.getByRole('dialog').locator('.MuiButton-contained');
      await expect(start).toBeEnabled();
      await isFine('size');

      // As long as it is being made.
      const status = /\/accounts\/v1\/parties\/[^/]+\/export$/;
      await page.route(status, (route) => (route.request().method() === 'GET' ? route.fulfill({ json: { id: crypto.randomUUID(), status: 'running', startedAt: new Date().toISOString() } }) : route.continue()));
      await start.click();
      await expect(section.getByRole('status')).toBeVisible();
      await section.scrollIntoViewIfNeeded();
      await isFine('running');
      await page.unroute(status);
      await expect(section.getByRole('link')).toBeVisible({ timeout: 60_000 });
      await section.scrollIntoViewIfNeeded();
      await isFine('ready');
    });
  }
}

async function openCounterOrHousehold(browser: Parameters<typeof openCounter>[0], app: 'family' | 'portal', width: number, code: string): Promise<Page> {
  const size = { viewport: { width, height: width === 360 ? 740 : 800 }, colorScheme: width === 360 ? 'dark' : 'light' } as const;
  let page: Page;
  if (app === 'portal') {
    page = await openCounter(browser, person('Ana'), size);
    await call(page.context(), 'POST', '/accounts/v1/parties', { name: 'Grandmother and grandfather by the sea', kind: 'business' });
  } else {
    page = await openPage(browser);
    await page.setViewportSize(size.viewport);
    await page.emulateMedia({ colorScheme: size.colorScheme });
    await signIn(page, person('Ana'));
    await createHousehold(page, 'Grandmother and grandfather by the sea');
  }
  await page.evaluate((language) => localStorage.setItem('checkme.language', language), code);
  await page.goto(app === 'portal' ? '/business/#/team' : '/#/household');
  await page.reload();
  return page;
}
