import { useState, type FormEvent, type ReactNode } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import QrCodeScannerRounded from '@mui/icons-material/QrCodeScannerRounded';
import { parseInvitation } from '../account/route';
import { useTexts } from '../i18n/context';
import { parseListRef } from '../routing/shareLink';
import { ScanToOpen } from '../scan/ScanToOpen';
import { QrCode } from './QrCode';

interface OpenListDialogProps {
  /** Share link of the open list, shown so it can be copied, and as a QR code for another phone. */
  readonly currentLink: string | null;
  /** Who can open that link, where it is not simply everyone who has it. */
  readonly linkNote?: string;
  /** Why what is ticked off on the open list goes to no inventory, where that is so. */
  readonly inventoryNote?: string;
  /** Above the field: what to say instead of the link, and other lists to choose from. */
  readonly children?: ReactNode;
  readonly onOpen: (listId: string) => void;
  /** A store's code was scanned instead of a list's; absent where the app has no stores. */
  readonly onOpenStore?: (storeId: string) => void;
  /** An invitation to a household was scanned or entered; gets its token. Absent where the app has no accounts. */
  readonly onInvitation?: (token: string) => void;
  readonly onClose: () => void;
}

export function OpenListDialog({ currentLink, linkNote, inventoryNote, children, onOpen, onOpenStore, onInvitation, onClose }: OpenListDialogProps) {
  const { t } = useTexts();
  const [ref, setRef] = useState('');
  const [error, setError] = useState(false);
  const [scanning, setScanning] = useState(false);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const invitation = parseInvitation(ref);
    if (invitation !== null && onInvitation !== undefined) {
      onInvitation(invitation);
      return;
    }
    const listId = parseListRef(ref);
    if (listId === null) {
      setError(true);
      return;
    }
    onOpen(listId);
  };

  return (
    <>
      <Dialog open onClose={onClose} fullWidth aria-labelledby="open-list-title">
        <form onSubmit={submit}>
          <DialogTitle id="open-list-title">{t('openList.title')}</DialogTitle>
          <DialogContent>
            {currentLink !== null && (
              <>
                <DialogContentText sx={{ mb: 2, wordBreak: 'break-all' }}>
                  {t('openList.share')} <span data-testid="share-link">{currentLink}</span>
                </DialogContentText>
                {linkNote !== undefined && (
                  <DialogContentText variant="body2" sx={{ mb: 2, overflowWrap: 'anywhere' }}>
                    {linkNote}
                  </DialogContentText>
                )}
                <QrCode text={currentLink} label={t('openList.qr')} />
                <DialogContentText variant="body2" sx={{ mt: 1, mb: 2, textAlign: 'center' }}>
                  {t('openList.qrHint')}
                </DialogContentText>
              </>
            )}
            {children}
            {inventoryNote !== undefined && (
              <DialogContentText variant="body2" sx={{ mb: 2 }}>
                {inventoryNote}
              </DialogContentText>
            )}
            <TextField
              // On a phone the focus opens the keyboard, which would cover the code.
              autoFocus={currentLink === null && children === undefined}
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
          expected="list"
          onOpenList={onOpen}
          onOpenStore={onOpenStore}
          onInvitation={onInvitation}
          onClose={() => setScanning(false)}
        />
      )}
    </>
  );
}
