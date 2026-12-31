import { lazy, Suspense } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import type { Household, Me } from '../account/api';
import { HouseholdScreen } from '../account/HouseholdScreen';
import { loadHouseholdTexts } from '../account/householdTexts';
import type { InventoryApi } from '../inventory/client';
import { LanguageMenu } from '../i18n/LanguageMenu';
import { HelpLink } from '../screens/HelpLink';
import type { BusinessSession } from './BusinessSession';
import { OwnAccount } from './OwnAccount';
import { PageBoundary } from './PageBoundary';
import { TradeChoice } from './TradeChoice';
import type { Trade } from './trades';

// With the texts of the stock: the people are there without waiting for it.
const RecentWork = lazy(async () => {
  const [{ RecentWork: Work }, { StockTexts }] = await Promise.all([import('./day/RecentWork'), import('./StockTexts')]);
  return {
    default: (props: Parameters<typeof Work>[0]) => (
      <StockTexts>
        <Work {...props} />
      </StockTexts>
    ),
  };
});

interface TeamPageProps {
  readonly session: BusinessSession;
  readonly me: Me;
  readonly business: Household;
  readonly trade: Trade | null;
  readonly api: InventoryApi;
}

/** “Team”: who works here and in what role, invitations, who did what lately, and what is set once. */
export function TeamPage({ session, me, business, trade, api }: TeamPageProps) {
  return (
    <>
      <HouseholdScreen account={session} me={me} household={business} onLeft={() => (window.location.hash = '')} />
      <Stack spacing={3} sx={{ p: 2 }}>
        <PageBoundary>
          <Suspense fallback={null}>
            <RecentWork {...{ session, me, business, api }} />
          </Suspense>
        </PageBoundary>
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
