import { createTheme, type Theme, type ThemeOptions } from '@mui/material/styles';
import type { Localization } from '@mui/material/locale';
import { colorsOf } from '../brand/colors';
import type { Brand, BrandApp, BrandColor, BrandColors, BrandPalette } from '../brand/types';

const color = (value: BrandColor) => (typeof value === 'string' ? { main: value } : { ...value });
const palette = (colors: BrandPalette) => ({ primary: color(colors.primary), secondary: color(colors.secondary) });

/** What MUI leaves too faint once the bars and dialogs have brand colours (CM-074). */
const readable: ThemeOptions['components'] = {
  // On the app bar: the tabs that are not open, and the line under the open one, which would be the secondary
  // colour on the primary one.
  MuiTab: { styleOverrides: { textColorInherit: { opacity: 0.8, '&.Mui-selected': { opacity: 1 } } } },
  MuiTabs: { styleOverrides: { indicator: { backgroundColor: 'currentColor' } } },
  // The field one types in has a frame and a label in the colour of the text: in a red primary colour it would look
  // like one that is filled in wrong (CM-144).
  MuiOutlinedInput: {
    styleOverrides: {
      root: ({ theme }) => ({
        '&.Mui-focused:not(.Mui-error) .MuiOutlinedInput-notchedOutline': { borderColor: (theme.vars ?? theme).palette.text.primary },
      }),
    },
  },
  MuiFormLabel: {
    styleOverrides: {
      root: ({ theme }) => ({ '&.Mui-focused:not(.Mui-error)': { color: (theme.vars ?? theme).palette.text.primary } }),
    },
  },
  // MUI's dark dialogs are a mid grey on which error texts have a contrast of 3:1.
  MuiDialog: {
    styleOverrides: {
      paper: ({ theme }) => theme.applyStyles('dark', { backgroundColor: '#1c1c1c', backgroundImage: 'none' }),
    },
  },
};

/**
 * MUI's bar is black in dark mode. Here it keeps the colour of the status bar above it, by which the two apps of a brand are
 * told apart, with the texts in white or black, whichever is readable (CM-144).
 */
const barIn = ({ statusBar }: BrandColors): ThemeOptions['components'] => ({
  MuiAppBar: {
    styleOverrides: {
      root: ({ theme }) =>
        theme.applyStyles('dark', { backgroundColor: statusBar, backgroundImage: 'none', color: theme.palette.getContrastText(statusBar) }),
    },
  },
});

/** Only in the portal. For fingers at a counter: nothing to tap is smaller than 48 px (CM-136). */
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

/** The MUI theme in the colours the brand has for the app. With dark colours it follows the device's light or dark mode; without, it is plain MUI. `mui`: MUI's own texts in the active language. */
export function createBrandTheme(brand: Brand, mui: Localization = {}, app: BrandApp = 'family'): Theme {
  const colors = colorsOf(brand, app);
  const more = app === 'business' ? touch : {};
  if (colors.dark === null) {
    return createTheme({ palette: palette(colors.light) }, mui, more);
  }
  return createTheme(
    {
      colorSchemes: { light: { palette: palette(colors.light) }, dark: { palette: palette(colors.dark) } },
      components: { ...readable, ...barIn(colors) },
    },
    mui,
    more,
  );
}
