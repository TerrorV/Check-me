import { useState, type FormEvent, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { parseTypedBarcode } from './barcode';
import { CameraView } from './CameraView';
import { loadDetector as loadRealDetector, type LoadDetector } from './detector';

interface ScannerDialogProps {
  /**
   * A code was scanned or typed: EAN-8 or EAN-13 digits with a valid check digit (UPC codes as the EAN-13
   * with a leading 0). Scanning goes on; a code held in front of the camera is reported once.
   */
  readonly onDetected: (barcode: string) => void;
  /** True while a code is being dealt with: no other one is reported, scanned or typed. */
  readonly paused?: boolean;
  /** What became of the scanned codes; shown between the picture and the number field. */
  readonly children?: ReactNode;
  /** Stop rendering the dialog here; that releases the camera. */
  readonly onClose: () => void;
  /** Tests pass a fake. Keep it the same function between renders: a new one restarts the camera. */
  readonly loadDetector?: LoadDetector;
}

/** Scans EAN/UPC barcodes with the rear camera; the number can always be typed instead. */
export function ScannerDialog({
  onDetected,
  onClose,
  paused = false,
  children,
  loadDetector = loadRealDetector,
}: ScannerDialogProps) {
  const [attempt, setAttempt] = useState(0);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (paused) {
      return;
    }
    const result = parseTypedBarcode(typed);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTyped('');
    onDetected(result.barcode);
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="scanner-title">
      <DialogTitle id="scanner-title">Scan a barcode</DialogTitle>
      <DialogContent>
        <CameraView
          key={attempt}
          loadDetector={loadDetector}
          onDetected={onDetected}
          paused={paused}
          onRetry={() => setAttempt((n) => n + 1)}
        />
        {children}
        <Box component="form" noValidate onSubmit={submit} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', mt: 2 }}>
          <TextField
            fullWidth
            size="small"
            label="Barcode number"
            autoComplete="off"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError(null);
            }}
            error={error !== null}
            helperText={error ?? ' '}
            slotProps={{ htmlInput: { inputMode: 'numeric' } }}
          />
          <Button type="submit" variant="outlined" disabled={paused} sx={{ height: 40, flexShrink: 0 }}>
            Use
          </Button>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
