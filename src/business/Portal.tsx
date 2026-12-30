import { lazy, Suspense, type ReactElement } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import GroupsRounded from '@mui/icons-material/GroupsRounded';
import HandymanRounded from '@mui/icons-material/HandymanRounded';
import Inventory2Rounded from '@mui/icons-material/Inventory2Rounded';
import PaymentsRounded from '@mui/icons-material/PaymentsRounded';
import PointOfSaleRounded from '@mui/icons-material/PointOfSaleRounded';
import TodayRounded from '@mui/icons-material/TodayRounded';
import type { Household, Me } from '../account/api';
import { useAccount } from '../account/useAccount';
import { Navigation } from '../navigation/Navigation';
import { BusinessMenu } from './BusinessMenu';
import type { BusinessSession } from './BusinessSession';
import { PlacePage } from './PlacePage';
import { placeHash, placesFor, type PlaceId } from './places';
import { useBusinessTexts } from './texts';
import { TopBar } from './TopBar';

// Asks the server for the people, and has the texts for them: its own chunk.
const TeamPage = lazy(() => import('./TeamPage').then((module) => ({ default: module.TeamPage })));

const icons: Readonly<Record<PlaceId, ReactElement>> = {
  today: <TodayRounded />,
  sell: <PointOfSaleRounded />,
  make: <HandymanRounded />,
  stock: <Inventory2Rounded />,
  money: <PaymentsRounded />,
  team: <GroupsRounded />,
};

interface PortalProps {
  readonly session: BusinessSession;
  readonly me: Me;
  readonly business: Household;
  readonly place: PlaceId;
}

/** A business: its places (PLAN.md D35), and the one that is open. */
export function Portal({ session, me, business, place }: PortalProps) {
  const { t } = useBusinessTexts();
  const { trade, gone } = useAccount(session);
  const label = t(`business.place.${place}`);
  return (
    <>
      <Navigation
        places={placesFor(business.role).map((id) => ({ id, label: t(`business.place.${id}`), href: placeHash(id), icon: icons[id] }))}
        current={place}
      />
      <TopBar title={label}>
        <BusinessMenu session={session} me={me} business={business} />
      </TopBar>
      <Container maxWidth="md" disableGutters component="main">
        {gone !== null && (
          <Alert severity="info" sx={{ borderRadius: 0, overflowWrap: 'anywhere' }} onClose={() => session.dismissGone()}>
            {t('business.gone', { name: gone })}
          </Alert>
        )}
        {place === 'team' ? (
          <Suspense
            fallback={
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                <CircularProgress aria-label={label} />
              </Box>
            }
          >
            <TeamPage session={session} me={me} business={business} trade={trade} />
          </Suspense>
        ) : (
          <PlacePage session={session} place={place} business={business} trade={trade ?? 'other'} />
        )}
      </Container>
    </>
  );
}
