/// <reference lib="dom" />
import { expect, test } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';

// CM-071: the built app has the brand's features and no trace of the switched-off ones. Run the whole
// end-to-end check with `BRAND=<name> scripts/e2e.sh`; BRAND=sample is a plain checklist.

const brand = loadBrand(brandNameFromEnv());
const { inventory, scan, recognition, stores } = brand.features;
/** An InventoryService a browser still remembers; nothing listens there. */
const inventoryOrigin = 'http://127.0.0.1:9';

test('a switched-off feature has no button, no route and no requested file', async ({ page }) => {
  const requested: string[] = [];
  page.context().on('request', (request) => requested.push(request.url()));
  await page.addInitScript((baseUrl) => {
    localStorage.setItem('checkme.inventory.settings', JSON.stringify({ baseUrl, apiKey: 'left-over' }));
  }, inventoryOrigin);

  await page.goto('/');
  await expect(page).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
  const listHash = new URL(page.url()).hash;
  await expect(page.getByRole('heading', { name: brand.name })).toBeVisible();
  await expect(page.getByLabel('Add or search')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Inventory' })).toHaveCount(inventory ? 1 : 0);
  await expect(page.getByRole('button', { name: 'Barcode', exact: true })).toHaveCount(scan ? 1 : 0);
  await expect(page.getByRole('link', { name: 'Stores' })).toHaveCount(stores ? 1 : 0);
  // This server has no accounts; it answers unknown addresses with the app's page (CM-097).
  await expect(page.getByRole('button', { name: /Sign in|Account/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Household' })).toHaveCount(0);
  if (!recognition) {
    await expect(page.getByRole('button', { name: 'Scan a receipt or cart' })).toHaveCount(0);
  }

  const routes = [
    ...(inventory ? [] : ['#/inventory', '#/inventory/settings']),
    ...(recognition ? [] : ['#/inventory/recognition']),
    ...(stores ? [] : ['#/stores', '#/s/254aff23-20dd-4438-a07c-1569d28eb70e']),
  ];
  for (const route of routes) {
    // A fresh start on the old address opens the last list.
    await page.goto(`/${route}`);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`${listHash}$`));
    await expect(page.getByLabel('Add or search')).toBeVisible();
  }

  // What the page asked for, and what the service worker keeps for offline starts.
  const cached = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      urls.push(...(await (await caches.open(name)).keys()).map((request) => request.url));
    }
    return urls;
  });
  const files = [...requested, ...cached];
  expect(cached.some((url) => url.includes('/assets/index-'))).toBe(true);
  const absent: RegExp[] = [
    ...(inventory ? [] : [/InventorySection/, new RegExp(`^${inventoryOrigin}`)]),
    ...(scan ? [] : [/fallbackDetector/, /zxing/]),
    ...(recognition ? [] : [/PhotoTask/, /RecognitionSettingsScreen/]),
    ...(stores ? [] : [/StoresSection/, /\/api\/v2\/stores/]),
  ];
  for (const pattern of absent) {
    expect(files.filter((url) => pattern.test(url))).toEqual([]);
  }
});
