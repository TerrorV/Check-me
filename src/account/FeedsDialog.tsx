import { useId, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { HouseholdDocument } from './api';

interface FeedsDialogProps {
  readonly document: HouseholdDocument;
  readonly householdName: string;
  /** Resolves with why it was not changed, or null. */
  readonly onSave: (feedsInventory: boolean) => Promise<string | null>;
  readonly onClose: () => void;
}

/** Whether what is ticked off on a list of the household goes to its inventory. */
export function FeedsDialog({ document, householdName, onSave, onClose }: FeedsDialogProps) {
  const { t } = useTexts();
  const id = useId();
  const [feeds, setFeeds] = useState(document.feedsInventory);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    const failed = await onSave(feeds);
    setBusy(false);
    setProblem(failed);
    if (failed === null) {
      onClose();
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={`${id}-title`}>
      <form onSubmit={(e) => void save(e)}>
        <DialogTitle id={`${id}-title`} sx={{ overflowWrap: 'anywhere' }}>
          {t('inventory.feeds.title', { name: document.name })}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={1}>
            <FormControlLabel
              control={
                <Switch
                  checked={feeds}
                  onChange={(_, checked) => setFeeds(checked)}
                  slotProps={{ input: { 'aria-describedby': `${id}-text` } }}
                />
              }
              label={t('inventory.feeds')}
            />
            <Typography id={`${id}-text`} variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {t('inventory.feeds.text', { household: householdName })} {t('inventory.feeds.reorder')}
            </Typography>
            {document.access === 'link' && <Alert severity="info">{t('inventory.feeds.guests')}</Alert>}
            {problem !== null && <Alert severity="error">{problem}</Alert>}
          </Stack>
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
