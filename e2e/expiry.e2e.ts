/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, openLine, openPage, person, signIn } from './accountPages.ts';
import { textProblems } from './textProblems.ts';

// CM-131: best-before dates, through the gateway and the real InventoryService, at 360 px: two purchases of the same milk are put
// away with two dates, "Use soon" on the page with the lists takes the older one first, and the rest is thrown away.
// CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory, 'this brand has the inventory section switched off');
test.skip(!process.env.CHECKME_E2E_INVENTORY, 'InventoryService is not checked out');
test.use({ timezoneId: 'Europe/Sofia' });

const languages = {
  en: { title: 'Use soon', used: 'Used it', discard: 'Thrown away' },
  bg: { title: 'Използвай скоро', used: 'Използвано', discard: 'Изхвърлено' },
  es: { title: 'Usar pronto', used: 'Usado', discard: 'Tirado' },
} as const;

/** So many days from today in Sofia. */
const day = (days: number): string => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Sofia' });
const shown = (days: number): string =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'Europe/Sofia' }).format(new Date(Date.now() + days * 86_400_000));

async function fits(page: Page, name: string): Promise<void> {
  if (process.env.CHECKME_E2E_SHOTS !== undefined) {
    await page.waitForTimeout(400); // animations
    await page.screenshot({ path: `${process.env.CHECKME_E2E_SHOTS}/real-${name}.png`, fullPage: true });
  }
  await expect(async () => expect(await textProblems(page)).toEqual([])).toPass({ timeout: 3_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
}

async function openLists(page: Page): Promise<void> {
  await page.goto('/#/lists');
  await page.reload();
  await expect(page.getByRole('link', { name: /^Groceries/ })).toBeVisible();
}

test('two purchases with two dates: what is used is of the older one', async ({ browser }) => {
  const page = await openPage(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  const context = page.context();
  await signIn(page, person('Ana'));
  const home = await createHousehold(page, 'Our home');
  const inventory = `/parties/${home}/inventory/api`;
  const list = crypto.randomUUID();
  await call(context, 'PUT', `/accounts/v1/parties/${home}/documents/${list}`, { kind: 'list', name: 'Groceries', access: 'members', feedsInventory: true });
  await call(context, 'POST', '/api/v2/lists', { id: list });
  const portions = async (name: string): Promise<unknown> =>
    ((await call(context, 'GET', `${inventory}/Items`)) as { name: string; portions: unknown }[]).find((x) => x.name === name)?.portions;
  const soon = page.getByRole('region', { name: 'Use soon' });
  const status = page.getByRole('status');
  const dialog = page.getByRole('dialog');
  const spans = (name: string) => page.getByRole('region', { name }).getByRole('group', { name: 'Best before (optional)' }).getByRole('button');

  /** Ticks it off, the so manieth one on the list, and waits until it is to be put away. */
  const buy = async (name: string, count: number): Promise<void> => {
    await page.goto(`/#/l/${list}`);
    const field = page.getByLabel('Add or search');
    await field.fill(name);
    await field.press('Enter');
    await page.getByRole('checkbox', { name, exact: true }).click();
    await expect(button(page, `Done (${count})`)).toBeVisible();
    await expect
      .poll(async () => ((await call(context, 'GET', `${inventory}/intake?status=pending`)) as unknown[]).length, { timeout: 30_000 })
      .toBe(1);
    await page.goto('/#/inventory');
    await page.reload();
    await page.getByRole('region', { name }).getByLabel('Quantity').fill('2');
  };

  // The first one is the one that keeps longer. Nothing is in stock yet, so there is no last time.
  await buy('milk', 1);
  await expect(spans('milk')).toHaveText(['3 days', 'A week', 'A month', 'A date']);
  await spans('milk').nth(1).click();
  await expect(page.getByText(`best before ${shown(7)} (in 7 days)`)).toBeVisible();
  await fits(page, 'expiry-put-away');
  await button(page, 'Put away').click();
  await expect(status).toContainText('Put away milk: 2 pcs.');

  // Another milk, which goes with the first.
  await buy('fresh milk', 2);
  await page.getByRole('combobox', { name: 'Item' }).click();
  await page.getByRole('option', { name: 'milk', exact: true }).click();
  await expect(spans('fresh milk')).toHaveText(['A week, as last time', '3 days', 'A month', 'A date']);
  await spans('fresh milk').nth(3).click();
  await page.getByLabel('Best before', { exact: true }).fill(day(1));
  await fits(page, 'expiry-put-away-date');
  await button(page, 'Put away').click();
  await expect(status).toContainText('Put away milk: 2 pcs.');
  expect(await portions('milk')).toEqual([{ expiresAt: day(1), amount: 2 }, { expiresAt: day(7), amount: 2 }]);

  await openLists(page);
  await openLine(page, 'Use soon');
  await expect(soon.getByRole('link')).toHaveText([`milk2 pcs · best before ${shown(1)} (tomorrow)2 pcs · best before ${shown(7)} (in 7 days)`]);
  await fits(page, 'expiry-card');

  // With the keyboard alone: one of the older two is used, and the newer ones stay.
  const used = soon.getByRole('button', { name: 'Used it: milk', exact: true });
  await soon.getByRole('link').focus();
  await page.keyboard.press('Tab');
  await expect(used).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Used it: milk' })).toBeVisible();
  const howMuch = dialog.getByLabel('How much (pcs)');
  await expect(howMuch).toHaveValue('2');
  await fits(page, 'expiry-used');
  await howMuch.fill('1');
  await page.keyboard.press('Enter');
  await expect(status.filter({ hasText: 'Used: milk, 1 pcs.' })).toBeFocused();
  expect(await portions('milk')).toEqual([{ expiresAt: day(1), amount: 1 }, { expiresAt: day(7), amount: 2 }]);
  await expect(soon.getByRole('link')).toHaveText([new RegExp(`^milk1 pcs · best before ${shown(1)}`)]);

  // The other one of them is thrown away.
  await button(page, 'Thrown away: milk').click();
  await button(page, 'Record').click();
  await expect(status.filter({ hasText: 'Thrown away: milk, 1 pcs.' })).toBeFocused();
  expect(await portions('milk')).toEqual([{ expiresAt: day(7), amount: 2 }]);
  await expect(soon.getByRole('link')).toHaveText([`milk2 pcs · best before ${shown(7)} (in 7 days)`]);
  await fits(page, 'expiry-card-after');

  // The item says the same, and "back" leads to the lists again.
  await soon.getByRole('link').click();
  await expect(page.getByRole('list', { name: 'Best before' }).getByRole('listitem')).toHaveText([`${shown(7)} (in 7 days): 2 pcs`]);
  await expect(page.getByRole('list', { name: 'History' })).toContainText(/Thrown away .1 pcs/);
  await fits(page, 'expiry-item');
  await page.goBack();
  await openLine(page, 'Use soon');

  // Nothing is left, so there is no line.
  await button(page, 'Used it: milk').click();
  await button(page, 'Record').click();
  await expect(status.filter({ hasText: 'Used: milk, 2 pcs.' })).toBeVisible();
  await expect(soon).toHaveCount(0);
  await openLists(page);
  await expect(soon).toHaveCount(0);
});

for (const [language, words] of Object.entries(languages)) {
  test(`“Use soon” fits a phone 360 px wide in ${language}`, async ({ browser }) => {
    const page = await openPage(browser);
    await page.setViewportSize({ width: 360, height: 740 });
    const context = page.context();
    await signIn(page, person('Ana'));
    const home = await createHousehold(page, 'Our home');
    const inventory = `/parties/${home}/inventory/api`;
    const list = crypto.randomUUID();
    await call(context, 'PUT', `/accounts/v1/parties/${home}/documents/${list}`, { kind: 'list', name: 'Groceries', access: 'members', feedsInventory: false });
    await call(context, 'POST', '/api/v2/lists', { id: list });
    const { id: location } = (await call(context, 'POST', `${inventory}/Locations`, { name: 'Refrigerator in the summer kitchen' })) as { id: number };
    for (const [name, days] of [['Wholegrain sourdough bread with sunflower seeds', -2], ['Milk', 0], ['Yoghurt', 5], ['Eggs', 7]] as const) {
      await call(context, 'POST', `${inventory}/Items`, { name, amount: 1234.5, baseUnit: 'g', expiresAt: day(days), locations: [{ id: location }] });
    }
    await page.evaluate((chosen) => localStorage.setItem('checkme.language', chosen), language);
    await openLists(page);
    const card = await openLine(page, words.title);
    await expect(card.getByRole('link')).toHaveCount(3);
    await fits(page, `${language}-expiry-card`);
    await card.getByRole('button').last().click();
    await expect(card.getByRole('link')).toHaveCount(4);
    for (const action of [words.used, words.discard]) {
      await card.getByRole('button', { name: new RegExp(`^${action}`) }).first().click();
      await page.getByRole('dialog').getByRole('textbox').fill('1,2345');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog').getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
      await fits(page, `${language}-expiry-${action === words.used ? 'used' : 'discard'}`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await fits(page, `${language}-expiry-unsaved`);
      await page.getByRole('alertdialog').getByRole('button').nth(1).click(); // do not save
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  });
}
