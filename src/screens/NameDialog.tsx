import { useId, useState, type FormEvent, type ReactNode } from 'react';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { useSharedTexts } from '../i18n/context';

interface NameDialogProps {
  readonly title: string;
  /** What it is for, above the field. */
  readonly text?: string;
  readonly submitLabel: string;
  readonly initialName?: string;
  readonly maxLength: number;
  /** Gets the trimmed name; resolves with why it cannot be used, or null. */
  readonly onSubmit: (name: string) => Promise<string | null>;
  readonly onClose: () => void;
  /** Shows a remove button. */
  readonly removeLabel?: string;
  readonly onRemove?: () => void;
  /** Below the field. */
  readonly children?: ReactNode;
}

/** Asks for the name of a list, a store, a section, a household or the user. */
export function NameDialog({
  title,
  text,
  submitLabel,
  initialName = '',
  maxLength,
  onSubmit,
  onClose,
  removeLabel,
  onRemove,
  children,
}: NameDialogProps) {
  const { t } = useSharedTexts();
  const titleId = useId();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) {
      return; // the server has not answered the first time yet
    }
    setBusy(true);
    const trimmed = name.trim();
    const problem = trimmed === '' ? t('common.nameMissing') : await onSubmit(trimmed);
    setBusy(false);
    if (problem === null) {
      onClose();
    } else {
      setError(problem);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <form onSubmit={(e) => void submit(e)}>
        <DialogTitle id={titleId} sx={{ overflowWrap: 'anywhere' }}>
          {title}
        </DialogTitle>
        <DialogContent>
          {text !== undefined && <DialogContentText sx={{ mb: 1 }}>{text}</DialogContentText>}
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label={t('common.name')}
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            error={error !== null}
            helperText={error ?? ' '}
            slotProps={{ htmlInput: { maxLength } }}
          />
          {children}
          {onRemove !== undefined && (
            <Button color="error" startIcon={<DeleteOutlineRounded />} onClick={onRemove}>
              {removeLabel}
            </Button>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {submitLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
