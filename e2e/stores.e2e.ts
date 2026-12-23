/// <reference lib="dom" />
import { join } from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { textProblems } from './textProblems.ts';

// CM-082: stores against the real API: shared by link, edited offline, sections dragged with mouse and finger, and the
// screens at 360 px in every language.

test.skip(!loadBrand(brandNameFromEnv()).features.stores, 'this brand has the stores switched off');

const shots = process.env.CHECKME_E2E_SHOTS;

async function sectionsOnServer(request: APIRequestContext, storeId: string): Promise<string[]> {
  const response = await request.get(`/api/v2/stores/${storeId}`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { sections: { name: string }[] }).sections.map((section) => section.name);
}

const rows = (page: Page) => page.getByRole('list', { name: 'Sections' }).getByRole('listitem');

async function addSection(page: Page, name: string): Promise<void> {
  const field = page.getByLabel('New section');
  await field.fill(name);
  await field.press('Enter');
  await expect(field).toHaveValue('');
}

async function newStore(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Stores' }).click();
  await page.getByRole('button', { name: 'New store' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Create store' }).click();
  await expect(page).toHaveURL(/#\/s\/[0-9a-f-]{36}$/);
  return new URL(page.url()).hash.replace('#/s/', '');
}

const middle = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('not on screen');
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

async function openBrowser(browser: Browser, errors: string[]): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  return page;
}

test('two browsers share a store by its link; offline edits survive a reload and arrive later', async ({ browser, request }) => {
  const errors: string[] = [];
  const a = await openBrowser(browser, errors);
  const storeId = await newStore(a, 'Corner shop');
  for (const name of ['Bakery', 'Dairy', 'Drinks']) {
    await addSection(a, name);
  }
  await a.getByRole('button', { name: 'Share store' }).click();
  const link = (await a.getByTestId('store-link').textContent()) ?? '';
  await a.getByRole('button', { name: 'Close' }).click();
  await expect.poll(() => sectionsOnServer(request, storeId)).toEqual(['Bakery', 'Dairy', 'Drinks']);

  const b = await openBrowser(browser, errors);
  await b.goto(link);
  await expect(b.getByRole('heading', { name: 'Corner shop' })).toBeVisible();
  await expect(rows(b)).toHaveText(['Bakery', 'Dairy', 'Drinks']);
  await b.evaluate(async () => void (await navigator.serviceWorker.ready));
  await b.reload(); // from now on the service worker serves the page

  await b.context().setOffline(true);
  await b.getByRole('button', { name: 'Move Drinks up' }).click();
  await addSection(b, 'Frozen');
  await b.reload();
  await expect(rows(b)).toHaveText(['Bakery', 'Drinks', 'Dairy', 'Frozen']);
  expect(await sectionsOnServer(request, storeId)).toEqual(['Bakery', 'Dairy', 'Drinks']);

  // Meanwhile the other browser changes the same store.
  await a.getByRole('button', { name: 'Edit Bakery' }).click();
  await a.getByLabel('Name').fill('Bread');
  await a.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sectionsOnServer(request, storeId)).toEqual(['Bread', 'Dairy', 'Drinks']);

  await b.context().setOffline(false);
  const both = ['Bread', 'Drinks', 'Dairy', 'Frozen'];
  await expect(rows(b)).toHaveText(both);
  expect(await sectionsOnServer(request, storeId)).toEqual(both);

  // The first browser reads it again when it gets the focus, and asks for news only.
  const answer = a.waitForResponse((response) => response.url().endsWith(`/stores/${storeId}`));
  await a.evaluate(() => window.dispatchEvent(new Event('focus')));
  expect((await answer).status()).toBe(200);
  await expect(rows(a)).toHaveText(both);
  const nothingNew = a.waitForResponse((response) => response.url().endsWith(`/stores/${storeId}`));
  await a.evaluate(() => window.dispatchEvent(new Event('focus')));
  expect((await nothingNew).status()).toBe(304);
  expect(errors).toEqual([]);
});

test('a section is dragged with the mouse, also beyond the edge of the window', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 500 });
  const storeId = await newStore(page, 'Corner shop');
  await page.getByRole('button', { name: 'Add these sections' }).click();
  await expect(rows(page)).toHaveCount(12);
  const before = await rows(page).allTextContents();

  // Bakery over the middle of Cold cuts.
  await page.evaluate(() => window.scrollTo(0, 0));
  const from = await middle(page.getByTestId(`drag-${before[1]}`));
  const over = await middle(rows(page).nth(2));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, over.y + 5, { steps: 5 });
  await page.mouse.up();
  const swapped = [before[0], before[2], before[1], ...before.slice(3)];
  await expect(rows(page)).toHaveText(swapped);

  // The first one held at the bottom edge: the page scrolls until it is the last.
  const first = await middle(page.getByTestId(`drag-${before[0]}`));
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move(first.x, 490, { steps: 5 });
  await page.waitForFunction(() => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1);
  await page.mouse.up();
  await expect(rows(page).last()).toHaveText(before[0]);
  await expect.poll(() => sectionsOnServer(request, storeId)).toEqual([...swapped.slice(1), before[0]]);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });

  test('a section is dragged by its handle, and the page still scrolls beside it', async ({ page }) => {
    await newStore(page, 'Corner shop');
    await page.getByRole('button', { name: 'Add these sections' }).click();
    await expect(rows(page)).toHaveCount(12);
    await page.evaluate(() => window.scrollTo(0, 0));
    const before = await rows(page).allTextContents();
    const client = await page.context().newCDPSession(page);
    const swipe = async (from: { x: number; y: number }, toY: number) => {
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
        client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: from.x, y }] });
      await touch('touchStart', from.y);
      for (let step = 1; step <= 10; step++) {
        await touch('touchMove', from.y + ((toY - from.y) * step) / 10);
      }
      await touch('touchEnd', toY);
    };

    await swipe(await middle(page.getByTestId(`drag-${before[3]}`)), (await middle(rows(page).nth(1))).y - 5);
    await expect(rows(page)).toHaveText([before[0], before[3], before[1], before[2], ...before.slice(4)]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    const name = await middle(rows(page).nth(6).getByText(before[6]));
    await swipe(name, name.y - 200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    expect((await rows(page).allTextContents())[6]).toBe(before[6]);
  });
});

