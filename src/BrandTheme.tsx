import { useMemo, type ReactNode } from 'react';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { brand } from './brand';
import { useSharedTexts } from './i18n/context';
import { createBrandTheme } from './theme';

/** The brand's theme, with MUI's own texts in the active language. */
export function BrandTheme({ children }: { readonly children: ReactNode }) {
  const { mui } = useSharedTexts();
  const theme = useMemo(() => createBrandTheme(brand, mui), [mui]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme={brand.colors.dark !== null} />
      {children}
    </ThemeProvider>
  );
}
