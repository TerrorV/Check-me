import { useId, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { useTexts } from '../i18n/context';
import { AccessChoice } from './AccessChoice';
import type { HouseholdDocument } from './api';

interface AccessDialogProps {
  readonly document: HouseholdDocument;
  readonly name: string;
  readonly householdName: string;
  /** Resolves with why it was not changed, or null. */
  readonly onSave: (access: HouseholdDocument['access']) => Promise<string | null>;
  readonly onClose: () => void;
}

/** Changes who may open a list or a store of the household. */
export function AccessDialog({ document, name, householdName, onSave, onClose }: AccessDialogProps) {
  const { t } = useTexts();
  const titleId = useId();
  const [access, setAccess] = useState(document.access);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    const failed = await onSave(access);
    setBusy(false);
    setProblem(failed);
    if (failed === null) {
      onClose();
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <form onSubmit={(e) => void save(e)}>
        <DialogTitle id={titleId} sx={{ overflowWrap: 'anywhere' }}>
          {t('documents.access.title', { name })}
        </DialogTitle>
        <DialogContent>
          <AccessChoice kind={document.kind} householdName={householdName} value={access} before={document.access} onChange={setAccess} />
          {problem !== null && <Alert severity="error">{problem}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {t('edit.save')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
