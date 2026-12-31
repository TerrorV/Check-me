import { useId } from 'react';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import { useTexts } from '../i18n/context';

interface UnsavedDialogProps {
  /** What was changed and is not saved. */
  readonly text: string;
  readonly onBack: () => void;
  readonly onDiscard: () => void;
  readonly onSave: () => void;
}

/** Asks what to do with what was typed and not saved. */
export function UnsavedDialog({ text, onBack, onDiscard, onSave }: UnsavedDialogProps) {
  const { t } = useTexts();
  const id = useId();
  return (
    <Dialog open onClose={onBack} fullWidth maxWidth="xs" role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
      <DialogTitle id={`${id}-title`}>{t('edit.unsaved')}</DialogTitle>
      <DialogContent>
        <DialogContentText id={`${id}-text`}>{text}</DialogContentText>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <Button onClick={onBack} sx={{ mr: 'auto' }}>
          {t('edit.unsaved.back')}
        </Button>
        <Button color="error" startIcon={<DeleteOutlineRounded />} onClick={onDiscard}>
          {t('edit.unsaved.discard')}
        </Button>
        <Button autoFocus variant="contained" onClick={onSave}>
          {t('edit.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
