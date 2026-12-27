import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import { useTexts } from '../i18n/context';
import { findDocument, type AccountSession } from './AccountSession';
import { documentsHash } from './route';
import { SignInDialog } from './SignInDialog';
import { useAccount } from './useAccount';

interface ClosedListProps {
  readonly account: AccountSession;
  readonly listId: string;
  /** `missing`: the server has no such list. For the others see ClosedReason. */
  readonly reason: 'refused' | 'membersOnly' | 'missing';
}

/** Instead of a list that the server does not open. */
export function ClosedList({ account, listId, reason }: ClosedListProps) {
  const { t } = useTexts();
  const state = useAccount(account);
  const [signingIn, setSigningIn] = useState(false);
  const { me, household } = state;
  const found = findDocument(state, listId);
  const householdId = found?.household.id;

  useEffect(() => {
    // Another member may have ended it just now; only the household's lists say so.
    if (householdId !== undefined) {
      void account.loadDocuments(householdId);
    }
  }, [account, householdId]);

  // Someone without an account is asked to sign in when a list is for members only, so for them "refused" is the end of it.
  const hasEnded = reason === 'refused' && (me === null || found?.document.ended === true);
  return (
    <Stack spacing={2} sx={{ p: 2, alignItems: 'flex-start' }}>
      <Alert severity="info">{t(hasEnded ? 'closed.ended' : `closed.${reason}`)}</Alert>
      {me === null && reason === 'membersOnly' && (
        <Button variant="contained" onClick={() => setSigningIn(true)}>
          {t('account.signIn')}
        </Button>
      )}
      {household !== null && (
        <Button variant="contained" component="a" href={documentsHash}>
          {t('account.documents')}
        </Button>
      )}
      {signingIn && me === null && <SignInDialog account={account} onClose={() => setSigningIn(false)} />}
    </Stack>
  );
}
