import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import { useTexts } from '../../i18n/context';
import { soonText } from './rowText';
import type { StockRow } from './stockRows';
import { useStockTexts } from './stockTexts';

/** Why something needs a look: there is little of it, its date is near, or its price is missing. */
export function Marks({ row: { item, marks, soonest } }: { readonly row: StockRow }) {
  const texts = useTexts();
  const t = useStockTexts();
  if (marks.length === 0) {
    return null;
  }
  const label = {
    low: t('stock.filter.low'),
    soon: soonest === null ? '' : t('stock.mark.soon', { date: soonText(soonest, texts) }),
    // "No price" next to a selling price would be wrong: there it is the cost that nobody knows.
    noPrice: t(item.sellingPrice === undefined ? 'stock.filter.noPrice' : 'stock.mark.noCost'),
  };
  return (
    <Stack direction="row" component="span" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
      {marks.map((mark) => (
        <Chip
          key={mark}
          component="span"
          size="small"
          variant={mark === 'noPrice' ? 'outlined' : 'filled'}
          icon={mark === 'low' ? <WarningAmberRounded color="warning" /> : undefined}
          label={label[mark]}
          sx={{ height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.25 } }}
        />
      ))}
    </Stack>
  );
}
