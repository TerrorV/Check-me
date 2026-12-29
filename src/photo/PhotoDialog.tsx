import { useId, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { readAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import type { InventoryApi, MatchAnswer, RecognitionMode } from '../inventory/client';
import { useBackCloses } from '../navigation/useBackCloses';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { useListStore, useOpenList } from '../store/StoreContext';
import { ConfirmPhoto } from './ConfirmPhoto';
import { cameraPaper } from './cameraPaper';
import { PhotoCamera } from './PhotoCamera';
import { applyLines, toLines, type PhotoLine, type ReadyLine } from './photoLines';
import { Busy, PhotoButtons, PhotoFields } from './TakePhoto';
import { usePhotoReader } from './usePhotoReader';
import { usePhotoSource } from './usePhotoSource';

export interface PhotoDialogProps {
  readonly inventory: InventoryApi;
  /** What the photos are sent as. */
  readonly mode: RecognitionMode;
  /** Leads to where the owner of a household enters a key of their own; undefined for anyone else. */
  readonly onOwnKey?: () => void;
  readonly onClose: () => void;
}

/** Ticks off and adds what a photo shows (PLAN.md D14), after the user has confirmed every line. */
export function PhotoDialog({ inventory, mode, onOwnKey, onClose }: PhotoDialogProps) {
  const store = useListStore();
  const texts = useTexts();
  const { t } = texts;
  const titleId = useId();
  const items = useOpenList()?.items ?? [];
  /** What a reload has cut off: the photo that was being taken, or its recognition. */
  const [isLost] = useState(() => ![undefined, 'shelf'].includes(readAwaitedPicture()?.mode));
  /** What the last photo that was read shows. */
  const [found, setFound] = useState<readonly PhotoLine[]>([]);
  /** The confirmed lines are being written; the dialog stays until they are saved on this device. */
  const [isApplying, setIsApplying] = useState(false);
  /** The dialog was to close with a photo at hand from which nothing is on the list yet. */
  const [asking, setAsking] = useState(false);
  const applying = useRef(false);
  const reader = usePhotoReader({
    inventory,
    mode,
    isLost,
    canEnterKey: onOwnKey !== undefined,
    onRead: ({ recognition, asked }) => setFound(toLines(recognition, asked.map((item) => item.id), store.getList()?.items ?? [], texts)),
  });
  const { step } = reader;
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const source = usePhotoSource({ reader, camera, files, hasUse: true });
  const { isAiming } = source;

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
  /** There is something to go back to from the camera. */
  const isAnother = isEmpty || (step.kind === 'choose' && step.error !== undefined);
  const hasPhoto = !isChoosing || (step.kind === 'choose' && step.again === true);
  /** For Escape or Back: a minute's wait, the user's corrections or a photo to try again with are not dropped without a word. */
  const mayClose = (): boolean => {
    if (isApplying) {
      return false; // it closes by itself
    }
    if (isAiming && isAnother) {
      source.leave();
      return false;
    }
    if (asking || hasPhoto) {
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
  const isConfirming = step.kind === 'read' && !isEmpty && !isApplying;

  return (
    <Dialog
      open
      onClose={(_, reason) => {
        // A tap beside the dialog happens by mistake: with a photo at hand it does nothing.
        if (reason !== 'backdropClick' || !hasPhoto) {
          leave();
        }
      }}
      fullWidth
      fullScreen={isAiming}
      maxWidth="sm"
      aria-labelledby={titleId}
      slotProps={{ paper: { sx: isAiming ? cameraPaper : undefined } }}
    >
      {!isAiming && <DialogTitle id={titleId}>{t(isConfirming ? 'recognition.check' : 'recognition.open')}</DialogTitle>}
      {isConfirming ? (
        <ConfirmPhoto initialLines={found} items={items} onConfirm={(lines, answers) => void confirm(lines, answers)} onCancel={() => close(onClose)} />
      ) : isAiming ? (
        <PhotoCamera
          purpose="bought"
          titleId={titleId}
          onPhoto={(photo) => void source.pick(photo)}
          onChoose={source.choose}
          onProblem={source.fail}
          onClose={leave}
        />
      ) : (
        <>
          <DialogContent>
            {isChoosing && (
              <PhotoButtons
                purpose="bought"
                reader={reader}
                source={source}
                nothing={isEmpty ? t('recognition.nothing') : undefined}
                onOwnKey={onOwnKey && (() => close(onOwnKey))}
              />
            )}
            <Box aria-live="polite">
              {isApplying ? (
                <Busy text={t('recognition.applying')} />
              ) : (
                step.kind === 'busy' && <Busy text={t(`recognition.${step.doing}`)} />
              )}
            </Box>
          </DialogContent>
          <DialogActions>
            <Button disabled={isApplying} onClick={() => close(onClose)}>
              {t(step.kind === 'busy' ? 'common.cancel' : 'recognition.close')}
            </Button>
          </DialogActions>
        </>
      )}
      <PhotoFields camera={camera} files={files} onPicked={source.pick} onShown={source.start} />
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
