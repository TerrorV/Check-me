import { useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import { ScannerDialog } from '../scan/ScannerDialog';
import { describeFailure, type InventoryApi, type StockItem } from './client';

interface ScanToPickProps {
  readonly api: InventoryApi;
  /** The barcode belongs to this item. */
  readonly onFound: (item: StockItem) => void;
  /** Stop rendering it here; that releases the camera. */
  readonly onClose: () => void;
}

/** The scanner on "Put away": picks the stock item a barcode is linked to. It changes nothing on the server. */
export function ScanToPick({ api, onFound, onClose }: ScanToPickProps) {
  const [looking, setLooking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  const lookUp = async (barcode: string): Promise<void> => {
    setProblem(null);
    setLooking(true);
    const result = await api.getItemByBarcode(barcode);
    // The answer to a scanner that was closed meanwhile must not change the card.
    if (closed.current) {
      return;
    }
    if (result.ok) {
      onFound(result.value);
      return;
    }
    setLooking(false);
    setProblem(
      result.status === 404
        ? `No item has the barcode ${barcode} yet. Scan another one, or close and pick the item from the list.`
        : describeFailure(result),
    );
  };

  return (
    <ScannerDialog onDetected={(barcode) => void lookUp(barcode)} paused={looking} onClose={onClose}>
      {problem !== null && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {problem}
        </Alert>
      )}
    </ScannerDialog>
  );
}
