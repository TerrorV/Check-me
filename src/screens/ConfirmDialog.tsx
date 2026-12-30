import { useId } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import { useSharedTexts } from '../i18n/context';

interface ConfirmDialogProps {
  readonly title: string;
  /** What will happen, a paragraph each. */
  readonly lines: readonly string[];
  readonly confirmLabel: string;
  /** Why it did not work. */
  readonly problem?: string | null;
  /** Not to be confirmed now, or never. */
  readonly disabled?: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

/** Asks before something is lost. */
export function ConfirmDialog({ title, lines, confirmLabel, problem = null, disabled = false, onConfirm, onClose }: ConfirmDialogProps) {
  const { t } = useSharedTexts();
  const id = useId();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
      <DialogTitle id={`${id}-title`} sx={{ overflowWrap: 'anywhere' }}>
        {title}
      </DialogTitle>
      <DialogContent id={`${id}-text`}>
        {lines.map((line) => (
          <DialogContentText key={line} sx={{ mb: 1, overflowWrap: 'anywhere' }}>
            {line}
          </DialogContentText>
        ))}
        {problem !== null && <Alert severity="error">{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button color="error" variant="contained" disabled={disabled} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
