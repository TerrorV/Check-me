import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Household } from '../account/api';
import { familyPath } from '../apps';
import type { BusinessSession } from './BusinessSession';
import { familyName } from './names';
import { useBusinessTexts } from './texts';

/** Where the app for the household has the same until a place has its page here (src/inventory/route.ts). */
const inFamily = {
  today: { hash: '#/inventory/sales', label: 'business.soon.sales' },
  money: { hash: '#/inventory/insights/spending', label: 'business.soon.spending' },
} as const;

interface PlacePageProps {
  readonly session: BusinessSession;
  readonly place: keyof typeof inFamily;
  readonly business: Household;
}

/** What a place is for, until it has its page (CM-138). */
export function PlacePage({ session, place, business }: PlacePageProps) {
  const { t } = useBusinessTexts();
  const { hash, label } = inFamily[place];
  // Staff cannot open anything of the business there.
  const isThere = business.role !== 'staff';
  return (
    <Stack spacing={2} sx={{ p: 2, alignItems: 'flex-start' }}>
      <Typography>{t(`business.${place}.text`)}</Typography>
      <Alert severity="info">
        {t('business.soon')}
        {isThere && ` ${t('business.soon.family', { family: familyName })}`}
      </Alert>
      {isThere && (
        <Button variant="outlined" href={`${familyPath}${hash}`} onClick={() => session.prepareFamily(business)} sx={{ textTransform: 'none' }}>
          {t(label)}
        </Button>
      )}
    </Stack>
  );
}
