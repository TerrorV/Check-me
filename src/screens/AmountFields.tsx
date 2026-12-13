import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { units, type Unit } from '../store/types';

interface AmountFieldsProps {
  readonly quantity: string;
  /** null: no unit (a bare number). Pressing the selected unit again deselects it. */
  readonly unit: Unit | null;
  readonly error: string | null;
  readonly onQuantityChange: (value: string) => void;
  readonly onUnitChange: (unit: Unit | null) => void;
  readonly autoFocus?: boolean;
}

/** Quantity field and unit picker (pcs/g/kg/ml/l), used by quick-add and the edit dialog. */
export function AmountFields({ quantity, unit, error, onQuantityChange, onUnitChange, autoFocus }: AmountFieldsProps) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 1 }}>
      <TextField
        size="small"
        label="Quantity"
        autoComplete="off"
        autoFocus={autoFocus}
        value={quantity}
        onChange={(e) => onQuantityChange(e.target.value)}
        error={error !== null}
        helperText={error ?? undefined}
        sx={{ width: '8rem' }}
        slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
      />
      <ToggleButtonGroup
        exclusive
        size="small"
        aria-label="Unit"
        value={unit}
        onChange={(_, value: Unit | null) => onUnitChange(value)}
      >
        {units.map((u) => (
          <ToggleButton key={u} value={u} sx={{ textTransform: 'none', px: 1.5 }}>
            {u}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Stack>
  );
}
