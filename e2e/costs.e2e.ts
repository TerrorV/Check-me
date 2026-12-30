/// <reference lib="dom" />
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, goTo, openPage, origin, person, signIn } from './accountPages.ts';

// CM-130: what something costs to make, through the gateway and the real InventoryService: a muffin whose eggs have no price yet, and a
// printed part of 45 g of filament with other costs and a selling price; a batch with one that failed, and a sale. All made up.
// CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory, 'this brand has the inventory section switched off');
test.skip(!process.env.CHECKME_E2E_INVENTORY, 'InventoryService is not checked out');
test.use({ timezoneId: 'Europe/Sofia' });

test('what it costs to make: a muffin, a printed part, a batch with one that failed, and what is left of a sale', async ({ browser }) => {
  const page = await openPage(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, person('Ana'));
  const inventory = `/parties/${await createHousehold(page, 'Our workshop')}/inventory/api`;
  const context = page.context();
  const picture = async (name: string): Promise<void> => {
    if (process.env.CHECKME_E2E_SHOTS !== undefined) {
      await page.waitForTimeout(400); // animations
      await page.screenshot({ path: `${process.env.CHECKME_E2E_SHOTS}/real-${name}.png`, fullPage: true });
    }
  };
  const add = async (path: string, data: object): Promise<number> => ((await call(context, 'POST', `${inventory}/${path}`, data)) as { id: number }).id;
  const flour = await add('Items', { name: 'Flour', amount: 5000, baseUnit: 'g' });
  const eggs = await add('Items', { name: 'Eggs', amount: 30 });
  const filament = await add('Items', { name: 'Filament', amount: 1000, baseUnit: 'g' });
  const muffin = await add('Items', { name: 'Muffin', amount: 5 });
  const stand = await add('Items', { name: 'Phone stand', amount: 0 });
  await add('recipes', {
    ...{ name: 'Muffins', servings: 1, product: { itemId: muffin, quantity: 12, unit: 'pcs', mode: 'forStock' } },
    lines: [{ itemId: flour, quantity: 500, unit: 'g' }, { itemId: eggs, quantity: 2, unit: 'pcs' }],
  });
  const recipe = await add('recipes', {
    ...{ name: 'Phone stand', servings: 1, product: { itemId: stand, quantity: 1, unit: 'pcs', mode: 'forStock' } },
    lines: [{ itemId: filament, quantity: 45, unit: 'g' }],
  });
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Sofia' });
  const receipt = await context.request.post(`${inventory}/receipts`, {
    headers: { Origin: origin, 'Idempotency-Key': randomUUID() },
    data: {
      ...{ shop: 'Sample market', day: today, currency: 'EUR', total: 20.9 },
      lines: [{ name: 'FLOUR T500', quantity: 1, unit: 'kg', paid: 0.9, itemId: flour }, { name: 'PLA 1KG', quantity: 1, unit: 'kg', paid: 20, itemId: filament }],
    },
  });
  expect(receipt.status()).toBe(201);

  const dialog = page.getByRole('dialog');
  const cost = page.getByRole('region', { name: 'What it costs to make' });
  const parts = cost.getByRole('table', { name: 'What it costs to make' }).getByRole('row');
  const openItem = async (name: string): Promise<void> => {
    await goTo(page, 'Lists');
    await page.goto('/#/inventory/stock');
    await page.getByRole('list', { name: 'Items' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
  };
  const fits = async (): Promise<void> => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // A muffin: the eggs have no price yet, and get one there.
  await openItem('Muffin');
  await expect(cost).toContainText(/at least 0\.04\sEUR, the price of Eggs is missing/);
  await expect(parts).toHaveText([/^For 12 pcsCost$/, /^Flour 500 g0\.45\sEUR$/, /^Eggs 2 pcsno price yet$/]);
  await fits();
  await picture('cost-missing');
  await button(page, 'Enter the price of Eggs').click();
  await dialog.getByLabel('Quantity').fill('10');
  await dialog.getByLabel('Paid (EUR)').fill('2,5');
  await button(page, 'Save').click();
  await expect(page.getByText('The price of Eggs is saved.')).toBeVisible();
  await expect(cost).toContainText(/Cost per piece0\.08\sEUR/);
  await expect(cost).toContainText(/Together 0\.95\sEUR for 12 pcs\./);

  // A printed part, with other costs and a selling price.
  await openItem('Phone stand');
  await expect(cost).toContainText(/Cost per piece0\.90\sEUR/);
  await button(page, 'Enter other costs and selling price').click();
  await dialog.getByLabel('Other costs per piece (EUR)').fill('0.2');
  await dialog.getByLabel('Selling price per piece (EUR)').fill('3');
  await fits();
  await picture('cost-dialog');
  await button(page, 'Save').click();
  await expect(page.getByText('Other costs and selling price saved.')).toBeVisible();
  await expect(cost).toContainText(/Cost per piece1\.10\sEURSelling price per piece3\.00\sEURLeft per piece1\.90\sEUR \(63\.3% of the price\)/);
  await expect(parts).toHaveText([/^For 1 pcsCost$/, /^Filament 45 g0\.90\sEUR$/, /^Other costs0\.20\sEUR$/]);
  await fits();
  await picture('cost');

  // Changing what goes into it does not lose the other costs.
  await button(page, 'Change what goes into it').click();
  await dialog.getByLabel('Name').fill('Stand');
  await button(page, 'Save').click();
  await expect(page.getByText('Saved the recipe “Stand”.')).toBeVisible();
  expect(await call(context, 'GET', `${inventory}/recipes/${recipe}`)).toMatchObject({ name: 'Stand', otherCost: 0.2 });
  await expect(cost).toContainText(/Cost per piece1\.10\sEUR/);

  // Three are good and one failed.
  await button(page, 'Made a batch').click();
  await dialog.getByLabel('How many good ones (pcs)').fill('3');
  await button(page, 'Some failed').click();
  await dialog.getByLabel('How many failed (pcs)').fill('1');
  await button(page, 'Record the batch').click();
  const status = page.getByRole('status');
  await expect(status).toContainText('Used: Filament 180 g.');
  await expect(status).toContainText(/This batch cost 4\.40\sEUR: 1\.47\sEUR per good piece\. One failed piece cost 1\.10\sEUR\./);
  await fits();
  await picture('cost-batch');

  // Two are sold, and a muffin, which has no selling price.
  await page.goto('/#/inventory/deductions');
  await button(page, 'Sold').click();
  for (const name of ['Phone stand', 'Phone stand', 'Muffin']) {
    await button(page, `${name}: more`).click();
  }
  await button(page, 'Record the sale').click();
  await expect(status).toContainText(/Phone stand 2 pcs/);

  await page.goto('/#/inventory/insights/spending');
  const sales = page.getByRole('region', { name: 'What is left from sales' });
  await expect(sales).toContainText(/Sold for 6\.00\sEUR, which cost 2\.93\sEUR: 3\.07\sEUR left\./);
  await expect(sales.getByText('This is an overview, not bookkeeping and not a receipt for customers.')).toBeVisible();
  await expect(sales.getByRole('listitem')).toHaveText([
    /^Phone standSold: 2 pcsTurnover6\.00\sEURCost2\.93\sEURLeft3\.07\sEUR \(51\.\d%\)$/,
    /^MuffinUnknown: 1 pcs sold without a selling price or without a known cost\. Not counted here\.$/,
  ]);
  await fits();
  await picture('cost-sales');
  await context.close();
});
