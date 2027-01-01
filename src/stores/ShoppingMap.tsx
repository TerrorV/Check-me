import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import DirectionsWalkRounded from '@mui/icons-material/DirectionsWalkRounded';
import MeetingRoomRounded from '@mui/icons-material/MeetingRoomRounded';
import { useTexts } from '../i18n/context';
import type { Item } from '../store/types';
import type { ItemGroup } from './groupItems';
import { labelFits } from './labelFits';
import { boxStyle, boxSx, gridSx, useCellSize } from './mapLayout';
import { ShoppingAisles } from './ShoppingAisles';
import type { Stop } from './shoppingStop';
import { cellBox, type StoreMap } from './storeMap';
import type { Section } from './types';

/** Stands for the items without a place, which are in no section. */
const unsortedId = 'unsorted';

interface GridProps {
  readonly map: StoreMap;
  readonly stops: readonly Stop[];
  readonly onOpen: (stop: Stop) => void;
}

/** The drawn layout to look at and to tap: sections with items left are filled and have their count, the others are faint. */
function Grid({ map, stops, onOpen }: GridProps) {
  const { t, formatNumber } = useTexts();
  const gridRef = useRef<HTMLDivElement>(null);
  const cell = useCellSize(gridRef, map);
  return (
    <Box
      ref={gridRef}
      role="group"
      aria-label={t('stores.map.label', { columns: map.columns, rows: map.rows })}
      data-testid="shopping-map"
      sx={gridSx(map)}
    >
      {stops.map((stop) => {
        const { id, name, number, box, items, next, details } = stop;
        if (box === undefined) {
          return null;
        }
        const width = box.width * cell;
        const height = box.height * cell;
        const left = items.length > 0;
        // A small box has room for the count only, and that covers a very small one: then it has the fill itself.
        const numberFits = !left || (width >= 40 && height >= 18) || (height >= 36 && width >= 14);
        const covered = Math.min(width, height) < 20 && !numberFits;
        return (
          <Box
            key={id}
            component="button"
            type="button"
            aria-label={`${number} ${name}: ${details}`}
            data-state={next ? 'next' : left ? 'left' : 'finished'}
            onClick={() => onOpen(stop)}
            style={boxStyle(map, box)}
            sx={{
              ...boxSx,
              // Boxes may overlap: what is still to do is on top.
              zIndex: next ? 2 : left ? 1 : 0,
              cursor: 'pointer',
              touchAction: 'manipulation',
              border: '1px solid',
              borderColor: left ? 'background.paper' : 'text.disabled',
              bgcolor: left ? 'primary.main' : 'background.paper',
              color: left ? 'primary.contrastText' : 'text.secondary',
              ...(next && { boxShadow: (theme) => `0 0 0 3px ${(theme.vars ?? theme).palette.text.primary}` }),
            }}
          >
            <Box
              component="span"
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'center',
                columnGap: '4px',
                bgcolor: 'inherit',
                borderRadius: 1,
              }}
            >
              {numberFits && (
                <Box component="span" sx={{ fontWeight: left ? 'bold' : undefined, borderRadius: 1, bgcolor: 'inherit' }}>
                  {number}
                </Box>
              )}
              {left && (
                <Box
                  component="span"
                  sx={{
                    minWidth: 16,
                    px: '4px',
                    borderRadius: '8px',
                    bgcolor: covered ? 'primary.main' : 'background.paper',
                    color: covered ? 'primary.contrastText' : 'text.primary',
                    fontWeight: 'bold',
                  }}
                >
                  {formatNumber(items.length)}
                </Box>
              )}
            </Box>
            {labelFits(name, width, height) && (
              <Box component="span" sx={{ maxWidth: '100%', overflowWrap: 'break-word' }}>
                {name}
              </Box>
            )}
            {next && (
              <Box
                component="span"
                sx={{
                  position: 'absolute',
                  // On the corner, or above a box so narrow that it would cover the count.
                  ...(width < 28
                    ? { bottom: 'max(50% + 8px, 100% - 8px)', left: 'calc(50% - 10px)' }
                    : { top: -12, left: -12 }),
                  display: 'flex',
                  p: '2px',
                  borderRadius: '50%',
                  bgcolor: 'text.primary',
                  color: 'background.paper',
                }}
              >
                <DirectionsWalkRounded sx={{ fontSize: 16 }} />
              </Box>
            )}
          </Box>
        );
      })}
      {map.entrance !== undefined && (
        <Box
          role="img"
          aria-label={t('stores.map.entrance')}
          style={boxStyle(map, cellBox(map.entrance))}
          sx={{
            position: 'absolute',
            zIndex: 3,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'text.primary',
            pointerEvents: 'none',
          }}
        >
          <MeetingRoomRounded sx={{ fontSize: cell < 28 ? 16 : 24, borderRadius: 1, bgcolor: 'background.paper' }} />
        </Box>
      )}
    </Box>
  );
}

interface ShoppingMapProps {
  /** The drawn layout to show; null: the aisles. */
  readonly map: StoreMap | null;
  readonly sections: readonly Section[];
  /** The outstanding items, as `groupItems` gives them. */
  readonly groups: readonly ItemGroup[];
  /** The section where something was ticked off last, or null. */
  readonly fromId: string | null;
  /** The list of these items to tick off; `placed`: they are in a section. */
  readonly rowsOf: (items: readonly Item[], placed: boolean, labelledBy: string) => ReactNode;
  /** A message about the last tap. */
  readonly notice: ReactNode;
}

