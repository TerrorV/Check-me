import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import QrCodeScannerRounded from '@mui/icons-material/QrCodeScannerRounded';
import { useTexts } from '../i18n/context';
import { ScanToOpen } from '../scan/ScanToOpen';
import { parseStoreRef } from './route';

interface OpenStoreDialogProps {
  readonly onOpen: (storeId: string) => void;
  /** A list's code was scanned instead of a store's. */
  readonly onOpenList: (listId: string) => void;
  /** An invitation to a household was scanned; gets its token. */
  readonly onInvitation: ((token: string) => void) | undefined;
  readonly onClose: () => void;
}

export function OpenStoreDialog({ onOpen, onOpenList, onInvitation, onClose }: OpenStoreDialogProps) {
  const { t } = useTexts();
  const [ref, setRef] = useState('');
  const [error, setError] = useState(false);
  const [scanning, setScanning] = useState(false);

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
    <>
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
            {__FEATURE_SCAN__ && (
              <Button fullWidth variant="outlined" startIcon={<QrCodeScannerRounded />} onClick={() => setScanning(true)}>
                {t('scan.qrOpen')}
              </Button>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" variant="contained">
              {t('openList.open')}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
      {__FEATURE_SCAN__ && scanning && (
        <ScanToOpen
          expected="store"
          onOpenList={onOpenList}
          onOpenStore={onOpen}
          onInvitation={
            onInvitation &&
            ((token) => {
              onClose();
              onInvitation(token);
            })
          }
          onClose={() => setScanning(false)}
        />
      )}
    </>
  );
}
