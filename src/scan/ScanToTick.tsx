import { useCallback } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { InventoryApi } from '../inventory/client';
import { BarcodeQuestion } from './BarcodeQuestion';
import { ScannerDialog } from './ScannerDialog';
import { TickedLines } from './TickedLines';
import { useTicking } from './useTicking';

interface ScanToTickProps {
  /** InventoryService; null when there is no inventory. */
  readonly inventory: InventoryApi | null;
  readonly onClose: () => void;
}

/**
 * The scanner on the open list (PLAN.md D13) in a build without photo recognition: a scanned product is ticked off, and an
 * unknown barcode is asked about at once. With recognition the camera for photos reads the barcodes (`CameraBarcodes`).
 */
export function ScanToTick({ inventory, onClose }: ScanToTickProps) {
  const { t } = useTexts();
  const ticking = useTicking(useCallback(() => inventory, [inventory]));
  const { isLookingUp, scanned, question } = ticking;
  return (
    <>
      <ScannerDialog onDetected={(barcode) => void ticking.detected(barcode, true)} onClose={onClose} paused={isLookingUp || question !== null}>
        <Box aria-live="polite">
          {isLookingUp && (
            <Typography variant="body2" color="text.secondary">
              {t('scan.lookingUp')}
            </Typography>
          )}
          <TickedLines scanned={scanned} maxHeight="20vh" />
        </Box>
      </ScannerDialog>
      <BarcodeQuestion ticking={ticking} />
    </>
  );
}
