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
import { useTexts } from '../i18n/context';
import { LanguageMenu } from '../i18n/LanguageMenu';
import { lazyPart } from '../inventory/lazyPart';
import { inventoryHash } from '../inventory/route';
import { HelpLink } from '../screens/HelpLink';
import type { AccountSession } from './AccountSession';
import { AccountSettings } from './AccountSettings';
import { HouseholdScreen } from './HouseholdScreen';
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
  const { status, providers, me, household } = useAccount(account);
  const [shown, setShown] = useState(household);
  const [gone, setGone] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  if (household?.id !== shown?.id) {
    setShown(household);
    setGone(shown !== null && me !== null && !me.parties.some((party) => party.id === shown.id) ? shown.name : null);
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
            {t('household.gone', { name: gone })}
          </Alert>
        )}
        {me !== null && household !== null && (
          <HouseholdScreen key={household.id} account={account} me={me} household={household} onLeft={onLeft} />
        )}
        <Stack spacing={3} sx={{ p: 2 }}>
          {me !== null && household === null && <Typography color="text.secondary">{t('household.none')}</Typography>}
          {me === null && status === 'signedOut' && (providers ?? []).length > 0 && (
            <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
              <Typography color="text.secondary">{t('household.signIn')}</Typography>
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
            <LanguageMenu />
            <HelpLink />
          </Stack>
        </Stack>
      </Container>
      {signingIn && me === null && <SignInDialog account={account} onClose={() => setSigningIn(false)} />}
    </>
  );
}
