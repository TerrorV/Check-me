import { lazy, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import MoveToInboxRounded from '@mui/icons-material/MoveToInboxRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import UploadFileRounded from '@mui/icons-material/UploadFileRounded';
import type { Household, Me } from '../../account/api';
import { useAccount } from '../../account/useAccount';
import { writeWantedPhoto } from '../../account/accountStorage';
import { familyPath } from '../../apps';
import { AddToStock } from '../../inventory/AddToStock';
import type { InventoryApi, StockItem } from '../../inventory/client';
import { describeFailure } from '../../inventory/failures';
import { useInsightsTexts } from '../../inventory/insightsTexts';
import { placesOf } from '../../inventory/itemPlaces';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { formatQuantity } from '../../inventory/stockFormat';
import { useTexts } from '../../i18n/context';
import { listHash } from '../../routing/shareLink';
import type { BusinessSession } from '../BusinessSession';
import type { Counter } from '../counter/Counter';
import type { SalesOutbox } from '../counter/SalesOutbox';
import { StockState } from '../counter/StockState';
import { useStockPage } from '../counter/useStockPage';
import { importHash, itemHash, placeHash, putAwayHash, type StockDetail } from '../places';
import { useBusinessTexts } from '../texts';
import type { Trade } from '../trades';
import { ChangeDialog } from './ChangeDialog';
import { ItemPanel } from './ItemPanel';
import { PutAwayPage } from './PutAwayPage';
import type { RowTexts } from './rowText';
import { StockCards } from './StockCards';
import { filters, kinds, search, sortRows, toRows, type Column, type Filter, type Kind, type Sorting } from './stockRows';
import { StockTable } from './StockTable';
import { useStockTexts } from './stockTexts';
import { counted } from './words';
import { useCosts } from './useCosts';
import { useListConnection } from './useListConnection';

const BringIn = lazy(() => import('./bringIn/BringIn').then((module) => ({ default: module.BringIn })));

interface StockPageProps {
  readonly session: BusinessSession;
  readonly me: Me;
  readonly business: Household;
  readonly trade: Trade;
  readonly api: InventoryApi;
  readonly counter: Counter;
  readonly outbox: SalesOutbox;
  readonly detail: StockDetail;
}

/** So many rows at a time: a browser takes long to draw two thousand. */
const pageSize = 100;

const columnsOf: Readonly<Record<Kind, readonly Column[]>> = {
  product: ['name', 'amount', 'place', 'soonest', 'cost', 'price', 'left'],
  material: ['name', 'amount', 'threshold', 'place', 'soonest', 'cost'],
};
const aboutMoney: readonly Column[] = ['cost', 'price', 'left'];

/** Back to the tables. Not another entry in the history: Back then leaves the page, and does not open the item again. */
const closeDetail = (): void => window.location.replace(placeHash('stock'));

/** Products and materials (PLAN.md D35): tables to search, sort and filter, one item at the side, and a spreadsheet to bring in. */
export function StockPage(props: StockPageProps) {
  const t = useStockTexts();
  const [notice, setNotice] = useState<string | null>(null);
  if (props.detail === 'import' && props.business.role !== 'staff') {
    return (
      <BringIn
        api={props.api}
        onDone={(count) => {
          props.counter.reread();
          setNotice(t('stock.in.done', { count }));
          closeDetail();
        }}
      />
    );
  }
  if (props.detail === 'putaway') {
    return <PutAwayPage {...props} />;
  }
  return <Tables {...props} notice={notice} onNotice={setNotice} />;
}

interface TablesProps extends StockPageProps {
  readonly notice: string | null;
  readonly onNotice: (notice: string | null) => void;
}

function Tables({ session, me, business, trade, api, counter, outbox, detail, notice, onNotice }: TablesProps) {
  const texts = useTexts();
  const { t: own } = useBusinessTexts();
  const t = useStockTexts();
  const insights = useInsightsTexts();
  const isWide = useMediaQuery(useTheme().breakpoints.up('md'));
  const state = useAccount(counter);
  const { sales } = useAccount(outbox);
  useStockPage(counter);
  const { stock, sold } = state;
  const seesPrices = business.role !== 'staff';
  const { costs, failure, reread } = useCosts(api, stock, seesPrices);
  const [openKind, setOpenKind] = useState<Kind | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter | null>(null);
  const [sorting, setSorting] = useState<Sorting>({ by: 'name', isDown: false });
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [limit, setLimit] = useState(pageSize);
  const [isChanging, setIsChanging] = useState(false);
  const connection = useListConnection(session, business);

  const waiting = useMemo(() => sales.filter(({ place }) => place === business.id), [sales, business.id]);
  const left = useMemo(() => counter.left([], waiting), [counter, stock, waiting]); // eslint-disable-line react-hooks/exhaustive-deps -- `stock` is what `left` reads
  const rows = useMemo(() => toRows(left, { recipes: stock?.recipes ?? [], sold, costs, seesPrices }), [left, stock, sold, costs, seesPrices]);

  if (stock === null) {
    return (
      <Box sx={{ p: 2 }}>
        <StockState counter={counter} state={state} />
      </Box>
    );
  }

  const how: RowTexts = { texts, own, insights };
  const places = placesOf(stock.items);
  const found = search(rows, query);
  const kind = openKind ?? (rows.some((row) => row.kind === 'product') ? 'product' : 'material');
  const ofKind = found.filter((row) => row.kind === kind);
  const matching = filter === null ? ofKind : ofKind.filter(({ marks }) => marks.includes(filter));
  const columns = columnsOf[kind].filter((column) => seesPrices || !aboutMoney.includes(column));
  const shownSorting = columns.includes(sorting.by) ? sorting : { by: 'name' as const, isDown: false };
  const sorted = sortRows(matching, shownSorting, texts.language);
  const chosen = stock.items.filter(({ id }) => picked.has(id));
  const open = typeof detail === 'number' ? rows.find(({ item }) => item.id === detail) : undefined;

  const feeding = connection?.lists?.find((list) => list.feedsInventory);
  /** The camera for what a list gets is in the app for the household; what is ticked off there is put away here. */
  const openPhoto = (listId: string): void => {
    writeWantedPhoto({ listId, purpose: 'bought' });
    session.prepareFamily(business);
    window.location.assign(`${familyPath}${listHash(listId)}`);
  };

  const show = (change: () => void): void => {
    change();
    setLimit(pageSize);
  };
  const put = (items: readonly StockItem[]): void => counter.put(...items);
  const label = t(`stock.kind.${kind}`);
  const list = {
    ...{ label, columns, how, sorting: shownSorting },
    rows: sorted.slice(0, limit),
    allIds: sorted.map(({ item }) => item.id),
    onSort: (by: Column) => show(() => setSorting({ by, isDown: shownSorting.by === by && !shownSorting.isDown })),
    picked: seesPrices ? picked : null,
    onPick: (ids: readonly number[], isPicked: boolean) => setPicked(isPicked ? new Set([...picked, ...ids]) : new Set([...picked].filter((id) => !ids.includes(id)))),
  };

  const toPutAway = (
    <Button variant="outlined" component="a" href={putAwayHash} startIcon={<MoveToInboxRounded />}>
      {texts.t('inventory.tab.putAway')}
    </Button>
  );

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <StockState counter={counter} state={state} />
      {notice !== null && (
        <Alert severity="success" role="status" onClose={() => onNotice(null)}>
          {notice}
        </Alert>
      )}
      {typeof detail === 'number' && open === undefined && !state.isLoading && (
        <Alert severity="info" onClose={closeDetail}>
          {t('stock.gone')}
        </Alert>
      )}
      {failure !== null && state.failure === null && (
        <Box>
          <ProblemAlert problem={{ ...describeFailure(failure, texts), text: `${t('stock.costs.failed')} ${describeFailure(failure, texts).text}` }} severity="warning" />
          <Button onClick={reread}>{own('common.tryAgain')}</Button>
        </Box>
      )}
      {rows.length === 0 && (
        <>
          <Typography>{own('business.stock.text')}</Typography>
          <Typography color="text.secondary">{own('business.example', { example: own(`business.stock.${trade}`) })}</Typography>
          <Alert severity="info">{seesPrices ? t('stock.empty', { add: texts.t('inventory.add'), bringIn: t('stock.in.title') }) : t('stock.empty.staff')}</Alert>
        </>
      )}
      {seesPrices ? (
        <AddToStock
          api={api}
          items={stock.items}
          photo={feeding === undefined ? null : { list: feeding.name, onOpen: () => openPhoto(feeding.id) }}
          mayBeNone
          onAdded={(item, isNew) => {
            put([item]);
            if (isNew) {
              window.location.assign(itemHash(item.id)); // what it costs, and what it is made of, is said there
            } else {
              onNotice(texts.t('inventory.add.done', { name: item.name, stock: formatQuantity(item.amount, item.baseUnit, texts) }));
            }
          }}
        >
          <Button variant="outlined" component="a" href={importHash} startIcon={<UploadFileRounded />}>
            {t('stock.in.title')}
          </Button>
          {toPutAway}
        </AddToStock>
      ) : (
        <Box>{toPutAway}</Box>
      )}
      {rows.length > 0 && (
        <TextField
          type="search"
          size="small"
          label={t('stock.search')}
          value={query}
          onChange={(e) => show(() => setQuery(e.target.value))}
          slotProps={{
            htmlInput: { autoComplete: 'off' },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded />
                </InputAdornment>
              ),
            },
          }}
          sx={{ maxWidth: 420 }}
        />
      )}
      {rows.length > 0 && (
        <div>
          <Tabs value={kind} onChange={(_, value: Kind) => show(() => setOpenKind(value))} aria-label={own('business.place.stock')} variant="fullWidth" sx={{ borderBottom: '1px solid', borderColor: 'divider', mb: 2 }}>
            {kinds.map((one) => (
              <Tab
                key={one}
                value={one}
                id={`stock-tab-${one}`}
                aria-controls={one === kind ? 'stock-tabpanel' : undefined}
                label={counted(t(`stock.kind.${one}`), found.filter((row) => row.kind === one).length, texts)}
                sx={{ textTransform: 'none' }}
              />
            ))}
          </Tabs>
          <Stack id="stock-tabpanel" role="tabpanel" aria-labelledby={`stock-tab-${kind}`} spacing={1.5}>
            <ToggleButtonGroup exclusive size="small" color="primary" value={filter} aria-label={t('stock.filter')} onChange={(_, value: Filter | null) => show(() => setFilter(value))} sx={{ flexWrap: 'wrap' }}>
              {filters
                .filter((one) => seesPrices || one !== 'noPrice')
                .map((one) => (
                  <ToggleButton key={one} value={one} sx={{ textTransform: 'none' }}>
                    {counted(t(`stock.filter.${one}`), ofKind.filter(({ marks }) => marks.includes(one)).length, texts)}
                  </ToggleButton>
                ))}
            </ToggleButtonGroup>
            <Typography variant="body2" color="text.secondary" role="status">
              {sorted.length === 0 ? t('stock.none') : sorted.length > limit ? t('stock.shown.some', { shown: limit, count: sorted.length }) : t('stock.shown', { count: sorted.length })}
            </Typography>
            {sorted.length > 0 && (isWide ? <StockTable {...list} /> : <StockCards {...list} />)}
            {sorted.length > limit && (
              <Box>
                <Button variant="outlined" onClick={() => setLimit(limit + pageSize)}>
                  {t('stock.showMore')}
                </Button>
              </Box>
            )}
          </Stack>
        </div>
      )}
      {chosen.length > 0 && (
        <Paper
          component="section"
          aria-label={t('stock.chosen', { count: chosen.length })}
          elevation={4}
          sx={{ position: 'sticky', bottom: 'calc(var(--bar-bottom, 0px) + 8px)', zIndex: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, px: 2, py: 1 }}
        >
          <Typography role="status" sx={{ flex: '1 1 auto' }}>
            {t('stock.chosen', { count: chosen.length })}
          </Typography>
          <Button onClick={() => setPicked(new Set())}>{t('stock.chosen.clear')}</Button>
          <Button variant="contained" onClick={() => setIsChanging(true)}>
            {t('stock.chosen.change')}
          </Button>
        </Paper>
      )}
      {isChanging && (
        <ChangeDialog
          api={api}
          items={chosen}
          places={places}
          onChanged={(items, isAll) => {
            put(items);
            setPicked(new Set([...picked].filter((id) => !isAll && !items.some((item) => item.id === id))));
            if (isAll) {
              setIsChanging(false);
              onNotice(t('stock.change.done', { count: items.length }));
            }
          }}
          onClose={() => setIsChanging(false)}
        />
      )}
      {open !== undefined && (
        <ItemPanel
          key={open.item.id}
          {...{ session, me, business, api, places, how }}
          row={open}
          items={stock.items}
          recipes={stock.recipes}
          onItems={put}
          onStockChange={() => counter.reread()}
          onCosts={reread}
          onGone={() => counter.reread()}
          onClose={closeDetail}
        />
      )}
    </Stack>
  );
}
