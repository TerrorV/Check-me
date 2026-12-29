import { useState } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { AccountSession } from '../account/AccountSession';
import { SignInDialog } from '../account/SignInDialog';
import { useAccount } from '../account/useAccount';
import { useTexts } from '../i18n/context';

/** With accounts, for someone without a household: there is nothing to show, and no address or key to enter. */
export function NoInventory({ account }: { readonly account: AccountSession }) {
  const { t } = useTexts();
  const { me, providers } = useAccount(account);
  const [signingIn, setSigningIn] = useState(false);
  return (
    <Stack spacing={2} sx={{ p: 2, alignItems: 'flex-start' }}>
      <Typography color="text.secondary">{t(me === null ? 'inventory.signIn' : 'inventory.noHousehold')}</Typography>
      {me === null && (providers ?? []).length > 0 && (
        <Button variant="contained" onClick={() => setSigningIn(true)}>
          {t('account.signIn')}
        </Button>
      )}
      {signingIn && <SignInDialog account={account} onClose={() => setSigningIn(false)} />}
    </Stack>
  );
}
