import { useId } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import { useTexts } from '../i18n/context';
import type { AccountSession } from './AccountSession';
import { ProviderButtons } from './ProviderButtons';
import { useAccount } from './useAccount';

interface SignInDialogProps {
  readonly account: AccountSession;
  readonly onClose: () => void;
}

export function SignInDialog({ account, onClose }: SignInDialogProps) {
  const { t } = useTexts();
  const { status, me } = useAccount(account);
  const titleId = useId();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle id={titleId}>{t('account.signIn')}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2, overflowWrap: 'anywhere' }}>
          {status === 'ended' && me !== null ? t('account.signIn.same', { name: me.displayName }) : t('account.signIn.device')}
        </DialogContentText>
        <ProviderButtons account={account} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}
