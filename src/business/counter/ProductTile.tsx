import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import type { Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { tileColor, tileLetters } from './tiles';
import { visuallyHidden } from './visuallyHidden';

/** The tiles of a page: as many beside each other as fit, two on a phone. */
export function Tiles({ label, wide = false, children }: { readonly label: string; readonly wide?: boolean; readonly children: ReactNode }) {
  return (
    <Box
      component="ul"
      aria-label={label}
      sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1, gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${wide ? '15rem' : '8.5rem'}), 1fr))` }}
    >
      {children}
    </Box>
  );
}

interface ProductTileProps {
  readonly name: string;
  /** Under the name, a line each. */
  readonly notes: readonly string[];
  /** Not enough of it: the first line says so, and stands out. */
  readonly isWarning?: boolean;
  /** How much of it is in the order. */
  readonly count?: string | null;
  /** Read out in place of `count`. */
  readonly countLabel?: string;
  readonly onTap: () => void;
}

/** One product to tap: its colour and letters, its name, and what there is of it. */
export function ProductTile({ name, notes, isWarning = false, count = null, countLabel, onTap }: ProductTileProps) {
  return (
    <Box component="li" sx={{ display: 'flex', minWidth: 0 }}>
      <ButtonBase
        onClick={onTap}
        sx={{
          position: 'relative',
          flex: 1,
          minWidth: 0,
          minHeight: 112,
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
          textAlign: 'left',
          overflow: 'hidden',
          borderRadius: 2,
          border: '2px solid',
          borderColor: count === null ? 'divider' : 'primary.main',
          bgcolor: 'background.paper',
          touchAction: 'manipulation', // two quick taps are two, not a zoom
          '&.Mui-focusVisible': { outline: (theme: Theme) => `3px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
        }}
      >
        <Box aria-hidden sx={{ bgcolor: tileColor(name), color: '#fff', px: 1.25, py: 0.75, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'space-between', typography: 'h6' }}>
          <span>{tileLetters(name)}</span>
          {count !== null && (
            <Box component="span" sx={{ bgcolor: '#fff', color: '#000', borderRadius: 4, px: 1, typography: 'subtitle1', fontWeight: 700 }}>
              {count}
            </Box>
          )}
        </Box>
        <Box sx={{ p: 1.25, overflowWrap: 'anywhere' }}>
          <Typography component="span" sx={{ display: 'block', fontWeight: 600, lineHeight: 1.25 }}>
            {name}
          </Typography>
          {notes.map((note, i) => (
            <Typography
              key={note}
              component="span"
              variant="body2"
              sx={{ display: 'block', color: isWarning && i === 0 ? 'text.primary' : 'text.secondary', fontWeight: isWarning && i === 0 ? 700 : undefined }}
            >
              {note}
            </Typography>
          ))}
          {countLabel !== undefined && (
            <Box component="span" sx={visuallyHidden}>
              {countLabel}
            </Box>
          )}
        </Box>
      </ButtonBase>
    </Box>
  );
}
