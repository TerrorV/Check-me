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
import { describeFailure, type InventoryApi, type InventoryFailure, type RecognitionMode } from '../inventory/client';
import { useListStore, useOpenList } from '../store/StoreContext';
import { ConfirmPhoto } from './ConfirmPhoto';
import { applyLines, toLines, type PhotoLine, type ReadyLine } from './photoLines';
import { preparePhoto } from './preparePhoto';

const modes: readonly { readonly mode: RecognitionMode; readonly label: string; readonly hint: string }[] = [
  { mode: 'item', label: 'Single item', hint: 'One product, as large as possible in the photo.' },
  { mode: 'receipt', label: 'Receipt', hint: 'The whole receipt, flat and sharp enough to read.' },
  { mode: 'cart', label: 'Cart', hint: 'Several products, in a cart, in a bag or on a table. Hidden ones are missed.' },
];

/** InventoryService accepts no more names than this. */
const maxCandidates = 500;

/** One or two sentences about a failed recognition, and whether sending the same photo again can help. */
function describeRecognitionFailure(failure: InventoryFailure): { text: string; again: boolean } {
  switch (failure.status) {
    case 413:
      return { text: 'The photo is too large for InventoryService, although it was made smaller. Its size limit needs to be raised.', again: false };
    case 415:
      return { text: 'InventoryService cannot read this photo. Try another one.', again: false };
    case 429:
      return { text: 'Too many photos in a short time. Wait a minute and try again.', again: true };
    case 501:
      return { text: 'Photo recognition is switched off in InventoryService.', again: false };
    case 502:
      return { text: 'The recognition failed: it gave no usable answer. Try again, or take a sharper photo.', again: true };
    case 504:
      return { text: 'The recognition took too long. Try again, or take a photo with less on it.', again: true };
    default:
      return { text: describeFailure(failure), again: failure.status === 0 || failure.status >= 500 };
  }
}

type Step =
  | { readonly kind: 'choose'; readonly error?: string; readonly again?: boolean }
  | { readonly kind: 'busy'; readonly doing: string }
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

  const start = (doing: string): AbortSignal => {
    running.current?.abort();
    running.current = new AbortController();
    setStep({ kind: 'busy', doing });
    return running.current.signal;
  };

  const recognize = async (toSend: Blob): Promise<void> => {
    const signal = start('Looking at the photo… This can take a minute.');
    const candidates = (store.getList()?.items ?? []).filter((item) => item.state === 'outstanding').map((item) => item.name);
    const result = await inventory.recognize(toSend, mode, candidates.slice(0, maxCandidates), signal);
    if (signal.aborted) {
      return;
    }
    if (!result.ok) {
      const { text, again } = describeRecognitionFailure(result);
      photo.current = again ? toSend : null;
      setStep({ kind: 'choose', error: text, again });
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
    const signal = start('Making the photo smaller…');
    photo.current = null;
    const smaller = await preparePhoto(file);
    input.value = ''; // so that the same file can be chosen again
    if (signal.aborted) {
      return;
    }
    if (smaller === null) {
      setStep({ kind: 'choose', error: 'This file cannot be read as a photo. Choose a JPEG, PNG or WebP picture.' });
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
      <DialogTitle id="photo-title">{step.kind === 'confirm' ? 'Is this right?' : 'Tick off from a photo'}</DialogTitle>
      {step.kind === 'confirm' ? (
        <ConfirmPhoto initialLines={step.lines} items={items} onConfirm={(lines) => void confirm(lines)} onCancel={onClose} />
      ) : (
        <>
          <DialogContent>
            {choosing && (
              <Stack spacing={2}>
                {step.kind === 'choose' && step.error !== undefined && <Alert severity="error">{step.error}</Alert>}
                {step.kind === 'empty' && (
                  <Alert severity="info">No products were found in this photo. Try another one, closer and with more light.</Alert>
                )}
                <Box>
                  <ToggleButtonGroup
                    exclusive
                    fullWidth
                    size="small"
                    color="primary"
                    aria-label="What the photo shows"
                    value={mode}
                    onChange={(_, value: RecognitionMode | null) => {
                      if (value !== null) {
                        setMode(value);
                      }
                    }}
                  >
                    {modes.map((x) => (
                      <ToggleButton key={x.mode} value={x.mode} sx={{ textTransform: 'none' }}>
                        {x.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {modes.find((x) => x.mode === mode)?.hint}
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
                      Try again
                    </Button>
                  )}
                  <Button variant="contained" startIcon={<PhotoCameraRounded />} onClick={() => cameraInput.current?.click()}>
                    Take a photo
                  </Button>
                  <Button variant="outlined" startIcon={<PhotoLibraryRounded />} onClick={() => fileInput.current?.click()}>
                    Choose a photo
                  </Button>
                </Stack>
                <DialogContentText variant="body2">
                  The photo goes to your InventoryService and the recognition it uses. It is not kept. Nothing on the list changes until
                  you confirm.
                </DialogContentText>
              </Stack>
            )}
            <Box aria-live="polite">
              {(step.kind === 'busy' || step.kind === 'applying') && (
                <Stack direction="row" spacing={2} sx={{ alignItems: 'center', py: 2 }}>
                  <CircularProgress size={24} aria-hidden />
                  <Typography>{step.kind === 'busy' ? step.doing : 'Updating the list…'}</Typography>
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
              aria-label="Photo from the camera"
              onChange={(e) => void picked(e)}
            />
            <input ref={fileInput} type="file" hidden accept="image/*" aria-label="Photo from this device" onChange={(e) => void picked(e)} />
          </DialogContent>
          <DialogActions>
            <Button disabled={step.kind === 'applying'} onClick={onClose}>
              {step.kind === 'busy' ? 'Cancel' : 'Close'}
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
