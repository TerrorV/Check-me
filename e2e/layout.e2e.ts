/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';

// CM-076: the scanner at the width of a small phone, in every language. No text may be cut off or run into another
// one; only a real browser can tell, as jsdom has no layout.

test.skip(!loadBrand(brandNameFromEnv()).features.scan, 'this brand has scanning switched off');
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
  },
  {
    code: 'bg',
    scan: 'Отметни със сканиране',
    number: 'Баркод',
    use: 'Въведи',
    name: 'Име',
    add: 'Добави като купен',
    products: ['Прясно мляко', 'Кафе на зърна', 'Пълнозърнест ръжен хляб'],
  },
  {
    code: 'es',
    scan: 'Escanear para tachar',
    number: 'Código',
    use: 'Usar',
    name: 'Nombre',
    add: 'Añadir como comprado',
    products: ['Café en grano', 'Leche desnatada', 'Pan de molde integral'],
  },
];

/** What is wrong with the texts on screen: cut off by a box around them, or over another text. */
function textProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = [...document.querySelectorAll('[role="dialog"]')].at(-1) ?? document.body;
    const texts: { text: string; parent: Element; boxes: DOMRect[] }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim() ?? '';
      const parent = walker.currentNode.parentElement;
      // The legend is MUI's invisible copy of the label, which makes the gap in the border.
      if (parent === null || !/[\p{L}\d]/u.test(text) || parent.closest('legend') !== null) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      texts.push({ text, parent, boxes: [...range.getClientRects()] });
    }

    const problems: string[] = [];
    for (const { text, parent, boxes } of texts) {
      for (let around: Element | null = parent; around !== null; around = around.parentElement) {
        const { left, right } = around.getBoundingClientRect();
        const clips = getComputedStyle(around).overflowX !== 'visible' || around === document.documentElement;
        if (clips && boxes.some((box) => box.left < left - 0.5 || box.right > right + 0.5)) {
          problems.push(`cut off: ${text}`);
          break;
        }
      }
    }
    texts.forEach((one, i) => {
      for (const other of texts.slice(i + 1)) {
        const over = one.boxes.some((a) =>
          other.boxes.some(
            (b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4, // line boxes may touch
          ),
        );
        if (over) {
          problems.push(`over each other: ${one.text} / ${other.text}`);
        }
      }
    });
    // The number has a fixed length and is compared with the product's. A name may be longer than any field and scrolls.
    for (const input of root.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')) {
      if (input.scrollWidth > input.clientWidth) {
        problems.push(`cut off in its field: ${input.value}`);
      }
    }
    return problems;
  });
}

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
