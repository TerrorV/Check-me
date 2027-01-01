import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import type { Household } from '../../account/api';
import type { InventoryApi } from '../../inventory/client';
import { PutAwayScreen } from '../../inventory/PutAwayScreen';
import { useTexts } from '../../i18n/context';
import type { BusinessSession } from '../BusinessSession';
import type { Counter } from '../counter/Counter';
import { placeHash } from '../places';
import { useBusinessTexts } from '../texts';
import { useListConnection } from './useListConnection';

interface PutAwayPageProps {
  readonly session: BusinessSession;
  readonly business: Household;
  readonly api: InventoryApi;
  readonly counter: Counter;
}

/** What was ticked off on a list of the business and is not in its stock yet. */
export function PutAwayPage({ session, business, api, counter }: PutAwayPageProps) {
  const { t } = useTexts();
  const { t: own } = useBusinessTexts();
  const connection = useListConnection(session, business);
  return (
    <>
      <Box sx={{ px: 2, pt: 2 }}>
        <Button component="a" href={placeHash('stock')} startIcon={<ArrowBackRounded />}>
          {own('business.place.stock')}
        </Button>
        <Typography variant="h6" component="h2">
          {t('inventory.tab.putAway')}
        </Typography>
      </Box>
      <PutAwayScreen api={api} stockPage={own('business.place.stock')} connection={connection} isStaff={business.role === 'staff'} onChanged={() => counter.reread()} />
    </>
  );
}
