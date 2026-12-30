import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { useTexts } from '../i18n/context';
import { BatchDialog } from './BatchDialog';
import type { InventoryApi, StockItem } from './client';
import type { Problem } from './failures';
import { lazyPart } from './lazyPart';
import { OptionalPart } from './OptionalPart';
import { ProblemAlert } from './ProblemAlert';
import { describeRecord, describeStock, describeUndoFailure, describeWhat, type StockRecord } from './recordFormat';
import { inventoryHash } from './route';
import { SaleDialog } from './SaleDialog';
import { undoRecord } from './undoRecord';

// Not part of the start: it brings the texts of "Insights".
const BatchCost = lazyPart(() => import('./BatchCost').then((module) => module.BatchCost));

interface SellAndMakeProps {
  readonly api: InventoryApi;
  readonly items: readonly StockItem[];
  /** On the page of one item: what was sold or made. */
  readonly item?: StockItem;
  /** The stock may have changed: it is to be read again, with what is on screen left there. */
  readonly onChanged: () => void;
}

/** The two actions "Sold" and "Made a batch", what the last one changed, and the way back from it. */
export function SellAndMake({ api, items, item, onChanged }: SellAndMakeProps) {
  const texts = useTexts();
  const { t } = texts;
  const [open, setOpen] = useState<StockRecord['kind'] | null>(null);
  const [last, setLast] = useState<{ readonly record: StockRecord; readonly isUndone: boolean } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const close = (): void => {
    setOpen(null);
    onChanged(); // also when nothing was recorded: there may have been no answer, or the stock was corrected
  };
  const recorded = (record: StockRecord): void => {
    setLast({ record, isUndone: false });
    setProblem(null);
    close();
  };

  const undo = async (record: StockRecord): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const result = await undoRecord(api, record);
    setBusy(false);
    if (result.ok) {
      setLast({ record, isUndone: true });
      onChanged();
    } else {
      setProblem(describeUndoFailure(record, result, items, texts));
    }
  };

  const undoneKey = { sale: 'inventory.sale.undone', batch: 'inventory.batch.undone' } as const;
  return (
    <Stack spacing={1}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button variant="contained" onClick={() => setOpen('sale')}>
          {t('inventory.sale.open')}
        </Button>
        {(item === undefined || item.madeBy?.mode === 'forStock') && (
          <Button variant="contained" onClick={() => setOpen('batch')}>
            {t('inventory.batch.open')}
          </Button>
        )}
        <Button component="a" href={inventoryHash('sales')}>
          {t('inventory.log.open')}
        </Button>
      </Box>
      {last !== null && (
        <Alert
          severity="success"
          role="status"
          sx={{ flexWrap: 'wrap', overflowWrap: 'anywhere', '& .MuiAlert-message': { flex: '1 1 10rem', minWidth: 0 } }}
          action={
            <>
              {!last.isUndone && (
                <Button color="inherit" size="small" disabled={busy} onClick={() => void undo(last.record)}>
                  {t('inventory.undo')}
                </Button>
              )}
              <IconButton
                color="inherit"
                size="small"
                aria-label={t('common.close')}
                onClick={() => {
                  setLast(null);
                  setProblem(null);
                }}
              >
                <CloseRounded fontSize="small" />
              </IconButton>
            </>
          }
        >
          {last.isUndone
            ? t(undoneKey[last.record.kind], { items: describeWhat(last.record, items, texts) })
            : [describeRecord(last.record, items, texts), ...describeStock(last.record, items, texts)].join(' ')}
          {!last.isUndone && last.record.kind === 'batch' && last.record.batch.cost !== undefined && (
            <OptionalPart>
              <BatchCost batch={last.record.batch} />
            </OptionalPart>
          )}
        </Alert>
      )}
      {problem !== null && <ProblemAlert problem={problem} />}
      {open === 'sale' && <SaleDialog api={api} items={items} item={item} onRecorded={(sale) => recorded({ kind: 'sale', sale })} onClose={close} />}
      {open === 'batch' && <BatchDialog api={api} item={item} onRecorded={(batch) => recorded({ kind: 'batch', batch })} onClose={close} />}
    </Stack>
  );
}
