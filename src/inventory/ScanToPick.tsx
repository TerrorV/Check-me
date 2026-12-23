import { useEffect, useRef, useState } from 'react';
import { useTexts } from '../i18n/context';
import { ScannerDialog } from '../scan/ScannerDialog';
import type { InventoryApi, StockItem } from './client';
import { describeFailure, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';

interface ScanToPickProps {
  readonly api: InventoryApi;
  /** The barcode belongs to this item. */
  readonly onFound: (item: StockItem) => void;
  /** Stop rendering it here; that releases the camera. */
  readonly onClose: () => void;
}

/** The scanner on "Put away": picks the stock item a barcode is linked to. It changes nothing on the server. */
export function ScanToPick({ api, onFound, onClose }: ScanToPickProps) {
  const texts = useTexts();
  const { t } = texts;
  const [looking, setLooking] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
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
        ? { text: t('inventory.intake.unknownBarcode', { barcode }) }
        : describeFailure(result, texts),
    );
  };

  return (
    <ScannerDialog onDetected={(barcode) => void lookUp(barcode)} paused={looking} onClose={onClose}>
      {problem !== null && <ProblemAlert problem={problem} severity="warning" sx={{ mt: 2 }} />}
    </ScannerDialog>
  );
}
