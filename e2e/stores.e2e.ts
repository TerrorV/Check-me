/// <reference lib="dom" />
import { join } from 'node:path';
import { expect, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { newContext, setOffline, test } from './offline.ts';
import { textProblems } from './textProblems.ts';

// CM-082: stores against the real API: shared by link, edited offline, sections dragged with mouse and finger, and the
// screens at 360 px in every language. CM-083: a list grouped by the sections of the store the user is in. CM-084: the
// map drawn with a finger, the mouse and the keyboard, also offline. CM-085: the map while shopping.
// CM-148: a store laid out by its aisles, and shopping along them.

test.skip(!loadBrand(brandNameFromEnv()).features.stores, 'this brand has the stores switched off');

const shots = process.env.CHECKME_E2E_SHOTS;

async function sectionsOnServer(request: APIRequestContext, storeId: string): Promise<string[]> {
  const response = await request.get(`/api/v2/stores/${storeId}`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { sections: { name: string }[] }).sections.map((section) => section.name);
}

async function sectionsWithAisle(request: APIRequestContext, storeId: string): Promise<(number | undefined)[]> {
  return ((await (await request.get(`/api/v2/stores/${storeId}`)).json()) as { sections: { aisle?: number }[] }).sections.map((section) => section.aisle);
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
  await page.getByRole('link', { name: 'Stores' }).click();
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
  const page = await (await newContext(browser)).newPage();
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

  await setOffline(b.context(), true);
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

  await setOffline(b.context(), false);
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
  await a.getByRole('link', { name: 'Lists' }).click();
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
  await setOffline(b.context(), true);
  await b.reload();
  await expect.poll(() => groups(b)).toEqual(['Bakery: bread', 'Dairy: milk', 'Unsorted: tea']);
  await place(b, 'tea', 'Drinks');
  await b.getByRole('checkbox', { name: 'bread' }).click();
  await expect.poll(() => groups(b)).toEqual(['Dairy: milk', 'Drinks: tea']);
  expect(await placedOnServer()).toEqual(['bread', 'milk']);

  await setOffline(b.context(), false);
  await expect.poll(placedOnServer).toEqual(['bread', 'milk', 'tea']);
  await a.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => groups(a)).toEqual(['Dairy: milk', 'Drinks: tea']);
  expect(errors).toEqual([]);
});

interface StoreOnServer {
  readonly sections: { readonly id: string; readonly name: string; readonly box?: object }[];
  readonly map?: object;
}

