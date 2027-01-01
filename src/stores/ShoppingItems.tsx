import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import AddLocationAltRounded from '@mui/icons-material/AddLocationAltRounded';
import FormatListBulletedRounded from '@mui/icons-material/FormatListBulletedRounded';
import MapRounded from '@mui/icons-material/MapRounded';
import PlaceRounded from '@mui/icons-material/PlaceRounded';
import { useTexts } from '../i18n/context';
import { ItemRow } from '../screens/ItemRow';
import type { Item } from '../store/types';
import { highestAisle } from './aisles';
import { AisleSign } from './AisleSign';
import { byAisle, groupItems, type ItemGroup } from './groupItems';
import { readListStore, writeListStore } from './listStores';
import { RefusedChanges } from './RefusedChanges';
import { SectionPicker } from './SectionPicker';
import { ShoppingMap } from './ShoppingMap';
import { readStoreNotes, writeStoreNotes, type MapKind } from './storeNotes';
import type { SyncedStores } from './SyncedStores';
import { maxPlacements, type StoreView } from './types';
import { useShown, useStoreViews } from './useStores';

interface PlaceButtonProps {
  readonly item: Item;
  readonly placed: boolean;
  /** The item whose button takes the keyboard focus when it appears. */
  readonly focusNextRef: RefObject<string | null>;
  readonly onClick: () => void;
}

function PlaceButton({ item, placed, focusNextRef, onClick }: PlaceButtonProps) {
  const { t } = useTexts();
  const button = useRef<HTMLButtonElement>(null);
  // An item that gets a place moves to another list, as a new row: the focus goes along. The page stays where it is,
  // so that the next unsorted item can be tapped.
  useEffect(() => {
    if (focusNextRef.current === item.id) {
      focusNextRef.current = null;
      button.current?.focus({ preventScroll: true });
    }
  }, [focusNextRef, item.id]);
  return (
    <IconButton
      ref={button}
      color={placed ? 'default' : 'primary'}
      aria-label={t(placed ? 'stores.place.move' : 'stores.place.choose', { name: item.name })}
      onClick={onClick}
    >
      {placed ? <PlaceRounded /> : <AddLocationAltRounded />}
    </IconButton>
  );
}

interface ItemsProps {
  readonly items: readonly Item[];
  readonly onToggle: (item: Item) => void;
  readonly onEdit: (item: Item) => void;
}

interface ItemsBySectionProps extends ItemsProps {
  readonly stores: SyncedStores;
  readonly store: StoreView;
  /** Whether the user wants the map, which only shows when the store has aisles or a drawn layout. */
  readonly onMap: boolean;
  readonly onMapChange: (onMap: boolean) => void;
}

/** The section that had more items a moment ago: that is where the user is. Null while nothing was ticked off. */
function useLastTicked(groups: readonly ItemGroup[]): string | null {
  const [seen, setSeen] = useState<{ readonly groups: readonly ItemGroup[]; readonly sectionId: string | null }>({ groups, sectionId: null });
  if (seen.groups === groups) {
    return seen.sectionId;
  }
  const left = new Map(groups.map(({ section, items }) => [section?.id, items.length]));
  const ticked = seen.groups.find(({ section, items }) => section !== null && (left.get(section.id) ?? 0) < items.length);
  const sectionId = ticked?.section?.id ?? seen.sectionId;
  setSeen({ groups, sectionId });
  return sectionId;
}

