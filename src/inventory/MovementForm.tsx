import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Unit } from '../store/types';
import { parseAmount } from '../screens/amount';
import { newId } from '../store/newId';
import type { InventoryApi, MovementReason, MovementRequest, StockItem, StockMovement } from './client';
import { describeFailure, describeShortStock, describeUnitRefusal, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { formatChange, formatQuantity, unitText } from './stockFormat';

// Not `sale`: "Sold" is an action of its own (SellAndMake), which also knows what is made to order.
const reasons: readonly MovementReason[] = ['consumption', 'intake', 'correction'];
const noteLimit = 500;

interface MovementFormProps {
  readonly item: StockItem;
  readonly api: InventoryApi;
  /** The movement was written; `message` says what happened. */
  readonly onRecorded: (movement: StockMovement, message: string) => void;
  /** A 422 named the units the item accepts. */
  readonly onAllowedUnits: (allowed: readonly Unit[]) => void;
  /** A 409 told the stock on hand. */
  readonly onAmount: (amount: number) => void;
  /** A 404: the item is gone. */
  readonly onGone: () => void;
}

/** Consumption defaults to the item's consumption unit, the rest to its base unit (InventoryService PLAN D7). */
function defaultUnit(item: StockItem, reason: MovementReason): Unit {
  const preferred = reason === 'consumption' ? item.defaultConsumptionUnit : null;
  if (preferred !== null && item.allowedUnits.includes(preferred)) {
    return preferred;
  }
  return item.allowedUnits.includes(item.baseUnit) ? item.baseUnit : item.allowedUnits[0];
}

/** Records one stock movement: reason, quantity, unit from the item's `allowedUnits`, an optional note. */
export function MovementForm({ item, api, onRecorded, onAllowedUnits, onAmount, onGone }: MovementFormProps) {
  const texts = useTexts();
  const { t } = texts;
  const [reason, setReason] = useState<MovementReason>('consumption');
  /** Correction only: add to or take from the stock. */
  const [direction, setDirection] = useState<'add' | 'remove'>('remove');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<Unit | null>(null);
  const [note, setNote] = useState('');
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  /** The key of the last unanswered or failed attempt, reused when the same movement is sent again. */
  const [attempt, setAttempt] = useState<{ readonly key: string; readonly body: string } | null>(null);

  // Until the user picks a unit, follow the reason's default; a 422 can narrow the units after a pick.
  const shownUnit = unit !== null && item.allowedUnits.includes(unit) ? unit : defaultUnit(item, reason);
  const adds = reason === 'intake' || (reason === 'correction' && direction === 'add');
  const titleId = `movement-${item.id}-title`;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    setUnitError(null);
    const parsed = parseAmount(quantity, shownUnit);
    const quantityProblem = !parsed.ok ? t(parsed.error) : parsed.amount === null ? t('inventory.quantityMissing') : null;
    setQuantityError(quantityProblem);
    if (!parsed.ok || parsed.amount === null) {
      return;
    }
    const trimmedNote = note.trim();
    const request: MovementRequest = {
      quantity: adds ? parsed.amount.quantity : -parsed.amount.quantity,
      unit: shownUnit,
      reason,
      ...(trimmedNote !== '' && { note: trimmedNote }),
    };
    // Same movement again (e.g. after no answer): same key, so InventoryService cannot apply it twice.
    const body = JSON.stringify(request);
    const key = attempt !== null && attempt.body === body ? attempt.key : newId();
    setAttempt({ key, body });
    setBusy(true);
    const result = await api.recordMovement(item.id, request, key);
    setBusy(false);
    if (result.ok) {
      setAttempt(null);
      setQuantity('');
      setNote('');
      onRecorded(
        result.value,
        t('inventory.movement.done', {
          reason: t(`inventory.movement.${reason}`),
          change: formatChange(request.quantity, shownUnit, texts),
          name: item.name,
          stock: formatQuantity(result.value.amountAfter, item.baseUnit, texts),
        }),
      );
      return;
    }
    if (result.status === 404) {
      onGone();
      return;
    }
    if (result.status === 422) {
      const accepted = result.allowedUnits ?? [];
      if (accepted.length > 0) {
        onAllowedUnits(accepted);
      }
      setUnitError(describeUnitRefusal(item.name, shownUnit, accepted, texts));
      return;
    }
    if (result.status === 409 && result.code === 'insufficient-stock') {
      if (result.available !== undefined) {
        onAmount(result.available);
      }
      setError({ text: describeShortStock(item.name, item.baseUnit, result, texts) });
      return;
    }
    if (result.status === 409) {
      // The key was used for another movement: the next try gets a new one.
      setAttempt(null);
    }
    setError(describeFailure(result, texts));
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby={titleId}>
      <Stack spacing={2}>
        <Typography id={titleId} variant="subtitle1" component="h3">
          {t('inventory.movement.title')}
        </Typography>
        <ToggleButtonGroup
          exclusive
          size="small"
          aria-label={t('inventory.movement.reason')}
          value={reason}
          onChange={(_, value: MovementReason | null) => {
            if (value !== null) {
              setReason(value);
              setUnitError(null);
            }
          }}
          sx={{ flexWrap: 'wrap' }}
        >
          {reasons.map((r) => (
            <ToggleButton key={r} value={r} sx={{ textTransform: 'none' }}>
              {t(`inventory.movement.${r}`)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        {reason === 'correction' && (
          <ToggleButtonGroup
            exclusive
            size="small"
            aria-label={t('inventory.movement.correction')}
            value={direction}
            onChange={(_, value: 'add' | 'remove' | null) => {
              if (value !== null) {
                setDirection(value);
              }
            }}
          >
            <ToggleButton value="add" sx={{ textTransform: 'none' }}>
              {t('inventory.movement.add')}
            </ToggleButton>
            <ToggleButton value="remove" sx={{ textTransform: 'none' }}>
              {t('inventory.movement.remove')}
            </ToggleButton>
          </ToggleButtonGroup>
        )}
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 1 }}>
          <TextField
            size="small"
            label={t('amount.quantity')}
            autoComplete="off"
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value);
              setQuantityError(null);
            }}
            error={quantityError !== null}
            helperText={quantityError ?? t(adds ? 'inventory.movement.adds' : 'inventory.movement.takes')}
            sx={{ width: '9rem' }}
            slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
          />
          <ToggleButtonGroup
            exclusive
            size="small"
            aria-label={t('amount.unit')}
            value={shownUnit}
            onChange={(_, value: Unit | null) => {
              if (value !== null) {
                setUnit(value);
                setUnitError(null);
              }
            }}
          >
            {item.allowedUnits.map((u) => (
              <ToggleButton key={u} value={u} sx={{ textTransform: 'none', px: 1.5 }}>
                {unitText(u, 2, texts)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>
        {unitError !== null && (
          <Typography variant="body2" color="error" role="alert">
            {unitError}
          </Typography>
        )}
        <TextField
          size="small"
          label={t('inventory.movement.note')}
          autoComplete="off"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          slotProps={{ htmlInput: { maxLength: noteLimit } }}
        />
        {error !== null && <ProblemAlert problem={error} />}
        <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
          <Button type="submit" variant="contained" disabled={busy}>
            {t('inventory.movement.submit')}
          </Button>
        </Stack>
      </Stack>
    </form>
  );
}
