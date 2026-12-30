import { useState } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import HomeRounded from '@mui/icons-material/HomeRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import type { Me } from '../account/api';
import { SignOutDialog } from '../account/SignOutDialog';
import { familyPath } from '../apps';
import type { BusinessSession } from './BusinessSession';
import { familyName } from './names';
import { useBusinessTexts } from './texts';

const plain = { textTransform: 'none' } as const;

/** Who is signed in, the way out, and the way to the app for the household, where the account itself is changed. */
export function OwnAccount({ session, me }: { readonly session: BusinessSession; readonly me: Me }) {
  const { t } = useBusinessTexts();
  const [signingOut, setSigningOut] = useState(false);
  return (
    <section aria-labelledby="business-account">
      <Typography id="business-account" variant="subtitle1" component="h2">
        {t('account.open')}
      </Typography>
      <Typography color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
        {t('account.signedInAs', { name: me.displayName })}
      </Typography>
      <Stack sx={{ alignItems: 'flex-start' }}>
        <Button startIcon={<HomeRounded />} href={familyPath} onClick={() => session.prepareFamily(null)} sx={plain}>
          {t('business.toFamily', { family: familyName })}
        </Button>
        <Button startIcon={<LogoutRounded />} onClick={() => setSigningOut(true)} sx={plain}>
          {t('account.signOut')}
        </Button>
      </Stack>
      {signingOut && (
        <SignOutDialog account={session} text={t('business.signOut.text', { family: familyName })} onClose={() => setSigningOut(false)} />
      )}
    </section>
  );
}
