import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import BarcodeReader from '@mui/icons-material/BarcodeReader';
import ExpandLessRounded from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import ImageSearchRounded from '@mui/icons-material/ImageSearchRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import { useTexts } from '../i18n/context';
import { ArrivalNotice } from '../inventory/ArrivalNotice';
import type { InventoryApi } from '../inventory/client';
import type { PhotoPurpose } from '../photo/modes';
import { EarlierPicture } from '../pictures/EarlierPicture';
import { isRefused } from '../pictures/isRefused';
import { PictureNotice } from '../pictures/PictureNotice';
import { RefusedPictures } from '../pictures/RefusedPictures';
import { useEarlierPicture } from '../pictures/useEarlierPicture';
import { usePictureKeeper } from '../pictures/usePictureKeeper';
import { ScanToTick } from '../scan/ScanToTick';
import { useListStore } from '../store/StoreContext';
import type { Amount, Item, ListView } from '../store/types';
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
  /** What is ticked off goes to the inventory, for a list of a household that has this on; called on the way there. */
  readonly onOpenInventory?: () => void;
  /** Something about more than this list is being said at the bottom of the page. */
  readonly isBottomTaken?: boolean;
  /** The stores this device knows, to shop by section; undefined without the feature. */
  readonly stores: SyncedStores | undefined;
  /** The camera is wanted for this list, or a photo; what is missing for one is asked for then (`PhotoTask`). */
  readonly onPhoto: (purpose: PhotoPurpose) => void;
}

/** What the scanner of a build without photo recognition was opened with; `inventory` is null when there is none. */
interface ScanSession {
  readonly inventory: InventoryApi | null;
}

export function ListScreen({ list, inventory, onOpenInventory, isBottomTaken = false, stores, onPhoto }: ListScreenProps) {
  const { t } = useTexts();
  const store = useListStore();
  const pictures = usePictureKeeper(list.id);
  // A picture that a reload has cut off is asked for again where it was taken.
  const [editingId, setEditingId] = useState<string | null>(pictures.change?.itemId ?? null);
  const [doneOpen, setDoneOpen] = useState(true);
  const [scan, setScan] = useState<ScanSession | null>(null);
  const [searching, setSearching] = useState(false);

  const outstanding = useMemo(() => list.items.filter((item) => item.state === 'outstanding'), [list.items]);
  const done = list.items.filter((item) => item.state === 'done').sort(newestFirst);
  const editing = editingId === null ? undefined : list.items.find((item) => item.id === editingId);

  // About a picture whose item is not being edited any more; "lost" is said in the item's dialog only.
  const { change } = pictures;
  const isToldHere =
    change !== null && change.itemId !== editing?.id && change.state !== 'lost' && !(change.state === 'kept' && isRefused(list, change.itemId));
  const isPassing = change?.state === 'kept' || change?.state === 'removed' || change?.state === 'undone';

  /** The last item that was added here, until the user has answered about the picture one of its name had before. */
  const [addedId, setAddedId] = useState<string | null>(null);
  const added = list.items.find((item) => item.id === addedId);
  const earlier = useEarlierPicture(added);
  const add = async (name: string, amount?: Amount): Promise<void> => {
    const { status, itemId } = await store.add(name, amount);
    setAddedId(status === 'applied' ? itemId : null);
  };

  const tellsPicture = isToldHere && change.state !== 'preparing' && change.state !== 'saving';
  const offersEarlier = !isToldHere && added !== undefined && earlier !== null && editing === undefined;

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
    <>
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
          onAdd={(name, amount) => void add(name, amount)}
          onPutBack={(item, amount) =>
            // With an amount, an add of the same name puts it back and sets the amount in one op (rule 4).
            void (amount === undefined ? store.setState(item.id, 'outstanding') : store.add(item.name, amount))
          }
          onSearchingChange={setSearching}
        />
        {(__FEATURE_RECOGNITION__ || __FEATURE_SCAN__) && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {/* With photo recognition its camera reads the barcodes too, in a build that scans. */}
            <Button
              variant="outlined"
              startIcon={__FEATURE_RECOGNITION__ ? <PhotoCameraRounded /> : <BarcodeReader />}
              onClick={__FEATURE_RECOGNITION__ ? () => onPhoto('bought') : openScanner}
              sx={{ textTransform: 'none' }}
            >
              {t('list.scan')}
            </Button>
            {__FEATURE_RECOGNITION__ && (
              <Button variant="outlined" startIcon={<ImageSearchRounded />} onClick={() => onPhoto('shelf')} sx={{ textTransform: 'none' }}>
                {t('recognition.shelf.open')}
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

        {__FEATURE_SCAN__ && !__FEATURE_RECOGNITION__ && scan !== null && <ScanToTick inventory={scan.inventory} onClose={() => setScan(null)} />}

        {editing !== undefined && (
          <EditItemDialog
            key={editing.id}
            list={list}
            item={editing}
            onRename={(name) => store.rename(editing.id, name)}
            onSetQuantity={(amount) => store.setQuantity(editing.id, amount)}
            pictures={pictures}
            onRemove={() => {
              void store.remove(editing.id);
              pictures.leave(true);
              setEditingId(null);
            }}
            onClose={(isSaved) => {
              pictures.leave(isSaved);
              setEditingId(null);
            }}
          />
        )}
      </Stack>
      {/* Not in the stack: that would take away its distance from the bar of places. */}
      {tellsPicture && (
        <Snackbar
          key={`${change.itemId} ${change.state}`}
          open
          autoHideDuration={isPassing ? 10_000 : null}
          onClose={(_, reason) => {
            if (reason !== 'clickaway') {
              pictures.dismiss();
            }
          }}
        >
          <Box sx={{ width: '100%' }}>
            <PictureNotice change={change} onClose={pictures.dismiss} sx={{ boxShadow: 6 }} />
          </Box>
        </Snackbar>
      )}
      {offersEarlier && (
        <Snackbar key={added.id} open autoHideDuration={10_000} onClose={(_, reason) => reason !== 'clickaway' && setAddedId(null)}>
          <Box sx={{ width: '100%' }}>
            <EarlierPicture
              name={added.name}
              picture={earlier}
              onUse={() => void pictures.reuse(added, earlier)}
              onClose={() => setAddedId(null)}
              sx={{ boxShadow: 6 }}
            />
          </Box>
        </Snackbar>
      )}
      {__FEATURE_INVENTORY__ && onOpenInventory !== undefined && (
        <ArrivalNotice key={list.id} list={list} inventory={inventory} isHeldBack={isBottomTaken || tellsPicture || offersEarlier} onOpen={onOpenInventory} />
      )}
    </>
  );
}
