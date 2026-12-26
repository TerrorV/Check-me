import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import { useTexts } from '../i18n/context';
import type { AccountSession } from './AccountSession';
import { SignInDialog } from './SignInDialog';
import { useAccount } from './useAccount';

/** Above every screen: the session has ended, signing in did not work, or someone else's changes wait on this device. */
export function SessionNotice({ account }: { readonly account: AccountSession }) {
  const { t } = useTexts();
  const { status, signInProblem, leftBehind } = useAccount(account);
  const [signingIn, setSigningIn] = useState(false);
  return (
    <>
      {status === 'ended' && (
        <Alert
          severity="warning"
          sx={{ borderRadius: 0, flexWrap: 'wrap' }}
          action={
            <Button color="inherit" size="small" onClick={() => setSigningIn(true)}>
              {t('account.signInAgain')}
            </Button>
          }
        >
          {t('account.ended')}
        </Alert>
      )}
      {signInProblem !== null && (
        <Alert severity="warning" sx={{ borderRadius: 0 }} onClose={() => account.dismissSignInProblem()}>
          {t(signInProblem === 'cancelled' ? 'account.signIn.cancelled' : 'account.signIn.failed')}
        </Alert>
      )}
      {leftBehind !== null && (
        <Alert severity="info" sx={{ borderRadius: 0, overflowWrap: 'anywhere' }} onClose={() => account.dismissLeftBehind()}>
          {t('account.leftBehind', leftBehind)}
        </Alert>
      )}
      {signingIn && status === 'ended' && <SignInDialog account={account} onClose={() => setSigningIn(false)} />}
    </>
  );
}
