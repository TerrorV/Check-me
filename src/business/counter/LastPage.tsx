import { useCallback } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import type { Household, Me } from '../../account/api';
import type { InventoryApi } from '../../inventory/client';
import { SalesScreen } from '../../inventory/SalesScreen';
import type { People } from '../../inventory/stockFormat';
import { useTexts } from '../../i18n/context';
import type { BusinessSession } from '../BusinessSession';
import { placeHash } from '../places';
import { useBusinessTexts } from '../texts';

interface LastPageProps {
  readonly session: BusinessSession;
  readonly me: Me;
  readonly business: Household;
  readonly api: InventoryApi;
  readonly place: 'sell' | 'make';
}

/** The last sales and batches of the business, each to be undone. */
export function LastPage({ session, me, business, api, place }: LastPageProps) {
  const { t } = useTexts();
  const { t: own } = useBusinessTexts();
  const loadPeople = useCallback(async (): Promise<People | null> => {
    const party = await session.loadHousehold(business.id);
    return party.ok ? { me: me.id, members: party.value.members } : null;
  }, [session, business.id, me.id]);
  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, px: 2, pt: 2 }}>
        <Button component="a" href={placeHash(place)} startIcon={<ArrowBackRounded />}>
          {own(`business.place.${place}`)}
        </Button>
        <Typography variant="h6" component="h2">
          {t('inventory.log.title')}
        </Typography>
      </Box>
      <SalesScreen api={api} loadPeople={loadPeople} />
    </>
  );
}
