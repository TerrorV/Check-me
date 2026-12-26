/// <reference lib="dom" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { height, width, writeCameraVideo } from './fakeCamera';

// CM-089: one browser shows the QR code of its list, a second one has a picture of that code as its camera, scans it
// and is on the same list, against the real API (scripts/e2e.sh).

test.skip(!loadBrand(brandNameFromEnv()).features.scan, 'this brand has scanning switched off');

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

test('a second browser scans the code the first one shows and is on the same list', async ({ page: first, playwright, baseURL }) => {
  await first.goto('/');
  await expect(first).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
  await first.getByRole('button', { name: 'Open list' }).click();
  const picture = await photograph(first, first.getByRole('img', { name: 'QR code with the link to this list' }));
  await first.getByRole('button', { name: 'Cancel' }).click();
  await expect(first.getByRole('dialog')).toHaveCount(0);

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
    const second = await (await browser.newContext({ baseURL })).newPage();
    const pageErrors: string[] = [];
    second.on('pageerror', (error) => pageErrors.push(error.message));
    await second.goto('/');
    await expect(second).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
    expect(second.url()).not.toBe(first.url());

    await second.getByRole('button', { name: 'Open list' }).click();
    await second.getByRole('button', { name: 'Scan a code' }).click();
    await expect(second).toHaveURL(first.url(), { timeout: 60_000 });
    await expect(second.getByRole('dialog')).toHaveCount(0);

    const field = first.getByLabel('Add or search');
    await field.fill('milk');
    await field.press('Enter');
    await expect(second.getByRole('checkbox', { name: 'milk', exact: true })).toBeVisible();
    expect(pageErrors).toEqual([]);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
