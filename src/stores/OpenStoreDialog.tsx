import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { useTexts } from '../i18n/context';
import { parseStoreRef } from './route';

interface OpenStoreDialogProps {
  readonly onOpen: (storeId: string) => void;
  readonly onClose: () => void;
}

export function OpenStoreDialog({ onOpen, onClose }: OpenStoreDialogProps) {
  const { t } = useTexts();
  const [ref, setRef] = useState('');
  const [error, setError] = useState(false);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const storeId = parseStoreRef(ref);
    if (storeId === null) {
      setError(true);
      return;
    }
    onOpen(storeId);
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="open-store-title">
      <form onSubmit={submit}>
        <DialogTitle id="open-store-title">{t('stores.link.title')}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label={t('stores.link.field')}
            autoComplete="off"
            value={ref}
            onChange={(e) => {
              setRef(e.target.value);
              setError(false);
            }}
            error={error}
            helperText={error ? t('stores.link.invalid') : ' '}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="contained">
            {t('openList.open')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