test.describe('the map, on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });

  test('is drawn with a finger, also offline, and says what the server refuses', async ({ page, request }) => {
    const storeId = await newStore(page, 'Corner shop');
    await page.getByRole('button', { name: 'Add these sections' }).tap();
    await expect(rows(page)).toHaveCount(12);
    await page.getByRole('link', { name: 'Layout' }).tap();
    await page.getByRole('button', { name: 'Draw a map' }).tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Draw a map' }).tap();
    const grid = page.getByRole('group', { name: 'Map with 10 columns and 12 rows' });
    await expect(grid).toBeVisible();
    const cell = ((await grid.boundingBox())?.width ?? 0) / 10;
    expect(cell).toBeGreaterThan(30);
    const onServer = async (): Promise<StoreOnServer> => (await (await request.get(`/api/v2/stores/${storeId}`)).json()) as StoreOnServer;
    const boxOnServer = async (name: string) => (await onServer()).sections.find((x) => x.name === name)?.box;
    const box = (name: string) => grid.getByRole('button', { name: new RegExp(`^\\d+ ${name}: `) });

    const client = await page.context().newCDPSession(page);
    const swipe = async (from: { x: number; y: number }, right: number, down: number) => {
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', part: number) =>
        client.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x: from.x + right * part, y: from.y + down * part }],
        });
      await touch('touchStart', 0);
      for (let step = 1; step <= 10; step++) {
        await touch('touchMove', step / 10);
      }
      await touch('touchEnd', 1);
    };

    // Every section gets a free spot by a tap, and is on screen then.
    const starter = (await onServer()).sections.map((x) => x.name);
    for (const name of starter) {
      await page.getByRole('button', { name: `Put on the map: ${name}` }).tap();
      await expect(box(name)).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByText('Not on the map yet')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect.poll(() => boxOnServer('Bread and pastries')).toEqual({ x: 3, y: 0, width: 3, height: 2 });

    // The last one is selected: dragged down, then made larger by its corner. The page stays where it is.
    await page.evaluate(() => window.scrollTo(0, 0));
    await swipe(await middle(box('Personal care')), 6 * cell, 3 * cell);
    await expect.poll(() => boxOnServer('Personal care')).toEqual({ x: 7, y: 9, width: 3, height: 2 });
    await swipe(await middle(page.getByTestId('resize-handle')), -cell, cell);
    await expect.poll(() => boxOnServer('Personal care')).toEqual({ x: 7, y: 9, width: 2, height: 3 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // A finger on another one scrolls the page and moves nothing.
    const before = (await onServer()).sections;
    await swipe(await middle(box('Drinks')), 0, -200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    expect((await onServer()).sections).toEqual(before);
    if (shots !== undefined) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: join(shots, 'map-touch.png'), fullPage: true });
    }

    await client.detach(); // with it open, the page would be online again after the reload
    // Offline: over another one, with a warning, and the entrance; it is still there after a restart.
    await page.evaluate(async () => void (await navigator.serviceWorker.ready));
    await page.reload(); // from now on the service worker serves the page
    await expect(grid).toBeVisible();
    await setOffline(page.context(), true);
    await box('Drinks').tap();
    await page.getByRole('button', { name: 'Move up' }).tap();
    await expect(page.getByRole('alert')).toContainText('These sections lie over each other: Pasta, rice and tins and Drinks.');
    await page.getByRole('button', { name: 'Mark the entrance' }).tap();
    await expect(page.getByRole('status').filter({ hasText: 'Entrance' })).toContainText('column 6, row 12');
    await page.reload();
    await expect(grid.getByRole('button', { name: 'Entrance: column 6, row 12' })).toBeVisible();
    await expect(box('Drinks')).toHaveAccessibleName(/row 4/);
    expect((await onServer()).sections).toEqual(before);

    // Meanwhile another device takes the lowest section off and makes the map smaller.
    const care = before.find((x) => x.name === 'Personal care')?.id;
    const ops = [
      { opId: crypto.randomUUID(), type: 'setBox', sectionId: care },
      { opId: crypto.randomUUID(), type: 'setMap', map: { columns: 10, rows: 10 } },
    ];
    // Moved here to where the map has ended by then.
    await box('Cleaning products').tap();
    for (let i = 0; i < 4; i++) {
      await page.getByRole('button', { name: 'Move down' }).tap();
    }
    const answer = (await (await request.post(`/api/v2/stores/${storeId}/ops`, { data: { ops } })).json()) as { results: { status: string }[] };
    expect(answer.results.map((x) => x.status)).toEqual(['applied', 'applied']);
    await setOffline(page.context(), false);
    // The entrance came with the size this device knew, so the map has 12 rows again; the box was sent after it and fits.
    await expect.poll(() => boxOnServer('Cleaning products')).toMatchObject({ y: 10 });
    expect((await onServer()).map).toEqual({ columns: 10, rows: 12, entrance: { x: 5, y: 11 } });

    // This time only a box is moved offline.
    await setOffline(page.context(), true);
    await box('Cleaning products').tap();
    await page.getByRole('button', { name: 'Move left' }).tap();
    await page.getByRole('button', { name: 'Move left' }).tap();
    const cleaning = before.find((x) => x.name === 'Cleaning products')?.id;
    await request.post(`/api/v2/stores/${storeId}/ops`, {
      data: {
        ops: [
          { opId: crypto.randomUUID(), type: 'setBox', sectionId: cleaning },
          { opId: crypto.randomUUID(), type: 'setMap', map: { columns: 10, rows: 9 } },
        ],
      },
    });
    await setOffline(page.context(), false);
    const refused = 'The place of “Cleaning products” on the map was not saved: the map was made smaller on another device.';
    await expect(page.getByText(refused)).toHaveCount(1);
    await expect(page.getByRole('group', { name: 'Map with 10 columns and 9 rows' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Put on the map: Cleaning products' })).toBeVisible();
  });
});

