/// <reference lib="dom" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { height, width, writeCameraVideo } from './fakeCamera';
import { textProblems } from './textProblems.ts';

// CM-089: one browser shows the QR code of its list, a second one has a picture of that code as its camera, scans it
// and is on the same list, against the real API (scripts/e2e.sh). CM-090: the same for a store, and a code of the other
// kind than the one asked for.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.scan, 'this brand has scanning switched off');

const shots = process.env.CHECKME_E2E_SHOTS;

/** What a camera in front of `shown` sees: its picture in the middle of a grey field, as grey values. */
async function photograph(page: Page, shown: Locator): Promise<number[]> {
  const png = (await shown.screenshot({ animations: 'disabled' })).toString('base64');
  return page.evaluate(
    async ({ png, width, height }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (context === null) {
        throw new Error('No 2D canvas');
      }
      context.fillStyle = '#888';
      context.fillRect(0, 0, width, height);
      context.drawImage(image, Math.floor((width - image.width) / 2), Math.floor((height - image.height) / 2));
      const { data } = context.getImageData(0, 0, width, height);
      return Array.from({ length: width * height }, (_, i) => Math.round((data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3));
    },
    { png, width, height },
  );
}

/** Runs `check` with the start page of a second browser that has `picture` as its camera. */
async function withCamera(
  playwright: PlaywrightWorkerArgs['playwright'],
  baseURL: string | undefined,
  picture: number[],
  check: (page: Page) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'checkme-camera.'));
  const video = join(dir, 'camera.y4m');
  writeCameraVideo(video, [{ barcode: null, picture, seconds: 2 }]);
  // The camera's video is a start option of the browser, so the second one cannot be a context of the first.
  const browser = await playwright.chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${video}`,
    ],
  });
  try {
    const page = await (await browser.newContext({ baseURL, viewport: { width: 360, height: 740 }, colorScheme: 'dark' })).newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto('/');
    await expect(page).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
    await check(page);
    expect(pageErrors).toEqual([]);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The message on a small phone. */
async function fits(page: Page, name: string): Promise<void> {
  expect(await textProblems(page)).toEqual([]);
  if (shots !== undefined) {
    await page.screenshot({ path: join(shots, `scan-${name}.png`), animations: 'disabled' });
  }
}

/** Opens a new list and gives a picture of its code. */
async function photographList(page: Page): Promise<number[]> {
  await page.goto('/');
  await expect(page).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Open list' }).click();
  const picture = await photograph(page, page.getByRole('img', { name: 'QR code with the link to this list' }));
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  return picture;
}

test('a second browser scans the code the first one shows and is on the same list', async ({ page: first, playwright, baseURL }) => {
  const picture = await photographList(first);
  await withCamera(playwright, baseURL, picture, async (second) => {
    expect(second.url()).not.toBe(first.url());
    await second.getByRole('button', { name: 'Open list' }).click();
    await second.getByRole('button', { name: 'Scan a code' }).click();
    await expect(second).toHaveURL(first.url(), { timeout: 60_000 });
    await expect(second.getByRole('dialog')).toHaveCount(0);

    const field = first.getByLabel('Add or search');
    await field.fill('milk');
    await field.press('Enter');
    await expect(second.getByRole('checkbox', { name: 'milk', exact: true })).toBeVisible();
  });
});

test.describe('stores', () => {
  test.skip(!features.stores, 'this brand has the stores switched off');

  test("a store's code opens the store, also where a list is expected", async ({ page: first, playwright, baseURL }) => {
    await first.goto('/#/stores');
    await first.getByRole('button', { name: 'New store' }).click();
    await first.getByLabel('Name').fill('Corner shop');
    await first.getByRole('button', { name: 'Create store' }).click();
    await expect(first).toHaveURL(/#\/s\/[0-9a-f-]{36}$/);
    const storeUrl = first.url();
    const api = `/api/v2/stores/${new URL(storeUrl).hash.replace('#/s/', '')}`;
    await expect.poll(async () => (await first.request.get(api)).status()).toBe(200);
    await first.getByRole('button', { name: 'Share store' }).click();
    const picture = await photograph(first, first.getByRole('img', { name: 'QR code with the link to this store' }));

    await withCamera(playwright, baseURL, picture, async (second) => {
      const shop = second.getByRole('heading', { name: 'Corner shop' });
      const told = second.getByText('That was the code of a store, not of a list, so the store opens instead.');
      await second.getByRole('button', { name: 'Stores' }).click();
      await second.getByRole('button', { name: 'Open by link' }).click();
      await second.getByRole('button', { name: 'Scan a code' }).click();
      await expect(second).toHaveURL(storeUrl, { timeout: 60_000 });
      await expect(shop).toBeVisible();
      await expect(second.getByRole('dialog')).toHaveCount(0);
      await expect(told).toHaveCount(0);

      await second.getByRole('button', { name: 'Back to the stores' }).click();
      await second.getByRole('button', { name: 'Back to the shopping list' }).click();
      await second.getByRole('button', { name: 'Open list' }).click();
      await second.getByRole('button', { name: 'Scan a code' }).click();
      await expect(second).toHaveURL(storeUrl, { timeout: 60_000 });
      await expect(shop).toBeVisible();
      await expect(told).toBeVisible();
      await fits(second, 'store-instead');
    });
  });

  test("a list's code opens the list where a store is expected", async ({ page: first, playwright, baseURL }) => {
    const picture = await photographList(first);
    await withCamera(playwright, baseURL, picture, async (second) => {
      await second.getByRole('button', { name: 'Stores' }).click();
      await second.getByRole('button', { name: 'Open by link' }).click();
      await second.getByRole('button', { name: 'Scan a code' }).click();
      await expect(second).toHaveURL(first.url(), { timeout: 60_000 });
      await expect(second.getByLabel('Add or search')).toBeVisible();
      await expect(second.getByText('That was the code of a list, not of a store, so the list opens instead.')).toBeVisible();
      await fits(second, 'list-instead');
    });
  });
});
