import { useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddBusinessRounded from '@mui/icons-material/AddBusinessRounded';
import StorefrontRounded from '@mui/icons-material/StorefrontRounded';
import { businessesOf, type Me } from '../account/api';
import { ProviderButtons } from '../account/ProviderButtons';
import { useAccount } from '../account/useAccount';
import { LanguageMenu } from '../i18n/LanguageMenu';
import { HelpLink } from '../screens/HelpLink';
import type { BusinessSession } from './BusinessSession';
import { familyName, portalName } from './names';
import { NewBusinessDialog } from './NewBusinessDialog';
import { OwnAccount } from './OwnAccount';
import { useBusinessTexts } from './texts';
import { TopBar } from './TopBar';

interface PartProps {
  readonly session: BusinessSession;
}

/** The ways to sign in, under why. */
function SignIn({ session, text }: PartProps & { readonly text: string }) {
  const { t } = useBusinessTexts();
  return (
    <Stack component="section" aria-labelledby="business-sign-in" spacing={1}>
      <Typography id="business-sign-in" variant="subtitle1" component="h2">
        {t('account.signIn')}
      </Typography>
      <Typography color="text.secondary">{text}</Typography>
      <ProviderButtons account={session} />
    </Stack>
  );
}

/** Someone who is in no business yet, or in several of which none was chosen on this device. */
function Choose({ session, me }: PartProps & { readonly me: Me }) {
  const { t, formatList } = useBusinessTexts();
  const [creating, setCreating] = useState(false);
  const businesses = businessesOf(me);
  const households = me.parties.filter((party) => party.kind !== 'business');
  return (
    <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
      {businesses.length === 0 ? (
        <>
          <Typography>{t('business.none')}</Typography>
          {households.length > 0 && (
            <Typography color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {t('business.households', { count: households.length, family: familyName, names: formatList(households.map(({ name }) => name)) })}
            </Typography>
          )}
        </>
      ) : (
        <Box component="section" aria-labelledby="business-choose" sx={{ alignSelf: 'stretch' }}>
          <Typography id="business-choose" variant="subtitle1" component="h2">
            {t('business.choose')}
          </Typography>
          <List aria-labelledby="business-choose" disablePadding>
            {businesses.map(({ id, name }) => (
              <ListItem key={id} disablePadding>
                <ListItemButton component="button" onClick={() => session.chooseBusiness(id)}>
                  <ListItemIcon sx={{ minWidth: 40 }}>
                    <StorefrontRounded />
                  </ListItemIcon>
                  <ListItemText primary={name} sx={{ overflowWrap: 'anywhere' }} />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </Box>
      )}
      <Button variant={businesses.length === 0 ? 'contained' : 'text'} startIcon={<AddBusinessRounded />} onClick={() => setCreating(true)}>
        {t('business.new')}
      </Button>
      {creating && <NewBusinessDialog session={session} onClose={() => setCreating(false)} />}
    </Stack>
  );
}

/** Whenever there is no business to show: what this is, and what to do next. */
export function StartPage({ session }: PartProps) {
  const { t } = useBusinessTexts();
  const { status, providers, me, signInProblem, isUnreachable, gone } = useAccount(session);

  const next = (): ReactNode => {
    if (status === 'off' || providers?.length === 0) {
      return <Typography>{t('business.noAccounts', { name: portalName })}</Typography>;
    }
    if (status === 'signedIn' && me !== null) {
      return (
        <>
          <Choose session={session} me={me} />
          <OwnAccount session={session} me={me} />
        </>
      );
    }
    if (status === 'unknown' || providers === null) {
      return isUnreachable ? (
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Alert severity="warning">{t('account.problem.offline')}</Alert>
          <Button onClick={() => void session.check()}>{t('common.tryAgain')}</Button>
        </Stack>
      ) : (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <CircularProgress aria-label={t('business.opening', { name: portalName })} />
        </Box>
      );
    }
    return <SignIn session={session} text={status === 'ended' ? t('business.ended') : t('business.signIn', { family: familyName })} />;
  };

  return (
    <>
      <TopBar title={portalName} />
      <Container maxWidth="sm" component="main" sx={{ py: 2 }}>
        <Stack spacing={3}>
          {gone !== null && (
            <Alert severity="info" sx={{ overflowWrap: 'anywhere' }} onClose={() => session.dismissGone()}>
              {t('business.gone', { name: gone })}
            </Alert>
          )}
          {signInProblem !== null && (
            <Alert severity="warning" onClose={() => session.dismissSignInProblem()}>
              {t(signInProblem === 'cancelled' ? 'account.signIn.cancelled' : 'account.signIn.failed')}
            </Alert>
          )}
          <Typography>{t('business.about')}</Typography>
          {next()}
          <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1 }}>
            <LanguageMenu />
            <HelpLink />
          </Stack>
        </Stack>
      </Container>
    </>
  );
}
