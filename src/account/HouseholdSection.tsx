import { Suspense, useState } from 'react';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Stack from '@mui/material/Stack';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import LoginRounded from '@mui/icons-material/LoginRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import StorefrontRounded from '@mui/icons-material/StorefrontRounded';
import { portal } from '../apps';
import { useTexts } from '../i18n/context';
import { LanguageMenu } from '../i18n/LanguageMenu';
import { lazyPart } from '../inventory/lazyPart';
import { inventoryHash } from '../inventory/route';
import { HelpLink } from '../screens/HelpLink';
import type { AccountSession } from './AccountSession';
import { writeBusiness } from './accountStorage';
import { AccountSettings } from './AccountSettings';
import { householdsOf } from './api';
import { HouseholdScreen } from './HouseholdScreen';
import { loadHouseholdTexts, useHouseholdTexts } from './householdTexts';
import { SignInDialog } from './SignInDialog';
import { useAccount } from './useAccount';

const QuestionsSwitch = __FEATURE_INVENTORY__
  ? lazyPart(() => import('../inventory/QuestionsSwitch').then((module) => module.QuestionsSwitch))
  : null;

interface HouseholdSectionProps {
  readonly account: AccountSession;
  /** The user has left the household. */
  readonly onLeft: () => void;
}

/**
 * The chosen household (`#/household`) and everything that is set once (PLAN.md D26): members and invitations, photo
 * recognition, the questions about what is left, the account and the language. When it turns out that the user is no longer in it, the next one shows.
 */
export function HouseholdSection({ account, onLeft }: HouseholdSectionProps) {
  const { t } = useTexts();
  const tHousehold = useHouseholdTexts();
  const { status, providers, me, household } = useAccount(account);
  const [shown, setShown] = useState(household);
  const [gone, setGone] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  if (household?.id !== shown?.id) {
    setShown(household);
    setGone(shown !== null && me !== null && !householdsOf(me).some((party) => party.id === shown.id) ? shown.name : null);
  }

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {household?.name ?? t('nav.household')}
          </Typography>
        </Toolbar>
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {gone !== null && (
          <Alert severity="info" sx={{ borderRadius: 0, overflowWrap: 'anywhere' }} onClose={() => setGone(null)}>
            {tHousehold('household.gone', { name: gone })}
          </Alert>
        )}
        {me !== null && household !== null && (
          <>
            {household.kind === 'business' && portal !== null && (
              <Stack spacing={1} sx={{ px: 2, pt: 2, alignItems: 'flex-start' }}>
                <Typography>{tHousehold('household.app', { name: portal.name })}</Typography>
                <Button
                  variant="outlined"
                  startIcon={<StorefrontRounded />}
                  href={portal.path}
                  onClick={() => writeBusiness(me.id, household.id)}
                  sx={{ textTransform: 'none' }}
                >
                  {tHousehold('household.app.open', { name: portal.name })}
                </Button>
              </Stack>
            )}
            <HouseholdScreen
              key={household.id}
              account={account}
              me={me}
              household={household}
              onLeft={onLeft}
              scanHint={__FEATURE_SCAN__ ? t('scan.qrInvitation') : undefined}
            />
          </>
        )}
        <Stack spacing={3} sx={{ p: 2 }}>
          {me !== null && household === null && <Typography color="text.secondary">{tHousehold('household.none')}</Typography>}
          {me === null && status === 'signedOut' && (providers ?? []).length > 0 && (
            <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
              <Typography color="text.secondary">{tHousehold('household.signIn')}</Typography>
              <Button variant="contained" startIcon={<LoginRounded />} onClick={() => setSigningIn(true)}>
                {t('account.signIn')}
              </Button>
            </Stack>
          )}
          {__FEATURE_RECOGNITION__ && household !== null && (
            <section aria-labelledby="household-recognition">
              <Typography id="household-recognition" variant="subtitle1" component="h2">
                {t('recognition.settings.title')}
              </Typography>
              <Button startIcon={<PhotoCameraRounded />} href={inventoryHash('recognition')} sx={{ textTransform: 'none' }}>
                {t(household.role === 'owner' ? 'recognition.settings.open' : 'recognition.settings.look')}
              </Button>
            </section>
          )}
          {QuestionsSwitch !== null && household !== null && (
            <Suspense fallback={null}>
              <QuestionsSwitch key={household.id} householdId={household.id} />
            </Suspense>
          )}
          {me !== null && <AccountSettings account={account} me={me} />}
          <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1 }}>
            <LanguageMenu alsoLoad={loadHouseholdTexts} />
            <HelpLink />
          </Stack>
        </Stack>
      </Container>
      {signingIn && me === null && <SignInDialog account={account} onClose={() => setSigningIn(false)} />}
    </>
  );
}
