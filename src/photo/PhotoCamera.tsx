import { useEffect, useEffectEvent, useId, useRef, useState, type RefObject } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import CloseRounded from '@mui/icons-material/CloseRounded';
import FlashlightOffRounded from '@mui/icons-material/FlashlightOffRounded';
import FlashlightOnRounded from '@mui/icons-material/FlashlightOnRounded';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import PhotoLibraryRounded from '@mui/icons-material/PhotoLibraryRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi } from '../inventory/client';
import { CameraBarcodes, type BarcodesHandle } from '../scan/CameraBarcodes';
import { photoTexts, readsBarcodes, type PhotoPurpose } from './modes';
import type { Readiness } from './readiness';
import { useLivePicture } from './useLivePicture';
import type { NoPicture } from './usePhotoSource';

const focusRing = { '&.Mui-focusVisible': { outline: '3px solid #ffeb3b', outlineOffset: '2px' } } as const;
/** A button beside the shutter: an icon with its name below. */
const sideButton = { ...focusRing, flexDirection: 'column', gap: 0.5, minHeight: 56, p: 0.5, borderRadius: 1, typography: 'body2' } as const;

/** What the barcodes need that this camera reads as well (`readsBarcodes`). */
export interface CameraForBarcodes {
  /** Gives the inventory of the list as it is now, to look barcodes up in; null when there is none. */
  readonly barcodeInventory: () => InventoryApi | null;
  readonly barcodes: RefObject<BarcodesHandle | null>;
}

interface PhotoCameraProps extends Partial<CameraForBarcodes> {
  readonly purpose: PhotoPurpose;
  /** Of the title, which names the dialog. */
  readonly titleId: string;
  /** The shutter works only when nothing is missing; if something is, it leads there. */
  readonly readiness: Readiness;
  /** A photo is chosen as soon as it is known that nothing is missing. */
  readonly isWaiting: boolean;
  readonly onMissing: () => void;
  readonly onPhoto: (photo: Blob) => void;
  readonly onChoose: () => void;
  readonly onProblem: (problem: NoPicture) => void;
  readonly onClose: () => void;
}

/** The camera in the app, for a dialog that fills the screen: the live picture and the shutter. Taking it away releases the camera. */
export function PhotoCamera({ purpose, titleId, readiness, onMissing, onPhoto, onChoose, onProblem, onClose, ...props }: PhotoCameraProps) {
  const { barcodeInventory, barcodes } = props;
  const { t } = useTexts();
  const privacyId = useId();
  const video = useRef<HTMLVideoElement>(null);
  const shutter = useRef<HTMLButtonElement>(null);
  const [showsPrivacy, setShowsPrivacy] = useState(false);
  const { state, light, toggleLight, shoot } = useLivePicture(video, { onPhoto, onProblem });
  const isReady = state === 'ready';
  const words = photoTexts[purpose];
  const withBarcodes = readsBarcodes(purpose);
  const [canReadBarcodes, setCanReadBarcodes] = useState(true);
  /** The shutter was tapped. The photo is taken once it is known that nothing is missing. */
  const [isShutterTapped, setIsShutterTapped] = useState(false);
  const isWaiting = readiness === 'pending' && (isShutterTapped || props.isWaiting);

  const goOn = useEffectEvent(() => {
    if (!isShutterTapped) {
      return;
    }
    if (readiness === 'ready') {
      void shoot();
    } else {
      onMissing();
    }
  });
  useEffect(() => {
    if (readiness !== 'pending') {
      goOn();
    }
  }, [readiness]);

  useEffect(() => {
    // For the keyboard, unless it is on another button already: until now this one could not have it.
    if (isReady && document.activeElement?.closest('button') == null) {
      shutter.current?.focus({ preventScroll: true });
    }
  }, [isReady]);

  const hint = !withBarcodes ? words.hint : canReadBarcodes ? 'scan.camera.hint' : 'scan.camera.unreadable';
  const picture = (
    <Box
      component="video"
      ref={video}
      muted
      playsInline
      aria-label={t('recognition.camera.picture')}
      sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: state === 'taking' ? 0.5 : 1 }}
    />
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, pb: 'env(safe-area-inset-bottom)' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0, px: 0.5, pt: 'env(safe-area-inset-top)' }}>
        <IconButton color="inherit" aria-label={t('recognition.close')} onClick={onClose} sx={focusRing}>
          <CloseRounded />
        </IconButton>
        <DialogTitle id={titleId} sx={{ flexGrow: 1, minWidth: 0, px: 1, py: 1, fontSize: '1.1rem' }}>
          {t(withBarcodes ? 'list.scan' : words.open)}
        </DialogTitle>
        <IconButton
          color="inherit"
          aria-label={t('recognition.camera.privacy')}
          aria-expanded={showsPrivacy}
          aria-controls={privacyId}
          onClick={() => setShowsPrivacy(!showsPrivacy)}
          sx={focusRing}
        >
          <InfoOutlined />
        </IconButton>
      </Box>
      <Typography id={privacyId} hidden={!showsPrivacy} variant="body2" sx={{ flexShrink: 0, px: 2, pb: 1 }}>
        {t(words.privacy)} {withBarcodes && t('scan.camera.privacy')}
      </Typography>
      {__FEATURE_SCAN__ && withBarcodes && barcodeInventory !== undefined && barcodes !== undefined ? (
        <CameraBarcodes
          video={video}
          isReading={isReady && !isWaiting}
          inventory={barcodeInventory}
          handle={barcodes}
          onUnreadable={() => setCanReadBarcodes(false)}
        >
          {picture}
        </CameraBarcodes>
      ) : (
        <Box sx={{ position: 'relative', flexGrow: 1, flexBasis: 0, minHeight: 0 }}>{picture}</Box>
      )}
      <Typography role="status" variant="body2" sx={{ flexShrink: 0, px: 2, pt: 1, textAlign: 'center' }}>
        {isWaiting ? t('recognition.setup.wait') : state === 'ready' ? t(hint) : t(`recognition.camera.${state}`)}
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 1, flexShrink: 0, px: 1, py: 1.5 }}>
        <ButtonBase disabled={state === 'taking' || isWaiting} onClick={onChoose} sx={sideButton}>
          <PhotoLibraryRounded aria-hidden />
          {t('recognition.choose')}
        </ButtonBase>
        <ButtonBase
          ref={shutter}
          aria-label={t('recognition.take')}
          disabled={!isReady || isWaiting}
          onClick={() => {
            if (readiness === 'ready') {
              void shoot();
            } else if (readiness === 'missing') {
              onMissing();
            } else {
              setIsShutterTapped(true);
            }
          }}
          sx={{
            ...{ ...focusRing, width: 76, height: 76, borderRadius: '50%', border: '4px solid #fff', backgroundClip: 'content-box', p: '4px' },
            ...{ backgroundColor: '#fff', '&:active': { backgroundColor: '#bbb' }, '&.Mui-disabled': { opacity: 0.4 } },
          }}
        />
        {light !== null && (
          <ButtonBase aria-pressed={light} onClick={() => void toggleLight()} sx={sideButton}>
            {light ? <FlashlightOnRounded aria-hidden /> : <FlashlightOffRounded aria-hidden />}
            {t('recognition.camera.light')}
          </ButtonBase>
        )}
      </Box>
    </Box>
  );
}
