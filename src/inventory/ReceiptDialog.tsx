import { useEffect, useMemo, useRef, useState } from 'react';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import { useTexts } from '../i18n/context';
import type { InventoryApi, StockItem } from './client';
import { describeFailure, isGone, type Problem } from './failures';
import { FormDialog } from './FormDialog';
import { createInsightsApi, type Receipt } from './insightsClient';
import { useInsightsTexts } from './insightsTexts';
import { checkReceipt, contentOf, draftOf, nothingWrong, type ReceiptDraft, type ReceiptProblems } from './receiptDraft';
import { ReceiptForm } from './ReceiptForm';

interface Loaded {
  readonly receipt: Receipt;
  readonly initial: ReceiptDraft;
}

interface ReceiptDialogProps {
  readonly api: InventoryApi;
  readonly receiptId: number;
  readonly items: readonly StockItem[];
  readonly onSaved: () => void;
  readonly onDeleted: (receipt: Receipt) => void;
  /** Without saving. `isStale`: what the page shows may no longer be so. */
  readonly onClose: (isStale: boolean) => void;
}

/** A saved receipt with its lines, to be put right, linked to items, or deleted. */
export function ReceiptDialog({ api, receiptId, items, onSaved, onDeleted, onClose }: ReceiptDialogProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const insights = useMemo(() => api.insights(createInsightsApi), [api]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const [problems, setProblems] = useState<ReceiptProblems>(nothingWrong);
  const [refusals, setRefusals] = useState(0);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [isStale, setIsStale] = useState(false);

  // The language can change while the receipt is open; what is typed stays.
  const latestTexts = useRef(texts);
  useEffect(() => {
    latestTexts.current = texts;
  });

  useEffect(() => {
    let live = true;
    void insights.readReceipt(receiptId).then((result) => {
      if (!live) {
        return;
      }
      if (result.ok) {
        const initial = draftOf(result.value, latestTexts.current);
        setLoaded({ receipt: result.value, initial });
        setDraft(initial);
      } else {
        setCanRetry(!isGone(result));
        setIsStale(isGone(result));
        setFailure(isGone(result) ? { text: t('insights.receipt.gone') } : describeFailure(result, latestTexts.current));
      }
    });
    return () => {
      live = false;
    };
    // The texts are only for a failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insights, receiptId, attempt]);

  /** The receipt was deleted meanwhile: there is nothing more to do with it. */
  const gone = (): void => {
    setLoaded(null);
    setDraft(null);
    setIsStale(true);
    setFailure({ text: t('insights.receipt.gone') });
  };

  const save = async (close: (saved: () => void) => void): Promise<void> => {
    if (loaded === null || draft === null) {
      return;
    }
    setFailure(null);
    const checked = checkReceipt(draft, loaded.receipt, items, texts);
    if ('problems' in checked) {
      setProblems(checked.problems);
      setOpen(new Set([...open, ...checked.problems.lines.keys()]));
      setRefusals((n) => n + 1);
      return;
    }
    setProblems(nothingWrong);
    const { change, sizes } = checked.edit;
    if (change === null && sizes.length === 0) {
      close(() => onClose(isStale));
      return;
    }
    setBusy(true);
    for (const { itemId, size } of sizes) {
      const result = await insights.setPackSize(itemId, size);
      if (!result.ok) {
        const name = items.find((x) => x.id === itemId)?.name ?? '';
        setFailure(isGone(result) ? { text: texts.t('inventory.itemGone', { name }) } : describeFailure(result, texts));
        setBusy(false);
        return;
      }
      setIsStale(true);
    }
    const result = change === null ? null : await insights.changeReceipt(receiptId, change);
    setBusy(false);
    if (result === null || result.ok) {
      close(onSaved);
    } else if (isGone(result)) {
      gone();
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  const remove = async (receipt: Receipt, close: (closed: () => void) => void): Promise<void> => {
    setFailure(null);
    setBusy(true);
    const result = await api.deleteReceipt(receipt.id);
    setBusy(false);
    if (result.ok) {
      close(() => onDeleted(receipt));
    } else if (isGone(result)) {
      gone();
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  const edit = (change: Partial<ReceiptDraft>, settled: Partial<ReceiptProblems>): void => {
    setDraft((current) => current && { ...current, ...change });
    setProblems((current) => ({ ...current, ...settled }));
  };

  return (
    <FormDialog
      {...{ busy, failure, refusals }}
      title={t('insights.receipt.title')}
      unsaved={loaded !== null && draft !== null && contentOf(draft) !== contentOf(loaded.initial) ? t('insights.receipt.unsaved') : null}
      onSave={loaded === null ? null : (close) => void save(close)}
      action={
        loaded === null
          ? undefined
          : (close) => (
              <Button color="error" startIcon={<DeleteOutlineRounded />} disabled={busy} onClick={() => void remove(loaded.receipt, close)}>
                {t('insights.receipt.delete')}
              </Button>
            )
      }
      onClose={() => onClose(isStale)}
    >
      {loaded === null || draft === null ? (
        failure === null ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress aria-label={t('insights.receipt.loading')} />
          </Box>
        ) : (
          canRetry && (
            <Button
              variant="outlined"
              onClick={() => {
                setFailure(null);
                setAttempt((n) => n + 1);
              }}
            >
              {texts.t('inventory.tryAgain')}
            </Button>
          )
        )
      ) : (
        <ReceiptForm
          {...{ draft, problems, items, open }}
          currency={loaded.receipt.currency}
          nameOf={(lineId) => loaded.receipt.lines.find((x) => x.id === lineId)?.name ?? ''}
          onOpen={setOpen}
          onEdit={edit}
        />
      )}
    </FormDialog>
  );
}
