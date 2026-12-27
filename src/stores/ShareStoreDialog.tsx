import Alert from '@mui/material/Alert';
import { useTexts } from '../i18n/context';
import { ShareLinkDialog } from '../screens/ShareLinkDialog';
import { storeLink } from './route';
import type { StoreHousehold } from './StoresSection';
import type { StoreView } from './types';

interface ShareStoreDialogProps {
  readonly store: StoreView;
  /** The household it belongs to; null for none of this account. */
  readonly household: StoreHousehold | null;
  /** Nobody is signed in, and without that the server does not take a store. */
  readonly needsAccount: boolean;
  readonly onClose: () => void;
}

export function ShareStoreDialog({ store, household, needsAccount, onClose }: ShareStoreDialogProps) {
  const { t } = useTexts();
  return (
    <ShareLinkDialog
      title={t('stores.share')}
      text={household?.access === 'members' ? t('documents.share.members', { household: household.householdName }) : t('stores.share.text')}
      link={storeLink(store.id)}
      linkTitle={store.name}
      testId="store-link"
      qrLabel={t('stores.share.qr')}
      qrHint={t('stores.share.qrHint')}
      onClose={onClose}
    >
      {store.onlyHere && (
        <Alert severity="info" sx={{ mb: 1 }}>
          {t(needsAccount ? 'stores.share.needsAccount' : 'stores.share.onlyHere')}
        </Alert>
      )}
    </ShareLinkDialog>
  );
}
