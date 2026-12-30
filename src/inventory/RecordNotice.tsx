import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { useTexts } from '../i18n/context';
import type { StockItem } from './client';
import { lazyPart } from './lazyPart';
import { OptionalPart } from './OptionalPart';
import { describeRecord, describeStock, describeWhat, type StockRecord } from './recordFormat';

// Not part of the start: it brings the texts of "Insights".
const BatchCost = lazyPart(() => import('./BatchCost').then((module) => module.BatchCost));

interface RecordNoticeProps {
  readonly record: StockRecord;
  readonly isUndone: boolean;
  readonly items: readonly StockItem[];
  /** It is being undone. */
  readonly busy: boolean;
  readonly onUndo: () => void;
  readonly onClose: () => void;
}

/** What the last sale or batch changed, and the way back from it. */
export function RecordNotice({ record, isUndone, items, busy, onUndo, onClose }: RecordNoticeProps) {
  const texts = useTexts();
  const { t } = texts;
  const undoneKey = { sale: 'inventory.sale.undone', batch: 'inventory.batch.undone' } as const;
  return (
    <Alert
      severity="success"
      role="status"
      sx={{ flexWrap: 'wrap', overflowWrap: 'anywhere', '& .MuiAlert-message': { flex: '1 1 10rem', minWidth: 0 } }}
      action={
        <>
          {!isUndone && (
            <Button color="inherit" size="small" disabled={busy} onClick={onUndo}>
              {t('inventory.undo')}
            </Button>
          )}
          <IconButton color="inherit" size="small" aria-label={t('common.close')} onClick={onClose}>
            <CloseRounded fontSize="small" />
          </IconButton>
        </>
      }
    >
      {isUndone
        ? t(undoneKey[record.kind], { items: describeWhat(record, items, texts) })
        : [describeRecord(record, items, texts), ...describeStock(record, items, texts)].join(' ')}
      {!isUndone && record.kind === 'batch' && record.batch.cost !== undefined && (
        <OptionalPart>
          <BatchCost batch={record.batch} />
        </OptionalPart>
      )}
    </Alert>
  );
}
