import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { bgBG } from '@mui/material/locale';
import { createTheme, type Palette, type Theme } from '@mui/material/styles';
import type { Brand } from '../brand/types';
import defaultBrand from '../brand/default/brand.json';
import homeBrand from '../brand/home/brand.json';
import sampleBrand from '../brand/sample/brand.json';
import { MemoryListStore } from './store/MemoryListStore';
import { createBrandTheme } from './theme';

/** A theme without its functions. */
const plain = (theme: Theme): unknown => JSON.parse(JSON.stringify(theme));

describe('brand theme', () => {
  it('of the default brand is the standard MUI theme the app always had', () => {
    const theme = createBrandTheme(defaultBrand);
    expect(plain(theme)).toEqual(plain(createTheme()));
  });

  it('of another brand has its colours, light and dark', () => {
    // MUI's Theme type does not list colorSchemes.
    const { colorSchemes } = createBrandTheme(sampleBrand) as Theme & {
      colorSchemes: Record<'light' | 'dark', { palette: Palette }>;
    };
    expect(colorSchemes.light.palette.primary.main).toBe(sampleBrand.colors.light.primary);
    expect(colorSchemes.light.palette.secondary.main).toBe(sampleBrand.colors.light.secondary);
    expect(colorSchemes.dark.palette.primary.main).toBe(sampleBrand.colors.dark.primary);
    expect(colorSchemes.dark.palette.mode).toBe('dark');
  });

  it('of the portal has the colours it was given, light and dark, or else those of the brand', () => {
    const colorsIn = (brand: Brand, app: 'family' | 'business') => {
      const { colorSchemes } = createBrandTheme(brand, {}, app) as Theme & { colorSchemes: Record<'light' | 'dark', { palette: Palette }> };
      return [colorSchemes.light, colorSchemes.dark].flatMap(({ palette }) => [palette.primary.main, palette.secondary.main]);
    };
    const { colors: own, ...business } = homeBrand.business;
    const listed = ({ light, dark }: typeof own) => [light.primary, light.secondary, dark.primary, dark.secondary];
    expect(colorsIn(homeBrand, 'business')).toEqual(listed(own));
    expect(colorsIn(homeBrand, 'family')).toEqual(listed(homeBrand.colors));
    expect(colorsIn({ ...homeBrand, business }, 'business')).toEqual(listed(homeBrand.colors));
    // Without dark ones it stays light, whatever the first app does.
    expect(createBrandTheme({ ...homeBrand, business: { ...business, colors: { ...own, dark: null } } }, {}, 'business').palette.primary.main).toBe(own.light.primary);
    expect(createBrandTheme(defaultBrand, {}, 'business').palette).toEqual(expect.objectContaining({ primary: createTheme().palette.primary, mode: 'light' }));
  });

  it('leaves no button that deletes to its colour alone: a brand can have a red one for every button', () => {
    const sources = import.meta.glob<string>('./**/*.tsx', { query: '?raw', import: 'default', eager: true });
    const buttons = Object.values(sources).flatMap((source) => source.match(/<Button\b[^>]*?color="error"(?:[^>]|=>|\/>(?=\}))*/g) ?? []);
    expect(buttons.length).toBeGreaterThan(8);
    expect(buttons.filter((button) => !button.includes('startIcon='))).toEqual([]);
  });

  it.each([defaultBrand, sampleBrand])("has MUI's own texts in the given language and keeps the rest ($name)", (brand) => {
    const { components, ...rest } = createBrandTheme(brand, bgBG);
    const { components: before, ...restBefore } = createBrandTheme(brand);
    expect(components?.MuiAlert?.defaultProps?.closeText).toBe('Затвори');
    // Without the functions, which are new ones in every theme.
    expect(JSON.parse(JSON.stringify(components))).toMatchObject(JSON.parse(JSON.stringify(before ?? {})));
    expect(Object.keys(components ?? {})).toEqual(expect.arrayContaining(Object.keys(before ?? {})));
    expect(plain(rest as Theme)).toEqual(plain(restBefore as Theme));
  });
});

describe('app bar', () => {
  beforeEach(() => {
    vi.resetModules();
    window.history.replaceState(null, '', '/');
  });

  const renderBranded = async (brand: Brand) => {
    vi.doMock('./brand', () => ({ brand }));
    const { default: App } = await import('./App');
    render(<App store={new MemoryListStore({ lists: [] })} />);
    vi.doUnmock('./brand');
  };

  it('shows the brand name and its support link', async () => {
    await renderBranded(sampleBrand);
    expect(await screen.findByRole('heading', { name: sampleBrand.name })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Help' })).toHaveAttribute('href', sampleBrand.supportUrl);
  });

  it('has no Help button without a support link', async () => {
    await renderBranded(defaultBrand);
    expect(await screen.findByRole('heading', { name: defaultBrand.name })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Help' })).not.toBeInTheDocument();
  });
});
