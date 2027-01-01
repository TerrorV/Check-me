import { useEffect, useRef, useState } from 'react';
import { useTexts } from '../i18n/context';
import { lookUpProduct } from '../scan/productLookup';
import { ScannerDialog } from '../scan/ScannerDialog';
import type { AddStart } from './AddItemDialog';
import type { InventoryApi } from './client';
import { describeFailure, isGone, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';

interface ScanToAddProps {
  readonly api: InventoryApi;
  /** The item that has the barcode, or what is known of the product. */
  readonly onFound: (start: AddStart) => void;
  /** Stop rendering it here; that releases the camera. */
  readonly onClose: () => void;
}

/** The scanner on "Stock": finds what the barcode is, to add some of it. It changes nothing on the server. */
export function ScanToAdd({ api, onFound, onClose }: ScanToAddProps) {
  const texts = useTexts();
  const [looking, setLooking] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const closed = useRef(false);
  const canLookUp = useRef<boolean | null>(null);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  const lookUp = async (barcode: string): Promise<void> => {
    setProblem(null);
    setLooking(true);
    const known = await api.getItemByBarcode(barcode);
    const product = !known.ok && isGone(known) ? await lookUpProduct(api, barcode, canLookUp) : null;
    if (closed.current) {
      return;
    }
    if (known.ok) {
      onFound({ item: known.value, name: known.value.name, barcode });
    } else if (isGone(known)) {
      onFound({
        ...{ name: product?.name ?? '', barcode, isFromOpenFoodFacts: product?.source === 'openfoodfacts' },
        ...(product?.packQuantity != null && { quantity: product.packQuantity }),
        ...(product?.packUnit != null && { unit: product.packUnit }),
      });
    } else {
      setLooking(false);
      setProblem(describeFailure(known, texts));
    }
  };

  return (
    <ScannerDialog onDetected={(barcode) => void lookUp(barcode)} paused={looking} onClose={onClose}>
      {problem !== null && <ProblemAlert problem={problem} severity="warning" sx={{ mt: 2 }} />}
    </ScannerDialog>
  );
}
