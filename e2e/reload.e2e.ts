/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { origin } from './accountPages.ts';

// CM-107: what is on screen is stored on the device, so that a reload at any moment does not lose it. Another tab keeps
// the database busy here, as a slow device would; else the moment between the two is a few milliseconds.

declare global {
  interface Window {
    letGo?: () => Promise<void>;
  }
}

/** Opens a plain page of the same origin that can keep the databases busy. */
async function openHolder(page: Page): Promise<{ hold: (database: string) => Promise<void>; letGo: () => Promise<void> }> {
  const holder = await page.context().newPage();
  await holder.goto('/robots.txt');
  await page.bringToFront();
  return {
    hold: (database) =>
      holder.evaluate(async (name) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open(name);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const tx = db.transaction([...db.objectStoreNames], 'readwrite');
        const ended = new Promise<void>((resolve) => {
          tx.oncomplete = () => resolve();
        });
        let isHeld = true;
        await new Promise<void>((resolve) => {
          const ask = (): void => {
            tx.objectStore('outbox').count().onsuccess = () => {
              resolve();
              if (isHeld) {
                ask();
              }
            };
          };
          ask();
        });
        window.letGo = async () => {
          isHeld = false;
          await ended;
          db.close();
        };
      }, database),
    letGo: () => holder.evaluate(() => window.letGo?.()),
  };
}

async function submit(page: Page, label: string, name: string): Promise<void> {
  const field = page.getByLabel(label);
  await field.fill(name);
  await field.press('Enter');
}

async function changeListWhileBusy(page: Page): Promise<void> {
  await page.goto('/');
  await submit(page, 'Add or search', 'milk');
  const rows = page.getByRole('checkbox');
  await expect(rows).toHaveCount(1);
  await expect(page).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);

  const { hold, letGo } = await openHolder(page);
  await hold('checkme');
  await submit(page, 'Add or search', 'eggs');
  await page.waitForTimeout(500);
  await expect(rows).toHaveCount(1, { timeout: 1 }); // on screen it would be lost with a reload
  await letGo();
  await expect(rows).toHaveCount(2);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'eggs' })).toBeVisible();
  await expect(rows).toHaveCount(2);
}

test('an item shows once it is stored', ({ page }) => changeListWhileBusy(page));

test.describe('without an account', () => {
  test.use({ baseURL: origin });
  test('an item of a list that is only on the device shows once it is stored', ({ page }) => changeListWhileBusy(page));
});

test('a section of a store shows once it is stored', async ({ page }) => {
  test.skip(!loadBrand(brandNameFromEnv()).features.stores, 'this brand has the stores switched off');
  await page.goto('/');
  await page.getByRole('button', { name: 'Stores' }).click();
  await page.getByRole('button', { name: 'New store' }).click();
  await page.getByLabel('Name').fill('Corner shop');
  await page.getByRole('button', { name: 'Create store' }).click();
  await submit(page, 'New section', 'Bakery');
  const rows = page.getByRole('list', { name: 'Sections' }).getByRole('listitem');
  await expect(rows).toHaveText(['Bakery']);

  const { hold, letGo } = await openHolder(page);
  await hold('checkme-stores');
  await submit(page, 'New section', 'Dairy');
  await page.waitForTimeout(500);
  await expect(rows).toHaveText(['Bakery'], { timeout: 1 });
  await letGo();
  await expect(rows).toHaveText(['Bakery', 'Dairy']);
  await page.reload();
  await expect(rows).toHaveText(['Bakery', 'Dairy']);
});
