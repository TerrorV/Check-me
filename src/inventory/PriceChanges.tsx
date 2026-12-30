import { useState } from 'react';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import { InsightsSection, ShowAll } from './InsightsSection';
import { useInsightsTexts } from './insightsTexts';
import { describePriceChange, percentText } from './priceFormat';
import type { PriceChange, Spending } from './spending';

/** So many show before "Show all". */
const shownAtFirst = 5;

interface PriceChangesProps {
  readonly spending: Spending;
  readonly onOpen: (receiptId: number) => void;
}

/** What costs more or less than the time before; a tap opens the receipt that says so. */
export function PriceChanges({ spending: { dearer, cheaper }, onOpen }: PriceChangesProps) {
  const t = useInsightsTexts();
  const isNone = dearer.length + cheaper.length === 0;
  return (
    <InsightsSection id="insights-prices" title={t('insights.prices')} how={t(isNone ? 'insights.prices.none' : 'insights.prices.how')}>
      {dearer.length > 0 && <Changes kind="dearer" changes={dearer} onOpen={onOpen} />}
      {cheaper.length > 0 && <Changes kind="cheaper" changes={cheaper} onOpen={onOpen} />}
    </InsightsSection>
  );
}

interface ChangesProps {
  readonly kind: 'dearer' | 'cheaper';
  readonly changes: readonly PriceChange[];
  readonly onOpen: (receiptId: number) => void;
}

function Changes({ kind, changes, onOpen }: ChangesProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [isAll, setIsAll] = useState(false);
  const id = `insights-prices-${kind}`;
  return (
    <div>
      <Typography id={id} variant="subtitle2" component="h3">
        {t(`insights.prices.${kind}`)}
      </Typography>
      <List disablePadding dense aria-labelledby={id}>
        {(isAll ? changes : changes.slice(0, shownAtFirst)).map((change) => (
          <li key={change.key}>
            <ListItemButton disableGutters divider onClick={() => onOpen(change.now.receiptId)}>
              <ListItemText
                primary={describePriceChange(change, texts, t)}
                secondary={[percentText(change.percent, texts), ...(change.now.shop === null ? [] : [change.now.shop]), texts.formatDate(toDate(change.now.day))].join(' · ')}
                slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } }, secondary: { sx: { overflowWrap: 'anywhere' } } }}
              />
            </ListItemButton>
          </li>
        ))}
      </List>
      {!isAll && changes.length > shownAtFirst && <ShowAll count={changes.length} onClick={() => setIsAll(true)} />}
    </div>
  );
}
