import { useState } from 'react';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import { useTexts } from '../i18n/context';
import type { AccountSession } from './AccountSession';
import type { Household, Me } from './api';
import { HouseholdScreen } from './HouseholdScreen';

interface HouseholdSectionProps {
  readonly account: AccountSession;
  readonly me: Me;
  readonly household: Household | null;
  /** Back to the shopping list. */
  readonly onLeave: () => void;
}

/** The chosen household (`#/household`). When it turns out that the user is no longer in it, the next one shows. */
export function HouseholdSection({ account, me, household, onLeave }: HouseholdSectionProps) {
  const { t } = useTexts();
  const [shown, setShown] = useState(household);
  const [gone, setGone] = useState<string | null>(null);
  if (household?.id !== shown?.id) {
    setShown(household);
    setGone(shown !== null && !me.parties.some((party) => party.id === shown.id) ? shown.name : null);
  }

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          <IconButton color="inherit" edge="start" aria-label={t('household.back')} onClick={onLeave} sx={{ mr: 1 }}>
            <ArrowBackRounded />
          </IconButton>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {household?.name ?? t('account.members')}
          </Typography>
        </Toolbar>
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {gone !== null && (
          <Alert severity="info" sx={{ borderRadius: 0, overflowWrap: 'anywhere' }} onClose={() => setGone(null)}>
            {t('household.gone', { name: gone })}
          </Alert>
        )}
        {household === null ? (
          <Typography color="text.secondary" sx={{ p: 2 }}>
            {t('household.none')}
          </Typography>
        ) : (
          <HouseholdScreen key={household.id} account={account} me={me} household={household} onLeft={onLeave} />
        )}
      </Container>
    </>
  );
}
