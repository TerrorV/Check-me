/// <reference lib="dom" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Locator, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import { height, width, writeCameraVideo } from './fakeCamera.ts';

// One browser shows a QR code, another one has a picture of it as its camera.

/** What a camera in front of `shown` sees: its picture in the middle of a grey field, as grey values. */
export async function photograph(page: Page, shown: Locator): Promise<number[]> {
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
export async function withCamera(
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
