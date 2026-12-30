import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { newId } from '../store/newId';
import type { InventoryApi, StockItem } from './client';
import { describeFailure, mayHaveArrived, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { round3 } from './shortage';
import { formatQuantity, unitText } from './stockFormat';
import { readCount } from './typedQuantity';

/** A correction that was sent. */
export interface Correction {
  readonly itemId: number;
  readonly quantity: number;
  readonly key: string;
}

interface CountDialogProps {
  readonly item: StockItem;
  /** Whether its amount was read after the last correction. */
  readonly isCurrent: boolean;
  /** The last correction, for as long as there was no answer that it is recorded; it outlives this dialog. */
  readonly unconfirmedRef: RefObject<Correction | null>;
  readonly api: InventoryApi;
  /** Corrected or not: the stock may have changed. */
  readonly onClose: () => void;
}

/**
 * Corrects the stock of one item to what is really there. What is sent is the difference, so each try reads the stock
 * first: an earlier one may have arrived although its answer did not.
 */
export function CountDialog({ item, isCurrent, unconfirmedRef, api, onClose }: CountDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  const id = useId();
  const [stock, setStock] = useState({ item, isCurrent });
  const { baseUnit } = stock.item;
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  /** Nothing more may be sent while it is closing. */
  const close = (): void => {
    running.current = true;
    setBusy(true);
    onClose();
  };
  const stop = (problem: Problem | null): void => {
    running.current = false;
    setBusy(false);
    setFailure(problem);
  };

  const save = async (): Promise<void> => {
    const count = typed.trim() === '' ? null : readCount(typed);
    setWrong(count === null ? t('inventory.quantityMissing') : typeof count === 'string' ? t(count) : null);
    if (typeof count !== 'number' || running.current) {
      return;
    }
    running.current = true;
    setFailure(null);
    setBusy(true);
    const items = await api.getItems();
    if (!items.ok) {
      stop(describeFailure(items, texts));
      return;
    }
    const now = items.value.find(({ id }) => id === item.id);
    if (now === undefined) {
      stop({ text: t('inventory.itemGone', { name: item.name }) });
      return;
    }
    setStock({ item: now, isCurrent: true });
    if (now.baseUnit !== baseUnit) {
      // Changed elsewhere: the number was meant in the other unit.
      setTyped('');
      setWrong(t('inventory.quantityMissing'));
      stop(null);
      return;
    }
    const quantity = round3(count - now.amount);
    if (quantity === 0) {
      close();
      return;
    }
    // The same difference again keeps its key: should the earlier one still arrive, only one of them counts.
    const last = unconfirmedRef.current;
    const { key } = last?.itemId === item.id && last.quantity === quantity ? last : { key: newId() };
    unconfirmedRef.current = { itemId: item.id, quantity, key };
    const result = await api.recordMovement(item.id, { quantity, unit: baseUnit, reason: 'correction' }, key);
    if (result.ok) {
      unconfirmedRef.current = null;
      close();
      return;
    }
    if (mayHaveArrived(result)) {
      setStock({ item: now, isCurrent: false });
    }
    stop(describeFailure(result, texts));
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    event.stopPropagation(); // to the form of the batch below
    void save();
  };

  return (
    <Dialog open fullWidth maxWidth="xs" onClose={() => !busy && close()} aria-labelledby={`${id}-title`}>
      <form noValidate onSubmit={submit}>
        <DialogTitle id={`${id}-title`} sx={{ overflowWrap: 'anywhere' }}>
          {t('inventory.count.title', { name: item.name })}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography>
              {stock.isCurrent
                ? t('inventory.count.now', { amount: formatQuantity(stock.item.amount, baseUnit, texts) })
                : t('inventory.count.unknown', { save: t('edit.save') })}
            </Typography>
            <TextField
              autoFocus
              label={t('inventory.count.really', { unit: unitText(baseUnit, 2, texts) })}
              autoComplete="off"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setWrong(null);
              }}
              error={wrong !== null}
              helperText={wrong}
              slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
            />
            {failure !== null && <ProblemAlert problem={failure} />}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {t('edit.save')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
