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

/** For fingers at a counter: nothing to tap is smaller than 48 px (CM-136). */
const target = { minHeight: 48, minWidth: 48 };
const touch: ThemeOptions = {
  components: {
    MuiButton: { styleOverrides: { root: target } },
    MuiIconButton: { styleOverrides: { root: target } },
    // The chosen one is told by its background; its text in the primary colour on that would be too faint.
    MuiToggleButton: { styleOverrides: { root: ({ theme }) => ({ ...target, '&.Mui-selected': { color: (theme.vars ?? theme).palette.text.primary } }) } },
    MuiMenuItem: { styleOverrides: { root: target } },
    MuiRadio: { styleOverrides: { root: target } },
    MuiCheckbox: { styleOverrides: { root: target } },
    MuiInputBase: { styleOverrides: { root: { minHeight: 48 } } },
  },
};

/** The MUI theme in the brand's colours. With dark colours it follows the device's light or dark mode; without, it is plain MUI. `mui`: MUI's own texts in the active language. `forTouch`: with larger things to tap. */
export function createBrandTheme({ colors }: Brand, mui: Localization = {}, forTouch = false): Theme {
  const more = forTouch ? touch : {};
  if (colors.dark === null) {
    return createTheme({ palette: palette(colors.light) }, mui, more);
  }
  return createTheme(
    {
      colorSchemes: { light: { palette: palette(colors.light) }, dark: { palette: palette(colors.dark) } },
      components: readable,
    },
    mui,
    more,
  );
}
