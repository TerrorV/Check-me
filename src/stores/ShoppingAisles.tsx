import { useMemo } from 'react';
import Box from '@mui/material/Box';
import DirectionsWalkRounded from '@mui/icons-material/DirectionsWalkRounded';
import { useTexts } from '../i18n/context';
import { corridorsOf, wayTo } from './aisles';
import { Corridors } from './Corridors';
import { shelfNameSx, shelfSx } from './shelf';
import type { Stop } from './shoppingStop';
import type { Section } from './types';

interface ShoppingAislesProps {
  readonly sections: readonly Section[];
  readonly stops: readonly Stop[];
  /** The section where something was ticked off last; the way starts there. */
  readonly fromId: string | null;
  readonly onOpen: (stop: Stop) => void;
}

/** The aisles to look at and to tap: what is left in each section, and the way to the next one. */
export function ShoppingAisles({ sections, stops, fromId, onOpen }: ShoppingAislesProps) {
  const { t, formatNumber } = useTexts();
  const corridors = useMemo(() => corridorsOf(sections), [sections]);
  const nextStop = stops.find(({ next }) => next);
  const way = useMemo(() => (nextStop === undefined ? undefined : wayTo(corridors, fromId, nextStop.id)), [corridors, fromId, nextStop]);
  return (
    <Corridors
      label={t('stores.aisles.map')}
      corridors={corridors}
      way={way}
      current={nextStop?.aisle}
      drawSection={({ id }) => {
        const stop = stops.find((x) => x.id === id);
        if (stop === undefined) {
          return null;
        }
        const { name, items, next, details } = stop;
        const left = items.length > 0;
        return (
          <Box
            component="button"
            type="button"
            aria-label={`${name}: ${details}`}
            data-state={next ? 'next' : left ? 'left' : 'finished'}
            onClick={() => onOpen(stop)}
            sx={{
              ...shelfSx,
              cursor: 'pointer',
              touchAction: 'manipulation',
              // Below the sticky app bar when the focus scrolls it into view.
              scrollMargin: '80px',
              borderColor: left ? 'primary.main' : 'text.disabled',
              ...(!left && { borderStyle: 'dashed' }),
              bgcolor: left ? 'primary.main' : 'background.paper',
              color: left ? 'primary.contrastText' : 'text.secondary',
              ...(next && { boxShadow: (theme) => `0 0 0 3px ${(theme.vars ?? theme).palette.text.primary}` }),
              '&:focus-visible': { outline: '3px solid', outlineColor: 'text.primary', outlineOffset: '1px' },
            }}
          >
            <Box component="span" sx={{ ...shelfNameSx, fontWeight: left ? 'bold' : undefined }}>
              {name}
            </Box>
            {left && (
              <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: '4px', mt: '2px' }}>
                {next && <DirectionsWalkRounded sx={{ fontSize: 16 }} />}
                <Box
                  component="span"
                  sx={{ minWidth: 16, px: '4px', borderRadius: '8px', bgcolor: 'background.paper', color: 'text.primary', fontWeight: 'bold' }}
                >
                  {formatNumber(items.length)}
                </Box>
              </Box>
            )}
          </Box>
        );
      }}
    />
  );
}
