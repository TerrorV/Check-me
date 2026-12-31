import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { bgBG } from '@mui/material/locale';
import { createTheme, type Palette, type Theme } from '@mui/material/styles';
import type { Brand } from '../brand/types';
import defaultBrand from '../brand/default/brand.json';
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

  it.each([defaultBrand, sampleBrand])("has MUI's own texts in the given language and keeps the rest ($name)", (brand) => {
    const { components, ...rest } = createBrandTheme(brand, bgBG);
    const { components: before, ...restBefore } = createBrandTheme(brand);
    expect(components?.MuiAlert?.defaultProps?.closeText).toBe('Затвори');
    expect(components).toMatchObject(before ?? {});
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
