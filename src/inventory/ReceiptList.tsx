import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import { moneyText } from '../receipts/money';
import type { ReceiptSummary } from './insightsClient';
import { InsightsSection } from './InsightsSection';
import { useInsightsTexts } from './insightsTexts';

interface ReceiptListProps {
  /** Newest first. */
  readonly receipts: readonly ReceiptSummary[];
  readonly hasMore: boolean;
  readonly onMore: () => void;
  readonly onOpen: (receiptId: number) => void;
}

export function ReceiptList({ receipts, hasMore, onMore, onOpen }: ReceiptListProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  return (
    <InsightsSection id="insights-receipts" title={t('insights.receipts')}>
      <List disablePadding dense aria-labelledby="insights-receipts">
        {receipts.map(({ id, shop, day, currency, total }) => (
          <li key={id}>
            <ListItemButton disableGutters divider onClick={() => onOpen(id)} sx={{ gap: 1 }}>
              <ListItemText
                primary={shop ?? t('insights.spending.shopUnknown')}
                secondary={texts.formatDate(toDate(day))}
                slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }}
              />
              <Typography component="span" sx={{ whiteSpace: 'nowrap' }}>
                {moneyText(total, currency, texts)}
              </Typography>
            </ListItemButton>
          </li>
        ))}
      </List>
      {hasMore && (
        <Box>
          <Button onClick={onMore}>{texts.t('inventory.log.older')}</Button>
        </Box>
      )}
    </InsightsSection>
  );
}
