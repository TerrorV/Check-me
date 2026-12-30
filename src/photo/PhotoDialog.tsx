import { useId, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { readAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import type { InventoryApi, MatchAnswer, ReceiptRequest } from '../inventory/client';
import { useBackCloses } from '../navigation/useBackCloses';
import { findFiscalCode } from '../receipts/fiscalCode';
import { keepsPrices, writeKeepsPrices } from '../receipts/keepsPrices';
import { TypedBarcodes, type BarcodesHandle } from '../scan/CameraBarcodes';
import { readQrCodes } from '../scan/readQrCodes';
import { recentTicks } from '../scan/recentTicks';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { useListStore, useOpenList } from '../store/StoreContext';
import type { Item } from '../store/types';
import { ConfirmPhoto } from './ConfirmPhoto';
import { cameraPaper } from './cameraPaper';
import { readsBarcodes } from './modes';
import { PhotoCamera } from './PhotoCamera';
import { applyLines, toLines, type PhotoLine, type ReadyLine } from './photoLines';
import { keepsReceipts, type Readiness, type Ready } from './readiness';
import { scannedReceipt, toRequest, type ReadyReceipt, type ScannedReceipt } from './receiptSheet';
import { Busy, PhotoButtons, PhotoFields } from './TakePhoto';
import { usePhotoReader } from './usePhotoReader';
import { usePhotoSource } from './usePhotoSource';

/** Where the receipts of a list go. */
export interface ReceiptPlace {
  /** The household, or without accounts the address of the inventory. */
  readonly id: string;
  readonly save: (receipt: ReceiptRequest) => Promise<void>;
}

interface PhotoDialogProps {
  /** Null while it is being asked whether something is missing for a photo, and when something is: barcodes work without. */
  readonly ready: Ready | null;
  /** Something is missing. */
  readonly isMissing: boolean;
  /** Leads to what is missing. */
  readonly onMissing: () => void;
  /** The inventory of the list as it is now, to look barcodes up in; null when there is none. */
  readonly barcodeInventory: () => InventoryApi | null;
  /** Undefined when this app keeps none: a receipt is then only ticked off. */
  readonly receipts: ReceiptPlace | undefined;
  /** Leads to where the owner of a household enters a key of their own; undefined for anyone else. */
  readonly onOwnKey?: () => void;
  readonly onClose: () => void;
}

/**
 * Ticks off and adds what a photo shows (PLAN.md D14), after the user has confirmed every line. In a build with scanning
 * its camera also ticks off by barcode, at once (D29).
 */
export function PhotoDialog({ ready, isMissing, onMissing, barcodeInventory, receipts, onOwnKey, onClose }: PhotoDialogProps) {
  const store = useListStore();
  const texts = useTexts();
  const { t } = texts;
  const titleId = useId();
  const items = useOpenList()?.items ?? [];
  /** What a reload has cut off: the photo that was being taken, or its recognition. */
  const [isLost] = useState(() => ![undefined, 'shelf'].includes(readAwaitedPicture()?.mode));
  /** What the last photo that was read shows. */
  const [found, setFound] = useState<readonly PhotoLine[]>([]);
  /** What it says about money, when it is a receipt and the inventory keeps those. */
  const [scanned, setScanned] = useState<ScannedReceipt | null>(null);
  /** The confirmed lines are being written; the dialog stays until they are saved on this device. */
  const [isApplying, setIsApplying] = useState(false);
  /** The dialog was to close with a photo at hand from which nothing is on the list yet. */
  const [asking, setAsking] = useState(false);
  const applying = useRef(false);
  const reader = usePhotoReader({
    ready,
    isLost,
    canEnterKey: onOwnKey !== undefined,
    onRead: ({ original, recognition, asked, signal }) => {
      const show = (toScanned: (items: readonly Item[]) => ScannedReceipt | null): void => {
        const now = store.getList()?.items ?? [];
        const ticked = __FEATURE_SCAN__ ? recentTicks(now) : undefined;
        setFound(toLines(recognition, asked.map((item) => item.id), now, texts, ticked));
        setScanned(toScanned(now));
      };
      if (recognition.receipt === undefined || receipts === undefined || ready === null) {
        show(() => null);
        return undefined;
      }
      const isCode = (codes: readonly string[]): boolean => findFiscalCode(codes) !== null;
      const reading = __FEATURE_SCAN__ ? readQrCodes(original, isCode) : []; // without scanning there is no reader
      return Promise.all([keepsReceipts(ready.api), reading]).then(([isKept, codes]) => {
        if (!signal.aborted) {
          show((now) => (isKept ? scannedReceipt(recognition, findFiscalCode(codes), now) : null));
        }
      });
    },
  });
  const { step } = reader;
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const readiness: Readiness = ready !== null ? 'ready' : isMissing ? 'missing' : 'pending';
  const source = usePhotoSource({ reader, camera, files, hasUse: true, readiness, onMissing: () => close(onMissing) });
  const { isAiming } = source;
  const barcodes = useRef<BarcodesHandle>(null);
  const withBarcodes = readsBarcodes('bought');

  const confirm = async (lines: readonly ReadyLine[], answers: readonly MatchAnswer[], receipt: ReadyReceipt | null): Promise<void> => {
    if (applying.current) {
      return;
    }
    applying.current = true;
    setIsApplying(true);
    if (answers.length > 0) {
      // They only spare the user a question later: the list does not wait for them, and when they get lost nobody is told.
      void ready?.api.rememberAnswers(answers);
    }
    try {
      const listId = store.getList()?.id;
      const applied = await applyLines(store, lines);
      if (receipt !== null) {
        await receipts?.save(toRequest(receipt, applied, listId));
      }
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
    if (barcodes.current?.leave() === true) {
      return false;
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
      onPointerDownCapture={source.touch}
      onKeyDownCapture={source.touch}
    >
      {!isAiming && <DialogTitle id={titleId}>{t(isConfirming ? 'recognition.check' : withBarcodes ? 'list.scan' : 'recognition.open')}</DialogTitle>}
      {isConfirming ? (
        <ConfirmPhoto
          initialLines={found}
          items={items}
          scanned={scanned}
          keepsPrices={receipts !== undefined && keepsPrices(receipts.id)}
          onKeepPrices={(keeps) => receipts !== undefined && writeKeepsPrices(receipts.id, keeps)}
          onConfirm={(lines, answers, receipt) => void confirm(lines, answers, receipt)}
          onCancel={() => close(onClose)}
        />
      ) : isAiming ? (
        <PhotoCamera
          purpose="bought"
          titleId={titleId}
          readiness={readiness}
          isWaiting={source.isWaiting}
          barcodeInventory={barcodeInventory}
          barcodes={barcodes}
          onMissing={() => close(onMissing)}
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
            {/* Where there is a live picture, the camera reads them. */}
            {__FEATURE_SCAN__ && withBarcodes && isChoosing && source.problem !== null && <TypedBarcodes inventory={barcodeInventory} handle={barcodes} />}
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
      {readiness === 'ready' && <PhotoFields camera={camera} files={files} onPicked={source.pick} onShown={source.start} />}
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
