import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { useTexts } from '../i18n/context';
import { units, type Unit } from '../store/types';
import { unitWord, type AmountError } from './amount';

interface AmountFieldsProps {
  readonly quantity: string;
  /** null: no unit (a bare number). Pressing the selected unit again deselects it. */
  readonly unit: Unit | null;
  readonly error: AmountError | null;
  readonly onQuantityChange: (value: string) => void;
  readonly onUnitChange: (unit: Unit | null) => void;
  readonly autoFocus?: boolean;
}

/** Quantity field and unit picker (pcs/g/kg/ml/l in the language's words), used by quick-add and the edit dialog. */
export function AmountFields({ quantity, unit, error, onQuantityChange, onUnitChange, autoFocus }: AmountFieldsProps) {
  const texts = useTexts();
  const { t } = texts;
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 1 }}>
      <TextField
        size="small"
        label={t('amount.quantity')}
        autoComplete="off"
        autoFocus={autoFocus}
        value={quantity}
        onChange={(e) => onQuantityChange(e.target.value)}
        error={error !== null}
        helperText={error === null ? undefined : t(error)}
        sx={{ width: '8rem' }}
        slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
      />
      <ToggleButtonGroup
        exclusive
        size="small"
        aria-label={t('amount.unit')}
        value={unit}
        onChange={(_, value: Unit | null) => onUnitChange(value)}
      >
        {units.map((u) => (
          <ToggleButton key={u} value={u} sx={{ textTransform: 'none', px: 1.5 }}>
            {unitWord(u, 2, texts)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Stack>
  );
}
