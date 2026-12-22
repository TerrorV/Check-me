import { createTheme, type Theme, type ThemeOptions } from '@mui/material/styles';
import type { Localization } from '@mui/material/locale';
import type { Brand, BrandColor, BrandPalette } from '../brand/types';

const color = (value: BrandColor) => (typeof value === 'string' ? { main: value } : { ...value });
const palette = (colors: BrandPalette) => ({ primary: color(colors.primary), secondary: color(colors.secondary) });

/** What MUI leaves too faint once the bars and dialogs have brand colours (CM-074). */
const readable: ThemeOptions['components'] = {
  // On the app bar: the tabs that are not open, and the line under the open one, which would be the secondary
  // colour on the primary one.
  MuiTab: { styleOverrides: { textColorInherit: { opacity: 0.8, '&.Mui-selected': { opacity: 1 } } } },
  MuiTabs: { styleOverrides: { indicator: { backgroundColor: 'currentColor' } } },
  // MUI's dark dialogs are a mid grey on which error texts have a contrast of 3:1.
  MuiDialog: {
    styleOverrides: {
      paper: ({ theme }) => theme.applyStyles('dark', { backgroundColor: '#1c1c1c', backgroundImage: 'none' }),
    },
  },
};

/** The MUI theme in the brand's colours. With dark colours it follows the device's light or dark mode; without, it is plain MUI. `mui`: MUI's own texts in the active language. */
export function createBrandTheme({ colors }: Brand, mui: Localization = {}): Theme {
  if (colors.dark === null) {
    return createTheme({ palette: palette(colors.light) }, mui);
  }
  return createTheme(
    {
      colorSchemes: { light: { palette: palette(colors.light) }, dark: { palette: palette(colors.dark) } },
      components: readable,
    },
    mui,
  );
}
