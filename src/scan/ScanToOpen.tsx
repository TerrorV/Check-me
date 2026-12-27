import { useState } from 'react';
import Alert from '@mui/material/Alert';
import { parseInvitation } from '../account/route';
import { useTexts } from '../i18n/context';
import { parseListRef } from '../routing/shareLink';
import { parseStoreRef } from '../stores/route';
import { ScannerDialog } from './ScannerDialog';

interface ScanToOpenProps {
  /** What the user is asked to scan. A code with a bare ID, which does not say what it is, counts as this. */
  readonly expected: 'list' | 'store';
  readonly onOpenList: (listId: string) => void;
  /** Without it the app has no stores: a store's code is then like any other text. */
  readonly onOpenStore: ((storeId: string) => void) | undefined;
  /** An invitation to a household was scanned; gets its token. Without it the app has no accounts. */
  readonly onInvitation: ((token: string) => void) | undefined;
  /** Stop rendering it here; that releases the camera. */
  readonly onClose: () => void;
}

/**
 * Scans the QR code of a list or a store (PLAN.md D20) and opens what the code says, also when the other one was
 * expected; so does the code of an invitation to a household. A code can hold anything, so only an ID or a token is taken
 * from it, by the same parsers as for a typed link: the address in the code is neither opened nor shown.
 */
export function ScanToOpen({ expected, onOpenList, onOpenStore, onInvitation, onClose }: ScanToOpenProps) {
  const { t } = useTexts();
  const [nothing, setNothing] = useState(false);
  const wantsStore = __FEATURE_STORES__ && expected === 'store';

  const scanned = (text: string): void => {
    const listId = parseListRef(text);
    const storeId = __FEATURE_STORES__ && onOpenStore !== undefined ? parseStoreRef(text) : null;
    const invitation = onInvitation === undefined ? null : parseInvitation(text);
    if (invitation !== null) {
      onInvitation?.(invitation);
      return;
    }
    // Both are there for a bare ID only.
    if (storeId !== null && (wantsStore || listId === null)) {
      onOpenStore?.(storeId);
    } else if (listId !== null) {
      onOpenList(listId);
    } else {
      setNothing(true);
    }
  };

  return (
    <ScannerDialog mode="qr" aim={t(wantsStore ? 'stores.scan.aim' : 'scan.qrAim')} onDetected={scanned} onClose={onClose}>
      {nothing && <Alert severity="warning">{t(wantsStore ? 'stores.scan.none' : 'scan.qrNoList')}</Alert>}
    </ScannerDialog>
  );
}
