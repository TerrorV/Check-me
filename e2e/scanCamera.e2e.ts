/// <reference lib="dom" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, openLists, origin, person, signIn } from './accountPages.ts';
import { writeCameraVideo } from './fakeCamera.ts';
import { textProblems } from './textProblems.ts';

// CM-122: a barcode and then a receipt without leaving the camera. The generated video shows a product of the list, one that
// nobody knows, and then a receipt with a number of its own, for the rest of the test. The photo goes through the real
// gateway and InventoryService to RecognitionService, whose fake engine sees "Sample apples" and, as a guess, "Sample pasta" in
// everything. At 360 px in every language. CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory || !features.recognition || !features.scan, 'this brand has scanning or photo recognition switched off');
test.skip(!process.env.CHECKME_E2E_RECOGNITION, 'InventoryService or RecognitionService is not checked out');

const applesCode = '4006381333931';
const newCode = '5901234123457';
const receiptCode = '9801234567892';

test.use({
  launchOptions: [
    async ({ browserName }, use) => {
      expect(browserName).toBe('chromium');
      const dir = mkdtempSync(join(tmpdir(), 'checkme-camera.'));
      const video = join(dir, 'camera.y4m');
      writeCameraVideo(video, [
        { barcode: applesCode, seconds: 10 }, // the barcode reader has to load first
        { barcode: null, seconds: 1 },
        { barcode: newCode, seconds: 3 },
        { barcode: receiptCode, seconds: 120 },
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

const languages = {
  en: {
    scan: 'Scan',
    hint: 'Show a barcode to tick it off, or take a photo of a product, a receipt or a cart.',
    take: 'Take a photo',
    type: 'Type a barcode number',
    number: 'Barcode number',
    close: 'Close',
    ticked: 'Ticked off Sample apples',
    undo: 'Undo Sample apples',
    fresh: 'New barcode',
    check: 'Is this right?',
    already: 'Already ticked off. Tick it here only if you bought it again.',
    confirm: 'Confirm (1)',
  },
  bg: {
    scan: 'Сканирай',
    hint: 'Покажи баркод, за да отметнеш продукта, или снимай продукт, касов бон или количка.',
    take: 'Направи снимка',
    type: 'Въведи номера на баркод',
    number: 'Баркод',
    close: 'Затвори',
    ticked: 'Отметнато: Sample apples',
    undo: 'Отмени: Sample apples',
    fresh: 'Нов баркод',
    check: 'Така ли е?',
    already: 'Вече е сред отметнатите. Отметни го тук само ако е купен отново.',
    confirm: 'Потвърди (1)',
  },
  es: {
    scan: 'Escanear',
    hint: 'Enseña un código de barras para tachar el producto, o haz una foto de un producto, un ticket o un carrito.',
    take: 'Hacer una foto',
    type: 'Escribir el número del código',
    number: 'Código',
    close: 'Cerrar',
    ticked: 'Tachado: Sample apples',
    undo: 'Deshacer: Sample apples',
    fresh: 'Código nuevo',
    check: '¿Es correcto?',
    already: 'Ya está entre los tachados. Márcalo aquí solo si lo has comprado otra vez.',
    confirm: 'Confirmar (1)',
  },
} as const;

for (const [language, t] of Object.entries(languages)) {
  test(`a barcode and then a receipt without leaving the camera in ${language}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    const page: Page = await context.newPage();
    const fits = async (step: string): Promise<void> => {
      const shots = process.env.CHECKME_E2E_SHOTS;
      if (shots !== undefined) {
        await page.waitForTimeout(400); // animations
        await page.screenshot({ path: `${shots}/${language}-scan-${step}.png` });
      }
      await expect(async () => expect(await textProblems(page)).toEqual([])).toPass({ timeout: 3_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${step}: wider than the screen`).toBe(360);
    };
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await signIn(page, person('Scarlett'));
    await createHousehold(page, 'Home');
    await openLists(page);
    await button(page, 'New list').click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Groceries');
    await button(page, 'Create').click();
    await page.getByLabel('Add or search').fill('Sample tea');
    await page.getByLabel('Add or search').press('Enter');
    await expect(page.getByRole('checkbox', { name: 'Sample tea' })).not.toBeChecked();
    const listId = new URL(page.url()).hash.slice('#/l/'.length);
    const add = { opId: crypto.randomUUID(), type: 'add', itemId: crypto.randomUUID(), name: 'Sample apples', barcode: applesCode };
    await call(context, 'POST', `/api/v2/lists/${listId}/ops`, { ops: [add] });
    await page.evaluate((chosen) => localStorage.setItem('checkme.language', chosen), language);
    await page.reload();
    const apples = page.getByRole('checkbox', { name: 'Sample apples', includeHidden: true });
    await expect(apples).not.toBeChecked();
    await fits('1-list');

    // The first tap. The barcode takes none.
    await button(page, t.scan).click();
    const camera = page.getByRole('dialog', { name: t.scan });
    await expect(camera.getByRole('status')).toHaveText(t.hint);
    await expect(camera.getByText(t.ticked)).toBeVisible({ timeout: 30_000 });
    await expect(button(page, t.undo)).toBeInViewport({ ratio: 1 });
    await expect(apples).toBeChecked();
    await fits('2-ticked');

    // An unknown one leaves a note, which goes away by itself; the shutter stays free.
    const note = button(page, t.fresh);
    await expect(note).toBeInViewport({ ratio: 1, timeout: 30_000 });
    await fits('3-new');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    const shutter = button(page, t.take);
    for (const name of [t.take, t.type, t.close, t.undo]) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
      await expect(button(page, name)).toBeEnabled();
    }
    await expect(note).toHaveCount(0);

    // A number can be typed.
    await button(page, t.type).click();
    await expect(page.getByRole('textbox', { name: t.number })).toBeFocused();
    await fits('4-number');
    await page.goBack();
    await expect(page.getByRole('textbox', { name: t.number })).toHaveCount(0);

    // The number on the receipt is no product. The second tap is the photo, in which the apples are not counted again.
    await expect(note).toHaveCount(0);
    await shutter.click();
    const sheet = page.getByRole('dialog', { name: t.check });
    await expect(sheet.getByRole('checkbox', { name: /^Sample/ })).toHaveCount(2);
    await expect(sheet.getByRole('checkbox', { name: /^Sample apples/ })).not.toBeChecked();
    await expect(sheet.getByText(t.already)).toBeVisible();
    await fits('5-sheet');
    await sheet.getByRole('checkbox', { name: /^Sample pasta/ }).click();
    await sheet.getByRole('button', { name: t.confirm }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: 'Sample pasta' })).toBeChecked();
    await expect(apples).toBeChecked();
    await expect(page.getByRole('checkbox', { name: /^Sample apples/ })).toHaveCount(1);
    await expect(page.getByRole('checkbox', { name: 'Sample tea' })).not.toBeChecked();
    await context.close();
  });
}
