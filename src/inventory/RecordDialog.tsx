import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTexts } from '../i18n/context';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { UnsavedDialog } from '../screens/UnsavedDialog';
import { ProblemAlert } from './ProblemAlert';
import type { Recording } from './useRecording';

interface RecordDialogProps {
  readonly recording: Recording;
  readonly title: string;
  readonly submitLabel: string;
  /** Null: there is nothing to record. */
  readonly onSubmit: (() => void) | null;
  /** What to say when it is closed with something entered. */
  readonly unsaved: string;
  /** Why it was refused; above the buttons, where it cannot be scrolled out of sight. */
  readonly problem?: ReactNode;
  /** A question or two: not all of the screen on a phone. */
  readonly isSmall?: boolean;
  /** Where to look whether it was recorded; the last sales and batches when left out. */
  readonly lookIn?: string;
  readonly children: ReactNode;
}

/** The dialog around something that is recorded, such as a sale or a batch. */
export function RecordDialog({ recording, title, submitLabel, onSubmit, unsaved, problem, isSmall = false, lookIn, children }: RecordDialogProps) {
  const { t } = useTexts();
  const id = useId();
  const isPhone = useMediaQuery(useTheme().breakpoints.down('sm'));
  const form = useRef<HTMLFormElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const { busy, unanswered, asking, stops } = recording;

  // To the first field that is wrong, which may be scrolled out of sight; else back to the button, which lost the focus
  // while it was disabled.
  useEffect(() => {
    if (stops > 0) {
      (form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? submitButton.current)?.focus();
    }
  }, [stops]);

  const send = (): void => {
    if (unanswered !== null) {
      recording.runAgain();
    } else {
      onSubmit?.();
    }
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    if (!busy) {
      send();
    }
  };

  return (
    <>
      <Dialog open fullWidth maxWidth={isSmall ? 'xs' : 'sm'} fullScreen={isPhone && !isSmall} onClose={recording.leave} aria-labelledby={`${id}-title`}>
        <Box
          component="form"
          ref={form}
          noValidate
          onSubmit={submit}
          sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}
        >
          <DialogTitle id={`${id}-title`} sx={{ overflowWrap: 'anywhere' }}>{title}</DialogTitle>
          <DialogContent>
            {/* Without an answer nothing may be changed: see `Recording.unanswered`. */}
            <Box
              component="fieldset"
              disabled={busy || unanswered !== null}
              sx={{ border: 0, p: 0, m: 0, pt: 1, minWidth: 0, opacity: unanswered === null ? undefined : 0.6 }}
            >
              {children}
            </Box>
          </DialogContent>
          {unanswered !== null ? (
            <ProblemAlert
              problem={{ ...unanswered, text: `${unanswered.text} ${t('inventory.record.unanswered', { again: t('inventory.tryAgain') })}` }}
              sx={{ mx: 2, flexShrink: 0 }}
            />
          ) : (
            problem
          )}
          <DialogActions>
            <Button disabled={busy} onClick={recording.leave}>
              {t(onSubmit === null ? 'common.close' : 'common.cancel')}
            </Button>
            {onSubmit !== null && (
              <Button ref={submitButton} type="submit" variant="contained" disabled={busy}>
                {unanswered === null ? submitLabel : t('inventory.tryAgain')}
              </Button>
            )}
          </DialogActions>
        </Box>
      </Dialog>
      {asking &&
        (unanswered === null ? (
          <UnsavedDialog
            text={unsaved}
            onBack={recording.stay}
            onDiscard={recording.discard}
            onSave={() => {
              recording.stay();
              send();
            }}
          />
        ) : (
          <ConfirmDialog
            title={t('inventory.record.closeUnanswered')}
            lines={[t('inventory.record.lookFirst', { log: lookIn ?? t('inventory.log.open') })]}
            confirmLabel={t('common.close')}
            onConfirm={recording.discard}
            onClose={recording.stay}
          />
        ))}
    </>
  );
}
