import { useId, useRef, useState, type FormEvent } from 'react';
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
import { describeFailure, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { round3 } from './shortage';
import { formatQuantity, unitText } from './stockFormat';
import { readCount } from './typedQuantity';

interface CountDialogProps {
  readonly item: StockItem;
  readonly api: InventoryApi;
  /** Corrected or not: the stock may have changed. */
  readonly onClose: () => void;
}

/** Corrects the stock of one item to what is really there. */
export function CountDialog({ item, api, onClose }: CountDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  const id = useId();
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  /** The key of the last try, for the same correction again: it counts once. */
  const attempt = useRef<{ readonly quantity: number; readonly key: string } | null>(null);

  const save = async (): Promise<void> => {
    const count = typed.trim() === '' ? null : readCount(typed);
    setWrong(count === null ? t('inventory.quantityMissing') : typeof count === 'string' ? t(count) : null);
    if (typeof count !== 'number' || running.current) {
      return;
    }
    const quantity = round3(count - item.amount);
    if (quantity === 0) {
      onClose();
      return;
    }
    if (attempt.current?.quantity !== quantity) {
      attempt.current = { quantity, key: newId() };
    }
    running.current = true;
    setFailure(null);
    setBusy(true);
    const result = await api.recordMovement(item.id, { quantity, unit: item.baseUnit, reason: 'correction' }, attempt.current.key);
    running.current = false;
    setBusy(false);
    if (result.ok) {
      onClose();
    } else {
      setFailure(describeFailure(result, texts));
    }
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    event.stopPropagation(); // to the form of the batch below
    void save();
  };

  return (
    <Dialog open fullWidth maxWidth="xs" onClose={() => !busy && onClose()} aria-labelledby={`${id}-title`}>
      <form noValidate onSubmit={submit}>
        <DialogTitle id={`${id}-title`} sx={{ overflowWrap: 'anywhere' }}>
          {t('inventory.count.title', { name: item.name })}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography>{t('inventory.count.now', { amount: formatQuantity(item.amount, item.baseUnit, texts) })}</Typography>
            <TextField
              autoFocus
              label={t('inventory.count.really', { unit: unitText(item.baseUnit, 2, texts) })}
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
          <Button disabled={busy} onClick={onClose}>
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
