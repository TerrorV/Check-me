import type { FormEvent, ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../../i18n/context';
import type { Problem } from '../../inventory/failures';
import { ProblemAlert } from '../../inventory/ProblemAlert';

interface StepProps {
  /** What is missing. */
  readonly lines?: readonly string[];
  readonly problem?: Problem | null;
  readonly children?: ReactNode;
  /** In small print at the end. */
  readonly note?: string;
  /** The button that goes on. */
  readonly action?: ReactNode;
  /** Makes the step a form, whose submit button is the `action`. */
  readonly onSubmit?: () => void;
  readonly onClose: () => void;
}

/** One step of what is missing for a photo: what it is, and the way to do it. */
export function Step({ lines = [], problem = null, children, note, action, onSubmit, onClose }: StepProps) {
  const { t } = useTexts();
  const body = (
    <>
      <DialogContent>
        <Stack spacing={2}>
          <Stack spacing={1} aria-live="polite">
            {lines.map((line) => (
              <DialogContentText key={line} sx={{ overflowWrap: 'anywhere' }}>
                {line}
              </DialogContentText>
            ))}
          </Stack>
          {children}
          {problem !== null && <ProblemAlert problem={problem} />}
          {note !== undefined && <DialogContentText variant="body2">{note}</DialogContentText>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        {action}
      </DialogActions>
    </>
  );
  if (onSubmit === undefined) {
    return body;
  }
  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
      sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}
    >
      {body}
    </Box>
  );
}

export function Waiting({ onClose }: Pick<StepProps, 'onClose'>) {
  const { t } = useTexts();
  return (
    <Step onClose={onClose}>
      <Stack role="status" direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <CircularProgress size={24} aria-hidden />
        <Typography>{t('recognition.setup.wait')}</Typography>
      </Stack>
    </Step>
  );
}

interface FailedProps extends Pick<StepProps, 'children' | 'onClose'> {
  readonly problem: Problem;
  readonly onAgain: () => void;
}

export function Failed({ problem, onAgain, children, onClose }: FailedProps) {
  const { t } = useTexts();
  return (
    <Step
      problem={problem}
      onClose={onClose}
      action={
        <>
          {children}
          <Button variant="contained" onClick={onAgain}>
            {t('common.tryAgain')}
          </Button>
        </>
      }
    />
  );
}
