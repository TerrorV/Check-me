import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import RemoveRounded from '@mui/icons-material/RemoveRounded';
import { useTexts } from '../i18n/context';
import { moveBox, resizeBox, sameBox, type MapBox, type StoreMap } from './storeMap';

interface MapControlsProps {
  readonly map: StoreMap;
  readonly box: MapBox;
  /** The entrance is always one cell. */
  readonly fixedSize: boolean;
  /** `next` gives the new box from the one there is by then. */
  readonly onChange: (next: (box: MapBox) => MapBox) => void;
  readonly removeLabel: string;
  readonly onRemove: () => void;
}

/** Moves and resizes what is selected on the map one cell at a time: for small boxes, and without dragging. */
export function MapControls({ map, box, fixedSize, onChange, removeLabel, onRemove }: MapControlsProps) {
  const { t } = useTexts();
  const step = (label: string, icon: ReactNode, next: (from: MapBox) => MapBox) => {
    const atEnd = sameBox(box, next(box));
    return (
      <IconButton
        aria-label={label}
        // Not `disabled`: the button would lose the keyboard focus at the edge of the map.
        aria-disabled={atEnd}
        onClick={() => {
          if (!atEnd) {
            onChange(next);
          }
        }}
        sx={atEnd ? { opacity: 0.35 } : undefined}
      >
        {icon}
      </IconButton>
    );
  };
  const row = (label: string, buttons: ReactNode) => (
    <Box role="group" aria-label={label} sx={{ display: 'flex', alignItems: 'center' }}>
      <Typography variant="body2" aria-hidden>
        {label}
      </Typography>
      {buttons}
    </Box>
  );

  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
        {row(
          t('stores.map.move'),
          <>
            {step(t('stores.map.left'), <ArrowBackRounded />, (from) => moveBox(map, from, -1, 0))}
            {step(t('stores.map.up'), <ArrowUpwardRounded />, (from) => moveBox(map, from, 0, -1))}
            {step(t('stores.map.down'), <ArrowDownwardRounded />, (from) => moveBox(map, from, 0, 1))}
            {step(t('stores.map.right'), <ArrowForwardRounded />, (from) => moveBox(map, from, 1, 0))}
          </>,
        )}
        {!fixedSize && (
          <>
            {row(
              t('stores.map.width'),
              <>
                {step(t('stores.map.narrower'), <RemoveRounded />, (from) => resizeBox(map, from, -1, 0))}
                {step(t('stores.map.wider'), <AddRounded />, (from) => resizeBox(map, from, 1, 0))}
              </>,
            )}
            {row(
              t('stores.map.height'),
              <>
                {step(t('stores.map.lower'), <RemoveRounded />, (from) => resizeBox(map, from, 0, -1))}
                {step(t('stores.map.higher'), <AddRounded />, (from) => resizeBox(map, from, 0, 1))}
              </>,
            )}
          </>
        )}
      </Box>
      <Button size="small" onClick={onRemove}>
        {removeLabel}
      </Button>
    </>
  );
}
