import { useState, type FormEvent } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { useTexts } from '../i18n/context';
import { parseTypedBarcode, type BarcodeError } from './barcode';

interface NumberFormProps {
  /** While true no number is taken. */
  readonly disabled: boolean;
  readonly autoFocus?: boolean;
  /** Gets EAN-8 or EAN-13 digits with a valid check digit. */
  readonly onNumber: (barcode: string) => void;
}

/** A barcode's number typed from the package. */
export function NumberForm({ disabled, autoFocus = false, onNumber }: NumberFormProps) {
  const { t } = useTexts();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<BarcodeError | null>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (disabled) {
      return;
    }
    const result = parseTypedBarcode(typed);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTyped('');
    onNumber(result.barcode);
  };

  return (
    <Box component="form" noValidate onSubmit={submit} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'flex-start', mt: 2 }}>
      <TextField
        fullWidth
        size="small"
        label={t('scan.number')}
        autoComplete="off"
        autoFocus={autoFocus}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setError(null);
        }}
        error={error !== null}
        helperText={error === null ? ' ' : t(error)}
        slotProps={{ htmlInput: { inputMode: 'numeric' } }}
        // Room for 13 digits and the field's own padding; where that is not left, the button goes below.
        sx={{ flex: '1 1 calc(14ch + 28px)' }}
      />
      <Button type="submit" variant="outlined" disabled={disabled} sx={{ height: 40, flexShrink: 0 }}>
        {t('scan.useNumber')}
      </Button>
    </Box>
  );
}