const languages = [
  {
    code: 'en',
    labels: { stores: 'Stores', create: 'New store', submit: 'Create store', name: 'Name', starter: 'Add these sections', field: 'New section', edit: 'Edit', remove: 'Remove section', cancel: 'Cancel', share: 'Share store', close: 'Close', more: 'More', forget: 'Forget store', back: 'Back to the stores', link: 'Open by link' },
  },
  {
    code: 'bg',
    labels: { stores: 'Магазини', create: 'Нов магазин', submit: 'Създай магазин', name: 'Име', starter: 'Добави тези секции', field: 'Нова секция', edit: 'Редактирай', remove: 'Премахни секцията', cancel: 'Отказ', share: 'Сподели магазина', close: 'Затвори', more: 'Още', forget: 'Забрави магазина', back: 'Назад към магазините', link: 'Отвори по връзка' },
  },
  {
    code: 'es',
    labels: { stores: 'Tiendas', create: 'Tienda nueva', submit: 'Crear tienda', name: 'Nombre', starter: 'Añadir estas secciones', field: 'Sección nueva', edit: 'Editar', remove: 'Quitar sección', cancel: 'Cancelar', share: 'Compartir tienda', close: 'Cerrar', more: 'Más', forget: 'Olvidar tienda', back: 'Volver a las tiendas', link: 'Abrir con enlace' },
  },
];

for (const { code, labels } of languages) {
  test(`the stores fit a 360 px screen in ${code}`, async ({ page }) => {
    // High enough that nothing scrolls: what is under the app bar would count as text over text.
    await page.setViewportSize({ width: 360, height: 1600 });
    let shot = 0;
    const check = async (): Promise<void> => {
      await page.waitForTimeout(300); // dialogs and menus fade in
      if (shots !== undefined) {
        shot += 1;
        await page.screenshot({ path: join(shots, `stores-${code}-${shot}.png`), fullPage: true });
      }
      expect(await textProblems(page)).toEqual([]);
    };
    const button = (name: string) => page.getByRole('button', { name, exact: true });

    await page.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    await page.goto('/');
    await check();
    await button(labels.stores).click();
    await expect(button(labels.link)).toBeVisible();
    await check();
    await button(labels.create).click();
    await check();
    await page.getByLabel(labels.name).fill('Кауфланд Strawberryraspberryblackcurrantjam');
    await button(labels.submit).click();
    await expect(button(labels.starter)).toBeVisible();
    await check();
    await button(labels.starter).click();
    await expect(page.getByRole('listitem')).toHaveCount(12);
    const field = page.getByLabel(labels.field);
    await field.fill('Strawberryraspberryblackcurrantjam');
    await field.press('Enter');
    await expect(page.getByRole('listitem')).toHaveCount(13);
    await field.fill('strawberryraspberryblackcurrantjam');
    await field.press('Enter');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await check();
    await page.getByRole('button', { name: new RegExp(`^${labels.edit} `) }).last().click();
    await check();
    await button(labels.remove).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await check();
    await button(labels.cancel).click();
    await button(labels.share).click();
    await check();
    await button(labels.close).click();
    await button(labels.more).click();
    await page.getByRole('menuitem', { name: labels.forget }).click();
    await check();
    await button(labels.cancel).click();
    await button(labels.back).click();
    await expect(page.getByRole('link')).toBeVisible();
    await check();
  });
}
