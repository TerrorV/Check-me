/// <reference lib="dom" />
import { join } from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { textProblems } from './textProblems.ts';

// CM-082: stores against the real API: shared by link, edited offline, sections dragged with mouse and finger, and the
// screens at 360 px in every language. CM-083: a list grouped by the sections of the store the user is in.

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

/** The outstanding items as "Section: item, item", from top to bottom. */
async function groups(page: Page): Promise<string[]> {
  const lists = page.getByRole('region', { name: 'Outstanding' }).getByRole('list');
  return lists.evaluateAll((all) =>
    all.map((list) => {
      const heading = document.getElementById(list.getAttribute('aria-labelledby') ?? '')?.textContent;
      return `${heading}: ${[...list.querySelectorAll('[role="checkbox"]')].map((x) => x.textContent).join(', ')}`;
    }),
  );
}

async function pickStore(page: Page, label: string, name: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

async function addItem(page: Page, name: string, label = 'Add or search'): Promise<void> {
  const field = page.getByLabel(label);
  await field.fill(name);
  await field.press('Enter');
  await expect(field).toHaveValue('');
}

test('one browser places an item, the other one sees it grouped, also offline', async ({ browser, request }) => {
  const errors: string[] = [];
  const a = await openBrowser(browser, errors);
  const storeId = await newStore(a, 'Corner shop');
  for (const name of ['Bakery', 'Dairy', 'Drinks']) {
    await addSection(a, name);
  }
  await expect.poll(() => sectionsOnServer(request, storeId)).toEqual(['Bakery', 'Dairy', 'Drinks']);
  await a.getByRole('button', { name: 'Back to the stores' }).click();
  await a.getByRole('button', { name: 'Back to the shopping list' }).click();
  await expect(a).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
  const listHash = new URL(a.url()).hash;
  for (const name of ['tea', 'milk', 'bread']) {
    await addItem(a, name);
  }
  await pickStore(a, 'Store you are in', 'Corner shop');
  await expect.poll(() => groups(a)).toEqual(['Unsorted: tea, milk, bread']);

  // The other browser gets the store by its link and is on the same list.
  const b = await openBrowser(browser, errors);
  await b.goto(`/#/s/${storeId}`);
  await expect(b.getByRole('heading', { name: 'Corner shop' })).toBeVisible();
  await b.goto(`/${listHash}`);
  await pickStore(b, 'Store you are in', 'Corner shop');
  await expect.poll(() => groups(b)).toEqual(['Unsorted: tea, milk, bread']);

  const place = async (page: Page, item: string, section: string): Promise<void> => {
    await page.getByRole('button', { name: `Choose a section for ${item}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: section }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  const placedOnServer = async (): Promise<string[]> => {
    const store = (await (await request.get(`/api/v2/stores/${storeId}`)).json()) as { placements: { name: string }[] };
    return store.placements.map((x) => x.name).sort();
  };
  await place(a, 'milk', 'Dairy');
  await place(a, 'bread', 'Bakery');
  await expect.poll(() => groups(a)).toEqual(['Bakery: bread', 'Dairy: milk', 'Unsorted: tea']);
  await expect.poll(placedOnServer).toEqual(['bread', 'milk']);
  await b.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => groups(b)).toEqual(['Bakery: bread', 'Dairy: milk', 'Unsorted: tea']);

  // In the shop without a connection: still grouped after a restart, and items can be placed and ticked off.
  await b.evaluate(async () => void (await navigator.serviceWorker.ready));
  await b.reload(); // from now on the service worker serves the page
  await b.context().setOffline(true);
  await b.reload();
  await expect.poll(() => groups(b)).toEqual(['Bakery: bread', 'Dairy: milk', 'Unsorted: tea']);
  await place(b, 'tea', 'Drinks');
  await b.getByRole('checkbox', { name: 'bread' }).click();
  await expect.poll(() => groups(b)).toEqual(['Dairy: milk', 'Drinks: tea']);
  expect(await placedOnServer()).toEqual(['bread', 'milk']);

  await b.context().setOffline(false);
  await expect.poll(placedOnServer).toEqual(['bread', 'milk', 'tea']);
  await a.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => groups(a)).toEqual(['Dairy: milk', 'Drinks: tea']);
  expect(errors).toEqual([]);
});

const languages = [
  {
    code: 'en',
    labels: { stores: 'Stores', create: 'New store', submit: 'Create store', name: 'Name', starter: 'Add these sections', field: 'New section', edit: 'Edit', remove: 'Remove section', cancel: 'Cancel', share: 'Share store', close: 'Close', more: 'More', forget: 'Forget store', back: 'Back to the stores', link: 'Open by link', at: 'Store you are in', add: 'Add or search', choose: 'Choose a section for', leave: 'Back to the shopping list' },
  },
  {
    code: 'bg',
    labels: { stores: 'Магазини', create: 'Нов магазин', submit: 'Създай магазин', name: 'Име', starter: 'Добави тези секции', field: 'Нова секция', edit: 'Редактирай', remove: 'Премахни секцията', cancel: 'Отказ', share: 'Сподели магазина', close: 'Затвори', more: 'Още', forget: 'Забрави магазина', back: 'Назад към магазините', link: 'Отвори по връзка', at: 'Магазинът, в който си', add: 'Добави/търси', choose: 'Избери секция:', leave: 'Назад към списъка за пазаруване' },
  },
  {
    code: 'es',
    labels: { stores: 'Tiendas', create: 'Tienda nueva', submit: 'Crear tienda', name: 'Nombre', starter: 'Añadir estas secciones', field: 'Sección nueva', edit: 'Editar', remove: 'Quitar sección', cancel: 'Cancelar', share: 'Compartir tienda', close: 'Cerrar', more: 'Más', forget: 'Olvidar tienda', back: 'Volver a las tiendas', link: 'Abrir con enlace', at: 'Tienda en la que estás', add: 'Añadir o buscar', choose: 'Elegir sección:', leave: 'Volver a la lista de la compra' },
  },
];

for (const { code, labels } of languages) {
  test(`the stores fit a 360 px screen in ${code}`, async ({ page }) => {
    // High enough that nothing scrolls: what is under the app bar would count as text over text.
    await page.setViewportSize({ width: 360, height: 1600 });
    let shot = 0;
    const picture = async (): Promise<void> => {
      await page.waitForTimeout(300); // dialogs and menus fade in
      if (shots !== undefined) {
        shot += 1;
        await page.screenshot({ path: join(shots, `stores-${code}-${shot}.png`), fullPage: true });
      }
    };
    const check = async (): Promise<void> => {
      await picture();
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

    // The list in this store.
    await button(labels.leave).click();
    const store = page.getByRole('combobox', { name: labels.at });
    await expect(store).toBeVisible();
    for (const name of ['Прясно мляко', 'Strawberryraspberryblackcurrantjam']) {
      await addItem(page, name, labels.add);
    }
    await check();
    await store.click();
    await picture(); // an open menu covers the list, which would count as text over text
    await page.getByRole('option').last().click();
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await check();
    await page.getByRole('button', { name: new RegExp(`^${labels.choose} Straw`) }).click();
    await check();
    await page.getByRole('dialog').getByRole('listitem').last().getByRole('button').click();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2);
    await check();
  });
}
