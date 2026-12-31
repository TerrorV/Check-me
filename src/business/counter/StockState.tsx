import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Household } from '../../account/api';
import type { InventoryFailure } from '../../inventory/client';
import { describeFailure } from '../../inventory/failures';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { formatWhen } from '../../inventory/stockFormat';
import { useTexts } from '../../i18n/context';
import { placeHash } from '../places';
import { useBusinessTexts } from '../texts';
import type { Trade } from '../trades';
import type { Counter, CounterState } from './Counter';

function FailedStock({ failure, at }: { readonly failure: InventoryFailure; readonly at: string | null }) {
  const texts = useTexts();
  const { t } = useBusinessTexts();
  if (failure.code === 'owner_or_member_only') {
    return <Alert severity="error">{t('business.problem.staff')}</Alert>;
  }
  if (at !== null && (failure.status === 0 || failure.status >= 500)) {
    return <Alert severity="info">{t('business.stock.old', { when: formatWhen(at, texts) })}</Alert>;
  }
  return <ProblemAlert problem={describeFailure(failure, texts)} />;
}

/** Above the products: that they were not read just now, and why. With none at all, the way to try again. */
export function StockState({ counter, state: { stock, failure, isLoading } }: { readonly counter: Counter; readonly state: CounterState }) {
  const { t } = useBusinessTexts();
  const { t: say } = useTexts();
  if (stock === null && (failure === null || isLoading)) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={say('inventory.stock.loading')} />
      </Box>
    );
  }
  return failure === null ? null : (
    <Stack spacing={2}>
      <FailedStock failure={failure} at={stock?.at ?? null} />
      {stock === null && (
        <Box>
          <Button variant="outlined" onClick={() => void counter.refresh()}>
            {t('common.tryAgain')}
          </Button>
        </Box>
      )}
    </Stack>
  );
}

interface NothingYetProps {
  readonly business: Household;
  readonly place: 'sell' | 'make';
  readonly trade: Trade;
}

/** What the page is for, for a business that has nothing to show on it, and where to begin. */
export function NothingYet({ business, place, trade }: NothingYetProps) {
  const { t } = useBusinessTexts();
  const isStaff = business.role === 'staff';
  return (
    <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Typography>{t(`business.${place}.text`)}</Typography>
      <Typography color="text.secondary">{t('business.example', { example: t(`business.${place}.${trade}`) })}</Typography>
      <Alert severity="info">{isStaff ? t(`business.${place}.nothing.staff`) : t(`business.${place}.nothing`)}</Alert>
      {!isStaff && (
        <Button variant="outlined" component="a" href={placeHash('stock')} sx={{ textTransform: 'none' }}>
          {t('business.stock.open')}
        </Button>
      )}
    </Stack>
  );
}
