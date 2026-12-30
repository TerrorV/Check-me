import { useState } from 'react';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { parseAmount, quantityText } from '../screens/amount';
import { newId } from '../store/newId';
import type { InventoryApi, InventoryFailure } from './client';
import { formatExpiry } from './expiry';
import { describeFailure, describeShortStock, isGone, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { RecordDialog } from './RecordDialog';
import { formatQuantity, unitText } from './stockFormat';
import { useRecording } from './useRecording';
import type { SoonItem } from './useSoon';

/** What became of it. */
export type Outcome = 'used' | 'discard';

interface UseSoonDialogProps {
  readonly api: InventoryApi;
  readonly item: SoonItem;
  readonly outcome: Outcome;
  /** `amount` as the language writes it. */
  readonly onRecorded: (amount: string) => void;
  readonly onClose: () => void;
}

/**
 * "Used it" or "Thrown away" for the oldest date of an item: all that is left of it, unless less is typed. It asks first,
 * because InventoryService cannot undo a movement.
 */
export function UseSoonDialog({ api, item, outcome, onRecorded, onClose }: UseSoonDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  const { itemId, itemName: name, unit, dates } = item;
  const [{ expiresAt, amount }] = dates;
  const initial = quantityText({ quantity: amount }, texts);
  const [typed, setTyped] = useState(initial);
  const [wrong, setWrong] = useState<string | null>(null);
  const [failure, setFailure] = useState<Problem | null>(null);
  const recording = useRecording({ isChanged: typed !== initial, onClose });

  const refused = (result: InventoryFailure): void => {
    if (isGone(result)) {
      setFailure({ text: t('inventory.itemGone', { name }) });
    } else if (result.status !== 409 || result.code !== 'insufficient-stock') {
      setFailure(describeFailure(result, texts));
    } else if (outcome === 'discard' && result.available !== undefined) {
      setFailure({ text: t('inventory.useSoon.tooMuch', { name, available: formatQuantity(result.available, unit, texts) }) });
    } else {
      setFailure({ text: describeShortStock(name, unit, result, texts) });
    }
  };

  const submit = (): void => {
    const parsed = parseAmount(typed, unit);
    setFailure(null);
    if (!parsed.ok || parsed.amount === null) {
      setWrong(t(parsed.ok ? 'inventory.quantityMissing' : parsed.error));
      recording.stop();
      return;
    }
    setWrong(null);
    const { quantity } = parsed.amount;
    const key = newId();
    recording.run(
      () =>
        outcome === 'used'
          ? api.recordMovement(itemId, { quantity: -quantity, unit, reason: 'consumption' }, key)
          : api.discard(itemId, { quantity, unit, expiresAt }, key),
      () => onRecorded(formatQuantity(quantity, unit, texts)),
      refused,
    );
  };

  return (
    <RecordDialog
      isSmall
      recording={recording}
      title={`${t(`inventory.useSoon.${outcome}`)}: ${name}`}
      submitLabel={t('inventory.movement.submit')}
      onSubmit={submit}
      unsaved={t('inventory.useSoon.unsaved')}
      lookIn={t('inventory.stock.history')}
      problem={failure !== null && <ProblemAlert problem={failure} sx={{ mx: 2, flexShrink: 0 }} />}
    >
      <Stack spacing={2}>
        <Typography>{`${formatQuantity(amount, unit, texts)} · ${t('inventory.expiry.until', { date: formatExpiry(expiresAt, texts) })}`}</Typography>
        <TextField
          label={t('inventory.useSoon.howMuch', { unit: unitText(unit, 2, texts) })}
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
      </Stack>
    </RecordDialog>
  );
}
