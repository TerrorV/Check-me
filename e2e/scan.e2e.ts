import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { writeCameraVideo } from './fakeCamera';

// CM-062: scan to tick off, with a generated video as Chromium's camera, against the real API (scripts/e2e.sh).

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.scan, 'this brand has scanning switched off');

const milkCode = '4006381333931';
const breadCode = '5901234123457';

test.use({
  launchOptions: [
    async ({ browserName }, use) => {
      expect(browserName).toBe('chromium');
      const dir = mkdtempSync(join(tmpdir(), 'checkme-camera.'));
      const video = join(dir, 'camera.y4m');
      // Long enough at the start to load the barcode reader on a busy machine; the pause at the end leaves time to
      // close the scanner before the first product comes round again.
      writeCameraVideo(video, [
        { barcode: milkCode, seconds: 8 },
        { barcode: null, seconds: 4 },
        { barcode: breadCode, seconds: 3 },
        { barcode: null, seconds: 10 },
      ]);
      await use({
        args: [
          '--use-fake-ui-for-media-stream', // allows the camera; headless Chromium refuses it without
          '--use-fake-device-for-media-stream',
          `--use-file-for-fake-video-capture=${video}`,
        ],
      });
      rmSync(dir, { recursive: true, force: true });
    },
    { scope: 'worker' },
  ],
});

async function serverItems(request: APIRequestContext, listId: string): Promise<string[]> {
  const response = await request.get(`/api/v2/lists/${listId}`);
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as { items: { name: string; state: string; barcode?: string }[] };
  return items.map((item) => `${item.name} ${item.state} ${item.barcode ?? '-'}`);
}

const openScanner = (page: Page) => page.getByRole('button', { name: 'Scan', exact: true }).click();
const closeScanner = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
};

test('scanned products are ticked off; an unknown one is linked once and then known offline', async ({ page, request }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  // The milk carries its barcode, the bread has none yet.
  const listId = crypto.randomUUID();
  expect((await request.post('/api/v2/lists', { data: { id: listId } })).status()).toBe(201);
  const add = (name: string, barcode?: string) => ({
    opId: crypto.randomUUID(),
    type: 'add',
    itemId: crypto.randomUUID(),
    name,
    barcode,
  });
  const ops = [add('milk', milkCode), add('bread'), add('eggs')];
  expect((await request.post(`/api/v2/lists/${listId}/ops`, { data: { ops } })).status()).toBe(200);

  await page.goto(`/#/l/${listId}`);
  await expect(page.getByRole('checkbox', { name: 'milk' })).toBeVisible();

  // One opening of the scanner: the first product is ticked, the second can be asked about.
  await openScanner(page);
  await expect(page.getByText('Ticked off milk')).toBeVisible();
  const question = page.getByRole('dialog', { name: 'Which item is this?' });
  if (features.recognition) {
    // The camera is for photos too: nothing opens by itself in front of it (CM-122).
    await page.getByRole('button', { name: 'New barcode' }).click({ timeout: 30_000 });
  }
  await expect(question).toContainText(breadCode, { timeout: 30_000 });
  await question.getByRole('button', { name: 'bread' }).click();
  await expect(page.getByText('Ticked off bread')).toBeVisible();
  await closeScanner(page);
  await expect
    .poll(() => serverItems(request, listId))
    .toEqual([`milk done ${milkCode}`, `bread done ${breadCode}`, 'eggs outstanding -']);

  // Back on the list, then without a connection: both are known now, so nothing is asked.
  await page.getByRole('checkbox', { name: 'milk' }).click();
  await page.getByRole('checkbox', { name: 'bread' }).click();
  const backOnTheList = [`milk outstanding ${milkCode}`, `bread outstanding ${breadCode}`, 'eggs outstanding -'];
  await expect.poll(() => serverItems(request, listId)).toEqual(backOnTheList);
  await page.context().setOffline(true);
  await openScanner(page);
  await expect(page.getByText('Ticked off milk')).toBeVisible();
  await expect(page.getByText('Ticked off bread')).toBeVisible({ timeout: 30_000 });
  await closeScanner(page);
  expect(await serverItems(request, listId)).toEqual(backOnTheList);

  await page.context().setOffline(false);
  await expect
    .poll(() => serverItems(request, listId))
    .toEqual([`milk done ${milkCode}`, `bread done ${breadCode}`, 'eggs outstanding -']);
  expect(pageErrors).toEqual([]);
});
