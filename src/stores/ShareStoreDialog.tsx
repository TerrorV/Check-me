import Alert from '@mui/material/Alert';
import { useTexts } from '../i18n/context';
import { ShareLinkDialog } from '../screens/ShareLinkDialog';
import { storeLink } from './route';
import type { StoreView } from './types';

interface ShareStoreDialogProps {
  readonly store: StoreView;
  readonly onClose: () => void;
}

export function ShareStoreDialog({ store, onClose }: ShareStoreDialogProps) {
  const { t } = useTexts();
  return (
    <ShareLinkDialog
      title={t('stores.share')}
      text={t('stores.share.text')}
      link={storeLink(store.id)}
      linkTitle={store.name}
      testId="store-link"
      qrLabel={t('stores.share.qr')}
      qrHint={t('stores.share.qrHint')}
      onClose={onClose}
    >
      {store.onlyHere && (
        <Alert severity="info" sx={{ mb: 1 }}>
          {t('stores.share.onlyHere')}
        </Alert>
      )}
    </ShareLinkDialog>
  );
}
