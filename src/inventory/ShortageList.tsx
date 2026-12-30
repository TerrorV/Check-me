import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { useTexts } from '../i18n/context';
import type { StockItem } from './client';
import { itemName } from './recordFormat';
import type { Shortage } from './shortage';
import { formatQuantity } from './stockFormat';

interface ShortageListProps {
  readonly shortages: readonly Shortage[];
  readonly items: readonly StockItem[];
  /** To correct the stock of one; its item is still there. */
  readonly onCorrect?: (item: StockItem) => void;
  /** What can be done about it. */
  readonly children: ReactNode;
}

/** What is missing and how much, for a sale or a batch that stock does not cover. */
export function ShortageList({ shortages, items, onCorrect, children }: ShortageListProps) {
  const texts = useTexts();
  const { t } = texts;
  return (
    <Alert
      severity="warning"
      sx={{ mx: 2, flexShrink: 1, minHeight: '8rem', maxHeight: '45%', overflowY: 'auto', '& .MuiAlert-message': { minWidth: 0, flexGrow: 1 } }}
    >
      <AlertTitle>{t('inventory.short.title')}</AlertTitle>
      <Box component="ul" sx={{ m: 0, mb: 1, pl: 2.5 }}>
        {shortages.map(({ itemId, unit, missing, available }) => {
          const name = itemName(itemId, items, texts);
          const item = items.find((x) => x.id === itemId);
          return (
            <Box component="li" key={itemId} sx={{ overflowWrap: 'anywhere' }}>
              {t('inventory.short.line', { count: missing, name, missing: formatQuantity(missing, unit, texts), available: formatQuantity(available, unit, texts) })}
              {onCorrect !== undefined && item !== undefined && (
                <Box>
                  <Button size="small" color="inherit" variant="outlined" sx={{ my: 0.5, overflowWrap: 'anywhere' }} onClick={() => onCorrect(item)}>
                    {t('inventory.short.correct', { name })}
                  </Button>
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
      {children}
    </Alert>
  );
}
