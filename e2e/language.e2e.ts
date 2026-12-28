/// <reference lib="dom" />
import { expect, type Page } from '@playwright/test';
import { setOffline, test } from './offline.ts';

// CM-076: the languages of the built app. Each is a file of its own that the service worker keeps, so switching
// works offline.

const serviceWorkerReady = (page: Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready));
const lang = (page: Page) => page.evaluate(() => document.documentElement.lang);

test('the language is switched offline, and kept over a reload', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/');
  await expect(page.getByLabel('Add or search')).toBeVisible();
  expect(await lang(page)).toBe('en');
  await serviceWorkerReady(page);
  await page.reload(); // from now on the service worker serves the page

  await setOffline(page.context(), true);
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: 'Български' }).click();
  await expect(page.getByText('Няма нищо за купуване.')).toBeVisible();
  expect(await lang(page)).toBe('bg');

  const field = page.getByLabel('Добави/търси');
  await field.fill('сирене');
  await page.getByRole('button', { name: 'Количество' }).click();
  await page.getByRole('textbox', { name: 'Количество' }).fill('0,5');
  await page.getByRole('button', { name: 'кг', exact: true }).click();
  await field.press('Enter');
  await expect(page.getByRole('checkbox', { name: 'сирене 0,5 кг' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'сирене 0,5 кг' })).toBeVisible();
  await page.getByRole('button', { name: 'Език' }).click();
  await page.getByRole('menuitemradio', { name: 'Español' }).click();
  await expect(page.getByRole('checkbox', { name: 'сирене 0,5 kg' })).toBeVisible();
  await setOffline(page.context(), false);
  expect(pageErrors).toEqual([]);
});

test.describe('in a Spanish browser', () => {
  test.use({ locale: 'es-MX' });

  test('the app starts in Spanish and loads no other language itself', async ({ page }) => {
    const byPage: string[] = [];
    page.on('request', (request) => {
      if (request.serviceWorker() === null && request.url().includes('/assets/language-')) {
        byPage.push(request.url().replace(/^.*\/(language-\w+)-.*$/, '$1'));
      }
    });
    await page.goto('/');
    await expect(page.getByText('No queda nada por comprar.')).toBeVisible();
    expect(await lang(page)).toBe('es');
    expect(byPage).toEqual(['language-es']);
  });
});
