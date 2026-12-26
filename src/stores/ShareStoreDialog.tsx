import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { QrCode } from '../screens/QrCode';
import { storeLink } from './route';
import type { StoreView } from './types';

interface ShareStoreDialogProps {
  readonly store: StoreView;
  readonly onClose: () => void;
}

/**
 * The store's link, as text and as a QR code for another phone (PLAN.md D20). Copying and sending need HTTPS (or
 * localhost) and browser support; the text can always be selected.
 */
export function ShareStoreDialog({ store, onClose }: ShareStoreDialogProps) {
  const { t } = useTexts();
  const [copied, setCopied] = useState(false);
  const link = storeLink(store.id);
  // Both are missing in some browsers and on plain http, whatever their types say.
  const { clipboard, share } = navigator as Partial<Navigator>;

  const copy = async (): Promise<void> => {
    try {
      await clipboard?.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false); // refused; the link is there to select
    }
  };
  const send = async (): Promise<void> => {
    try {
      await navigator.share({ title: store.name, url: link });
    } catch {
      // The user closed the device's share sheet.
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="share-store-title">
      <DialogTitle id="share-store-title">{t('stores.share')}</DialogTitle>
      <DialogContent>
        <DialogContentText>{t('stores.share.text')}</DialogContentText>
        <Typography data-testid="store-link" sx={{ my: 1, wordBreak: 'break-all', userSelect: 'all' }}>
          {link}
        </Typography>
        {store.onlyHere && (
          <Alert severity="info" sx={{ mb: 1 }}>
            {t('stores.share.onlyHere')}
          </Alert>
        )}
        <QrCode text={link} label={t('stores.share.qr')} />
        <DialogContentText variant="body2" sx={{ my: 1, textAlign: 'center' }}>
          {t('stores.share.qrHint')}
        </DialogContentText>
        <div role="status">{copied && <Alert severity="success">{t('stores.share.copied')}</Alert>}</div>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button onClick={onClose}>{t('stores.close')}</Button>
        {clipboard !== undefined && <Button onClick={() => void copy()}>{t('stores.share.copy')}</Button>}
        {share !== undefined && (
          <Button variant="contained" onClick={() => void send()}>
            {t('stores.share.send')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
