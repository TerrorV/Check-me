import { useEffect, useId, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import { useSharedTexts } from '../i18n/context';
import type { AccountFailure, AccountResult, ExportSize, PartyExport } from './api';
import { formatFileSize } from './fileSize';
import { useHouseholdTexts } from './householdTexts';
import { describePartyFailure } from './partyFailures';
import type { PeopleSession } from './people';

interface MakeFileDialogProps {
  readonly account: PeopleSession;
  readonly partyId: string;
  /** There is a file already, and it goes when a new one is made. */
  readonly replaces: boolean;
  readonly onStarted: (file: PartyExport) => void;
  readonly onClose: () => void;
}

/** Says how large the file with everything gets, before it is made. */
export function MakeFileDialog({ account, partyId, replaces, onStarted, onClose }: MakeFileDialogProps) {
  const texts = useSharedTexts();
  const { t: shared, language } = texts;
  const t = useHouseholdTexts();
  const id = useId();
  const [size, setSize] = useState<AccountResult<ExportSize> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<AccountFailure | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void account.exportSize(partyId).then((result) => {
      if (live) {
        setSize(result);
      }
    });
    return () => {
      live = false;
    };
  }, [account, partyId, attempt]);

  const start = async (): Promise<void> => {
    setBusy(true);
    setFailure(null);
    const result = await account.startExport(partyId);
    setBusy(false);
    if (result.ok) {
      onStarted(result.value);
    } else {
      setFailure(result);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={`${id}-title`}>
      <DialogTitle id={`${id}-title`}>{t('household.data')}</DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          {size === null && (
            <Stack direction="row" spacing={2} role="status" sx={{ alignItems: 'center' }}>
              <CircularProgress size={24} aria-hidden />
              <DialogContentText>{t('household.data.measuring')}</DialogContentText>
            </Stack>
          )}
          {size?.ok === false && (
            <>
              <Alert severity="error">{size.code === 'export_unavailable' ? t('household.data.notNow') : describePartyFailure(size, texts)}</Alert>
              <Button
                onClick={() => {
                  setSize(null);
                  setAttempt((n) => n + 1);
                }}
                sx={{ alignSelf: 'flex-start' }}
              >
                {shared('common.tryAgain')}
              </Button>
            </>
          )}
          {size?.ok === true && (
            <DialogContentText color="text.primary">
              {t('household.data.size', { ...size.value, size: formatFileSize(size.value.bytes, language) })}
            </DialogContentText>
          )}
          <DialogContentText>{t('household.data.later')}</DialogContentText>
          {replaces && <DialogContentText>{t('household.data.replaces')}</DialogContentText>}
          {failure !== null && <Alert severity="error">{describePartyFailure(failure, texts)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{shared('common.cancel')}</Button>
        <Button variant="contained" disabled={busy || size?.ok !== true} onClick={() => void start()}>
          {t('household.data.start')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
