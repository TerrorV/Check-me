import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTexts } from '../i18n/context';
import { useBackCloses } from '../navigation/useBackCloses';
import { UnsavedDialog } from '../screens/UnsavedDialog';
import type { Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';

interface FormDialogProps {
  readonly title: string;
  /** Says that something was typed that is not saved; null when nothing was. */
  readonly unsaved: string | null;
  readonly busy: boolean;
  readonly failure: Problem | null;
  /** Counts the times something typed was wrong: the first such field gets the focus. */
  readonly refusals: number;
  /** Null while there is nothing to save. The dialog calls `close` of `saved` when it is out of the browser's history. */
  readonly onSave: ((close: (saved: () => void) => void) => void) | null;
  /** What the button that saves says; "Save" when left out. */
  readonly saveLabel?: string;
  /** Another button, at the start of the row. */
  readonly action?: (close: (closed: () => void) => void) => ReactNode;
  /** Without saving. */
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** A form over the page, all of the screen on a phone. Closing it with something typed asks first. */
export function FormDialog({ title, unsaved, busy, failure, refusals, onSave, saveLabel, action, onClose, children }: FormDialogProps) {
  const { t } = useTexts();
  const id = useId();
  const isPhone = useMediaQuery(useTheme().breakpoints.down('sm'));
  const form = useRef<HTMLFormElement>(null);
  const [asking, setAsking] = useState(false);

  // It may be scrolled out of sight.
  useEffect(() => {
    if (refusals > 0) {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-wrong] button')?.focus();
    }
  }, [refusals]);

  const mayClose = (): boolean => {
    if (busy) {
      return false;
    }
    if (asking || unsaved !== null) {
      setAsking(!asking);
      return false;
    }
    return true;
  };
  const close = useBackCloses(mayClose, onClose);
  const leave = (): void => {
    if (mayClose()) {
      close(onClose);
    }
  };
  const save = (): void => {
    if (!busy) {
      onSave?.(close);
    }
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    // A dialog over this one is within it for React.
    event.stopPropagation();
    save();
  };

  return (
    <>
      <Dialog open fullWidth fullScreen={isPhone} onClose={leave} aria-labelledby={id}>
        <Box component="form" ref={form} noValidate onSubmit={submit} sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
          <DialogTitle id={id}>{title}</DialogTitle>
          <DialogContent>{children}</DialogContent>
          {/* Above the buttons and not among the fields, where it could be scrolled out of sight. */}
          {failure !== null && <ProblemAlert problem={failure} sx={{ mx: 2, flexShrink: 0 }} />}
          <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            {action !== undefined && <Box sx={{ mr: 'auto' }}>{action(close)}</Box>}
            <Button disabled={busy} onClick={leave}>
              {t(onSave === null ? 'common.close' : 'common.cancel')}
            </Button>
            {onSave !== null && (
              <Button type="submit" variant="contained" disabled={busy}>
                {saveLabel ?? t('edit.save')}
              </Button>
            )}
          </DialogActions>
        </Box>
      </Dialog>
      {asking && unsaved !== null && (
        <UnsavedDialog
          text={unsaved}
          onBack={() => setAsking(false)}
          onDiscard={() => close(onClose)}
          onSave={() => {
            setAsking(false);
            save();
          }}
        />
      )}
    </>
  );
}
