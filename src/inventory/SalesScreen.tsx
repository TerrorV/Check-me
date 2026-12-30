import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import type { InventoryApi, InventoryFailure, StockItem } from './client';
import { describeFailure } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { describeRecord, describeStock, describeUndoFailure, describeWhat, type StockRecord } from './recordFormat';
import { formatWhen, movementMaker, type LoadPeople, type People } from './stockFormat';
import { undoRecord } from './undoRecord';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly records: readonly StockRecord[]; readonly items: readonly StockItem[] };

/** How many show at first, and how many more each time. */
const pageSize = 50;

const entryOf = (record: StockRecord) => (record.kind === 'sale' ? record.sale : record.batch);

interface SalesScreenProps {
  readonly api: InventoryApi;
  /** Who can have recorded something; undefined without accounts. */
  readonly loadPeople?: LoadPeople;
}

/** The last sales and batches, newest first: what, when and who, each to be undone (InventoryService PLAN D20). */
export function SalesScreen({ api, loadPeople }: SalesScreenProps) {
  const texts = useTexts();
  const { t } = texts;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [people, setPeople] = useState<People | null>(null);
  const [shown, setShown] = useState(pageSize);
  const [asked, setAsked] = useState<StockRecord | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const read = useCallback(async (): Promise<Load> => {
    const [sales, batches, items] = await Promise.all([api.getSales(), api.getBatches(), api.getItems()]);
    if (!sales.ok) {
      return { kind: 'failed', failure: sales };
    }
    if (!batches.ok) {
      return { kind: 'failed', failure: batches };
    }
    if (!items.ok) {
      return { kind: 'failed', failure: items };
    }
    const records = [
      ...sales.value.map((sale): StockRecord => ({ kind: 'sale', sale })),
      ...batches.value.map((batch): StockRecord => ({ kind: 'batch', batch })),
    ];
    const time = (record: StockRecord): number => Date.parse(entryOf(record).createdAt) || 0;
    return { kind: 'ready', records: records.sort((a, b) => time(b) - time(a)), items: items.value };
  }, [api]);

  useEffect(() => {
    let live = true;
    void read().then((result) => {
      if (live) {
        setLoad(result);
      }
    });
    void loadPeople?.().then((result) => {
      if (live) {
        setPeople(result);
      }
    });
    return () => {
      live = false;
    };
  }, [read, loadPeople]);

  const reload = (): void => {
    setLoad({ kind: 'loading' });
    setNotice(null);
    void read().then(setLoad);
  };

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('inventory.log.loading')} />
      </Box>
    );
  }

  if (load.kind === 'failed') {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <ProblemAlert problem={describeFailure(load.failure, texts)} />
        <Box>
          <Button variant="outlined" onClick={reload}>
            {t('inventory.tryAgain')}
          </Button>
        </Box>
      </Stack>
    );
  }

  const { records, items } = load;

  const undo = async (record: StockRecord): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const result = await undoRecord(api, record);
    if (result.ok) {
      // What is on screen stays there meanwhile, and when there is no answer.
      const now = await read();
      setLoad(now.kind === 'ready' ? now : { ...load, records: records.map((x) => (x === record ? result.value : x)) });
      setAsked(null);
      setNotice(t(record.kind === 'sale' ? 'inventory.sale.undone' : 'inventory.batch.undone', { items: describeWhat(record, items, texts) }));
    } else {
      setProblem(describeUndoFailure(record, result, items, texts).text);
    }
    setBusy(false);
  };

  const by = (memberId: string | null): string[] => {
    const maker = movementMaker({ memberId }, people, texts);
    return maker === null ? [] : [maker];
  };
  const detailsOf = (record: StockRecord): string => {
    const { createdAt, memberId } = entryOf(record);
    const expiresOn = record.kind === 'batch' ? record.batch.expiresOn : null;
    return [
      formatWhen(createdAt, texts),
      ...by(memberId),
      ...(expiresOn === null ? [] : [t('inventory.expiry.until', { date: texts.formatDate(toDate(expiresOn)) })]),
    ].join(' · ');
  };

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && (
        <Alert severity="success" role="status" sx={{ overflowWrap: 'anywhere' }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {records.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          {t('inventory.log.empty')}
        </Typography>
      ) : (
        <List disablePadding aria-label={t('inventory.log.title')}>
          {records.slice(0, shown).map((record) => {
            const { id, undoneAt, undoneByMemberId } = entryOf(record);
            const what = describeRecord(record, items, texts);
            return (
              <ListItem key={`${record.kind} ${id}`} divider disableGutters sx={{ flexWrap: 'wrap' }}>
                <ListItemText
                  primary={what}
                  secondary={
                    <>
                      {[detailsOf(record), ...describeStock(record, items, texts)].map((line) => (
                        <Box key={line} component="span" sx={{ display: 'block' }}>
                          {line}
                        </Box>
                      ))}
                      {undoneAt !== null && (
                        <Box component="strong" sx={{ display: 'block' }}>
                          {[t('inventory.log.undone', { when: formatWhen(undoneAt, texts) }), ...by(undoneByMemberId)].join(' · ')}
                        </Box>
                      )}
                    </>
                  }
                  sx={{ overflowWrap: 'anywhere', flex: '1 1 12rem' }}
                  slotProps={{ primary: { sx: { textDecoration: undoneAt === null ? undefined : 'line-through' } } }}
                />
                {undoneAt === null && (
                  <Button
                    aria-label={t('inventory.log.undoThis', { what })}
                    onClick={() => {
                      setProblem(null);
                      setAsked(record);
                    }}
                  >
                    {t('inventory.undo')}
                  </Button>
                )}
              </ListItem>
            );
          })}
        </List>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1 }}>
        {records.length > shown && (
          <Button variant="outlined" onClick={() => setShown(shown + pageSize)}>
            {t('inventory.log.older')}
          </Button>
        )}
        <Button onClick={reload}>{t('inventory.refresh')}</Button>
      </Box>
      {asked !== null && (
        <ConfirmDialog
          title={t(`inventory.log.undo.${asked.kind}`)}
          lines={[describeRecord(asked, items, texts), t(`inventory.log.undo.${asked.kind}.text`)]}
          confirmLabel={t('inventory.undo')}
          problem={problem}
          disabled={busy}
          onConfirm={() => void undo(asked)}
          onClose={() => {
            if (!busy) {
              setAsked(null);
            }
          }}
        />
      )}
    </Stack>
  );
}
