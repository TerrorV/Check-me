/// <reference lib="dom" />
import { expect, test } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { textProblems } from './textProblems.ts';

// CM-076: the scanner at the width of a small phone, in every language. No text may be cut off or run into another
// one; only a real browser can tell, as jsdom has no layout.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.scan, 'this brand has scanning switched off');
test.use({ viewport: { width: 360, height: 740 } });

const barcode = '4006381333931';
/** Has no space to break at. */
const longWord = 'Strawberryraspberryblackcurrantjam';

const languages = [
  {
    code: 'en',
    scan: 'Scan to tick off',
    number: 'Barcode number',
    use: 'Use',
    name: 'Name',
    add: 'Add as bought',
    products: ['Wholemeal bread', 'Semi-skimmed organic milk'],
    openList: 'Open list',
    openStore: 'Open by link',
    scanCode: 'Scan a code',
  },
  {
    code: 'bg',
    scan: 'Отметни със сканиране',
    number: 'Баркод',
    use: 'Въведи',
    name: 'Име',
    add: 'Добави като купен',
    products: ['Прясно мляко', 'Кафе на зърна', 'Пълнозърнест ръжен хляб'],
    openList: 'Отвори списък',
    openStore: 'Отвори по връзка',
    scanCode: 'Сканирай QR код',
  },
  {
    code: 'es',
    scan: 'Escanear para tachar',
    number: 'Código',
    use: 'Usar',
    name: 'Nombre',
    add: 'Añadir como comprado',
    products: ['Café en grano', 'Leche desnatada', 'Pan de molde integral'],
    openList: 'Abrir lista',
    openStore: 'Abrir con enlace',
    scanCode: 'Escanear un código',
  },
];

for (const { code, scan, number, use, name, add, products } of languages) {
  test(`the scanner fits a 360 px screen in ${code}`, async ({ page }) => {
    await page.addInitScript((language) => {
      localStorage.setItem('checkme.language', language);
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotFoundError'));
    }, code);
    await page.goto('/');
    await page.getByRole('button', { name: scan }).click();
    await expect(page.getByRole('alert')).toBeVisible();

    const field = page.getByRole('textbox', { name: number });
    expect(await textProblems(page)).toEqual([]);
    for (const product of [...products, longWord]) {
      await field.fill(barcode);
      expect(await textProblems(page)).toEqual([]);
      await page.getByRole('button', { name: use, exact: true }).click();
      await page.getByRole('textbox', { name }).fill(product);
      expect(await textProblems(page)).toEqual([]);
      await page.getByRole('button', { name: add }).click();
      const line = page.getByRole('listitem').filter({ hasText: product });
      await expect(line).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(1);
      expect(await textProblems(page)).toEqual([]);
      if (product !== longWord) {
        // Undone, so that the next one asks again.
        await line.getByRole('button').click();
        await expect(line).toHaveCount(0);
      }
    }

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: longWord })).toBeVisible();
    expect(await textProblems(page)).toEqual([]);
  });
}

for (const { code, openList, openStore, scanCode } of languages) {
  for (const { of, start, open } of [
    { of: 'a list', start: '/', open: openList },
    { of: 'a store', start: '/#/stores', open: openStore },
  ]) {
    test(`scanning the code of ${of} fits a 360 px screen in ${code}`, async ({ page }) => {
      test.skip(of === 'a store' && !features.stores, 'this brand has the stores switched off');
      await page.addInitScript((language) => {
        localStorage.setItem('checkme.language', language);
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError'));
      }, code);
      await page.goto(start);
      await page.getByRole('button', { name: open }).click();
      const button = page.getByRole('button', { name: scanCode });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(await textProblems(page)).toEqual([]);
      await button.click();
      await expect(page.getByRole('alert')).toBeVisible();
      expect(await textProblems(page)).toEqual([]);
    });
  }
}
