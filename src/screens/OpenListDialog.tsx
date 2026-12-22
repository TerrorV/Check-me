import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { useTexts } from '../i18n/context';
import { parseListRef } from '../routing/shareLink';

interface OpenListDialogProps {
  /** Share link of the open list, shown so it can be copied. */
  readonly currentLink: string | null;
  readonly onOpen: (listId: string) => void;
  readonly onClose: () => void;
}

export function OpenListDialog({ currentLink, onOpen, onClose }: OpenListDialogProps) {
  const { t } = useTexts();
  const [ref, setRef] = useState('');
  const [error, setError] = useState(false);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const listId = parseListRef(ref);
    if (listId === null) {
      setError(true);
      return;
    }
    onOpen(listId);
  };

  return (
    <Dialog open onClose={onClose} fullWidth aria-labelledby="open-list-title">
      <form onSubmit={submit}>
        <DialogTitle id="open-list-title">{t('openList.title')}</DialogTitle>
        <DialogContent>
          {currentLink !== null && (
            <DialogContentText sx={{ mb: 2, wordBreak: 'break-all' }}>
              {t('openList.share')} <span data-testid="share-link">{currentLink}</span>
            </DialogContentText>
          )}
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label={t('openList.field')}
            autoComplete="off"
            value={ref}
            onChange={(e) => {
              setRef(e.target.value);
              setError(false);
            }}
            error={error}
            helperText={error ? t('openList.invalid') : ' '}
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
