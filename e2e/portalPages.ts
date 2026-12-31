/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { button, origin } from './accountPages.ts';
import { newContext } from './offline.ts';
import { textProblems } from './textProblems.ts';

// What the tests of the portal's pages share: signing in there, and looking at a screen. CHECKME_E2E_SHOTS=<folder> keeps pictures.

const shots = process.env.CHECKME_E2E_SHOTS;
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Signs in at the portal, on a phone unless `options` say otherwise. */
export async function openCounter(browser: Browser, name: string, options: BrowserContextOptions = {}, address = '/business/'): Promise<Page> {
  const context = await newContext(browser, { baseURL: origin, viewport: { width: 360, height: 740 }, hasTouch: true, ...options });
  const page = await context.newPage();
  await page.goto(address);
  await page.evaluate(() => navigator.serviceWorker.ready); // signing in has to get past it
  await button(page, 'Test sign-in').click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/business\//);
  return page;
}

/** What a finger is meant to hit and is smaller than 48 px in one direction. A field is hit anywhere in its frame. */
function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]')].at(-1) ?? document.body;
    const found = new Set<Element>();
    for (const one of root.querySelectorAll('a[href], button, input, textarea, select, summary, [role="button"], [role="menuitem"], [role="combobox"]')) {
      const target = one.closest('.MuiInputBase-root, .MuiCheckbox-root, .MuiRadio-root, .MuiSwitch-root') ?? one;
      if (target.checkVisibility()) {
        found.add(target);
      }
    }
    return [...found].flatMap((target) => {
      const { width, height } = target.getBoundingClientRect();
      return width === 0 || (width >= 47.9 && height >= 47.9) ? [] : [`${target.getAttribute('aria-label') ?? target.textContent}: ${width} x ${height}`];
    });
  });
}

async function axeProblems(page: Page): Promise<string[]> {
  await page.evaluate(axe);
  return page.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: { run: () => Promise<{ violations: { id: string; nodes: { html: string; failureSummary?: string }[] }[] }> } }).axe.run();
    return violations.flatMap(({ id, nodes }) => nodes.map(({ html, failureSummary }) => `${id}: ${html.slice(0, 200)} ${failureSummary ?? ''}`));
  });
}

/** The screen as it is: its picture, its texts, its width, what there is to tap, and what axe says. */
export async function isFine(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400); // a dialog has faded in
  const { width = 0 } = page.viewportSize() ?? {};
  if (shots !== undefined && shots !== '') {
    await page.screenshot({ path: `${shots}/${name}-${width}.png` });
  }
  expect.soft(await textProblems(page), name).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width);
  expect.soft(await smallTargets(page), name).toEqual([]);
  expect.soft(await axeProblems(page), name).toEqual([]);
}
