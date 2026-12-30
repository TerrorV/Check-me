/// <reference lib="dom" />
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, goTo, openPage, origin, person, signIn } from './accountPages.ts';

// CM-129: "Spending" from made-up receipts of three months, through the gateway and the real InventoryService: what was paid, a price
// that changed, a line that is linked to an item and says how much is in a pack, "Undo", and a purchase without a receipt.
// CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory, 'this brand has the inventory section switched off');
test.skip(!process.env.CHECKME_E2E_INVENTORY, 'InventoryService is not checked out');
test.use({ timezoneId: 'Europe/Sofia' });

const pad = (part: number): string => String(part).padStart(2, '0');
/** The 10th of a month so many months ago, or today. */
function dayOf(monthsAgo: number): string {
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Sofia' }));
  const date = monthsAgo === 0 ? today : new Date(today.getFullYear(), today.getMonth() - monthsAgo, 10);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const list = (page: Page, name: string) => page.getByRole('list', { name, exact: true }).getByRole('listitem');

test('"Spending": this month and the last, a price that changed, a receipt put right, deleted and brought back, and a purchase by hand', async ({ browser }) => {
  const page = await openPage(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, person('Ana'));
  const inventory = `/parties/${await createHousehold(page, 'Our home')}/inventory/api`;
  const context = page.context();
  const picture = async (name: string): Promise<void> => {
    if (process.env.CHECKME_E2E_SHOTS !== undefined) {
      await page.waitForTimeout(400); // animations
      await page.screenshot({ path: `${process.env.CHECKME_E2E_SHOTS}/real-${name}.png`, fullPage: name === 'spending' });
    }
  };

  await goTo(page, 'Inventory');
  await page.getByRole('link', { name: 'Insights' }).click();
  await page.getByRole('tab', { name: 'Spending' }).click();
  await expect(page.getByText('No receipts yet.')).toBeVisible();
  await expect(page.getByText('Only receipts that were scanned count here.')).toBeVisible();

  const item = async (name: string): Promise<number> =>
    ((await call(context, 'POST', `${inventory}/Items`, { name, amount: 0, baseUnit: 'g', defaultConsumptionUnit: 'g' })) as { id: number }).id;
  const [butter, flour] = [await item('Butter'), await item('Flour')];
  await call(context, 'PUT', `${inventory}/insights/groups`, { groups: [{ name: 'Butter', group: 'fats' }, { name: 'APPLES', group: 'fruit' }] });
  await call(context, 'PUT', `${inventory}/insights/settings`, { enabled: true });
  const save = async (day: string, shop: string, total: number, lines: object[], currency = 'EUR'): Promise<void> => {
    const headers = { Origin: origin, 'Idempotency-Key': randomUUID() };
    const response = await context.request.post(`${inventory}/receipts`, { headers, data: { shop, day, currency, total, lines } });
    expect(response.status()).toBe(201);
  };
  const butterFor = (paid: number) => ({ name: 'BUTTER 250G', quantity: 250, unit: 'g', paid, itemId: butter });
  await save(dayOf(2), 'Sample market', 10, [{ name: 'APPLES', paid: 10 }]);
  await save(dayOf(1), 'Billa', 32.99, [butterFor(2.99), { name: 'APPLES', paid: 30 }]);
  await save(dayOf(0), 'dm', 6.28, [butterFor(3.49), { name: 'FLOUR T500', quantity: 2, unit: 'pcs', paid: 2.58 }, { name: 'BAG' }]);
  await save(dayOf(0), 'dm', 5, [{ name: 'BANITSA', paid: 5 }], 'BGN');

  await button(page, 'Refresh').click();
  const euro = page.getByRole('region', { name: 'EUR', exact: true });
  await expect(euro.getByText('26.71 EUR less than in all of last month.')).toBeVisible();
  await expect(euro.getByText('More spent last month than the month before: 32.99 EUR instead of 10.00 EUR.')).toBeVisible();
  await expect(euro.getByRole('slider', { name: 'Spent per month' })).toHaveAttribute('aria-valuetext', /: 32\.99\sEUR · 1 receipt$/);
  await expect(euro.getByRole('table', { name: 'By shop' }).getByRole('row')).toHaveText([/^ShopPaid$/, /^Billa32\.99\sEUR$/, /^Sample market10\.00\sEUR$/, /^dm6\.28\sEUR$/]);
  await expect(euro.getByRole('table', { name: 'By food group' }).getByRole('row')).toHaveText([/^Food groupPaid$/, /^Fruit40\.00/, /^Oil and butter6\.48/, /^Not sorted yet2\.58/, /^Deposits, .*0\.21/]);
  await expect(page.getByRole('region', { name: 'BGN', exact: true })).toContainText(/5\.00\sBGN/);
  await picture('spending');

  // The price that changed leads to its receipt. There the flour gets its item, and its packs a size.
  const dialog = page.getByRole('dialog');
  await list(page, 'Dearer').getByRole('button', { name: /^Butter 13\.96\sEUR\/kg, was 11\.96 at Billa in / }).click();
  await expect(dialog.getByLabel('Total (EUR)')).toHaveValue('6.28');
  await expect(dialog).toContainText(/The prices add up to 6\.07\sEUR, not to 6\.28\sEUR\./);
  await dialog.getByRole('button', { name: /^BAG/ }).click();
  await dialog.getByLabel('Price (EUR)').fill('0.21');
  await expect(dialog).not.toContainText('add up');
  await dialog.getByRole('button', { name: /^BAG/ }).click();
  await dialog.getByRole('button', { name: /^FLOUR T500/ }).click();
  await dialog.getByRole('group', { name: 'FLOUR T500' }).getByRole('combobox', { name: 'Item' }).click();
  await page.getByRole('option', { name: 'Flour' }).click();
  const pack = dialog.getByRole('group', { name: 'How much is in a pack?' });
  await pack.getByLabel('Quantity').fill('500');
  await pack.getByRole('button', { name: 'g', exact: true }).click();
  await picture('receipt');
  await button(page, 'Save').click();
  await expect(page.getByText('Receipt saved.')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await call(context, 'GET', `${inventory}/Items/${flour}/prices`)).toMatchObject({ prices: [{ shop: 'dm', paid: 2.58, unitPrice: 2.58, priceUnit: 'kg' }] });

  // Deleted, and back as it was.
  await list(page, 'Receipts').getByRole('button', { name: /^dm.*6\.28/ }).click();
  await expect(dialog.getByRole('button', { name: /^FLOUR T500/ })).toContainText('Flour');
  await button(page, 'Delete').click();
  await expect(page.getByText(/^Receipt deleted: 6\.28\sEUR at dm$/)).toBeVisible();
  await expect(list(page, 'Receipts')).toHaveCount(3);
  // Above the bar of a phone, where it can be tapped.
  await expect(async () => {
    const [message, bar] = [await button(page, 'Undo').boundingBox(), await page.locator('nav').boundingBox()];
    expect((message?.y ?? 0) + (message?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
  }).toPass({ timeout: 5_000 });
  await picture('deleted');
  await button(page, 'Undo').click();
  await expect(page.getByText(/^The receipt is back: 6\.28\sEUR at dm$/)).toBeVisible();
  await expect(list(page, 'Receipts')).toHaveCount(4);

  // On the item: the size of the pack is not asked again, and bread from the market has no receipt.
  await page.goto('/#/inventory/stock');
  await page.getByRole('list', { name: 'Items' }).getByRole('button', { name: /^Flour/ }).click();
  await expect(list(page, 'Last prices')).toHaveText([/^2\.58\sEUR\/kg.* · dm · 2\.58\sEUR for 2 pcs$/]);
  await button(page, 'Enter a purchase without a receipt').click();
  await dialog.getByLabel('Quantity').fill('5');
  await dialog.getByRole('button', { name: 'kg', exact: true }).click();
  await dialog.getByLabel('Paid (EUR)').fill('10,5');
  await picture('purchase');
  await button(page, 'Save').click();
  await expect(page.getByText('The price of Flour is saved.')).toBeVisible();
  await expect(list(page, 'Last prices').first()).toHaveText(/^2\.10\sEUR\/kg.* · entered by hand · 10\.50\sEUR for 5 kg$/);
  await expect(list(page, 'Last prices')).toHaveCount(2);
  await context.close();
});
