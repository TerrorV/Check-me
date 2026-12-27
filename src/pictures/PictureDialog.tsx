import { useId } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { useTexts } from '../i18n/context';
import type { PictureView } from './usePicture';

interface PictureDialogProps {
  readonly name: string;
  readonly view: PictureView;
  readonly onClose: () => void;
}

/** The picture of an item, as large as the screen allows. */
export function PictureDialog({ name, view, onClose }: PictureDialogProps) {
  const { t } = useTexts();
  const id = useId();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" aria-labelledby={id}>
      <DialogTitle id={id} sx={{ overflowWrap: 'anywhere' }}>
        {name}
      </DialogTitle>
      <DialogContent sx={{ px: { xs: 1, sm: 3 }, textAlign: 'center' }}>
        {view.state === 'ready' ? (
          <Box
            component="img"
            src={view.url}
            alt={t('picture.of', { name })}
            sx={{ display: 'block', mx: 'auto', maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }}
          />
        ) : view.state === 'loading' ? (
          <CircularProgress aria-label={t('picture.loading')} />
        ) : (
          <Alert severity="info" sx={{ textAlign: 'start' }}>
            {t(view.state === 'missing' ? 'picture.missing' : 'picture.unavailable')}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  );
}
