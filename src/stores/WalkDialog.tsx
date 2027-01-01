import { useId } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import { useTexts } from '../i18n/context';
import { corridorsOf, goesUp } from './aisles';
import type { Section } from './types';

interface WalkDialogProps {
  readonly sections: readonly Section[];
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

/** Says which walking order the store gets from its aisles, before it gets it. */
export function WalkDialog({ sections, onConfirm, onClose }: WalkDialogProps) {
  const { t, formatList } = useTexts();
  const id = useId();
  const outside = sections.filter((section) => section.aisle === undefined);
  const names = (some: readonly Section[]): string => formatList(some.map(({ name }) => name));
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
      <DialogTitle id={`${id}-title`}>{t('stores.aisles.walk')}</DialogTitle>
      <DialogContent id={`${id}-text`} sx={{ overflowWrap: 'anywhere' }}>
        <DialogContentText>{t('stores.aisles.walk.text')}</DialogContentText>
        <Box component="ol" role="list" sx={{ listStyle: 'none', m: 0, mt: 2, p: 0, display: 'grid', gap: 1 }}>
          {corridorsOf(sections)
            .filter((corridor) => corridor.sections.length > 0)
            .map(({ aisle, sections: inAisle }) => (
              <li key={aisle}>
                <Box component="strong" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  {t('stores.aisle', { aisle })}
                  {goesUp(aisle) ? <ArrowUpwardRounded sx={{ fontSize: 16 }} /> : <ArrowDownwardRounded sx={{ fontSize: 16 }} />}
                </Box>
                {names(inAisle)}
              </li>
            ))}
          {outside.length > 0 && (
            <li>
              <Box component="strong" sx={{ display: 'block' }}>
                {t('stores.aisles.walk.last')}
              </Box>
              {names(outside)}
            </li>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button autoFocus variant="contained" onClick={onConfirm}>
          {t('stores.aisles.walk.submit')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
