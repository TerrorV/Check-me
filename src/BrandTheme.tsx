import { useMemo, type ReactNode } from 'react';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { colorsOf } from '../brand/colors';
import type { BrandApp } from '../brand/types';
import { brand } from './brand';
import { useSharedTexts } from './i18n/context';
import { createBrandTheme } from './theme';

/** The brand's theme, for one of its two apps, with MUI's own texts in the active language. */
export function BrandTheme({ app = 'family', children }: { readonly app?: BrandApp; readonly children: ReactNode }) {
  const { mui } = useSharedTexts();
  const theme = useMemo(() => createBrandTheme(brand, mui, app), [mui, app]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme={colorsOf(brand, app).dark !== null} />
      {children}
    </ThemeProvider>
  );
}
