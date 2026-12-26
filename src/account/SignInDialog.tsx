import { useId } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import { useTexts } from '../i18n/context';
import type { AccountSession } from './AccountSession';
import { useAccount } from './useAccount';

interface SignInDialogProps {
  readonly account: AccountSession;
  readonly onClose: () => void;
}

/** The ways to sign in this server offers; each leaves the app and comes back. */
export function SignInDialog({ account, onClose }: SignInDialogProps) {
  const { t } = useTexts();
  const { providers, status, me } = useAccount(account);
  const titleId = useId();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle id={titleId}>{t('account.signIn')}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2, overflowWrap: 'anywhere' }}>
          {status === 'ended' && me !== null ? t('account.signIn.same', { name: me.displayName }) : t('account.signIn.device')}
        </DialogContentText>
        <Stack spacing={1}>
          {(providers ?? []).map((provider) => (
            <Button key={provider.name} variant="outlined" onClick={() => account.signIn(provider.name)}>
              {provider.displayName}
            </Button>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}
