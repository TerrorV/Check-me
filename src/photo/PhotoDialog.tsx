import { useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { readAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import type { InventoryApi, MatchAnswer, PhotoMode } from '../inventory/client';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { useBackCloses } from '../navigation/useBackCloses';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { useListStore, useOpenList } from '../store/StoreContext';
import { ConfirmPhoto } from './ConfirmPhoto';
import { photoModes } from './modes';
import { applyLines, toLines, type PhotoLine, type ReadyLine } from './photoLines';
import { Busy, PhotoButtons, PhotoFields } from './TakePhoto';
import { usePhotoReader } from './usePhotoReader';

export interface PhotoDialogProps {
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
  const items = useOpenList()?.items ?? [];
  /** What a reload has cut off: the photo that was being taken, or its recognition. */
  const [lost] = useState(() => photoModes.find((x) => x === readAwaitedPicture()?.mode));
  const [mode, setMode] = useState<PhotoMode>(lost ?? 'receipt');
  /** What the last photo that was read shows. */
  const [found, setFound] = useState<readonly PhotoLine[]>([]);
  /** The confirmed lines are being written; the dialog stays until they are saved on this device. */
  const [isApplying, setIsApplying] = useState(false);
  /** The dialog was to close with a photo at hand from which nothing is on the list yet. */
  const [asking, setAsking] = useState(false);
  const applying = useRef(false);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const reader = usePhotoReader({
    inventory,
    mode,
    isLost: lost !== undefined,
    canEnterKey: onOwnKey !== undefined,
    onRead: ({ recognition, asked }) => setFound(toLines(recognition, asked.map((item) => item.id), store.getList()?.items ?? [], texts)),
  });
  const { step } = reader;

  const confirm = async (lines: readonly ReadyLine[], answers: readonly MatchAnswer[]): Promise<void> => {
    if (applying.current) {
      return;
    }
    applying.current = true;
    setIsApplying(true);
    if (answers.length > 0) {
      // They only spare the user a question later: the list does not wait for them, and when they get lost nobody is told.
      void inventory.rememberAnswers(answers);
    }
    try {
      await applyLines(store, lines);
    } finally {
      close(onClose);
    }
  };

  const isEmpty = step.kind === 'read' && found.length === 0;
  const isChoosing = step.kind === 'choose' || isEmpty;
  const hasPhoto = !isChoosing || (step.kind === 'choose' && step.again === true);
  /** For Escape or Back: a minute's wait, the user's corrections or a photo to try again with are not dropped without a word. */
  const mayClose = (): boolean => {
    if (isApplying) {
      return false; // it closes by itself
    }
    if (asking || hasPhoto) {
      setAsking(!asking);
      return false;
    }
    return true;
  };
  const close = useBackCloses(mayClose, onClose);
  const isConfirming = step.kind === 'read' && !isEmpty && !isApplying;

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
      <DialogTitle id="photo-title">{t(isConfirming ? 'recognition.check' : 'recognition.open')}</DialogTitle>
      {isConfirming ? (
        <ConfirmPhoto initialLines={found} items={items} onConfirm={(lines, answers) => void confirm(lines, answers)} onCancel={() => close(onClose)} />
      ) : (
        <>
          <DialogContent>
            {isChoosing && (
              <Stack spacing={2}>
                {step.kind === 'choose' && step.error !== undefined && <ProblemAlert problem={step.error} />}
                {isEmpty && <Alert severity="info">{t('recognition.nothing')}</Alert>}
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
                <PhotoButtons reader={reader} camera={camera} files={files} onOwnKey={onOwnKey && (() => close(onOwnKey))} />
                <DialogContentText variant="body2">{t('recognition.privacy')}</DialogContentText>
              </Stack>
            )}
            <Box aria-live="polite">
              {isApplying ? (
                <Busy text={t('recognition.applying')} />
              ) : (
                step.kind === 'busy' && <Busy text={t(`recognition.${step.doing}`)} />
              )}
            </Box>
            <PhotoFields reader={reader} camera={camera} files={files} />
          </DialogContent>
          <DialogActions>
            <Button disabled={isApplying} onClick={() => close(onClose)}>
              {t(step.kind === 'busy' ? 'common.cancel' : 'recognition.close')}
            </Button>
          </DialogActions>
        </>
      )}
      {asking && !isApplying && (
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
