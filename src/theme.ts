import { createTheme, type Theme } from '@mui/material/styles';
import type { Brand, BrandColor, BrandPalette } from '../brand/types';

const color = (value: BrandColor) => (typeof value === 'string' ? { main: value } : { ...value });
const palette = (colors: BrandPalette) => ({ primary: color(colors.primary), secondary: color(colors.secondary) });

/** The MUI theme in the brand's colours. With dark colours it follows the device's light or dark mode. */
export function createBrandTheme({ colors }: Brand): Theme {
  if (colors.dark === null) {
    return createTheme({ palette: palette(colors.light) });
  }
  return createTheme({
    colorSchemes: { light: { palette: palette(colors.light) }, dark: { palette: palette(colors.dark) } },
  });
}
