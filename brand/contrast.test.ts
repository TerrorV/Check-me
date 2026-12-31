// The home brand's colours are readable (CM-074).
import type { Palette, Theme } from '@mui/material/styles';
import { describe, expect, it } from 'vitest';
import { createBrandTheme } from '../src/theme';
import { loadBrand } from './brand.ts';

/** Red, green and blue (0..255) and opacity of `#rgb`, `#rrggbb` or `rgb[a](…)`. */
function channels(color: string): number[] {
  if (color.startsWith('#')) {
    const hex = color.length === 4 ? color.replace(/[^#]/g, '$&$&') : color;
    return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).concat(1);
  }
  const numbers = (color.match(/[\d.]+/g) ?? []).map(Number);
  return numbers.length === 3 ? [...numbers, 1] : numbers;
}

/** WCAG contrast of a text colour, which may be translucent, on an opaque background. */
function contrast(text: string, background: string): number {
  const back = channels(background);
  const [red, green, blue, alpha] = channels(text);
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const seen = [red, green, blue].map((x, i) => x * alpha + back[i] * (1 - alpha));
  const [dark, light] = [luminance(seen), luminance(back.slice(0, 3))].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

describe('contrast', () => {
  it('is worked out as WCAG says', () => {
    expect(contrast('#fff', '#000000')).toBeCloseTo(21);
    expect(contrast('rgba(0, 0, 0, 0.5)', '#ffffff')).toBeCloseTo(contrast('rgb(127.5, 127.5, 127.5)', '#fff'));
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  const apps = ['family', 'business'] as const;

  it.each(apps.flatMap((app) => (['light', 'dark'] as const).map((mode) => [app, mode] as const)))('of text on and in the colours of the home brand is at least 4.5:1 (%s, %s)', (app, mode) => {
    const { colorSchemes } = createBrandTheme(loadBrand('home'), {}, app) as Theme & {
      colorSchemes: Record<'light' | 'dark', { palette: Palette }>;
    };
    const { primary, secondary, background, text } = colorSchemes[mode].palette;
    for (const color of [primary, secondary]) {
      // Buttons and bars, buttons under the pointer, and text buttons and links on cards.
      expect(contrast(color.contrastText, color.main)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color.contrastText, color.dark)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color.main, background.paper)).toBeGreaterThanOrEqual(4.5);
    }
    // On the map while shopping (CM-085): the counts, and the sections with nothing to get.
    expect(contrast(text.primary, background.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text.secondary, background.paper)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(apps)('of tabs on the bar that are not open, and of error texts in a dark dialog, is at least 4.5:1 (%s)', (app) => {
    const theme = createBrandTheme(loadBrand('home'), {}, app) as Theme & {
      colorSchemes: Record<'light' | 'dark', { palette: Palette }>;
    };
    const { MuiAppBar, MuiTab, MuiDialog } = theme.components as unknown as {
      MuiAppBar: { styleOverrides: { root: (props: { theme: Theme }) => { backgroundColor?: string; color?: string } } };
      MuiTab: { styleOverrides: { textColorInherit: { opacity: number } } };
      MuiDialog: { styleOverrides: { paper: (props: { theme: Theme }) => { backgroundColor?: string } } };
    };
    const { light, dark } = theme.colorSchemes;
    const tabText = (color: string) => `rgba(${[...channels(color).slice(0, 3), MuiTab.styleOverrides.textColorInherit.opacity].join(', ')})`;
    expect(contrast(tabText(light.palette.primary.contrastText), light.palette.primary.main)).toBeGreaterThanOrEqual(4.5);
    const darkBar = MuiAppBar.styleOverrides.root({ theme: { ...theme, palette: dark.palette } });
    expect(contrast(tabText(darkBar.color ?? ''), darkBar.backgroundColor ?? '')).toBeGreaterThanOrEqual(4.5);

    const dialogIn = (mode: 'light' | 'dark') =>
      MuiDialog.styleOverrides.paper({ theme: { ...theme, palette: theme.colorSchemes[mode].palette } });
    expect(contrast(dark.palette.error.main, dialogIn('dark').backgroundColor ?? '')).toBeGreaterThanOrEqual(4.5);
    expect(dialogIn('light')).toEqual({});
  });
});
