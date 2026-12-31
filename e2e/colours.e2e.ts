/// <reference lib="dom" />
import { expect } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { colorsOf } from '../brand/colors.ts';
import type { BrandApp, BrandColor } from '../brand/types.ts';
import { origin } from './accountPages.ts';
import { newContext, test } from './offline.ts';

// CM-144: each app has the colours the brand gives it, around the page and in it, in light and dark mode. With BRAND=home the
// first app is red and the portal indigo.

const brand = loadBrand(brandNameFromEnv());
const main = (color: BrandColor): string => (typeof color === 'string' ? color : color.main);
const rgb = (hex: string): string => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

for (const [app, path] of [['family', '/'], ['business', '/business/']] as const satisfies readonly (readonly [BrandApp, string])[]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the ${app} app has its own colours, ${colorScheme}`, async ({ browser }) => {
      test.skip(app === 'business' && brand.business === undefined, 'this brand has no portal for businesses');
      const colors = colorsOf(brand, app);
      const context = await newContext(browser, { baseURL: origin, colorScheme });
      const page = await context.newPage();
      await page.goto(path);
      const bar = colorScheme === 'dark' && colors.dark !== null ? colors.statusBar : main(colors.light.primary);
      await expect(page.locator('header')).toHaveCSS('background-color', rgb(bar));
      await expect(page.locator('header')).toHaveCSS('color', 'rgb(255, 255, 255)');
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', colors.statusBar);
      const manifest = (await (await page.request.get(`${path}manifest.webmanifest`)).json()) as Record<string, unknown>;
      expect(manifest).toMatchObject({ theme_color: colors.statusBar, background_color: colors.splash });
    });
  }
}

test('the apps of the home brand are red and indigo', () => {
  test.skip(brandNameFromEnv() !== 'home', 'only the home brand has these colours');
  const bars = (['family', 'business'] as const).map((app) => {
    const { statusBar, light } = colorsOf(brand, app);
    return [statusBar, light.primary];
  });
  expect(bars).toEqual([['#b3261e', '#b3261e'], ['#3949ab', '#3949ab']]);
});
