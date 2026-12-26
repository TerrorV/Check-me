/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { textProblems } from './textProblems.ts';

// CM-088: the QR code of a list as a phone's screen shows it, read from a picture of the whole screen like a second
// phone's camera would see it. CM-090: the same for a store.

test.use({ viewport: { width: 360, height: 740 } });

const wasm = readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'));
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } });

const languages = [
  {
    code: 'en',
    list: { open: 'Open list', name: 'QR code with the link to this list' },
    store: { open: 'Share store', name: 'QR code with the link to this store' },
  },
  {
    code: 'bg',
    list: { open: 'Отвори списък', name: 'QR код с връзката към този списък' },
    store: { open: 'Сподели магазина', name: 'QR код с връзката към този магазин' },
  },
  {
    code: 'es',
    list: { open: 'Abrir lista', name: 'Código QR con el enlace de esta lista' },
    store: { open: 'Compartir tienda', name: 'Código QR con el enlace de esta tienda' },
  },
];

/** Opens the dialog and reads its code from the screen: it holds the link shown as text, which is the page's address. */
async function readsTheCode(page: Page, { open, name }: { open: string; name: string }, linkId: string, ownSync: string): Promise<void> {
  const openButton = page.getByRole('button', { name: open });
  await expect(openButton).toBeVisible();
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await openButton.click();
  const qr = page.getByRole('img', { name });
  await expect(qr).toBeInViewport({ ratio: 1 });
  const link = await page.getByTestId(linkId).textContent();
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
  // The document's own sync may go on; nothing else is asked for.
  expect(requests.filter((url) => !url.startsWith(new URL(ownSync, page.url()).href))).toEqual([]);
}

for (const { code, list, store } of languages) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`a 360 px screen shows the list's code in ${code}, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
      await page.goto('/');
      await expect(page).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
      await readsTheCode(page, list, 'share-link', '/api/v2/lists/');
    });

    test(`a 360 px screen shows the store's code in ${code}, ${colorScheme}`, async ({ page, request }) => {
      test.skip(!loadBrand(brandNameFromEnv()).features.stores, 'this brand has the stores switched off');
      const id = crypto.randomUUID();
      const created = await request.post('/api/v2/stores', { data: { id, name: 'Corner shop' } });
      expect(created.status()).toBe(201);
      await page.emulateMedia({ colorScheme });
      await page.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
      await page.goto(`/#/s/${id}`);
      await readsTheCode(page, store, 'store-link', '/api/v2/stores/');
    });
  }
}