/** The items under the sections of the store, in walking order and by aisle, or behind the sections on a map of it. */
function ItemsBySection({ stores, store, items, onToggle, onEdit, onMap, onMapChange }: ItemsBySectionProps) {
  const { t } = useTexts();
  const headingId = useId();
  const [placingId, setPlacingId] = useState<string | null>(null);
  /** The item that found no room in the store. */
  const [noRoomFor, setNoRoomFor] = useState<string | null>(null);
  const focusNextRef = useRef<string | null>(null);
  const groups = useMemo(() => groupItems(store, items), [store, items]);
  // Gone when the item was ticked off or removed on another device meanwhile: the question closes.
  const placing = items.find((item) => item.id === placingId);
  const hasAisles = highestAisle(store.sections) > 0;
  const [wanted, setWanted] = useState<MapKind>(() => readStoreNotes(store.id).map ?? 'aisles');
  const kind: MapKind | null = hasAisles && (wanted === 'aisles' || store.map === undefined) ? 'aisles' : store.map !== undefined ? 'layout' : null;
  const mapShown = onMap && kind !== null;
  const fromId = useLastTicked(groups);
  const currentId = groups.find((group) => placing !== undefined && group.items.includes(placing))?.section?.id ?? null;

  const place = async (item: Item, sectionId: string): Promise<void> => {
    setPlacingId(null);
    setNoRoomFor(null);
    // On the map the item is out of sight then.
    focusNextRef.current = sectionId === currentId || mapShown ? null : item.id;
    const result = await stores.change(store.id, {
      type: 'place',
      name: item.name,
      ...(item.barcode !== undefined && { barcode: item.barcode }),
      sectionId,
    });
    if (result.status === 'rejected') {
      focusNextRef.current = null;
      setNoRoomFor(result.reason === 'store_full' ? item.name : null);
    }
  };

  const rowsOf = (rows: readonly Item[], placed: boolean, labelledBy: string) => (
    <List aria-labelledby={labelledBy} disablePadding>
      {rows.map((item) => (
        <ItemRow
          key={item.id}
          item={item}
          onToggle={onToggle}
          onEdit={onEdit}
          action={<PlaceButton item={item} placed={placed} focusNextRef={focusNextRef} onClick={() => setPlacingId(item.id)} />}
        />
      ))}
    </List>
  );
  const groupOf = ({ section, items: rows }: ItemGroup, heading: 'h2' | 'h3') => {
    const id = `${headingId}-${section?.id ?? 'unsorted'}`;
    return (
      <Box key={section?.id ?? 'unsorted'} sx={{ mt: 1 }}>
        <Typography id={id} component={heading} variant="subtitle2" color="text.secondary" sx={{ px: 2, overflowWrap: 'anywhere' }}>
          {section?.name ?? t('stores.shopping.unsorted')}
          {section?.aisle !== undefined && (
            <>
              {' '}
              <AisleSign aisle={section.aisle} />
            </>
          )}
        </Typography>
        {rowsOf(rows, section !== null, id)}
      </Box>
    );
  };
  const notice = noRoomFor !== null && (
    <Alert severity="warning" onClose={() => setNoRoomFor(null)}>
      {t('stores.refused.placesFull', { name: noRoomFor, max: maxPlacements })}
    </Alert>
  );

  return (
    <>
      <RefusedChanges stores={stores} store={store} />
      {kind !== null && (
        // One button, so that the keyboard focus stays on it.
        <Button
          startIcon={onMap ? <FormatListBulletedRounded /> : <MapRounded />}
          onClick={() => onMapChange(!onMap)}
          sx={{ alignSelf: 'flex-start' }}
        >
          {t(onMap ? 'stores.shopping.list' : 'stores.shopping.map')}
        </Button>
      )}
      {mapShown && hasAisles && store.map !== undefined && (
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          color="primary"
          value={kind}
          aria-label={t('stores.shopping.mapKind')}
          onChange={(_, value: MapKind | null) => {
            if (value !== null) {
              setWanted(value);
              writeStoreNotes(store.id, { map: value });
            }
          }}
        >
          <ToggleButton value="aisles" sx={{ textTransform: 'none' }}>
            {t('stores.aisles.open')}
          </ToggleButton>
          <ToggleButton value="layout" sx={{ textTransform: 'none' }}>
            {t('stores.map.open')}
          </ToggleButton>
        </ToggleButtonGroup>
      )}
      {mapShown ? (
        <ShoppingMap
          map={kind === 'layout' ? (store.map ?? null) : null}
          sections={store.sections}
          groups={groups}
          fromId={fromId}
          rowsOf={rowsOf}
          notice={notice}
        />
      ) : (
        <>
          {notice}
          <section aria-label={t('list.outstanding')}>
            {byAisle(groups).map(({ aisle, groups: together }) =>
              aisle === null ? (
                together.map((group) => groupOf(group, 'h2'))
              ) : (
                <Box key={aisle} sx={{ mt: 2 }}>
                  <Typography component="h2" variant="subtitle1" sx={{ px: 2 }}>
                    {t('stores.aisle', { aisle })}
                  </Typography>
                  {together.map((group) => groupOf(group, 'h3'))}
                </Box>
              ),
            )}
          </section>
        </>
      )}
      {placing !== undefined && (
        <SectionPicker
          store={store}
          itemName={placing.name}
          currentId={currentId}
          onPick={(sectionId) => void place(placing, sectionId)}
          onClose={() => setPlacingId(null)}
        />
      )}
    </>
  );
}

const noStore = 'none';

interface ShoppingItemsProps extends ItemsProps {
  readonly stores: SyncedStores;
  readonly listId: string;
  /** The items as a list without a store shows them. */
  readonly children: ReactNode;
}

/**
 * The outstanding items of a list in the store the user is in, which this device remembers per list. Without a store,
 * or when there is nothing left to get, it shows `children`.
 */
export function ShoppingItems({ stores, listId, items, onToggle, onEdit, children }: ShoppingItemsProps) {
  const { t, language } = useTexts();
  const [storeId, setStoreId] = useState(() => readListStore(listId));
  // Kept here, so that the map is back when an item is put back after the last one was ticked off.
  const [onMap, setOnMap] = useState(false);
  const known = (useStoreViews(stores) ?? [])
    .filter((view) => view.state === 'ready')
    .sort((a, b) => a.name.localeCompare(b.name, language) || a.id.localeCompare(b.id));
  // A store this device has forgotten is not opened again by a list that was shopped there.
  const store = known.find((view) => view.id === storeId);
  useShown(stores, store?.id ?? null);

  const choose = (id: string | null): void => {
    setStoreId(id);
    writeListStore(listId, id);
  };

  return (
    <>
      {known.length > 0 && (
        <TextField
          select
          fullWidth
          size="small"
          label={t('stores.shopping.store')}
          value={store?.id ?? noStore}
          onChange={(e) => choose(e.target.value === noStore ? null : e.target.value)}
          // MUI cuts a long name off.
          sx={{ '& .MuiSelect-select.MuiSelect-select': { whiteSpace: 'normal', overflowWrap: 'anywhere' } }}
        >
          <MenuItem value={noStore}>{t('stores.shopping.none')}</MenuItem>
          {known.map((view) => (
            <MenuItem key={view.id} value={view.id} sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
              {view.name}
            </MenuItem>
          ))}
        </TextField>
      )}
      {store === undefined || items.length === 0 ? (
        children
      ) : (
        <ItemsBySection
          key={store.id}
          stores={stores}
          store={store}
          items={items}
          onToggle={onToggle}
          onEdit={onEdit}
          onMap={onMap}
          onMapChange={setOnMap}
        />
      )}
    </>
  );
}
