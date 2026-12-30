import { familyPath, portal } from '../apps';
import { useSharedTexts } from '../i18n/context';
import { ShareLinkDialog } from '../screens/ShareLinkDialog';
import type { NewInvitation, Party } from './api';
import { useHouseholdTexts } from './householdTexts';
import { invitationLink } from './route';

interface InviteDialogProps {
  readonly party: Party;
  readonly invitation: NewInvitation;
  /** After what the code is for: that this app reads it too, where it can. */
  readonly scanHint?: string;
  readonly onClose: () => void;
}

/** A new invitation as link and QR code. The only time it can be shown: the server keeps no token. */
export function InviteDialog({ party, invitation, scanHint, onClose }: InviteDialogProps) {
  const { t: shared, formatDateTime } = useSharedTexts();
  const t = useHouseholdTexts();
  const isBusiness = party.kind === 'business';
  return (
    <ShareLinkDialog
      title={t('household.invite')}
      text={t(invitation.role === 'staff' ? 'household.invite.text.staff' : 'household.invite.text', { name: party.name })}
      link={invitationLink(invitation.token, isBusiness && portal !== null ? portal.path : familyPath)}
      linkTitle={shared(isBusiness ? 'join.title.business' : 'join.title')}
      testId="invitation-link"
      qrLabel={t('household.invite.qr')}
      qrHint={[t('household.invite.qrHint'), scanHint].filter((x) => x !== undefined).join(' ')}
      note={t('household.invite.once', { date: formatDateTime(new Date(invitation.expiresAt)) })}
      onClose={onClose}
    />
  );
}
