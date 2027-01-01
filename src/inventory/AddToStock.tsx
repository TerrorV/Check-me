import { useEffect, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import QrCodeScannerRounded from '@mui/icons-material/QrCodeScannerRounded';
import { useTexts } from '../i18n/context';
import { canTake } from '../photo/readiness';
import { AddItemDialog, type AddStart } from './AddItemDialog';
import type { InventoryApi, StockItem } from './client';
import { ScanToAdd } from './ScanToAdd';

/** A photo goes to a list: what it shows is ticked off there, and then waits to be put away. */
export interface PhotoForList {
  /** The name of the list, which is connected to the inventory. */
  readonly list: string;
  /** Leaves the page for the list, with its camera open. */
  readonly onOpen: () => void;
}

interface AddToStockProps {
  readonly api: InventoryApi;
  readonly items: readonly StockItem[];
  /** Null where there is no list for it. */
  readonly photo: PhotoForList | null;
  readonly mayBeNone?: boolean;
  /** It is in stock. Its portions may be those from before: read the items again. */
  readonly onAdded: (item: StockItem, isNew: boolean) => void;
  /** More buttons in the row. */
  readonly children?: ReactNode;
}

/** Whether photos are read for this household, as the server says; false while that is not known. */
function useReadsPhotos(api: InventoryApi, isWanted: boolean): boolean {
  const [reads, setReads] = useState(false);
  useEffect(() => {
    if (!isWanted) {
      return;
    }
    let live = true;
    void api.getCapabilities().then((answer) => {
      if (live) {
        setReads(answer.ok && canTake('bought', answer.value));
      }
    });
    return () => {
      live = false;
    };
  }, [api, isWanted]);
  return isWanted && reads;
}

/** The ways to put something into the stock, each one tap away: by hand, with its barcode, and with a photo. */
export function AddToStock({ api, items, photo, mayBeNone, onAdded, children }: AddToStockProps) {
  const { t } = useTexts();
  const [open, setOpen] = useState<'scan' | AddStart | null>(null);
  const readsPhotos = useReadsPhotos(api, __FEATURE_RECOGNITION__ && photo !== null);
  const close = (): void => setOpen(null);
  return (
    <Stack spacing={0.5}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button variant={items.length === 0 ? 'contained' : 'outlined'} startIcon={<AddRounded />} onClick={() => setOpen({ name: '' })}>
          {t('inventory.add')}
        </Button>
        {__FEATURE_SCAN__ && (
          <Button variant="outlined" startIcon={<QrCodeScannerRounded />} onClick={() => setOpen('scan')}>
            {t('inventory.add.scan')}
          </Button>
        )}
        {readsPhotos && photo !== null && (
          <Button variant="outlined" startIcon={<PhotoCameraRounded />} onClick={photo.onOpen}>
            {t('inventory.add.photo')}
          </Button>
        )}
        {children}
      </Box>
      {readsPhotos && photo !== null && (
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          {t('inventory.add.photoHow', { list: photo.list, putAway: t('inventory.tab.putAway') })}
        </Typography>
      )}
      {__FEATURE_SCAN__ && open === 'scan' && <ScanToAdd api={api} onFound={setOpen} onClose={close} />}
      {open !== null && open !== 'scan' && (
        <AddItemDialog
          {...{ api, items, mayBeNone }}
          start={open}
          onAdded={(item, isNew) => {
            close();
            onAdded(item, isNew);
          }}
          onClose={close}
        />
      )}
    </Stack>
  );
}
