import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import type { Household, Me } from '../account/api';
import { HouseholdScreen } from '../account/HouseholdScreen';
import { loadHouseholdTexts } from '../account/householdTexts';
import { LanguageMenu } from '../i18n/LanguageMenu';
import { HelpLink } from '../screens/HelpLink';
import type { BusinessSession } from './BusinessSession';
import { OwnAccount } from './OwnAccount';
import { TradeChoice } from './TradeChoice';
import type { Trade } from './trades';

interface TeamPageProps {
  readonly session: BusinessSession;
  readonly me: Me;
  readonly business: Household;
  readonly trade: Trade | null;
}

/** “Team”: who works here and in what role, invitations, and what is set once. */
export function TeamPage({ session, me, business, trade }: TeamPageProps) {
  return (
    <>
      <HouseholdScreen account={session} me={me} household={business} onLeft={() => (window.location.hash = '')} />
      <Stack spacing={3} sx={{ p: 2 }}>
        <Box>
          <TradeChoice trade={trade} onChange={(next) => session.setTrade(next)} />
        </Box>
        <OwnAccount session={session} me={me} />
        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1 }}>
          <LanguageMenu alsoLoad={loadHouseholdTexts} />
          <HelpLink />
        </Stack>
      </Stack>
    </>
  );
}