/**
 * The store's map while shopping, its aisles or the drawn layout, and the same as a list: for a screen reader, for boxes
 * too small for a name, and for sections that are not on the map. A tap on a section shows its items.
 */
export function ShoppingMap({ map, sections, groups, fromId, rowsOf, notice }: ShoppingMapProps) {
  const { t, formatList } = useTexts();
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [opened, setOpened] = useState<{ readonly id: string; readonly hadItems: boolean } | null>(null);

  const nextId = groups.find(({ section }) => section !== null)?.section?.id;
  const whereInAisles = ({ aisle }: Section): string =>
    aisle === undefined ? t('stores.shopping.noAisle') : t('stores.shopping.inAisle', { aisle });
  const stopOf = (section: Section | null, number: number | null, items: readonly Item[]): Stop => {
    const next = section !== null && section.id === nextId;
    const where = section === null ? null : map === null ? whereInAisles(section) : section.box === undefined ? t('stores.shopping.notDrawn') : null;
    const details = [
      items.length === 0 ? t('stores.shopping.nothing') : t('stores.shopping.left', { count: items.length }),
      ...(next ? [t('stores.shopping.isNext')] : []),
      ...(where !== null ? [where] : []),
    ].join(', ');
    return { id: section?.id ?? unsortedId, name: section?.name ?? t('stores.shopping.unsorted'), number, box: section?.box, aisle: section?.aisle, items, next, where, details };
  };
  const itemsIn = (sectionId: string | undefined) => groups.find(({ section }) => section?.id === sectionId)?.items ?? [];
  const stops = [...sections.map((section, i) => stopOf(section, i + 1, itemsIn(section.id))), stopOf(null, null, itemsIn(undefined))];
  const withItems = stops.filter(({ items }) => items.length > 0);
  const finished = stops.filter(({ number, items }) => number !== null && items.length === 0);
  const next = stops.find((stop) => stop.next);

  const open = stops.find((stop) => stop.id === opened?.id);
  // With its last item ticked off, a section closes and the map shows what is next.
  if (opened !== null && (open === undefined || (opened.hadItems && open.items.length === 0))) {
    setOpened(null);
  }
  const show = (stop: Stop): void => setOpened({ id: stop.id, hadItems: stop.items.length > 0 });

  // The dialog gives the focus back to what opened it, but a finished section has no row in the list any more.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && opened === null && (document.activeElement === null || document.activeElement === document.body)) {
      listRef.current?.querySelector<HTMLElement>('[role="button"]')?.focus({ preventScroll: true });
    }
    wasOpen.current = opened !== null;
  }, [opened]);

  return (
    <>
      {open === undefined && notice}
      <Box role="status" sx={{ overflowWrap: 'anywhere' }}>
        <Typography variant="subtitle1" component="p">
          {next === undefined ? t('stores.shopping.onlyUnsorted') : t('stores.shopping.next', { name: next.name })}
          {next !== undefined && next.where !== null && ` (${next.where})`}
        </Typography>
      </Box>
      <Typography variant="body2" color="textSecondary">
        {t('stores.shopping.mapHint')}
      </Typography>
      {/* Room for the mark of the next section at the top. */}
      <Box sx={{ pt: 2, pb: 1 }}>
        {map === null ? (
          <ShoppingAisles sections={sections} stops={stops} fromId={fromId} onOpen={show} />
        ) : (
          <Grid map={map} stops={stops} onOpen={show} />
        )}
      </Box>
      <section>
        <Typography id={`${id}-left`} variant="subtitle2" component="h2">
          {t('stores.shopping.sectionsLeft')}
        </Typography>
        <List ref={listRef} aria-labelledby={`${id}-left`} disablePadding>
          {withItems.map((stop) => (
            <ListItem key={stop.id} disablePadding>
              <ListItemButton onClick={() => show(stop)} sx={{ px: 1 }}>
                {/* On the aisles, the numbers are those of the aisles. */}
                {map !== null && (
                  <Box component="span" sx={{ minWidth: 32, fontWeight: 'bold' }}>
                    {stop.number}
                  </Box>
                )}
                <ListItemText primary={stop.name} secondary={stop.details} sx={{ overflowWrap: 'anywhere' }} />
                {stop.next && <DirectionsWalkRounded />}
              </ListItemButton>
            </ListItem>
          ))}
        </List>
        {finished.length > 0 && (
          <Typography variant="body2" color="textSecondary" sx={{ px: 1, overflowWrap: 'anywhere' }}>
            {t('stores.shopping.finished', { names: formatList(finished.map(({ number, name }) => (map === null ? name : `${number} ${name}`))) })}
          </Typography>
        )}
      </section>
      {open !== undefined && (
        <Dialog open onClose={() => setOpened(null)} fullWidth maxWidth="xs" aria-labelledby={`${id}-open`}>
          <DialogTitle id={`${id}-open`} sx={{ overflowWrap: 'anywhere' }}>
            {open.name}
          </DialogTitle>
          <DialogContent sx={{ px: 1 }}>
            {notice}
            {open.items.length === 0 ? (
              <DialogContentText sx={{ px: 2 }}>{t('stores.shopping.empty')}</DialogContentText>
            ) : (
              rowsOf(open.items, open.id !== unsortedId, `${id}-open`)
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setOpened(null)}>{t('common.close')}</Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
