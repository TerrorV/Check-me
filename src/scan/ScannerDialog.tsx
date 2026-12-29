import { useState, type ReactNode } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { useTexts } from '../i18n/context';
import { CameraView, type ScanMode } from './CameraView';
import { loadDetector as loadProductDetector, loadQrDetector, type LoadDetector } from './detector';
import { NumberForm } from './NumberForm';

interface ScannerDialogProps {
  /** What to scan: products (the default), or QR codes, which have no number to type. */
  readonly mode?: ScanMode;
  /** Says what to point the camera at; a barcode unless given. */
  readonly aim?: string;
  /**
   * A code was scanned or typed: EAN-8 or EAN-13 digits with a valid check digit (UPC codes as the EAN-13
   * with a leading 0). In `mode` qr it is the text of the code, whatever that is: treat it as untrusted.
   * Scanning goes on; a code held in front of the camera is reported once.
   */
  readonly onDetected: (code: string) => void;
  /** True while a code is being dealt with: no other one is reported, scanned or typed. */
  readonly paused?: boolean;
  /** What became of the scanned codes; shown between the picture and the number field. */
  readonly children?: ReactNode;
  /** Stop rendering the dialog here; that releases the camera. */
  readonly onClose: () => void;
  /** Tests pass a fake. Keep it the same function between renders: a new one restarts the camera. */
  readonly loadDetector?: LoadDetector;
}

/** Scans EAN/UPC barcodes, whose number can always be typed instead, or QR codes with the rear camera. */
export function ScannerDialog({
  mode = 'product',
  aim,
  onDetected,
  onClose,
  paused = false,
  children,
  loadDetector = mode === 'qr' ? loadQrDetector : loadProductDetector,
}: ScannerDialogProps) {
  const { t } = useTexts();
  const [attempt, setAttempt] = useState(0);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="scanner-title">
      <DialogTitle id="scanner-title">{t(mode === 'qr' ? 'scan.qrTitle' : 'scan.title')}</DialogTitle>
      <DialogContent>
        <CameraView
          key={attempt}
          mode={mode}
          aim={aim ?? t('scan.aim')}
          loadDetector={loadDetector}
          onDetected={onDetected}
          paused={paused}
          onRetry={() => setAttempt((n) => n + 1)}
        />
        {children}
        {mode === 'product' && <NumberForm disabled={paused} onNumber={onDetected} />}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('scan.close')}</Button>
      </DialogActions>
    </Dialog>
  );
}
