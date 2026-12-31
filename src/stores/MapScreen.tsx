import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import MeetingRoomRounded from '@mui/icons-material/MeetingRoomRounded';
import { useTexts } from '../i18n/context';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { MapControls } from './MapControls';
import { MapGrid, type MapItem } from './MapGrid';
import { MapSizeDialog } from './MapSizeDialog';
import { RefusedChanges } from './RefusedChanges';
import { storeHash } from './route';
import { cellBox, freeBox, freeEntrance, isOnMap, overlapping, type Cell, type MapBox, type StoreMap } from './storeMap';
import type { SyncedStores } from './SyncedStores';
import type { Section, StoreChangeResult, StoreView } from './types';

/** Fits a phone's screen with cells a finger can hit, and the starter set with room for the ways between. */
const usualSize = { columns: 10, rows: 12 };
const entranceId = 'entrance';

interface MapEditorProps {
  readonly stores: SyncedStores;
  readonly store: StoreView;
  readonly map: StoreMap;
}

function MapEditor({ stores, store, map }: MapEditorProps) {
  const { t, formatList } = useTexts();
  const id = useId();
  const editorRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'size' | 'remove' | null>(null);

  /** An item is a box on the map, or the button that puts it there. */
  const focusItem = (itemId: string, preventScroll: boolean): void =>
    editorRef.current?.querySelector<HTMLElement>(`[data-map-item="${itemId}"]`)?.focus({ preventScroll });
  /**
   * Focuses an item where its own change has put it. The store may well change before that, by an earlier change or an
   * answer of the server, so the next change to show is not to be taken for this one.
   */
  const focusAfter = async (changed: Promise<StoreChangeResult>, itemId: string, preventScroll: boolean): Promise<void> => {
    await changed;
    flushSync(() => {}); // the stores have the change; now the page has it too
    focusItem(itemId, preventScroll);
  };

  const placeOf = ({ x, y, width, height }: MapBox): string =>
    t('stores.map.boxPlace', { column: x + 1, row: y + 1, width, height });
  const entrancePlace = ({ x, y }: Cell): string => t('stores.map.entrancePlace', { column: x + 1, row: y + 1 });

  const numbered = store.sections.map((section, index) => ({ section, number: index + 1 }));
  const drawn = numbered.flatMap(({ section, number }) => (section.box === undefined ? [] : [{ section, number, box: section.box }]));
  const missing = numbered.filter(({ section }) => section.box === undefined);
  const overlaps = overlapping(drawn.map(({ section, box }) => ({ id: section.id, box })));
  const taken = [...drawn.map(({ box }) => box), ...(map.entrance === undefined ? [] : [cellBox(map.entrance)])];
  const items: MapItem[] = drawn.map(({ section, number, box }) => ({
    id: section.id,
    name: section.name,
    box,
    mark: <strong>{number}</strong>,
    label: `${number} ${section.name}: ${placeOf(box)}`,
    overlaps: overlaps.has(section.id),
  }));
  if (map.entrance !== undefined) {
    items.push({
      id: entranceId,
      name: '',
      box: cellBox(map.entrance),
      mark: <MeetingRoomRounded fontSize="inherit" />,
      label: t('stores.map.entranceAt', { place: entrancePlace(map.entrance) }),
      fixedSize: true,
    });
  }
  // Gone when another device took it off the map meanwhile.
  const selected = items.find((item) => item.id === selectedId);
  const selectedSection = store.sections.find((section) => section.id === selected?.id);

  const setEntrance = (entrance: Cell | undefined) =>
    stores.change(store.id, {
      type: 'setMap',
      map: { columns: map.columns, rows: map.rows, ...(entrance !== undefined && { entrance: { x: entrance.x, y: entrance.y } }) },
    });
  const setBox = (sectionId: string, box: MapBox | undefined) =>
    stores.change(store.id, { type: 'setBox', sectionId, ...(box !== undefined && { box }) });
  const change = (item: MapItem, next: (box: MapBox) => MapBox) =>
    stores.change(store.id, (now) => {
      if (item.id !== entranceId) {
        return { type: 'setBox', sectionId: item.id, box: next(now.sections.find((section) => section.id === item.id)?.box ?? item.box) };
      }
      const { columns, rows, entrance } = now.map ?? map;
      const { x, y } = next(entrance === undefined ? item.box : cellBox(entrance));
      return { type: 'setMap', map: { columns, rows, entrance: { x, y } } };
    });
  const put = (section: Section): void => void focusAfter(setBox(section.id, freeBox(map, taken)), section.id, false);
  const markEntrance = (): void => void focusAfter(setEntrance(freeEntrance(map, taken)), entranceId, false);
  const takeOff = (item: MapItem): void => {
    setSelectedId(null);
    void focusAfter(item.id === entranceId ? setEntrance(undefined) : setBox(item.id, undefined), item.id, true);
  };
  const resize = async (columns: number, rows: number): Promise<string | null> => {
    const next = { ...map, columns, rows };
    const result = await stores.change(store.id, { type: 'setMap', map: next });
    if (result.status !== 'rejected') {
      return null;
    }
    const outside = drawn.filter(({ box }) => !isOnMap(next, box)).map(({ section }) => section.name);
    if (map.entrance !== undefined && !isOnMap(next, cellBox(map.entrance))) {
      outside.push(t('stores.map.entrance'));
    }
    return t('stores.map.size.outside', { names: formatList(outside) });
  };

  const sectionRow = (number: number, name: string) => (
    <>
      <Box component="span" sx={{ minWidth: 32, fontWeight: 'bold' }}>
        {number}
      </Box>
      <ListItemText primary={name} sx={{ overflowWrap: 'anywhere' }} />
    </>
  );

  return (
    <Stack ref={editorRef} spacing={2}>
      {/* Room for the handle of a box at the right and bottom edge. */}
      <Box sx={{ pr: 1, pb: 1 }}>
        <MapGrid
          map={map}
          items={items}
          label={t('stores.map.label', { columns: map.columns, rows: map.rows })}
          describedBy={`${id}-keys`}
          selectedId={selected?.id ?? null}
          onSelect={setSelectedId}
          onChange={change}
        />
      </Box>
      <div>
        <Box role="status" sx={{ overflowWrap: 'anywhere' }}>
          {selected === undefined ? (
            <Typography variant="body2" color="text.secondary">
              {t(items.length === 0 ? 'stores.map.empty' : 'stores.map.hint')}
            </Typography>
          ) : (
            <>
              <Typography variant="subtitle1">{selectedSection?.name ?? t('stores.map.entrance')}</Typography>
              <Typography variant="body2" color="text.secondary">
                {selectedSection === undefined ? entrancePlace(selected.box) : placeOf(selected.box)}
              </Typography>
            </>
          )}
        </Box>
        {selected !== undefined && (
          <MapControls
            map={map}
            box={selected.box}
            fixedSize={selected.fixedSize === true}
            onChange={(next) => void change(selected, next)}
            removeLabel={t(selected.id === entranceId ? 'stores.map.removeEntrance' : 'stores.map.takeOff')}
            onRemove={() => takeOff(selected)}
          />
        )}
        {/* For who has a keyboard; read out with the map in any case. */}
        <Typography
          id={`${id}-keys`}
          variant="body2"
          color="text.secondary"
          sx={{ display: 'none', '@media (any-pointer: fine)': { display: 'block' } }}
        >
          {t('stores.map.keys')}
        </Typography>
      </div>
      {overlaps.size > 0 && (
        <Alert severity="warning" sx={{ overflowWrap: 'anywhere' }}>
          {t('stores.map.overlap', { names: formatList(drawn.filter((x) => overlaps.has(x.section.id)).map((x) => x.section.name)) })}
        </Alert>
      )}
      {store.sections.length === 0 && (
        <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
          <Typography color="text.secondary">{t('stores.sections.none')}</Typography>
          <Button component="a" href={storeHash(store.id)}>
            {t('stores.place.addSections')}
          </Button>
        </Stack>
      )}
      {missing.length > 0 && (
        <section>
          <Typography id={`${id}-missing`} variant="subtitle2" component="h2">
            {t('stores.map.missing')}
          </Typography>
          <List aria-labelledby={`${id}-missing`} disablePadding>
            {missing.map(({ section, number }) => (
              <ListItem key={section.id} disablePadding>
                <ListItemButton
                  data-map-item={section.id}
                  aria-label={t('stores.map.put', { name: section.name })}
                  onClick={() => put(section)}
                  sx={{ px: 1 }}
                >
                  {sectionRow(number, section.name)}
                  <AddRounded color="primary" />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </section>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {map.entrance === undefined && (
          <Button data-map-item={entranceId} startIcon={<MeetingRoomRounded />} onClick={markEntrance}>
            {t('stores.map.markEntrance')}
          </Button>
        )}
        <Button onClick={() => setDialog('size')}>{t('stores.map.resize')}</Button>
        <Button color="error" startIcon={<DeleteOutlineRounded />} onClick={() => setDialog('remove')}>
          {t('stores.map.remove')}
        </Button>
      </Box>
      {drawn.length > 0 && (
        <section>
          <Typography id={`${id}-drawn`} variant="subtitle2" component="h2">
            {t('stores.map.drawn')}
          </Typography>
          <List aria-labelledby={`${id}-drawn`} disablePadding>
            {drawn.map(({ section, number }) => (
              <ListItem key={section.id} disablePadding>
                <ListItemButton
                  selected={section.id === selected?.id}
                  aria-label={t('stores.map.show', { name: section.name })}
                  onClick={() => focusItem(section.id, false)}
                  sx={{ px: 1 }}
                >
                  {sectionRow(number, section.name)}
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </section>
      )}

      {dialog === 'size' && (
        <MapSizeDialog
          title={t('stores.map.resize')}
          submitLabel={t('edit.save')}
          columns={map.columns}
          rows={map.rows}
          onSubmit={resize}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'remove' && (
        <ConfirmDialog
          title={t('stores.map.removeTitle')}
          lines={[t('stores.map.removeText')]}
          confirmLabel={t('edit.remove')}
          onConfirm={() => void stores.change(store.id, { type: 'setMap' })}
          onClose={() => setDialog(null)}
        />
      )}
    </Stack>
  );
}

/** Draws the layout of a store: a grid with a box for each section, and the entrance. */
export function MapScreen({ stores, store }: { readonly stores: SyncedStores; readonly store: StoreView }) {
  const { t } = useTexts();
  const [creating, setCreating] = useState(false);
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {store.gone && <Alert severity="warning">{t('stores.gone')}</Alert>}
      <RefusedChanges stores={stores} store={store} />
      {store.map !== undefined ? (
        <MapEditor stores={stores} store={store} map={store.map} />
      ) : (
        <>
          <Typography color="text.secondary">{t('stores.map.none')}</Typography>
          <Button variant="contained" onClick={() => setCreating(true)} sx={{ alignSelf: 'flex-start' }}>
            {t('stores.map.create')}
          </Button>
        </>
      )}
      {creating && (
        <MapSizeDialog
          title={t('stores.map.create')}
          submitLabel={t('stores.map.create')}
          {...usualSize}
          onSubmit={async (columns, rows) => {
            await stores.change(store.id, { type: 'setMap', map: { columns, rows } });
            return null;
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </Stack>
  );
}