test('the map is drawn with the mouse and with the keyboard', async ({ page, request }) => {
  const storeId = await newStore(page, 'Corner shop');
  await addSection(page, 'Bakery');
  await addSection(page, 'Dairy');
  await page.getByRole('link', { name: 'Layout' }).click();
  await page.getByRole('button', { name: 'Draw a map' }).click();
  await page.keyboard.press('Enter'); // the size as it is
  await page.getByRole('button', { name: 'Put on the map: Bakery' }).press('Enter');
  await expect(page.getByRole('button', { name: '1 Bakery: column 1, row 1, 3 wide, 2 high' })).toBeFocused();
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowDown', 'Shift+ArrowRight', 'Shift+ArrowUp']) {
    await page.keyboard.press(key);
  }
  await expect(page.getByRole('button', { name: '1 Bakery: column 2, row 3, 4 wide, 1 high' })).toBeFocused();
  await page.getByRole('button', { name: 'Put on the map: Dairy' }).click();
  const dairy = page.getByRole('button', { name: /^2 Dairy: column 1, row 1/ });
  const from = await middle(dairy);
  await page.getByRole('button', { name: /^1 Bakery/ }).focus(); // the mouse drags a box that is not selected too
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 2 * 40, from.y + 5 * 40, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => ((await (await request.get(`/api/v2/stores/${storeId}`)).json()) as StoreOnServer).sections.map((x) => x.box))
    .toEqual([
      { x: 1, y: 2, width: 4, height: 1 },
      { x: 2, y: 5, width: 3, height: 2 },
    ]);
});

