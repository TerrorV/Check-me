import { useState } from 'react';
import Alert from '@mui/material/Alert';
import { useTexts } from '../i18n/context';
import { parseListRef } from '../routing/shareLink';
import { ScannerDialog } from './ScannerDialog';

interface ScanToOpenListProps {
  readonly onOpen: (listId: string) => void;
  /** Stop rendering it here; that releases the camera. */
  readonly onClose: () => void;
}

/**
 * Scans the QR code of a list (PLAN.md D20). A code can hold anything, so only a list ID is taken from it, by the same
 * parser as for a typed link: the address in the code is neither opened nor shown.
 */
export function ScanToOpenList({ onOpen, onClose }: ScanToOpenListProps) {
  const { t } = useTexts();
  const [noList, setNoList] = useState(false);

  const scanned = (text: string): void => {
    const listId = parseListRef(text);
    if (listId === null) {
      setNoList(true);
      return;
    }
    onOpen(listId);
  };

  return (
    <ScannerDialog mode="qr" onDetected={scanned} onClose={onClose}>
      {noList && <Alert severity="warning">{t('scan.qrNoList')}</Alert>}
    </ScannerDialog>
  );
}
