import type { ReactNode } from 'react';
import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';

/** The bar at the top with the name of the page. */
export function TopBar({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
  return (
    <AppBar position="sticky">
      <Toolbar sx={{ gap: 1 }}>
        <Typography variant="h6" component="h1" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.25 }}>
          {title}
        </Typography>
        {children}
      </Toolbar>
    </AppBar>
  );
}