test.describe('the map while shopping, on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });

  test('shows where items are left and what is next, also offline, and says the same as a list', async ({ page, request }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const storeId = await newStore(page, 'Corner shop');
    const boxes: Readonly<Record<string, object | null>> = {
      Bakery: { x: 0, y: 0, width: 4, height: 2 },
      Dairy: { x: 6, y: 0, width: 4, height: 2 },
      Drinks: { x: 0, y: 5, width: 1, height: 1 },
      Frozen: null,
    };
    const ops: object[] = [{ opId: crypto.randomUUID(), type: 'setMap', map: { columns: 10, rows: 8, entrance: { x: 5, y: 7 } } }];
    for (const [name, box] of Object.entries(boxes)) {
      const sectionId = crypto.randomUUID();
      ops.push({ opId: crypto.randomUUID(), type: 'addSection', sectionId, name });
      if (box !== null) {
        ops.push({ opId: crypto.randomUUID(), type: 'setBox', sectionId, box });
      }
      const items: Readonly<Record<string, readonly string[]>> = { Bakery: ['bread'], Drinks: ['tea', 'juice'], Frozen: ['peas'] };
      for (const item of items[name] ?? []) {
        ops.push({ opId: crypto.randomUUID(), type: 'place', name: item, sectionId });
      }
    }
    // Made here and sent by now: the page asked for the store's link.
    await expect.poll(async () => (await request.get(`/api/v2/stores/${storeId}`)).status()).toBe(200);
    const answer = (await (await request.post(`/api/v2/stores/${storeId}/ops`, { data: { ops } })).json()) as { results: { status: string }[] };
    expect(new Set(answer.results.map((x) => x.status))).toEqual(new Set(['applied']));

    await page.getByRole('button', { name: 'Back to the stores' }).tap();
    await page.getByRole('link', { name: 'Lists' }).tap();
    for (const name of ['nails', 'tea', 'bread', 'juice', 'peas']) {
      await addItem(page, name);
    }
    await pickStore(page, 'Store you are in', 'Corner shop');
    await expect.poll(() => groups(page)).toEqual(['Bakery: bread', 'Drinks: tea, juice', 'Frozen: peas', 'Unsorted: nails']);

    // In the shop there is no connection.
    await page.evaluate(async () => void (await navigator.serviceWorker.ready));
    await page.reload(); // from now on the service worker serves the page
    await setOffline(page.context(), true);
    await page.reload();
    await page.getByRole('button', { name: 'Map', exact: true }).tap();
    const map = page.getByRole('group', { name: 'Map with 10 columns and 8 rows' });
    const box = (name: string) => map.getByRole('button', { name: new RegExp(`^\\d+ ${name}: `) });
    const list = page.getByRole('list', { name: 'Sections with items to get' }).getByRole('listitem');
    /** What tells the boxes apart by sight: the fill, the outline of the next one, the count, and the mark. */
    const look = (name: string) =>
      box(name).evaluate((element) => {
        const { backgroundColor, boxShadow } = getComputedStyle(element);
        return { backgroundColor, outlined: boxShadow !== 'none', text: (element as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), marks: element.querySelectorAll('svg').length };
      });
    await expect(map).toBeInViewport({ ratio: 1 });
    await expect(box('Bakery')).toHaveAccessibleName('1 Bakery: 1 item, next');
    await expect(box('Dairy')).toHaveAccessibleName('2 Dairy: nothing to get');
    await expect(box('Drinks')).toHaveAccessibleName('3 Drinks: 2 items');
    await expect(list).toHaveText(['1Bakery1 item, next', '3Drinks2 items', '4Frozen1 item, not on the map', 'Unsorted1 item']);
    await expect(page.getByText('Nothing to get in: 2 Dairy.')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Next: Bakery' })).toBeVisible();
    const before = { bakery: await look('Bakery'), dairy: await look('Dairy'), drinks: await look('Drinks') };
    expect(before.bakery).toMatchObject({ outlined: true, text: '1 1 Bakery', marks: 1 });
    expect(before.dairy).toMatchObject({ outlined: false, text: '2 Dairy', marks: 0 });
    expect(before.drinks).toMatchObject({ outlined: false, text: '2', marks: 0, backgroundColor: before.bakery.backgroundColor });
    expect(before.dairy.backgroundColor).not.toBe(before.bakery.backgroundColor);
    if (shots !== undefined) {
      await page.screenshot({ path: join(shots, 'shopping-map.png'), fullPage: true });
    }

    // The last item of the section: its box fades, and the next one is marked.
    await box('Bakery').tap();
    await page.getByRole('dialog', { name: 'Bakery' }).getByRole('checkbox', { name: 'bread' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(box('Bakery')).toHaveAccessibleName('1 Bakery: nothing to get');
    await expect(box('Bakery')).toBeFocused();
    await expect(box('Drinks')).toHaveAccessibleName('3 Drinks: 2 items, next');
    expect(await look('Bakery')).toEqual({ ...before.dairy, text: '1 Bakery' });
    expect(await look('Drinks')).toMatchObject({ outlined: true, text: '2', marks: 1 });
    await expect(list).toHaveText(['3Drinks2 items, next', '4Frozen1 item, not on the map', 'Unsorted1 item']);
    await expect(page.getByText('Nothing to get in: 1 Bakery and 2 Dairy.')).toBeVisible();

    // A box of one cell can be hit, and stays open until its last item is ticked off.
    await box('Drinks').tap();
    const dialog = page.getByRole('dialog', { name: 'Drinks' });
    await dialog.getByRole('checkbox', { name: 'juice' }).tap();
    await expect(dialog.getByRole('checkbox')).toHaveText(['tea']);
    await dialog.getByRole('checkbox', { name: 'tea' }).tap();
    await expect(page.getByRole('status').filter({ hasText: 'Next: Frozen (not on the map)' })).toBeVisible();

    // From the list, with the keyboard: the focus goes on to what is left.
    await list.first().getByRole('button').press('Enter');
    await page.getByRole('dialog', { name: 'Frozen' }).getByRole('checkbox', { name: 'peas' }).press('Enter');
    await expect(page.getByText('Only unsorted items are left.')).toBeVisible();
    await expect(list.getByRole('button')).toBeFocused();
    await setOffline(page.context(), false);
    expect(errors).toEqual([]);
  });
});

test('one browser says what is in the aisles, the other one shops along them', async ({ browser, request }) => {
  const errors: string[] = [];
  const a = await openBrowser(browser, errors);
  const storeId = await newStore(a, 'Corner shop');
  for (const name of ['Drinks', 'Bakery', 'Snacks', 'Dairy', 'Till']) {
    await addSection(a, name);
  }
  const aislesOnServer = async (): Promise<string[]> => {
    const store = (await (await request.get(`/api/v2/stores/${storeId}`)).json()) as { sections: { name: string; aisle?: number }[] };
    return store.sections.map(({ name, aisle }) => `${name} ${aisle ?? '-'}`);
  };
  await expect.poll(aislesOnServer).toEqual(['Drinks -', 'Bakery -', 'Snacks -', 'Dairy -', 'Till -']);

  // The other browser has the store and a list with something from most sections.
  const b = await openBrowser(browser, errors);
  await b.goto(`/#/s/${storeId}`);
  await expect(b.getByRole('heading', { name: 'Corner shop' })).toBeVisible();
  const ids = ((await (await request.get(`/api/v2/stores/${storeId}`)).json()) as StoreOnServer).sections;
  const places = { bread: 'Bakery', milk: 'Dairy', juice: 'Drinks', crisps: 'Snacks', gum: 'Till' };
  const ops = Object.entries(places).map(([name, section]) => ({
    opId: crypto.randomUUID(),
    type: 'place',
    name,
    sectionId: ids.find((x) => x.name === section)?.id,
  }));
  expect((await request.post(`/api/v2/stores/${storeId}/ops`, { data: { ops } })).status()).toBe(200);
  await b.getByRole('button', { name: 'Back to the stores' }).click();
  await b.getByRole('link', { name: 'Lists' }).click();
  for (const name of Object.keys(places)) {
    await addItem(b, name);
  }
  await pickStore(b, 'Store you are in', 'Corner shop');
  await expect.poll(() => groups(b)).toEqual(['Drinks: juice', 'Bakery: bread', 'Snacks: crisps', 'Dairy: milk', 'Till: gum']);
  await expect(b.getByRole('button', { name: 'Map', exact: true })).toHaveCount(0);

  // Two sections share aisle 1, two aisle 2, and the till is in none.
  await a.getByRole('link', { name: 'Aisles' }).click();
  await a.getByLabel('Number of aisles').fill('2');
  await a.getByRole('checkbox', { name: 'Bakery' }).click();
  await a.getByRole('checkbox', { name: 'Dairy' }).click();
  await a.getByRole('button', { name: 'Aisle 2' }).click();
  await a.getByRole('checkbox', { name: 'Drinks' }).click();
  await a.getByRole('checkbox', { name: 'Snacks' }).click();
  await expect.poll(aislesOnServer).toEqual(['Drinks 2', 'Bakery 1', 'Snacks 2', 'Dairy 1', 'Till -']);
  // The first one in aisle 2 is dragged behind the other one.
  await a.getByTestId('drag-Drinks').evaluate((x) => x.scrollIntoView({ block: 'center' }));
  const handle = await middle(a.getByTestId('drag-Drinks'));
  const over = await middle(a.getByTestId('drag-Snacks'));
  await a.mouse.move(handle.x, handle.y);
  await a.mouse.down();
  await a.mouse.move(over.x, over.y + 5, { steps: 5 });
  await a.mouse.up();
  await expect.poll(aislesOnServer).toEqual(['Bakery 1', 'Snacks 2', 'Drinks 2', 'Dairy 1', 'Till -']);
  await a.getByRole('button', { name: 'Walk the aisles' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Use this order' }).click();
  await expect.poll(aislesOnServer).toEqual(['Bakery 1', 'Dairy 1', 'Snacks 2', 'Drinks 2', 'Till -']);

  // The other one sees the sections of an aisle under one heading.
  await b.evaluate(() => window.dispatchEvent(new Event('focus')));
  const outline = () =>
    b.getByRole('region', { name: 'Outstanding' }).evaluate((region) => [...region.querySelectorAll('h2, h3')].map((x) => `${x.tagName} ${x.textContent}`));
  await expect.poll(outline).toEqual(['H2 Aisle 1', 'H3 Bakery 1', 'H3 Dairy 1', 'H2 Aisle 2', 'H3 Snacks 2', 'H3 Drinks 2', 'H2 Till']);

  // And the corridors, though nobody has drawn anything: the first section of aisle 2 is at the bottom, next to the end of aisle 1.
  await b.getByRole('button', { name: 'Map', exact: true }).click();
  const map = b.getByRole('group', { name: 'Map of the aisles' });
  const shelf = (name: string) => map.getByRole('button', { name: new RegExp(`^${name}: `) });
  const at = async (name: string) => middle(shelf(name));
  const [bakery, dairy, snacks, drinks] = [await at('Bakery'), await at('Dairy'), await at('Snacks'), await at('Drinks')];
  expect(Math.abs(bakery.x - dairy.x)).toBeLessThan(1);
  expect(bakery.y).toBeLessThan(dairy.y);
  expect(snacks.x).toBeGreaterThan(dairy.x);
  expect(Math.abs(snacks.y - dairy.y)).toBeLessThan(1);
  expect(drinks.y).toBeLessThan(snacks.y);
  await expect(shelf('Bakery')).toHaveAccessibleName('Bakery: 1 item, next, aisle 1');

  const tick = async (section: string, item: string): Promise<void> => {
    await shelf(section).click();
    await b.getByRole('dialog', { name: section }).getByRole('checkbox', { name: item }).click();
    await expect(b.getByRole('dialog')).toHaveCount(0);
  };
  const look = (name: string) => shelf(name).evaluate((element) => getComputedStyle(element).backgroundColor);
  const filled = await look('Bakery');
  await tick('Bakery', 'bread');
  await expect(shelf('Dairy')).toHaveAccessibleName('Dairy: 1 item, next, aisle 1');
  await tick('Dairy', 'milk');
  // That was the last item of the aisle: it is faded, and the way leads into the other one.
  await expect(shelf('Dairy')).toHaveAccessibleName('Dairy: nothing to get, aisle 1');
  await expect(shelf('Snacks')).toHaveAccessibleName('Snacks: 1 item, next, aisle 2');
  expect(await look('Dairy')).not.toBe(filled);
  expect(await look('Snacks')).toBe(filled);
  const onTheWay = () => map.getByRole('listitem').evaluateAll((all) => all.filter((x) => x.querySelector('[data-way]') !== null).map((x) => x.querySelector('button span')?.textContent));
  await expect.poll(onTheWay).toEqual(['Dairy', 'Snacks']);
  expect(errors).toEqual([]);
});

test.describe('the aisles on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });

  test('a row stays under the finger, and many aisles scroll inside the map only', async ({ page, request }) => {
    const storeId = await newStore(page, 'Corner shop');
    await page.getByRole('button', { name: 'Add these sections' }).tap();
    await expect(rows(page)).toHaveCount(12);
    await page.getByRole('link', { name: 'Aisles' }).tap();
    await page.getByLabel('Number of aisles').fill('8');
    // Each one grows the map above, and the list stays where it is.
    for (let i = 4; i < 8; i++) {
      const row = page.getByRole('checkbox').nth(i);
      await row.scrollIntoViewIfNeeded();
      const before = (await row.boundingBox())?.y ?? 0;
      await row.tap();
      await expect(row).toBeChecked();
      await expect.poll(async () => Math.abs(((await row.boundingBox())?.y ?? 0) - before)).toBeLessThan(1);
    }
    const map = page.getByRole('group', { name: 'Map of the aisles' });
    await map.getByRole('button', { name: 'Aisle 8' }).tap();
    await page.getByRole('checkbox').first().tap();
    await expect.poll(async () => (await sectionsWithAisle(request, storeId)).filter((x) => x !== undefined)).toEqual([8, 1, 1, 1, 1]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(map.getByRole('button', { name: 'Aisle 8' })).toBeInViewport({ ratio: 1 });
    const widths = await map.evaluate((x) => [x.scrollWidth > x.clientWidth, document.documentElement.scrollWidth <= window.innerWidth]);
    expect(widths).toEqual([true, true]);
    if (shots !== undefined) {
      await page.screenshot({ path: join(shots, 'aisles-many.png'), fullPage: true });
    }

    // While shopping the map opens at the next section, here in the last aisle.
    await page.getByRole('button', { name: 'Back to the store' }).tap();
    await page.getByRole('button', { name: 'Back to the stores' }).tap();
    await page.getByRole('link', { name: 'Lists' }).tap();
    await addItem(page, 'apples');
    await pickStore(page, 'Store you are in', 'Corner shop');
    await page.getByRole('button', { name: 'Choose a section for apples' }).tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Fruit and vegetables' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Map', exact: true }).tap();
    await expect(map.getByRole('button', { name: 'Fruit and vegetables: 1 item, next, aisle 8' })).toBeInViewport({ ratio: 1 });
    if (shots !== undefined) {
      await page.screenshot({ path: join(shots, 'aisles-many-shopping.png'), fullPage: true });
    }
  });
});

const languages = [
  {
    code: 'en',
    labels: { stores: 'Stores', create: 'New store', submit: 'Create store', name: 'Name', starter: 'Add these sections', field: 'New section', edit: 'Edit', remove: 'Remove section', cancel: 'Cancel', share: 'Share store', close: 'Close', more: 'More', forget: 'Forget store', back: 'Back to the stores', link: 'Open by link', at: 'Store you are in', add: 'Add or search', choose: 'Choose a section for', map: 'Layout', aisles: 'Aisles', aisleCount: 'Number of aisles', aisle: 'Aisle', walk: 'Walk the aisles', walkNow: 'Use this order', fewer: 'One aisle less', mapOfAisles: 'Map of the aisles', draw: 'Draw a map', put: 'Put on the map:', entrance: 'Mark the entrance', size: 'Change size', columns: 'Columns', rows: 'Rows', save: 'Save', removeMap: 'Remove map', shoppingMap: 'Map', isNext: 'next' },
  },
  {
    code: 'bg',
    labels: { stores: 'Магазини', create: 'Нов магазин', submit: 'Създай магазин', name: 'Име', starter: 'Добави тези секции', field: 'Нова секция', edit: 'Редактирай', remove: 'Премахни секцията', cancel: 'Отказ', share: 'Сподели магазина', close: 'Затвори', more: 'Още', forget: 'Забрави магазина', back: 'Назад към магазините', link: 'Отвори по връзка', at: 'Магазинът, в който си', add: 'Добави/търси', choose: 'Избери секция:', map: 'Разположение', aisles: 'Пътеки', aisleCount: 'Брой пътеки', aisle: 'Пътека', walk: 'Обиколи пътеките', walkNow: 'Използвай този ред', fewer: 'Една пътека по-малко', mapOfAisles: 'Карта на пътеките', draw: 'Начертай карта', put: 'Сложи на картата:', entrance: 'Отбележи входа', size: 'Промени размера', columns: 'Колони', rows: 'Редове', save: 'Запази', removeMap: 'Премахни картата', shoppingMap: 'Карта', isNext: 'следваща' },
  },
  {
    code: 'es',
    labels: { stores: 'Tiendas', create: 'Tienda nueva', submit: 'Crear tienda', name: 'Nombre', starter: 'Añadir estas secciones', field: 'Sección nueva', edit: 'Editar', remove: 'Quitar sección', cancel: 'Cancelar', share: 'Compartir tienda', close: 'Cerrar', more: 'Más', forget: 'Olvidar tienda', back: 'Volver a las tiendas', link: 'Abrir con enlace', at: 'Tienda en la que estás', add: 'Añadir o buscar', choose: 'Elegir sección:', map: 'Distribución', aisles: 'Pasillos', aisleCount: 'Número de pasillos', aisle: 'Pasillo', walk: 'Recorrer los pasillos', walkNow: 'Usar este orden', fewer: 'Un pasillo menos', mapOfAisles: 'Plano de los pasillos', draw: 'Dibujar un plano', put: 'Poner en el plano:', entrance: 'Marcar la entrada', size: 'Cambiar el tamaño', columns: 'Columnas', rows: 'Filas', save: 'Guardar', removeMap: 'Quitar el plano', shoppingMap: 'Plano', isNext: 'siguiente' },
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
    await page.getByRole('link', { name: labels.stores, exact: true }).click();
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
    await expect(button(labels.link)).toBeVisible();
    await expect(page.getByRole('main').getByRole('link')).toHaveCount(1);
    await check();

    // Its aisles: three of them, the last section and the one before it in the third.
    await page.getByRole('main').getByRole('link').click();
    await page.getByRole('link', { name: labels.aisles, exact: true }).click();
    await check();
    await page.getByLabel(labels.aisleCount).fill('3');
    const aisles = page.getByRole('group', { name: labels.mapOfAisles });
    const inAisles: readonly (readonly number[])[] = [[0, 1, 2, 3], [5, 6], [12, 10, 11]];
    for (const [i, rowsIn] of inAisles.entries()) {
      await aisles.getByRole('button', { name: `${labels.aisle} ${i + 1}` }).click();
      for (const row of rowsIn) {
        await page.getByRole('checkbox').nth(row).click();
        await expect(page.getByRole('checkbox').nth(row)).toBeChecked();
      }
    }
    await button(labels.fewer).click();
    await expect(page.getByRole('alert')).not.toBeEmpty();
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme });
      await check();
    }
    await button(labels.walk).click();
    await check();
    await button(labels.walkNow).click();
    await expect(button(labels.walk)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.goBack();

    // Its map.
    await page.getByRole('link', { name: labels.map }).click();
    await check();
    await button(labels.draw).click();
    await check();
    await page.getByRole('dialog').getByRole('button', { name: labels.draw }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await check();
    for (let left = 13; left > 0; left--) {
      const unplaced = page.getByRole('button', { name: new RegExp(`^${labels.put} `) });
      await expect(unplaced).toHaveCount(left);
      await (left === 2 ? unplaced.last() : unplaced.first()).click();
    }
    await button(labels.entrance).click();
    // The entrance takes the focus when it shows; before that, it could take the key from the box below.
    await expect(button(labels.entrance)).toHaveCount(0);
    await page.getByTestId('map-grid').getByRole('button').nth(4).press('ArrowUp');
    await expect(page.getByRole('alert')).toBeVisible();
    await picture();
    // One box is over another one here, so their texts are too.
    expect((await textProblems(page)).filter((problem) => !problem.startsWith('over each other'))).toEqual([]);
    await button(labels.size).click();
    await page.getByRole('textbox', { name: labels.columns }).fill('40');
    await page.getByRole('textbox', { name: labels.rows }).fill('4');
    await page.getByRole('dialog').getByRole('button', { name: labels.save }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).not.toBeEmpty();
    await check();
    await button(labels.cancel).click();
    await button(labels.removeMap).click();
    await check();
    await button(labels.cancel).click();
    await page.goBack();
    await page.goBack();
    await expect(button(labels.link)).toBeVisible();

    // The list in this store.
    await page.locator('nav a').first().click();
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
    // Into the section at the end of the third aisle.
    await page.getByRole('dialog').getByRole('listitem').filter({ hasText: 'Strawberry' }).getByRole('button').click();
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([`${labels.aisle} 3`, /./]);
    await check();

    // The same on the map of the aisles, which comes first.
    await button(labels.shoppingMap).click();
    await expect(aisles.getByRole('button')).toHaveCount(9);
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme });
      await check();
    }

    // And on the layout, where two boxes are over each other since the arrow key above.
    await button(labels.map).click();
    const map = page.getByTestId('shopping-map');
    await expect(map.getByRole('button')).toHaveCount(13);
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme });
      await picture();
      expect((await textProblems(page)).filter((problem) => !problem.startsWith('over each other'))).toEqual([]);
    }
    await map.getByRole('button', { name: new RegExp(`${labels.isNext}$`) }).click();
    await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveCount(1);
    await check();
  });
}
