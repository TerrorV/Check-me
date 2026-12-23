import { useId, useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import FormHelperText from '@mui/material/FormHelperText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useTexts } from '../i18n/context';
import { isMapSide, maxMapSide, minMapSide } from './storeMap';

interface MapSizeDialogProps {
  readonly title: string;
  readonly submitLabel: string;
  readonly columns: number;
  readonly rows: number;
  /** Resolves with why the map cannot have this size, or null. */
  readonly onSubmit: (columns: number, rows: number) => Promise<string | null>;
  readonly onClose: () => void;
}

const cells = (text: string): number => (/^\s*\d+\s*$/.test(text) ? Number(text) : NaN);

/** Asks for the number of columns and rows of a map. */
export function MapSizeDialog({ title, submitLabel, columns, rows, onSubmit, onClose }: MapSizeDialogProps) {
  const { t } = useTexts();
  const id = useId();
  const [columnsText, setColumns] = useState(String(columns));
  const [rowsText, setRows] = useState(String(rows));
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const size = [cells(columnsText), cells(rowsText)] as const;
    const problem = size.every(isMapSide)
      ? await onSubmit(...size)
      : t('stores.map.size.range', { min: minMapSide, max: maxMapSide });
    if (problem === null) {
      onClose();
    } else {
      setError(problem);
    }
  };

  const field = (label: string, value: string, change: (value: string) => void, autoFocus = false) => (
    <TextField
      autoFocus={autoFocus}
      fullWidth
      margin="dense"
      label={label}
      autoComplete="off"
      value={value}
      onChange={(e) => {
        change(e.target.value);
        setError(null);
      }}
      error={error !== null}
      slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 2, 'aria-describedby': `${id}-problem` } }}
    />
  );

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={`${id}-title`}>
      <form onSubmit={(e) => void submit(e)}>
        <DialogTitle id={`${id}-title`}>{title}</DialogTitle>
        <DialogContent>
          <DialogContentText variant="body2">{t('stores.map.size.text')}</DialogContentText>
          <Stack direction="row" spacing={2} sx={{ mt: 2 }}>
            {field(t('stores.map.columns'), columnsText, setColumns, true)}
            {field(t('stores.map.rows'), rowsText, setRows)}
          </Stack>
          <FormHelperText id={`${id}-problem`} role="alert" error sx={{ overflowWrap: 'anywhere' }}>
            {error}
          </FormHelperText>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="contained">
            {submitLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
