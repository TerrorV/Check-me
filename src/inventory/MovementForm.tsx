import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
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
import {
  describeFailure,
  type InventoryApi,
  type MovementReason,
  type MovementRequest,
  type StockItem,
  type StockMovement,
} from './client';
import { formatChange, formatStock, reasonLabels } from './stockFormat';

const reasons: readonly MovementReason[] = ['consumption', 'sale', 'intake', 'correction'];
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

/** Consumption and sale default to the item's consumption unit, the rest to its base unit (InventoryService PLAN D7). */
function defaultUnit(item: StockItem, reason: MovementReason): Unit {
  const preferred = reason === 'consumption' || reason === 'sale' ? item.defaultConsumptionUnit : null;
  if (preferred !== null && item.allowedUnits.includes(preferred)) {
    return preferred;
  }
  return item.allowedUnits.includes(item.baseUnit) ? item.baseUnit : item.allowedUnits[0];
}

/** Records one stock movement: reason, quantity, unit from the item's `allowedUnits`, an optional note. */
export function MovementForm({ item, api, onRecorded, onAllowedUnits, onAmount, onGone }: MovementFormProps) {
  const { t } = useTexts();
  const [reason, setReason] = useState<MovementReason>('consumption');
  /** Correction only: add to or take from the stock. */
  const [direction, setDirection] = useState<'add' | 'remove'>('remove');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<Unit | null>(null);
  const [note, setNote] = useState('');
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
    const quantityProblem = !parsed.ok ? t(parsed.error) : parsed.amount === null ? 'Enter the quantity.' : null;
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
        `${reasonLabels[reason]} ${formatChange(request.quantity, shownUnit)} of ${item.name}. Now ${formatStock(result.value.amountAfter, item.baseUnit)}.`,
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
      setUnitError(
        accepted.length > 0
          ? `${item.name} cannot be measured in ${shownUnit}. Use ${accepted.join(', ')}.`
          : describeFailure(result),
      );
      return;
    }
    if (result.status === 409 && result.code === 'insufficient-stock') {
      const baseUnit = result.baseUnit ?? item.baseUnit;
      if (result.available !== undefined) {
        onAmount(result.available);
      }
      setError(
        result.available !== undefined && result.required !== undefined
          ? `Not enough ${item.name}: ${formatStock(result.available, baseUnit)} in stock, this takes ${formatStock(result.required, baseUnit)}.`
          : `Not enough ${item.name} in stock.`,
      );
      return;
    }
    if (result.status === 409) {
      // The key was used for another movement: the next try gets a new one.
      setAttempt(null);
    }
    setError(describeFailure(result));
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby={titleId}>
      <Stack spacing={2}>
        <Typography id={titleId} variant="subtitle1" component="h3">
          Record a movement
        </Typography>
        <ToggleButtonGroup
          exclusive
          size="small"
          aria-label="Reason"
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
              {reasonLabels[r]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        {reason === 'correction' && (
          <ToggleButtonGroup
            exclusive
            size="small"
            aria-label="Correction"
            value={direction}
            onChange={(_, value: 'add' | 'remove' | null) => {
              if (value !== null) {
                setDirection(value);
              }
            }}
          >
            <ToggleButton value="add" sx={{ textTransform: 'none' }}>
              Add
            </ToggleButton>
            <ToggleButton value="remove" sx={{ textTransform: 'none' }}>
              Remove
            </ToggleButton>
          </ToggleButtonGroup>
        )}
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 1 }}>
          <TextField
            size="small"
            label="Quantity"
            autoComplete="off"
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value);
              setQuantityError(null);
            }}
            error={quantityError !== null}
            helperText={quantityError ?? (adds ? 'Added to stock' : 'Taken from stock')}
            sx={{ width: '9rem' }}
            slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
          />
          <ToggleButtonGroup
            exclusive
            size="small"
            aria-label="Unit"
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
                {u}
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
          label="Note (optional)"
          autoComplete="off"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          slotProps={{ htmlInput: { maxLength: noteLimit } }}
        />
        {error !== null && <Alert severity="error">{error}</Alert>}
        <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
          <Button type="submit" variant="contained" disabled={busy}>
            Record
          </Button>
        </Stack>
      </Stack>
    </form>
  );
}
