import { useLayoutEffect, useRef } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import VerticalAlignTopRounded from '@mui/icons-material/VerticalAlignTopRounded';
import type { StockItem } from '../../inventory/client';
import { useBusinessTexts } from '../texts';

interface ArrangeTilesProps {
  /** As the tiles are now. */
  readonly items: readonly StockItem[];
  readonly hasOwnOrder: boolean;
  /** Null: the most sold first again. */
  readonly onChange: (ids: readonly number[] | null) => void;
  readonly onDone: () => void;
}

/** The order of the tiles on this device, set by the owner; with buttons, so that it also works without a mouse or a steady hand. */
export function ArrangeTiles({ items, hasOwnOrder, onChange, onDone }: ArrangeTilesProps) {
  const { t } = useBusinessTexts();
  const pressed = useRef<HTMLElement | null>(null);
  // A row that moves loses the focus.
  useLayoutEffect(() => {
    pressed.current?.focus();
    pressed.current = null;
  }, [items]);

  const move = (from: number, to: number, button: HTMLElement): void => {
    if (to < 0 || to >= items.length || to === from) {
      return;
    }
    pressed.current = button;
    const ids = items.map(({ id }) => id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id);
    onChange(ids);
  };

  return (
    <Stack spacing={2} sx={{ p: 2, maxWidth: 640 }}>
      <Typography>{t('business.sell.arrange.text')}</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button variant="contained" onClick={onDone}>
          {t('business.sell.arrange.done')}
        </Button>
        {hasOwnOrder && <Button onClick={() => onChange(null)}>{t('business.sell.arrange.mostSold')}</Button>}
      </Box>
      <Box component="ol" aria-label={t('business.sell.products')} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {items.map(({ id, name }, i) => (
          <Box component="li" key={id} sx={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{name}</Typography>
            <IconButton aria-label={t('business.sell.arrange.first', { name })} aria-disabled={i === 0} onClick={(e) => move(i, 0, e.currentTarget)}>
              <VerticalAlignTopRounded />
            </IconButton>
            <IconButton aria-label={t('business.sell.arrange.earlier', { name })} aria-disabled={i === 0} onClick={(e) => move(i, i - 1, e.currentTarget)}>
              <ArrowUpwardRounded />
            </IconButton>
            <IconButton aria-label={t('business.sell.arrange.later', { name })} aria-disabled={i === items.length - 1} onClick={(e) => move(i, i + 1, e.currentTarget)}>
              <ArrowDownwardRounded />
            </IconButton>
          </Box>
        ))}
      </Box>
    </Stack>
  );
}
