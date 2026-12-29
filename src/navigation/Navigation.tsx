import type { ReactElement } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import GlobalStyles from '@mui/material/GlobalStyles';
import type { Theme } from '@mui/material/styles';
import { useTexts } from '../i18n/context';

export type PlaceId = 'lists' | 'inventory' | 'stores' | 'household';

export interface Place {
  readonly id: PlaceId;
  readonly label: string;
  readonly href: string;
  readonly icon: ReactElement;
}

interface NavigationProps {
  readonly places: readonly Place[];
  readonly current: PlaceId;
}

/** Room for the bar beside the page, whatever the page is; what appears at the bottom of the screen stays above it. */
const pageBesideBar = (theme: Theme) => ({
  ':root': {
    '--bar-bottom': 'calc(56px + env(safe-area-inset-bottom, 0px))',
    '--bar-side': '0px',
    [theme.breakpoints.up('md')]: { '--bar-bottom': '0px', '--bar-side': '96px' },
  },
  html: { scrollPaddingBottom: 'var(--bar-bottom)' },
  body: { paddingBottom: 'var(--bar-bottom)', paddingLeft: 'var(--bar-side)' },
  'body .MuiSnackbar-root': { marginBottom: 'var(--bar-bottom)' },
});

/** The main places by name (PLAN.md D26): a bar at the bottom of a phone, at the side of a wide screen. None for one place. */
export function Navigation({ places, current }: NavigationProps) {
  const { t } = useTexts();
  if (places.length < 2) {
    return null;
  }
  return (
    <>
      <GlobalStyles styles={pageBesideBar} />
      <Box
        component="nav"
        aria-label={t('nav.label')}
        sx={{
          position: 'fixed',
          zIndex: 'appBar',
          left: 0,
          bottom: 0,
          right: { xs: 0, md: 'auto' },
          top: { xs: 'auto', md: 0 },
          width: { md: 'var(--bar-side)' },
          height: { xs: 'var(--bar-bottom)', md: 'auto' },
          pb: { xs: 'env(safe-area-inset-bottom, 0px)', md: 0 },
          pt: { md: 1 },
          display: 'flex',
          flexDirection: { xs: 'row', md: 'column' },
          gap: { md: 1 },
          bgcolor: 'background.paper',
          borderColor: 'divider',
          borderStyle: 'solid',
          borderWidth: { xs: '1px 0 0', md: '0 1px 0 0' },
        }}
      >
        {places.map(({ id, label, href, icon }) => {
          const isCurrent = id === current;
          return (
            <ButtonBase
              key={id}
              component="a"
              href={href}
              aria-current={isCurrent ? 'page' : undefined}
              sx={{
                // By the length of its word: the longest one needs more than a quarter of a narrow phone.
                flex: { xs: '1 1 auto', md: 'none' },
                minWidth: 0,
                minHeight: { md: 64 },
                flexDirection: 'column',
                gap: 0.25,
                typography: 'caption',
                lineHeight: 1.2,
                color: isCurrent ? 'primary.main' : 'text.secondary',
                '&.Mui-focusVisible': { outline: '2px solid', outlineOffset: '-3px' },
                // Not by colour alone: the open place also has a filled shape behind its icon.
                '& > span:first-of-type': { display: 'flex', px: 2, py: 0.25, borderRadius: 4, bgcolor: isCurrent ? 'action.selected' : undefined },
              }}
            >
              <span>{icon}</span>
              <span>{label}</span>
            </ButtonBase>
          );
        })}
      </Box>
    </>
  );
}
