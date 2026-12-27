import Alert from '@mui/material/Alert';
import { useTexts } from '../i18n/context';
import { shareLink } from '../routing/shareLink';
import { ShareLinkDialog } from '../screens/ShareLinkDialog';
import { storeLink } from '../stores/route';
import type { HouseholdDocument } from './api';

interface ShareDocumentDialogProps {
  readonly document: Pick<HouseholdDocument, 'id' | 'kind' | 'access'>;
  readonly name: string;
  readonly householdName: string;
  /** The server does not have it yet. */
  readonly onlyHere: boolean;
  readonly onClose: () => void;
}

/** The link of a list or a store of the household and its QR code, and who can open it. */
export function ShareDocumentDialog({ document, name, householdName, onlyHere, onClose }: ShareDocumentDialogProps) {
  const { t } = useTexts();
  const isStore = __FEATURE_STORES__ && document.kind === 'store';
  return (
    <ShareLinkDialog
      title={name}
      text={
        document.access === 'members'
          ? t('documents.share.members', { household: householdName })
          : t(isStore ? 'documents.share.store' : 'documents.share.list')
      }
      link={isStore ? storeLink(document.id) : shareLink(document.id)}
      linkTitle={name}
      testId="document-link"
      qrLabel={t(isStore ? 'stores.share.qr' : 'openList.qr')}
      qrHint={t(isStore ? 'stores.share.qrHint' : 'openList.qrHint')}
      onClose={onClose}
    >
      {onlyHere && (
        <Alert severity="info" sx={{ mb: 1 }}>
          {t('documents.share.onlyHere')}
        </Alert>
      )}
    </ShareLinkDialog>
  );
}
