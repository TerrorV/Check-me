import { useTexts } from '../i18n/context';
import { ShareLinkDialog } from '../screens/ShareLinkDialog';
import type { NewInvitation } from './api';
import { invitationLink } from './route';

interface InviteDialogProps {
  readonly householdName: string;
  readonly invitation: NewInvitation;
  readonly onClose: () => void;
}

/** A new invitation as link and QR code. The only time it can be shown: the server keeps no token. */
export function InviteDialog({ householdName, invitation, onClose }: InviteDialogProps) {
  const { t, formatDateTime } = useTexts();
  return (
    <ShareLinkDialog
      title={t('household.invite')}
      text={t('household.invite.text', { name: householdName })}
      link={invitationLink(invitation.token)}
      linkTitle={t('join.title')}
      testId="invitation-link"
      qrLabel={t('household.invite.qr')}
      qrHint={__FEATURE_SCAN__ ? `${t('household.invite.qrHint')} ${t('scan.qrInvitation')}` : t('household.invite.qrHint')}
      note={t('household.invite.once', { date: formatDateTime(new Date(invitation.expiresAt)) })}
      onClose={onClose}
    />
  );
}
