import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import BarcodeReader from '@mui/icons-material/BarcodeReader';
import ExpandLessRounded from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi } from '../inventory/client';
import { RefusedPictures } from '../pictures/RefusedPictures';
import { ScanToTick } from '../scan/ScanToTick';
import { useListStore } from '../store/StoreContext';
import type { Item, ListView } from '../store/types';
import { ShoppingItems } from '../stores/ShoppingItems';
import type { SyncedStores } from '../stores/SyncedStores';
import { AddField } from './AddField';
import { EditItemDialog } from './EditItemDialog';
import { ItemRow } from './ItemRow';

function newestFirst(a: Item, b: Item): number {
  return b.updatedAt.localeCompare(a.updatedAt);
}

interface ListScreenProps {
  readonly list: ListView;
  /** The inventory as it is now, for scanned barcodes; it gives null when there is none. */
  readonly inventory: () => InventoryApi | null;
  /** The stores this device knows, to shop by section; undefined without the feature. */
  readonly stores: SyncedStores | undefined;
  /** A photo of a receipt or a cart is wanted for this list; what is missing for one is asked for then (`PhotoTask`). */
  readonly onPhoto: () => void;
}

/** What the scanner was opened with; `inventory` is null when there is none. */
interface ScanSession {
  readonly inventory: InventoryApi | null;
}

export function ListScreen({ list, inventory, stores, onPhoto }: ListScreenProps) {
  const { t } = useTexts();
  const store = useListStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(true);
  const [scan, setScan] = useState<ScanSession | null>(null);
  const [searching, setSearching] = useState(false);

  const outstanding = useMemo(() => list.items.filter((item) => item.state === 'outstanding'), [list.items]);
  const done = list.items.filter((item) => item.state === 'done').sort(newestFirst);
  const editing = editingId === null ? undefined : list.items.find((item) => item.id === editingId);

  const toggle = (item: Item): void => {
    void store.setState(item.id, item.state === 'done' ? 'outstanding' : 'done');
  };
  const openScanner = (): void => setScan({ inventory: inventory() });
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
      <RefusedPictures list={list} />
      {__FEATURE_STORES__ && stores !== undefined ? (
        <ShoppingItems stores={stores} listId={list.id} items={outstanding} onToggle={toggle} onEdit={edit}>
          {plainItems}
        </ShoppingItems>
      ) : (
        plainItems
      )}

      <AddField
        doneItems={done}
        onAdd={(name, amount) => void store.add(name, amount)}
        onPutBack={(item, amount) =>
          // With an amount, an add of the same name puts it back and sets the amount in one op (rule 4).
          void (amount === undefined ? store.setState(item.id, 'outstanding') : store.add(item.name, amount))
        }
        onSearchingChange={setSearching}
      />
      {(__FEATURE_RECOGNITION__ || __FEATURE_SCAN__) && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {__FEATURE_RECOGNITION__ && (
            <Button variant="outlined" startIcon={<PhotoCameraRounded />} onClick={onPhoto} sx={{ textTransform: 'none' }}>
              {t('recognition.open')}
            </Button>
          )}
          {__FEATURE_SCAN__ && (
            <Button startIcon={<BarcodeReader />} onClick={openScanner} sx={{ textTransform: 'none' }}>
              {t('scan.open')}
            </Button>
          )}
        </Box>
      )}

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

      {editing !== undefined && (
        <EditItemDialog
          key={editing.id}
          item={editing}
          onRename={(name) => store.rename(editing.id, name)}
          onSetQuantity={(amount) => store.setQuantity(editing.id, amount)}
          onSetPicture={(picture) => store.setPicture(editing.id, picture)}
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
