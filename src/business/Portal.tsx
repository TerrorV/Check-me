import { lazy, Suspense, useEffect, useState, type ReactElement } from 'react';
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
import { Counter } from './counter/Counter';
import type { SalesOutbox } from './counter/SalesOutbox';
import { WaitingSales } from './counter/WaitingSales';
import { PageBoundary } from './PageBoundary';
import { placeHash, placesFor, type MoneyPart, type PlaceId, type StockDetail } from './places';
import { useBusinessTexts } from './texts';
import { TopBar } from './TopBar';

// Asks the server for the people, and has the texts for them: its own chunk.
const TeamPage = lazy(() => import('./TeamPage').then((module) => ({ default: module.TeamPage })));
// So have those about the stock (StockTexts.tsx).
const StockTexts = lazy(() => import('./StockTexts').then((module) => ({ default: module.StockTexts })));
const SellPage = lazy(() => import('./counter/SellPage').then((module) => ({ default: module.SellPage })));
const MakePage = lazy(() => import('./counter/MakePage').then((module) => ({ default: module.MakePage })));
const StockPage = lazy(() => import('./stock/StockPage').then((module) => ({ default: module.StockPage })));
const TodayPage = lazy(() => import('./day/TodayPage').then((module) => ({ default: module.TodayPage })));
const MoneyPage = lazy(() => import('./money/MoneyPage').then((module) => ({ default: module.MoneyPage })));
const LastPage = lazy(() => import('./counter/LastPage').then((module) => ({ default: module.LastPage })));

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
  /** What this account sold and has not sent. */
  readonly outbox: SalesOutbox;
  readonly me: Me;
  readonly business: Household;
  readonly place: PlaceId;
  /** In Sell or Make: the last sales and batches. */
  readonly isLast: boolean;
  /** In Stock: what is open besides the tables. */
  readonly detail: StockDetail;
  /** In Money. */
  readonly part: MoneyPart;
}

/** The pages with tables and tiles take what a computer has. */
const wideOf = (place: PlaceId, isLast: boolean, detail: StockDetail): 'xl' | 'lg' | 'md' =>
  (place === 'sell' && !isLast) || (place === 'stock' && detail !== 'import' && detail !== 'putaway') ? 'xl' : place === 'today' ? 'lg' : 'md';

/** A business: its places (PLAN.md D35), and the one that is open. */
export function Portal({ session, outbox, me, business, place, isLast, detail, part }: PortalProps) {
  const { t } = useBusinessTexts();
  const { trade, gone } = useAccount(session);
  const label = t(`business.place.${place}`);
  const [api] = useState(() => session.inventoryOf(business.id));
  const [counter] = useState(
    () =>
      new Counter({
        ...{ api, outbox, accountId: me.id, businessId: business.id },
        seesPrices: () => session.getState().business?.role !== 'staff',
      }),
  );
  useEffect(() => {
    counter.start();
    return () => counter.stop();
  }, [counter]);

  const page = (): ReactElement => {
    if (place === 'team') {
      return <TeamPage session={session} me={me} business={business} trade={trade} api={api} />;
    }
    const about = { session, business, api, counter, outbox, trade: trade ?? 'other' };
    const aboutStock = (): ReactElement => {
      switch (place) {
        case 'today':
          return <TodayPage {...about} />;
        case 'stock':
          return <StockPage {...about} me={me} detail={detail} />;
        case 'money':
          return <MoneyPage {...about} part={part} />;
        default:
          return isLast ? <LastPage {...about} me={me} place={place} /> : place === 'sell' ? <SellPage {...about} /> : <MakePage {...about} />;
      }
    };
    return <StockTexts>{aboutStock()}</StockTexts>;
  };

  return (
    <>
      <Navigation
        places={placesFor(business.role).map((id) => ({ id, label: t(`business.place.${id}`), href: placeHash(id), icon: icons[id] }))}
        current={place}
      />
      <TopBar title={label}>
        <BusinessMenu session={session} me={me} business={business} />
      </TopBar>
      <Container maxWidth={wideOf(place, isLast, detail)} disableGutters component="main">
        {gone !== null && (
          <Alert severity="info" sx={{ borderRadius: 0, overflowWrap: 'anywhere' }} onClose={() => session.dismissGone()}>
            {t('business.gone', { name: gone })}
          </Alert>
        )}
        <WaitingSales outbox={outbox} counter={counter} businessId={business.id} />
        <PageBoundary key={place}>
          <Suspense
            fallback={
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                <CircularProgress aria-label={label} />
              </Box>
            }
          >
            {page()}
          </Suspense>
        </PageBoundary>
      </Container>
    </>
  );
}
