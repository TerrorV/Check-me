import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import PhotoLibraryRounded from '@mui/icons-material/PhotoLibraryRounded';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import type { InventoryApi, InventoryFailure, RecognitionMode } from '../inventory/client';
import { describeFailure, type Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { useListStore, useOpenList } from '../store/StoreContext';
import { ConfirmPhoto } from './ConfirmPhoto';
import { applyLines, toLines, type PhotoLine, type ReadyLine } from './photoLines';
import { preparePhoto } from './preparePhoto';

const modes: readonly RecognitionMode[] = ['item', 'receipt', 'cart'];

/** InventoryService accepts no more names than this. */
const maxCandidates = 500;

/** The problem of a failed recognition, and whether sending the same photo again can help. */
function describeRecognitionFailure(failure: InventoryFailure, texts: Texts): { readonly problem: Problem; readonly again: boolean } {
  const { t } = texts;
  switch (failure.status) {
    case 413:
      return { problem: { text: t('recognition.failure.tooLarge') }, again: false };
    case 415:
      return { problem: { text: t('recognition.failure.unreadable') }, again: false };
    case 429:
      return { problem: { text: t('recognition.failure.tooMany') }, again: true };
    case 501:
      return { problem: { text: t('recognition.failure.off') }, again: false };
    case 502:
      return { problem: { text: t('recognition.failure.noAnswer') }, again: true };
    case 504:
      return { problem: { text: t('recognition.failure.tooSlow') }, again: true };
    default:
      return { problem: describeFailure(failure, texts), again: failure.status === 0 || failure.status >= 500 };
  }
}

type Step =
  | { readonly kind: 'choose'; readonly error?: Problem; readonly again?: boolean }
  | { readonly kind: 'busy'; readonly doing: 'recognition.shrinking' | 'recognition.looking' }
  /** The confirmed lines are being written; the dialog stays until they are saved on this device. */
  | { readonly kind: 'applying' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'confirm'; readonly lines: readonly PhotoLine[] };

interface PhotoDialogProps {
  readonly inventory: InventoryApi;
  readonly onClose: () => void;
}

/** Ticks off and adds what a photo shows (PLAN.md D14), after the user has confirmed every line. */
export function PhotoDialog({ inventory, onClose }: PhotoDialogProps) {
  const store = useListStore();
  const texts = useTexts();
  const { t } = texts;
  const items = useOpenList()?.items ?? [];
  const [mode, setMode] = useState<RecognitionMode>('item');
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  /** The smaller photo, in memory only, until InventoryService has answered: "Try again" sends it once more. */
  const photo = useRef<Blob | null>(null);
  const running = useRef<AbortController | null>(null);
  const applying = useRef(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => running.current?.abort(), []);

  const start = (doing: Extract<Step, { kind: 'busy' }>['doing']): AbortSignal => {
    running.current?.abort();
    running.current = new AbortController();
    setStep({ kind: 'busy', doing });
    return running.current.signal;
  };

  const recognize = async (toSend: Blob): Promise<void> => {
    const signal = start('recognition.looking');
    const candidates = (store.getList()?.items ?? []).filter((item) => item.state === 'outstanding').map((item) => item.name);
    const result = await inventory.recognize(toSend, mode, candidates.slice(0, maxCandidates), signal);
    if (signal.aborted) {
      return;
    }
    if (!result.ok) {
      const { problem, again } = describeRecognitionFailure(result, texts);
      photo.current = again ? toSend : null;
      setStep({ kind: 'choose', error: problem, again });
      return;
    }
    photo.current = null;
    const lines = toLines(result.value, store.getList()?.items ?? [], texts);
    setStep(lines.length === 0 ? { kind: 'empty' } : { kind: 'confirm', lines });
  };

  const picked = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.target;
    const file = input.files?.[0];
    if (file === undefined) {
      return;
    }
    const signal = start('recognition.shrinking');
    photo.current = null;
    const smaller = await preparePhoto(file);
    input.value = ''; // so that the same file can be chosen again
    if (signal.aborted) {
      return;
    }
    if (smaller === null) {
      setStep({ kind: 'choose', error: { text: t('recognition.notPhoto') } });
      return;
    }
    await recognize(smaller);
  };

  const confirm = async (lines: readonly ReadyLine[]): Promise<void> => {
    if (applying.current) {
      return;
    }
    applying.current = true;
    setStep({ kind: 'applying' });
    try {
      await applyLines(store, lines);
    } finally {
      onClose();
    }
  };

  const choosing = step.kind === 'choose' || step.kind === 'empty';
  return (
    <Dialog
      open
      onClose={(_, reason) => {
        // A tap beside the dialog must not throw away a minute's wait or the user's corrections.
        if (choosing || (reason !== 'backdropClick' && step.kind !== 'applying')) {
          onClose();
        }
      }}
      fullWidth
      maxWidth="sm"
      aria-labelledby="photo-title"
    >
      <DialogTitle id="photo-title">{t(step.kind === 'confirm' ? 'recognition.check' : 'recognition.open')}</DialogTitle>
      {step.kind === 'confirm' ? (
        <ConfirmPhoto initialLines={step.lines} items={items} onConfirm={(lines) => void confirm(lines)} onCancel={onClose} />
      ) : (
        <>
          <DialogContent>
            {choosing && (
              <Stack spacing={2}>
                {step.kind === 'choose' && step.error !== undefined && <ProblemAlert problem={step.error} />}
                {step.kind === 'empty' && <Alert severity="info">{t('recognition.nothing')}</Alert>}
                <Box>
                  <ToggleButtonGroup
                    exclusive
                    fullWidth
                    size="small"
                    color="primary"
                    aria-label={t('recognition.shows')}
                    value={mode}
                    onChange={(_, value: RecognitionMode | null) => {
                      if (value !== null) {
                        setMode(value);
                      }
                    }}
                  >
                    {modes.map((x) => (
                      <ToggleButton key={x} value={x} sx={{ textTransform: 'none' }}>
                        {t(`recognition.mode.${x}`)}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {t(`recognition.hint.${mode}`)}
                  </Typography>
                </Box>
                <Stack spacing={1}>
                  {step.kind === 'choose' && step.again === true && (
                    <Button
                      variant="outlined"
                      onClick={() => {
                        if (photo.current !== null) {
                          void recognize(photo.current);
                        }
                      }}
                    >
                      {t('inventory.tryAgain')}
                    </Button>
                  )}
                  <Button variant="contained" startIcon={<PhotoCameraRounded />} onClick={() => cameraInput.current?.click()}>
                    {t('recognition.take')}
                  </Button>
                  <Button variant="outlined" startIcon={<PhotoLibraryRounded />} onClick={() => fileInput.current?.click()}>
                    {t('recognition.choose')}
                  </Button>
                </Stack>
                <DialogContentText variant="body2">{t('recognition.privacy')}</DialogContentText>
              </Stack>
            )}
            <Box aria-live="polite">
              {(step.kind === 'busy' || step.kind === 'applying') && (
                <Stack direction="row" spacing={2} sx={{ alignItems: 'center', py: 2 }}>
                  <CircularProgress size={24} aria-hidden />
                  <Typography>{t(step.kind === 'busy' ? step.doing : 'recognition.applying')}</Typography>
                </Stack>
              )}
            </Box>
            {/* Outside the steps, so that the inputs outlive the switch to "busy". */}
            <input
              ref={cameraInput}
              type="file"
              hidden
              accept="image/*"
              capture="environment"
              aria-label={t('recognition.fromCamera')}
              onChange={(e) => void picked(e)}
            />
            <input ref={fileInput} type="file" hidden accept="image/*" aria-label={t('recognition.fromDevice')} onChange={(e) => void picked(e)} />
          </DialogContent>
          <DialogActions>
            <Button disabled={step.kind === 'applying'} onClick={onClose}>
              {t(step.kind === 'busy' ? 'common.cancel' : 'recognition.close')}
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
