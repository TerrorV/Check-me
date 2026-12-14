import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { describeFailure, type InventoryApi, type ReorderMode, type StockItem } from './client';
import { describeReorder, modeLabels } from './reorderFormat';

const modes: readonly ReorderMode[] = ['off', 'suggest', 'auto'];

const modeHelp: Record<ReorderMode, string> = {
  off: 'Never put on the shopping list by itself.',
  suggest: 'Suggested on the Reorder tab; you decide.',
  auto: 'Goes on the shopping list by itself.',
};

/** 0 or more, up to 3 decimals after `.` or `,` (InventoryService: `reorderThreshold` >= 0, thousandths). */
const thresholdPattern = /^(\d{1,9})(?:[.,](\d{1,3}))?$/;

type ParsedThreshold = { readonly ok: true; readonly value: number | null } | { readonly ok: false; readonly error: string };

function parseThreshold(text: string): ParsedThreshold {
  const trimmed = text.trim();
  if (trimmed === '') {
    return { ok: true, value: null };
  }
  const match = thresholdPattern.exec(trimmed);
  if (match === null) {
    return { ok: false, error: 'Use 0 or more, with up to 3 decimals.' };
  }
  return { ok: true, value: Number(match[2] === undefined ? match[1] : `${match[1]}.${match[2]}`) };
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
  const [thresholdText, setThresholdText] = useState(item.reorderThreshold === null ? '' : String(item.reorderThreshold));
  const [pickedMode, setPickedMode] = useState<ReorderMode | null>(null);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const empty = thresholdText.trim() === '';
  const mode: ReorderMode =
    pickedMode ?? (empty ? 'off' : item.reorderMode === 'off' && item.reorderThreshold === null ? 'suggest' : item.reorderMode);
  const titleId = `reorder-${item.id}-title`;
  const thresholdId = `reorder-${item.id}-threshold`;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    const parsed = parseThreshold(thresholdText);
    if (!parsed.ok) {
      setThresholdError(parsed.error);
      return;
    }
    if (parsed.value === null && mode !== 'off') {
      setThresholdError(`${modeLabels[mode]} needs a threshold.`);
      return;
    }
    setThresholdError(null);
    setBusy(true);
    const result = await api.updateReorderSettings(item.id, { threshold: parsed.value, mode });
    setBusy(false);
    if (result.ok) {
      setPickedMode(null);
      setThresholdText(result.value.reorderThreshold === null ? '' : String(result.value.reorderThreshold));
      onSaved(result.value);
      return;
    }
    if (result.status === 404) {
      onGone();
      return;
    }
    setError(describeFailure(result));
  };

  return (
    <Stack component="form" noValidate spacing={2} onSubmit={(e) => void submit(e)} aria-labelledby={titleId}>
      <div>
        <Typography id={titleId} variant="subtitle1" component="h3">
          Reorder
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {describeReorder(item)}
        </Typography>
      </div>
      <TextField
        id={thresholdId}
        label="Reorder at or below"
        inputMode="decimal"
        autoComplete="off"
        value={thresholdText}
        onChange={(e) => {
          setThresholdText(e.target.value);
          setThresholdError(null);
        }}
        error={thresholdError !== null}
        helperText={thresholdError ?? `Stock in ${item.baseUnit}. Leave empty for no threshold.`}
        slotProps={{ input: { endAdornment: <InputAdornment position="end">{item.baseUnit}</InputAdornment> } }}
      />
      <div>
        <ToggleButtonGroup
          exclusive
          size="small"
          color="primary"
          value={mode}
          aria-label="Reorder mode"
          onChange={(_, value: ReorderMode | null) => {
            if (value !== null) {
              setPickedMode(value);
              setThresholdError(null);
            }
          }}
        >
          {modes.map((m) => (
            <ToggleButton key={m} value={m}>
              {modeLabels[m]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {modeHelp[mode]}
        </Typography>
      </div>
      {error !== null && <Alert severity="error">{error}</Alert>}
      <div>
        <Button type="submit" variant="outlined" disabled={busy}>
          Save reorder
        </Button>
      </div>
    </Stack>
  );
}
