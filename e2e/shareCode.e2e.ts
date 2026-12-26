/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { textProblems } from './textProblems.ts';

// CM-088: the QR code of a list as a phone's screen shows it, read from a picture of the whole screen like a second
// phone's camera would see it.

test.use({ viewport: { width: 360, height: 740 } });

const wasm = readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'));
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } });

const languages = [
  { code: 'en', open: 'Open list', name: 'QR code with the link to this list' },
  { code: 'bg', open: 'Отвори списък', name: 'QR код с връзката към този списък' },
  { code: 'es', open: 'Abrir lista', name: 'Código QR con el enlace de esta lista' },
];

for (const { code, open, name } of languages) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`a 360 px screen shows the list's code in ${code}, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
      await page.goto('/');
      const openButton = page.getByRole('button', { name: open });
      await expect(page).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);

      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      await openButton.click();
      const qr = page.getByRole('img', { name });
      await expect(qr).toBeInViewport({ ratio: 1 });
      const link = await page.getByTestId('share-link').textContent();
      expect(link).toBe(page.url());

      const box = await qr.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(240);
      expect(box?.height).toBe(box?.width);
      expect(await textProblems(page)).toEqual([]);
      // Once the dialog has faded in.
      await expect
        .poll(async () => {
          const screen = await page.screenshot({ animations: 'disabled' });
          return (await readBarcodes(new Uint8Array(screen), { formats: ['QRCode'] })).map((x) => x.text);
        })
        .toEqual([link]);
      // The list's own sync may go on; nothing else is asked for.
      expect(requests.filter((url) => !url.startsWith(new URL('/api/v2/lists/', page.url()).href))).toEqual([]);
    });
  }
}
