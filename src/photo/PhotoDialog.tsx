import { useEffect, useRef, useState, type RefObject } from 'react';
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
import { readAwaitedPicture, writeAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import type { InventoryApi, PhotoMode } from '../inventory/client';
import type { Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { useBackCloses } from '../navigation/useBackCloses';
import { FileInput } from '../pictures/FileInput';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { useListStore, useOpenList } from '../store/StoreContext';
import { ConfirmPhoto } from './ConfirmPhoto';
import { describePhotoFailure } from './failures';
import { photoModes } from './modes';
import { describeNoneLeft } from './status';
import { applyLines, toLines, type PhotoLine, type ReadyLine } from './photoLines';
import { preparePhoto } from './preparePhoto';

/** InventoryService accepts no more names than this. */
const maxCandidates = 500;

type Step =
  /** `noneLeft`: no included photos are left, and only a key of the household's own helps. */
  | { readonly kind: 'choose'; readonly error?: Problem; readonly again?: boolean; readonly noneLeft?: boolean }
  | { readonly kind: 'busy'; readonly doing: 'recognition.shrinking' | 'recognition.looking' }
  /** The confirmed lines are being written; the dialog stays until they are saved on this device. */
  | { readonly kind: 'applying' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'confirm'; readonly lines: readonly PhotoLine[] };

interface PhotoDialogProps {
  readonly inventory: InventoryApi;
  /** Leads to where the owner of a household enters a key of their own; undefined for anyone else. */
  readonly onOwnKey?: () => void;
  readonly onClose: () => void;
}

/** Ticks off and adds what a photo shows (PLAN.md D14), after the user has confirmed every line. */
export function PhotoDialog({ inventory, onOwnKey, onClose }: PhotoDialogProps) {
  const store = useListStore();
  const texts = useTexts();
  const { t } = texts;
  const list = useOpenList();
  const items = list?.items ?? [];
  /** What a reload has cut off: the photo that was being taken, or its recognition. */
  const [lost] = useState(() => photoModes.find((x) => x === readAwaitedPicture()?.mode));
  const [mode, setMode] = useState<PhotoMode>(lost ?? 'receipt');
  const [step, setStep] = useState<Step>(() =>
    lost === undefined ? { kind: 'choose' } : { kind: 'choose', error: { text: t('recognition.lost') } },
  );
  /** The dialog was to close with a photo at hand from which nothing is on the list yet. */
  const [asking, setAsking] = useState(false);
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
    const asked = (store.getList()?.items ?? []).filter((item) => item.state === 'outstanding').slice(0, maxCandidates);
    const result = await inventory.recognize(toSend, mode, asked.map((item) => item.name), signal);
    if (signal.aborted) {
      return;
    }
    writeAwaitedPicture(null);
    if (!result.ok) {
      const { problem, again } = describePhotoFailure(result, texts);
      photo.current = again ? toSend : null;
      // The limit may be the household's own, or that of what is included.
      const state = result.code === 'limit_reached' ? await inventory.getCapabilities() : null;
      if (signal.aborted) {
        return;
      }
      const allowance = state?.ok === true ? state.value.allowance : null;
      const words = allowance === null ? null : describeNoneLeft(allowance, onOwnKey !== undefined, texts, true);
      setStep({
        ...{ kind: 'choose', again, noneLeft: words !== null || result.code === 'total_reached' },
        error: words === null ? problem : { text: words.join(' ') },
      });
      return;
    }
    photo.current = null;
    const lines = toLines(result.value, asked.map((item) => item.id), store.getList()?.items ?? [], texts);
    setStep(lines.length === 0 ? { kind: 'empty' } : { kind: 'confirm', lines });
  };

  /** Opens the camera or the choice of files; a reload before the photo was read does not go unnoticed. */
  const openInput = (input: RefObject<HTMLInputElement | null>): void => {
    if (list !== null) {
      writeAwaitedPicture({ listId: list.id, mode });
    }
    input.current?.click();
  };

  const picked = async (file: File): Promise<void> => {
    const signal = start('recognition.shrinking');
    photo.current = null;
    const smaller = await preparePhoto(file);
    if (signal.aborted) {
      return;
    }
    if (smaller === null) {
      writeAwaitedPicture(null);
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
      close(onClose);
    }
  };

  const choosing = step.kind === 'choose' || step.kind === 'empty';
  const hasPhoto = !choosing || (step.kind === 'choose' && step.again === true);
  /** For Escape or Back: a minute's wait, the user's corrections or a photo to try again with are not dropped without a word. */
  const mayClose = (): boolean => {
    if (step.kind === 'applying') {
      return false; // it closes by itself
    }
    if (asking || hasPhoto) {
      setAsking(!asking);
      return false;
    }
    return true;
  };
  const close = useBackCloses(mayClose, onClose);

  return (
    <Dialog
      open
      onClose={(_, reason) => {
        // A tap beside the dialog happens by mistake: with a photo at hand it does nothing.
        if ((reason !== 'backdropClick' || !hasPhoto) && mayClose()) {
          close(onClose);
        }
      }}
      fullWidth
      maxWidth="sm"
      aria-labelledby="photo-title"
    >
      <DialogTitle id="photo-title">{t(step.kind === 'confirm' ? 'recognition.check' : 'recognition.open')}</DialogTitle>
      {step.kind === 'confirm' ? (
        <ConfirmPhoto initialLines={step.lines} items={items} onConfirm={(lines) => void confirm(lines)} onCancel={() => close(onClose)} />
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
                    onChange={(_, value: PhotoMode | null) => {
                      if (value !== null) {
                        setMode(value);
                      }
                    }}
                  >
                    {photoModes.map((x) => (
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
                  {step.kind === 'choose' && step.noneLeft === true && onOwnKey !== undefined && (
                    <Button variant="contained" onClick={() => close(onOwnKey)}>
                      {t('recognition.setup.ownKey')}
                    </Button>
                  )}
                  <Button variant={step.kind === 'choose' && step.noneLeft === true ? 'outlined' : 'contained'} startIcon={<PhotoCameraRounded />} onClick={() => openInput(cameraInput)}>
                    {t('recognition.take')}
                  </Button>
                  <Button variant="outlined" startIcon={<PhotoLibraryRounded />} onClick={() => openInput(fileInput)}>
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
            <FileInput ref={cameraInput} camera label={t('recognition.fromCamera')} onPicked={picked} onNone={() => writeAwaitedPicture(null)} />
            <FileInput ref={fileInput} label={t('recognition.fromDevice')} onPicked={picked} onNone={() => writeAwaitedPicture(null)} />
          </DialogContent>
          <DialogActions>
            <Button disabled={step.kind === 'applying'} onClick={() => close(onClose)}>
              {t(step.kind === 'busy' ? 'common.cancel' : 'recognition.close')}
            </Button>
          </DialogActions>
        </>
      )}
      {asking && step.kind !== 'applying' && (
        <ConfirmDialog
          title={t('recognition.discard.title')}
          lines={[t('recognition.discard.text')]}
          confirmLabel={t('recognition.discard')}
          onConfirm={() => close(onClose)}
          onClose={() => setAsking(false)}
        />
      )}
    </Dialog>
  );
}
