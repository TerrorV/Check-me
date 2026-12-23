import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { quantityText } from '../screens/amount';
import type { InventoryApi, ReorderMode, StockItem } from './client';
import { describeFailure, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { describeReorder } from './reorderFormat';
import { unitText } from './stockFormat';

const modes: readonly ReorderMode[] = ['off', 'suggest', 'auto'];

/** 0 or more, up to 3 decimals after `.` or `,` (InventoryService: `reorderThreshold` >= 0, thousandths). */
const thresholdPattern = /^(\d{1,9})(?:[.,](\d{1,3}))?$/;

/** The threshold as a number, null for none, or undefined when the text is no threshold. */
function parseThreshold(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') {
    return null;
  }
  const match = thresholdPattern.exec(trimmed);
  if (match === null) {
    return undefined;
  }
  return Number(match[2] === undefined ? match[1] : `${match[1]}.${match[2]}`);
}

interface ReorderSettingsFormProps {
  readonly item: StockItem;
  readonly api: InventoryApi;
  /** InventoryService stored the settings; `item` is the item as it answered. */
  readonly onSaved: (item: StockItem) => void;
  /** A 404: the item is gone. */
  readonly onGone: () => void;
}

/**
 * The item's reorder threshold (in its base unit) and mode (InventoryService PLAN D10). Until the user picks a mode,
 * an empty threshold means off and a first threshold means suggest, the defaults InventoryService itself applies.
 */
export function ReorderSettingsForm({ item, api, onSaved, onGone }: ReorderSettingsFormProps) {
  const texts = useTexts();
  const { t } = texts;
  const thresholdOf = (from: StockItem): string => quantityText({ quantity: from.reorderThreshold ?? undefined }, texts);
  const [thresholdText, setThresholdText] = useState(() => thresholdOf(item));
  const [pickedMode, setPickedMode] = useState<ReorderMode | null>(null);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const empty = thresholdText.trim() === '';
  const mode: ReorderMode =
    pickedMode ?? (empty ? 'off' : item.reorderMode === 'off' && item.reorderThreshold === null ? 'suggest' : item.reorderMode);
  const titleId = `reorder-${item.id}-title`;
  const thresholdId = `reorder-${item.id}-threshold`;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    const threshold = parseThreshold(thresholdText);
    if (threshold === undefined) {
      setThresholdError(t('inventory.reorder.levelWrong'));
      return;
    }
    if (threshold === null && mode !== 'off') {
      setThresholdError(t('inventory.reorder.levelMissing', { mode: t(`inventory.reorder.mode.${mode}`) }));
      return;
    }
    setThresholdError(null);
    setBusy(true);
    const result = await api.updateReorderSettings(item.id, { threshold, mode });
    setBusy(false);
    if (result.ok) {
      setPickedMode(null);
      setThresholdText(thresholdOf(result.value));
      onSaved(result.value);
      return;
    }
    if (result.status === 404) {
      onGone();
      return;
    }
    setError(describeFailure(result, texts));
  };

  return (
    <Stack component="form" noValidate spacing={2} onSubmit={(e) => void submit(e)} aria-labelledby={titleId}>
      <div>
        <Typography id={titleId} variant="subtitle1" component="h3">
          {t('inventory.tab.reorder')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {describeReorder(item, texts)}
        </Typography>
      </div>
      <TextField
        id={thresholdId}
        label={t('inventory.reorder.level')}
        inputMode="decimal"
        autoComplete="off"
        value={thresholdText}
        onChange={(e) => {
          setThresholdText(e.target.value);
          setThresholdError(null);
        }}
        error={thresholdError !== null}
        helperText={thresholdError ?? t('inventory.reorder.levelHelp', { unit: unitText(item.baseUnit, 2, texts) })}
        slotProps={{ input: { endAdornment: <InputAdornment position="end">{unitText(item.baseUnit, 2, texts)}</InputAdornment> } }}
      />
      <div>
        <ToggleButtonGroup
          exclusive
          size="small"
          color="primary"
          value={mode}
          aria-label={t('inventory.reorder.mode')}
          onChange={(_, value: ReorderMode | null) => {
            if (value !== null) {
              setPickedMode(value);
              setThresholdError(null);
            }
          }}
        >
          {modes.map((m) => (
            <ToggleButton key={m} value={m} sx={{ textTransform: 'none' }}>
              {t(`inventory.reorder.mode.${m}`)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t(`inventory.reorder.help.${mode}`)}
        </Typography>
      </div>
      {error !== null && <ProblemAlert problem={error} />}
      <div>
        <Button type="submit" variant="outlined" disabled={busy}>
          {t('inventory.reorder.save')}
        </Button>
      </div>
    </Stack>
  );
}
