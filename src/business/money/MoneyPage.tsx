import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import type { Household } from '../../account/api';
import type { InventoryApi } from '../../inventory/client';
import type { BusinessSession } from '../BusinessSession';
import { moneyHash, moneyParts, type MoneyPart } from '../places';
import { useBusinessTexts } from '../texts';
import { FilesPart } from './FilesPart';
import { useMoneyTexts } from './moneyTexts';
import { SalesPart } from './SalesPart';
import { SpendingPart } from './SpendingPart';

interface MoneyPageProps {
  readonly session: BusinessSession;
  readonly business: Household;
  readonly api: InventoryApi;
  readonly part: MoneyPart;
}

/** Money, for owners and members (PLAN.md D35): what is left of the sales, what was paid, and files to take away. */
export function MoneyPage({ session, business, api, part }: MoneyPageProps) {
  const { t: own } = useBusinessTexts();
  const t = useMoneyTexts();
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Typography>{t('money.overview')}</Typography>
      <Tabs value={part} aria-label={own('business.place.money')} variant="fullWidth" sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
        {moneyParts.map((one) => (
          <Tab
            key={one}
            component="a"
            href={moneyHash(one)}
            value={one}
            id={`money-tab-${one}`}
            aria-controls={one === part ? 'money-tabpanel' : undefined}
            label={t(`money.part.${one}`)}
            sx={{ textTransform: 'none', minWidth: 0 }}
          />
        ))}
      </Tabs>
      <Stack key={part} id="money-tabpanel" role="tabpanel" aria-labelledby={`money-tab-${part}`} spacing={2}>
        {part === 'sales' ? <SalesPart api={api} /> : part === 'spending' ? <SpendingPart {...{ session, business, api }} /> : <FilesPart api={api} />}
      </Stack>
    </Stack>
  );
}
