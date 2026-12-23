import { lazy, Suspense, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ExpandLessRounded from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import QrCodeScannerRounded from '@mui/icons-material/QrCodeScannerRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi } from '../inventory/client';
import { readInventorySettings, type InventorySettings } from '../inventory/settings';
import { useRecognition } from '../photo/useRecognition';
import { ScanToTick } from '../scan/ScanToTick';
import { useListStore } from '../store/StoreContext';
import type { Item, ListView } from '../store/types';
import { ShoppingItems } from '../stores/ShoppingItems';
import type { SyncedStores } from '../stores/SyncedStores';
import { AddField } from './AddField';
import { EditItemDialog } from './EditItemDialog';
import { ItemRow } from './ItemRow';

// Its own chunk: most lists are used without photos.
const PhotoDialog = __FEATURE_RECOGNITION__
  ? lazy(() => import('../photo/PhotoDialog').then((module) => ({ default: module.PhotoDialog })))
  : null;

function newestFirst(a: Item, b: Item): number {
  return b.updatedAt.localeCompare(a.updatedAt);
}

interface ListScreenProps {
  readonly list: ListView;
  /** Makes the InventoryService client from the saved settings, for scanned barcodes and photos. */
  readonly inventoryApi: (settings: InventorySettings) => InventoryApi;
  /** The stores this device knows, to shop by section; undefined without the feature. */
  readonly stores: SyncedStores | undefined;
}

/** What the scanner was opened with; `inventory` is null when the inventory section is not configured. */
interface ScanSession {
  readonly inventory: InventoryApi | null;
}

export function ListScreen({ list, inventoryApi, stores }: ListScreenProps) {
  const { t } = useTexts();
  const store = useListStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(true);
  const [scan, setScan] = useState<ScanSession | null>(null);
  const recognition = useRecognition(inventoryApi);
  /** InventoryService as it was when the photo dialog was opened; null while that is closed. */
  const [photoWith, setPhotoWith] = useState<InventoryApi | null>(null);
  const [searching, setSearching] = useState(false);

  const outstanding = useMemo(() => list.items.filter((item) => item.state === 'outstanding'), [list.items]);
  const done = list.items.filter((item) => item.state === 'done').sort(newestFirst);
  const editing = editingId === null ? undefined : list.items.find((item) => item.id === editingId);

  const toggle = (item: Item): void => {
    void store.setState(item.id, item.state === 'done' ? 'outstanding' : 'done');
  };
  const openScanner = (): void => {
    // Settings saved by a build with the inventory section are not used without it.
    const settings = __FEATURE_INVENTORY__ ? readInventorySettings() : null;
    setScan({ inventory: settings === null ? null : inventoryApi(settings) });
  };
  const edit = (item: Item): void => setEditingId(item.id);

  const plainItems =
    outstanding.length === 0 ? (
      <Typography color="text.secondary">{t('list.empty')}</Typography>
    ) : (
      <List aria-label={t('list.outstanding')}>
        {outstanding.map((item) => (
          <ItemRow key={item.id} item={item} onToggle={toggle} onEdit={edit} />
        ))}
      </List>
    );

  return (
    <Stack spacing={1} sx={{ p: 2 }}>
      {__FEATURE_STORES__ && stores !== undefined ? (
        <ShoppingItems stores={stores} listId={list.id} items={outstanding} onToggle={toggle} onEdit={edit}>
          {plainItems}
        </ShoppingItems>
      ) : (
        plainItems
      )}

      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <AddField
            doneItems={done}
            onAdd={(name, amount) => void store.add(name, amount)}
            onPutBack={(item, amount) =>
              // With an amount, an add of the same name puts it back and sets the amount in one op (rule 4).
              void (amount === undefined ? store.setState(item.id, 'outstanding') : store.add(item.name, amount))
            }
            onSearchingChange={setSearching}
          />
        </Box>
        {__FEATURE_SCAN__ && (
          <IconButton color="primary" aria-label={t('scan.open')} onClick={openScanner}>
            <QrCodeScannerRounded />
          </IconButton>
        )}
        {__FEATURE_RECOGNITION__ && recognition !== null && (
          <IconButton color="primary" aria-label={t('recognition.open')} onClick={() => setPhotoWith(recognition)}>
            <PhotoCameraRounded />
          </IconButton>
        )}
      </Box>

      {!searching && done.length > 0 && (
        <section aria-label={t('list.doneSection')}>
          <Button
            fullWidth
            color="inherit"
            aria-expanded={doneOpen}
            aria-controls="done-items"
            onClick={() => setDoneOpen((open) => !open)}
            endIcon={doneOpen ? <ExpandLessRounded /> : <ExpandMoreRounded />}
            sx={{ justifyContent: 'space-between', textTransform: 'none' }}
          >
            {t('list.doneCount', { count: done.length })}
          </Button>
          {doneOpen && (
            <List id="done-items" aria-label={t('list.done')}>
              {done.map((item) => (
                <ItemRow key={item.id} item={item} onToggle={toggle} onEdit={edit} />
              ))}
            </List>
          )}
        </section>
      )}

      {__FEATURE_SCAN__ && scan !== null && <ScanToTick inventory={scan.inventory} onClose={() => setScan(null)} />}

      {PhotoDialog !== null && photoWith !== null && (
        <Suspense fallback={null}>
          <PhotoDialog inventory={photoWith} onClose={() => setPhotoWith(null)} />
        </Suspense>
      )}

      {editing !== undefined && (
        <EditItemDialog
          key={editing.id}
          item={editing}
          onRename={(name) => store.rename(editing.id, name)}
          onSetQuantity={(amount) => store.setQuantity(editing.id, amount)}
          onRemove={() => {
            void store.remove(editing.id);
            setEditingId(null);
          }}
          onClose={() => setEditingId(null)}
        />
      )}
    </Stack>
  );
}
