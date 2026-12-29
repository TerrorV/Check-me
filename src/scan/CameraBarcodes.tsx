import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import KeyboardRounded from '@mui/icons-material/KeyboardRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi } from '../inventory/client';
import { useOpenList } from '../store/StoreContext';
import { isReceiptCode, readBarcode } from './barcode';
import { BarcodeQuestion } from './BarcodeQuestion';
import { loadDetector, type CodeDetector } from './detector';
import { NumberForm } from './NumberForm';
import { reasonFor } from './reasonFor';
import { TickedLines } from './TickedLines';
import { useTicking } from './useTicking';
import { watchCodes } from './watchCodes';

/** How long the note about a barcode stays. */
const noteMs = 8000;

export interface BarcodesHandle {
  /** For Back: closes a dialog about a barcode. False when there is none. */
  readonly leave: () => boolean;
}

interface BarcodesProps {
  /** Gives InventoryService as it is now; null when there is no inventory. */
  readonly inventory: () => InventoryApi | null;
  readonly handle: Ref<BarcodesHandle>;
}

interface CameraBarcodesProps extends BarcodesProps {
  /** The live picture, which is in `children`. */
  readonly video: RefObject<HTMLVideoElement | null>;
  /** False while there is no picture, or a photo is being taken: then no barcode counts, not even one that was just seen. */
  readonly isReading: boolean;
  /** Barcodes cannot be read here; their number can still be typed. */
  readonly onUnreadable: () => void;
  readonly children: ReactNode;
}

/**
 * Reads barcodes in the camera for photos (PLAN.md D29) and ticks products off by them. Nothing gets in the way of a photo:
 * what was ticked off is a line over the picture, and an unknown barcode a note that goes away by itself.
 */
export function CameraBarcodes({ inventory, handle, video, isReading, onUnreadable, children }: CameraBarcodesProps) {
  const texts = useTexts();
  const { t } = texts;
  const items = useOpenList()?.items ?? [];
  const ticking = useTicking(inventory);
  const { isLookingUp, scanned, question, note, cancel } = ticking;
  const [detector, setDetector] = useState<CodeDetector | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const noteButton = useRef<HTMLButtonElement>(null);
  const giveUp = useEffectEvent(onUnreadable);
  const isPaused = useEffectEvent(() => isLookingUp || question !== null || isTyping);
  const seen = useEffectEvent((barcode: string) => void ticking.detected(barcode, false));
  const dropNote = useEffectEvent(ticking.dropNote);

  useEffect(() => {
    let isLeft = false;
    loadDetector().then(
      (loaded) => !isLeft && setDetector(loaded),
      () => !isLeft && giveUp(),
    );
    return () => {
      isLeft = true;
    };
  }, []);

  useEffect(() => {
    const picture = video.current;
    if (!isReading || detector === null || picture === null) {
      return;
    }
    const stop = watchCodes(picture, detector, {
      read: (codes) => readBarcode(codes.filter((code) => !isReceiptCode(code.rawValue))),
      isPaused: () => isPaused(),
      onCode: (barcode) => seen(barcode),
      onBroken: () => giveUp(),
    });
    return () => {
      stop();
      cancel();
    };
  }, [video, isReading, detector, cancel]);

  useEffect(() => {
    if (note === null) {
      return;
    }
    // Not while the keyboard is on it.
    const timer = setInterval(() => {
      if (document.activeElement !== noteButton.current) {
        dropNote();
      }
    }, noteMs);
    return () => clearInterval(timer);
  }, [note]);

  useImperativeHandle(handle, () => ({
    leave: () => {
      if (question === null && !isTyping) {
        return false;
      }
      ticking.skip();
      setIsTyping(false);
      return true;
    },
  }));

  return (
    <>
      <Box sx={{ position: 'relative', flexGrow: 1, flexBasis: 0, minHeight: 0 }}>
        {children}
        <Box
          aria-live="polite"
          sx={{
            ...{ position: 'absolute', left: 8, right: 8, bottom: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 },
            '& > *': { backgroundColor: 'rgba(0, 0, 0, 0.75)', borderRadius: 1 },
          }}
        >
          {isLookingUp && (
            <Typography variant="body2" sx={{ px: 1.5, py: 0.5 }}>
              {t('scan.lookingUp')}
            </Typography>
          )}
          {note !== null && !isLookingUp && (
            <Button
              ref={noteButton}
              color="inherit"
              variant="outlined"
              startIcon={<AddRounded />}
              onClick={() => void ticking.openNote()}
              sx={{ textTransform: 'none', overflowWrap: 'anywhere', '&:hover': { backgroundColor: '#000' } }}
            >
              {reasonFor(note, items, texts) ?? t('scan.new')}
            </Button>
          )}
          {/* Two lines; the earlier ones are there when it is scrolled. */}
          <TickedLines scanned={scanned} maxHeight={96} />
        </Box>
      </Box>
      <Button
        color="inherit"
        size="small"
        startIcon={<KeyboardRounded />}
        onClick={() => setIsTyping(true)}
        sx={{ flexShrink: 0, alignSelf: 'center', mt: 0.5, textTransform: 'none' }}
      >
        {t('scan.type')}
      </Button>
      {isTyping && (
        <NumberDialog
          onNumber={(barcode) => {
            setIsTyping(false);
            cancel();
            // Typed on purpose, so an unknown one is asked about at once.
            void ticking.detected(barcode, true);
          }}
          onClose={() => setIsTyping(false)}
        />
      )}
      <BarcodeQuestion ticking={ticking} />
    </>
  );
}

interface NumberDialogProps {
  readonly onNumber: (barcode: string) => void;
  readonly onClose: () => void;
}

function NumberDialog({ onNumber, onClose }: NumberDialogProps) {
  const { t } = useTexts();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="type-barcode-title">
      <DialogTitle id="type-barcode-title">{t('scan.type')}</DialogTitle>
      <DialogContent>
        <NumberForm autoFocus disabled={false} onNumber={onNumber} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('scan.close')}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** The same without a live picture, such as on plain http: the number is typed. */
export function TypedBarcodes({ inventory, handle }: BarcodesProps) {
  const { t } = useTexts();
  const ticking = useTicking(inventory);
  const { isLookingUp, scanned, question } = ticking;
  useImperativeHandle(handle, () => ({
    leave: () => {
      ticking.skip();
      return question !== null;
    },
  }));
  return (
    <>
      <NumberForm disabled={isLookingUp || question !== null} onNumber={(barcode) => void ticking.detected(barcode, true)} />
      <Box aria-live="polite">
        {isLookingUp && (
          <Typography variant="body2" color="text.secondary">
            {t('scan.lookingUp')}
          </Typography>
        )}
        <TickedLines scanned={scanned} maxHeight="20vh" />
      </Box>
      <BarcodeQuestion ticking={ticking} />
    </>
  );
}
