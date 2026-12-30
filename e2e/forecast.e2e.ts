/// <reference lib="dom" />
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, openLine, openPage, origin, person, signIn } from './accountPages.ts';
import { textProblems } from './textProblems.ts';

// CM-132: what is probably running out, through the gateway and the real InventoryService, at 360 px. Nobody can record
// something for a day that is over, so eight weeks of use and purchases are recorded now and then moved back in the
// household's database, of which scripts/e2e.sh names the folder. CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory, 'this brand has the inventory section switched off');
test.skip(!process.env.CHECKME_E2E_INVENTORY, 'InventoryService is not checked out');
test.use({ timezoneId: 'Europe/Sofia' });

/** Noon in Sofia, so many days ago, as the database has it. */
const ago = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString().replace(/T.*/, ' 10:00:00');
const weekday = (days: number): string =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'Europe/Sofia' }).format(new Date(Date.now() + days * 86_400_000));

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

/** The first list is on the screen of a small phone, above the bar at the bottom. */
async function showsLists(page: Page): Promise<void> {
  const [link, bar] = [await page.getByRole('link', { name: /^Groceries/ }).boundingBox(), await page.locator('nav').boundingBox()];
  expect((link?.y ?? 9999) + (link?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
}

/** A household with a list that feeds its inventory, and one that does not. */
async function openHome(page: Page) {
  const context = page.context();
  await signIn(page, person('Ana'));
  const home = await createHousehold(page, 'Our home');
  const lists = { groceries: crypto.randomUUID(), party: crypto.randomUUID() };
  for (const [name, id, feedsInventory] of [['Groceries', lists.groceries, true], ['Party', lists.party, false]] as const) {
    await call(context, 'PUT', `/accounts/v1/parties/${home}/documents/${id}`, { kind: 'list', name, access: 'members', feedsInventory });
    await call(context, 'POST', '/api/v2/lists', { id });
  }
  const inventory = `/parties/${home}/inventory/api`;
  const change = (id: string, ops: readonly object[]) =>
    call(context, 'POST', `/api/v2/lists/${id}/ops`, { ops: ops.map((op) => ({ opId: crypto.randomUUID(), ...op })) });
  const namesOn = async (id: string): Promise<string[]> =>
    ((await call(context, 'GET', `/api/v2/lists/${id}`)) as { items: { name: string }[] }).items.map(({ name }) => name);
  return { context, home, inventory, lists, change, namesOn };
}

test('eight weeks of use and purchases: what runs out is named, with a reason, and one question a day', async ({ browser }) => {
  const page = await openPage(browser);
  await page.setViewportSize({ width: 360, height: 640 });
  const { context, home, inventory, lists, change, namesOn } = await openHome(page);

  const add = async (name: string, baseUnit: string, extra: object = {}): Promise<number> =>
    ((await call(context, 'POST', `${inventory}/Items`, { name, baseUnit, amount: 0, ...extra })) as { id: number }).id;
  const record = async (item: number, quantity: number, unit: string, reason: string): Promise<number> => {
    const response = await context.request.post(`${inventory}/Items/${item}/movements`, {
      data: { quantity, unit, reason },
      headers: { Origin: origin, 'Idempotency-Key': crypto.randomUUID() },
    });
    expect(response.ok()).toBe(true);
    return ((await response.json()) as { id: number }).id;
  };
  const amountOf = async (name: string): Promise<number | undefined> =>
    ((await call(context, 'GET', `${inventory}/Items`)) as { name: string; amount: number }[]).find((x) => x.name === name)?.amount;

  // 1.5 kg of flour a week; rice was bought every week until five weeks ago; a yoghurt has to be used soon.
  const [flour, rice] = [await add('Flour', 'g'), await add('Rice', 'kg')];
  const moves = new Map<number, number>([[await record(flour, 12.6, 'kg', 'intake'), 57]]);
  for (let week = 0; week < 8; week++) {
    moves.set(await record(flour, week % 2 === 0 ? -1.4 : -1.6, 'kg', 'consumption'), 54 - 7 * week);
  }
  for (let week = 0; week < 4; week++) {
    moves.set(await record(rice, 1, 'kg', 'intake'), 57 - 7 * week);
  }
  const in5Days = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await add('Yoghurt', 'pcs', { amount: 2, expiresAt: in5Days });
  await call(context, 'PUT', `${inventory}/insights/settings`, { enabled: true });

  // One purchase from the list makes the record of which the others are copies. Butter is on the other list already.
  const milk = crypto.randomUUID();
  await change(lists.groceries, [{ type: 'add', itemId: milk, name: 'milk' }, { type: 'setState', itemId: milk, state: 'done' }]);
  await change(lists.party, [{ type: 'add', itemId: crypto.randomUUID(), name: 'Butter' }]);
  await expect.poll(async () => ((await call(context, 'GET', `${inventory}/intake?status=pending`)) as unknown[]).length, { timeout: 30_000 }).toBe(1);

  const db = new DatabaseSync(join(process.env.CHECKME_E2E_PARTIES as string, `${home}.db`), { timeout: 5_000 });
  for (const [id, days] of moves) {
    db.prepare('UPDATE StockMovements SET CreatedAt = ? WHERE Id = ?').run(ago(days), id);
  }
  db.prepare('UPDATE Items SET CreatedAt = ?').run(ago(60));
  const entry = db.prepare('SELECT * FROM IntakeEntries').get() as Record<string, SQLInputValue>;
  delete entry.Id;
  db.prepare('DELETE FROM IntakeEntries').run();
  const columns = Object.keys(entry);
  const insert = db.prepare(`INSERT INTO IntakeEntries (${columns.join()}) VALUES (${columns.map(() => '?').join()})`);
  for (const [name, every, last] of [['milk', 4, 2], ['Butter', 7, 5], ['Olive oil', 14, 1]] as const) {
    for (let days = last; days < 56; days += every) {
      insert.run(...Object.values({ ...entry, Name: name, CreatedAt: ago(days), SourceChangeId: `${name}-${days}` }));
    }
  }
  db.close();

  await openLists(page);
  const line = page.getByRole('region', { name: 'Probably running out', exact: true });
  const status = page.getByRole('status');
  await expect(line).toBeVisible();
  await expect(page.getByRole('region', { name: 'Use soon', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Our basket', exact: true })).toBeVisible();
  await expect(line.getByRole('heading')).toHaveText('Probably running out · 2'); // the butter is on a list
  await showsLists(page);
  await fits(page, 'forecast-lines');

  await openLine(page, 'Probably running out');
  const rows = line.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'milk' })).toContainText(`Around ${weekday(2)}You buy milk about every 4 days, last on ${weekday(-2)}.`);
  await expect(rows.filter({ hasText: 'Flour' })).toContainText(/(Probably tomorrow|Around \w+day)About 1\.5 kg a week, 600 g left\./);
  await fits(page, 'forecast-open');

  // With the keyboard alone: one goes on the list, and the other one is put off, and back.
  await line.getByRole('button', { name: 'Add to the list: milk' }).focus();
  await page.keyboard.press('Enter');
  await expect(status.filter({ hasText: 'Added to “Groceries”: milk.' })).toBeFocused();
  await expect(rows).toHaveCount(1);
  await expect.poll(() => namesOn(lists.groceries)).toEqual(['milk']);
  await fits(page, 'forecast-added');
  await button(page, 'Still enough: Flour').click();
  await expect(status.filter({ hasText: 'Flour does not come up here for a week.' })).toBeFocused();
  // Nothing else runs out, so the line is the question.
  const question = page.getByRole('region', { name: 'Do you still have Rice?', exact: true });
  await expect(question.getByRole('button', { name: 'A little' })).toBeVisible();
  await fits(page, 'forecast-question');
  await openLists(page);
  await expect(question).toBeVisible();
  await expect(line).toHaveCount(0);

  // The page has all of them.
  await page.goto('/#/inventory/reorder');
  await page.getByRole('main').getByRole('link', { name: 'Probably running out' }).click();
  await expect(page.getByRole('region', { name: 'In the next seven days' }).getByRole('listitem')).toHaveCount(2);
  await expect(button(page, 'On the list: milk')).toBeDisabled();
  await expect(button(page, 'On the list: Butter')).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Later' }).getByRole('listitem')).toContainText(['Olive oilIn about 2 weeks']);
  await fits(page, 'forecast-page');
  await button(page, 'Show it again: Flour').click();
  await expect(page.getByRole('region', { name: 'In the next seven days' }).getByRole('listitem')).toHaveCount(3);
  await button(page, 'Options for Olive oil').click();
  await fits(page, 'forecast-menu');
  await page.getByRole('menuitem', { name: 'Do not ask about this' }).click();
  await expect(page.getByRole('region', { name: 'Not asked about' }).getByRole('listitem')).toContainText(['Olive oil']);

  // "No questions" closes the question; without it, it is there again, and an answer settles it for the day.
  await page.goto('/#/household');
  const noQuestions = page.getByRole('switch', { name: 'No questions' });
  await noQuestions.click();
  await expect(noQuestions).toBeChecked();
  await fits(page, 'forecast-switch');
  await openLists(page);
  await openLine(page, 'Probably running out');
  await expect(rows).toHaveCount(1);
  await expect(page.getByText('Do you still have Rice?')).toHaveCount(0);
  await page.goto('/#/household');
  await noQuestions.click();
  await expect(noQuestions).not.toBeChecked();
  await openLists(page);
  await openLine(page, 'Probably running out');
  await fits(page, 'forecast-with-question');
  expect(await amountOf('Rice')).toBe(4);
  await line.getByRole('group', { name: 'Do you still have Rice?' }).getByRole('button', { name: 'None' }).click();
  await expect(status.filter({ hasText: 'Noted: Rice, “None”.' })).toBeFocused();
  expect(await amountOf('Rice')).toBe(0);
  await openLists(page);
  await openLine(page, 'Probably running out');
  await expect(page.getByText('Do you still have Rice?')).toHaveCount(0);
});

const languages = {
  en: ['Probably running out', 'Use soon', 'Our basket'],
  bg: ['Вероятно свършва', 'Използвай скоро', 'Нашата кошница'],
  es: ['Quizá se acabe', 'Usar pronto', 'Nuestra cesta'],
} as const;

for (const [language, titles] of Object.entries(languages)) {
  test(`what runs out fits a phone 360 px wide in ${language}`, async ({ browser }) => {
    const page = await openPage(browser);
    await page.setViewportSize({ width: 360, height: 640 });
    const { inventory, context } = await openHome(page);
    const day = (days: number): string => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Sofia' });
    const item = (name: string, days: number | null, extra: object = {}) => ({
      ...{ key: `name-${name}`, itemId: null, name, kind: days === null ? 'none' : 'purchases', isOut: false, off: false, snoozedUntil: null, use: null },
      purchases: days === null ? null : { count: 13, last: day(-21), days: 28.5 },
      ...(days === null ? {} : { runsOutOn: day(days), earliest: day(Math.round(days / 2)), latest: day(days * 2) }),
      ...extra,
    });
    const use = { weeks: 8, averagePerWeek: 1234.5, spreadPerWeek: 100, unit: 'g' };
    const long = 'Wholegrain sourdough bread with sunflower seeds';
    const items = [
      item(long, 3, { key: 'item-1', itemId: 1, kind: 'use', use, purchases: null }),
      item('Strawberryraspberryblackcurrantjam', 6),
      item('Milk', 6, { isOut: true }),
      item('Semi-skimmed organic milk', 7),
      item('Olive oil', 20),
      item('Dishwasher tablets', 90, { key: 'item-2', itemId: 2, kind: 'use', use: { ...use, unit: 'pcs', averagePerWeek: 0.25 }, purchases: null }),
      item(`${long} and pumpkin seeds`, 10, { snoozedUntil: day(6) }),
      item('Tea', 10, { off: true }),
      ...['Salt', 'Pepper'].map((name) => item(name, null)),
    ];
    await call(context, 'POST', `${inventory}/Items`, { name: long, amount: 1234.5, baseUnit: 'g', expiresAt: day(2) });
    await context.route('**/inventory/api/forecast?*', (route) => route.fulfill({ json: { items, ask: { itemId: 1, name: long, lastRecorded: day(-40) } } }));
    await context.route('**/insights/settings', (route) => route.fulfill({ json: { enabled: true } }));
    await context.route('**/insights/basket?*', (route) => route.fulfill({ json: { weeks: [], weeksWithPurchases: 2, unsorted: [] } }));
    await page.evaluate((chosen) => localStorage.setItem('checkme.language', chosen), language);

    await openLists(page);
    for (const title of titles) {
      await expect(page.getByRole('region', { name: title, exact: true })).toBeVisible();
    }
    await showsLists(page);
    await fits(page, `${language}-forecast-lines`);
    const line = await openLine(page, titles[0]);
    await expect(line.getByRole('listitem')).toHaveCount(3);
    await page.setViewportSize({ width: 360, height: 1200 });
    await fits(page, `${language}-forecast-open`);
    await line.getByRole('listitem').first().locator('button[aria-haspopup="menu"]').click();
    await fits(page, `${language}-forecast-menu`);
    await page.keyboard.press('Escape');
    await openLine(page, titles[1]);
    await expect(line.getByRole('listitem')).toHaveCount(0);

    await page.goto('/#/inventory/forecast');
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(8);
    await page.setViewportSize({ width: 360, height: 2400 }); // the whole page: scrolled, texts are under the app bar
    await fits(page, `${language}-forecast-page`);
    await page.goto('/#/household');
    await expect(page.getByRole('switch')).toBeVisible();
    await fits(page, `${language}-forecast-switch`);
    await page.goto('/#/inventory/reorder');
    await expect(page.locator('main a[href="#/inventory/forecast"]')).toBeVisible();
    await fits(page, `${language}-forecast-reorder`);
  });
}
