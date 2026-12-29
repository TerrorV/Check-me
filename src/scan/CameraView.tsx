import { useEffect, useEffectEvent, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import FlashlightOffRounded from '@mui/icons-material/FlashlightOffRounded';
import FlashlightOnRounded from '@mui/icons-material/FlashlightOnRounded';
import { useTexts } from '../i18n/context';
import { readBarcode } from './barcode';
import { cameraBlocked, cameraProblem, closeCamera, hasTorch, openRearCamera, setTorch, type CameraProblem } from './camera';
import type { DetectedCode, LoadDetector } from './detector';
import { watchCodes } from './watchCodes';

type Problem = CameraProblem | 'stopped' | 'reader';

/** `product`: EAN/UPC barcodes, checked. `qr`: the text of any QR code. */
export type ScanMode = 'product' | 'qr';

/** What the codes of one frame say in each mode, in the order they are reported. */
const readCodes: Readonly<Record<ScanMode, (codes: readonly DetectedCode[]) => readonly string[]>> = {
  product: readBarcode,
  qr: (codes) => codes.map((code) => code.rawValue),
};

interface CameraViewProps {
  readonly mode: ScanMode;
  /** Shown under the picture while scanning. */
  readonly aim: string;
  readonly loadDetector: LoadDetector;
  /** `mode` product: the checked barcode; `mode` qr: the code's text as it is. */
  readonly onDetected: (code: string) => void;
  /** The camera stays on but nothing is reported. A new code still in view afterwards is reported then. */
  readonly paused: boolean;
  /** Mounts a new CameraView (a new `key`). */
  readonly onRetry: () => void;
}

/** The live picture. Mounting it opens the camera, unmounting it releases the camera. */
export function CameraView({ mode, aim, loadDetector, onDetected, paused, onRetry }: CameraViewProps) {
  const { t } = useTexts();
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [problem, setProblem] = useState<Problem | null>(cameraBlocked);
  const [scanning, setScanning] = useState(false);
  /** null: this camera has no torch. */
  const [torch, setTorchState] = useState<boolean | null>(null);
  const report = useEffectEvent(onDetected);
  const isPaused = useEffectEvent(() => paused);

  useEffect(() => {
    const video = videoRef.current;
    if (video === null || cameraBlocked() !== null) {
      return;
    }
    let closed = false;
    let stream: MediaStream | null = null;
    let stopWatching = (): void => undefined;

    const close = (): void => {
      closed = true;
      stopWatching();
      if (stream !== null) {
        closeCamera(stream);
      }
      trackRef.current = null;
      video.srcObject = null;
    };
    const fail = (why: Problem): void => {
      if (!closed) {
        close();
        setProblem(why);
      }
    };

    const run = async (): Promise<void> => {
      // Loads while the browser asks for permission; a failure is looked at below.
      const loading = loadDetector();
      loading.catch(() => undefined);

      try {
        const opened = await openRearCamera();
        if (closed) {
          closeCamera(opened); // Closed while the browser was still asking.
          return;
        }
        stream = opened;
        const [track] = opened.getVideoTracks();
        trackRef.current = track;
        track.addEventListener('ended', () => fail('stopped'));
        video.srcObject = opened;
        await video.play();
        if (closed) {
          return;
        }
        setTorchState(hasTorch(track) ? false : null);
      } catch (error) {
        fail(cameraProblem(error));
        return;
      }

      const detector = await loading.catch(() => null);
      if (detector === null) {
        fail('reader');
        return;
      }
      if (closed) {
        return;
      }
      setScanning(true);
      stopWatching = watchCodes(video, detector, { read: readCodes[mode], isPaused: () => isPaused(), onCode: (code) => report(code), onBroken: () => fail('reader') });
    };

    void run();
    return close;
  }, [mode, loadDetector]);

  const toggleTorch = async (): Promise<void> => {
    const track = trackRef.current;
    if (track === null || torch === null) {
      return;
    }
    try {
      await setTorch(track, !torch);
      setTorchState(!torch);
    } catch {
      setTorchState(null); // Listed but refused by the camera: take the button away.
    }
  };

  if (problem !== null) {
    const canRetry = problem !== 'insecure' && problem !== 'unsupported';
    return (
      <Alert severity="warning">
        {t(mode === 'qr' ? `scan.qrProblem.${problem}` : `scan.problem.${problem}`)}
        {/* Below the text: as the alert's `action` it would leave the text a narrow column on a phone. */}
        {canRetry && (
          <Button color="inherit" variant="outlined" size="small" onClick={onRetry} sx={{ display: 'block', mt: 1 }}>
            {t('scan.tryAgain')}
          </Button>
        )}
      </Alert>
    );
  }

  return (
    <>
      <Box
        component="video"
        ref={videoRef}
        muted
        playsInline
        aria-label={t('scan.picture')}
        sx={{ display: 'block', width: '100%', height: '45vh', objectFit: 'contain', bgcolor: 'common.black' }}
      />
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
        <Typography role="status" variant="body2" color="text.secondary">
          {scanning ? aim : t('scan.starting')}
        </Typography>
        {torch !== null && (
          <Button
            aria-pressed={torch}
            onClick={() => void toggleTorch()}
            startIcon={torch ? <FlashlightOnRounded /> : <FlashlightOffRounded />}
          >
            {t('scan.light')}
          </Button>
        )}
      </Box>
    </>
  );
}
