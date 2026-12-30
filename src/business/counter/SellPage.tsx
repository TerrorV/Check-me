import { useMemo, useState, type KeyboardEvent } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import QrCodeScannerRounded from '@mui/icons-material/QrCodeScannerRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import type { Household } from '../../account/api';
import { useAccount } from '../../account/useAccount';
import type { Recipe, StockItem } from '../../inventory/client';
import { describeFailure, type Problem } from '../../inventory/failures';
import { canMake } from '../../inventory/material';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { useTexts } from '../../i18n/context';
import { parseTypedBarcode } from '../../scan/barcode';
import { ScannerDialog } from '../../scan/ScannerDialog';
import type { BusinessSession } from '../BusinessSession';
import { lastHash } from '../places';
import { useBusinessTexts } from '../texts';
import type { Trade } from '../trades';
import { amountText } from './amountText';
import { ArrangeTiles } from './ArrangeTiles';
import { lineOf, type Counter } from './Counter';
import { OrderPanel } from './OrderPanel';
import { priceText } from './price';
import { ProductTile, Tiles } from './ProductTile';
import type { SalesOutbox } from './SalesOutbox';
import { NothingYet, StockState } from './StockState';
import { inTileOrder, isForSale } from './tiles';
import { useStockPage } from './useStockPage';
import { useWakeLock } from '../useWakeLock';

interface SellPageProps {
  readonly session: BusinessSession;
  readonly business: Household;
  readonly trade: Trade;
  readonly counter: Counter;
  readonly outbox: SalesOutbox;
}

/** Selling at the counter (PLAN.md D35): a tap on a tile for each piece, the order at the side, and "Sold". */
export function SellPage({ session, business, trade, counter, outbox }: SellPageProps) {
  const texts = useTexts();
  const { t } = useBusinessTexts();
  const { t: say } = texts;
  const state = useAccount(counter);
  const { sales } = useAccount(outbox);
  useStockPage(counter);
  useWakeLock();
  const [query, setQuery] = useState('');
  const [showsAll, setShowsAll] = useState(false);
  const [isArranging, setIsArranging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  /** What became of a barcode or of Enter in the search. */
  const [note, setNote] = useState<{ readonly kind: 'added'; readonly name: string } | { readonly kind: 'problem'; readonly problem: Problem } | null>(null);
  const [isChecked, setIsChecked] = useState(false);
  const { stock, order, sold, tileOrder } = state;
  const seesPrices = business.role !== 'staff';

  const waiting = useMemo(() => sales.filter(({ place }) => place === business.id), [sales, business.id]);
  const left = useMemo(() => counter.left(order, waiting), [counter, stock, order, waiting]); // eslint-disable-line react-hooks/exhaustive-deps -- `stock` is what `left` reads
  const recipes = useMemo(() => stock?.recipes ?? [], [stock]);
  const makeable = useMemo(() => madeToOrder(left, recipes), [left, recipes]);
  const sorted = useMemo(() => inTileOrder(left, sold, tileOrder), [left, sold, tileOrder]);

  if (stock === null || stock.items.length === 0) {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <StockState counter={counter} state={state} />
        {stock !== null && <NothingYet session={session} business={business} place="sell" trade={trade} />}
      </Stack>
    );
  }

  const forSale = sorted.filter((item) => isForSale(item, recipes, sold));
  const needle = query.trim().toLocaleLowerCase();
  const shown = needle !== '' ? sorted.filter(({ name }) => name.toLocaleLowerCase().includes(needle)) : showsAll ? sorted : forSale;

  const add = (item: StockItem): void => {
    counter.add(item);
    setIsChecked(false);
  };
  const addByBarcode = async (barcode: string): Promise<void> => {
    const found = await counter.findByBarcode(barcode);
    if (found === null) {
      setNote({ kind: 'problem', problem: { text: say('inventory.intake.unknownBarcode', { barcode }) } });
    } else if ('ok' in found) {
      setNote({ kind: 'problem', problem: describeFailure(found, texts) });
    } else {
      add(found);
      setNote({ kind: 'added', name: found.name });
    }
  };
  /** A scanner on a cable types the number and Enter; and whoever types a name far enough need not reach for the tile. */
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' || needle === '') {
      return;
    }
    event.preventDefault();
    const typed = parseTypedBarcode(query);
    if (typed.ok) {
      setQuery('');
      void addByBarcode(typed.barcode);
    } else if (shown.length === 1) {
      setQuery('');
      add(shown[0]);
      setNote({ kind: 'added', name: shown[0].name });
    }
  };

  const tileOf = (item: StockItem) => {
    const { text, isNone } = whatIsLeft(item);
    const price = seesPrices ? priceText(item, texts) : null;
    const pick = order.find(({ itemId }) => itemId === item.id);
    const line = pick === undefined ? null : lineOf(pick);
    const inOrder = line === null ? null : amountText(line.quantity, line.unit, texts);
    return (
      <ProductTile
        key={item.id}
        name={item.name}
        notes={[...(text === null ? [] : [text]), ...(price === null ? [] : [price])]}
        isWarning={isNone}
        count={inOrder}
        countLabel={inOrder === null ? undefined : t('business.sell.inOrder', { amount: inOrder })}
        onTap={() => add(item)}
      />
    );
  };
  const whatIsLeft = (item: StockItem): { readonly text: string | null; readonly isNone: boolean } => {
    const isToOrder = item.madeBy?.mode === 'toOrder';
    const amount = isToOrder ? (makeable.get(item.id) ?? null) : item.amount;
    if (amount === null) {
      return { text: say('inventory.recipes.is.toOrder'), isNone: false };
    }
    return amount <= 0
      ? { text: t('business.stock.none'), isNone: true }
      : { text: t(isToOrder ? 'business.sell.enoughFor' : 'business.stock.left', { amount: amountText(amount, item.baseUnit, texts) }), isNone: false };
  };

  if (isArranging) {
    return <ArrangeTiles items={forSale} hasOwnOrder={tileOrder !== null} onChange={(ids) => counter.setTileOrder(ids)} onDone={() => setIsArranging(false)} />;
  }

  return (
    <Box sx={{ p: 2, display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 22rem' } }}>
      <Stack spacing={2} sx={{ minWidth: 0 }}>
        <StockState counter={counter} state={state} />
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
          <TextField
            type="search"
            size="small"
            label={t('business.sell.search')}
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setNote(null);
            }}
            onKeyDown={onKeyDown}
            sx={{ flex: '1 1 12rem' }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRounded />
                  </InputAdornment>
                ),
              },
            }}
          />
          {__FEATURE_SCAN__ && (
            <IconButton
              aria-label={t('business.sell.scan')}
              onClick={() => {
                setNote(null);
                setIsScanning(true);
              }}
            >
              <QrCodeScannerRounded />
            </IconButton>
          )}
          {business.role === 'owner' && <Button onClick={() => setIsArranging(true)}>{t('business.sell.arrange')}</Button>}
          <Button component="a" href={lastHash('sell')}>
            {say('inventory.log.open')}
          </Button>
        </Box>
        <Box role="status" sx={{ '&:empty': { display: 'none' } }}>
          {!isScanning && note !== null && <Note note={note} />}
        </Box>
        {shown.length === 0 ? (
          <Typography color="text.secondary">{needle === '' ? t('business.sell.nothing.staff') : t('business.sell.noMatch', { query: query.trim() })}</Typography>
        ) : (
          <Tiles label={t(needle === '' && !showsAll ? 'business.sell.products' : 'business.sell.everything')}>{shown.map(tileOf)}</Tiles>
        )}
        {needle === '' && forSale.length < sorted.length && (
          <Box>
            <Button onClick={() => setShowsAll(!showsAll)}>{t(showsAll ? 'business.sell.fewer' : 'business.sell.all')}</Button>
          </Box>
        )}
      </Stack>
      <OrderPanel counter={counter} state={state} seesPrices={seesPrices} isChecked={isChecked} onChecked={setIsChecked} />
      {__FEATURE_SCAN__ && isScanning && (
        <ScannerDialog
          onDetected={(barcode) => void addByBarcode(barcode)}
          onClose={() => {
            setIsScanning(false);
            setNote(null);
          }}
        >
          <Box role="status">{note !== null && <Note note={note} />}</Box>
        </ScannerDialog>
      )}
    </Box>
  );
}

function Note({ note }: { readonly note: { readonly kind: 'added'; readonly name: string } | { readonly kind: 'problem'; readonly problem: Problem } }) {
  const { t } = useBusinessTexts();
  return note.kind === 'added' ? <Typography>{t('business.sell.added', { name: note.name })}</Typography> : <ProblemAlert problem={note.problem} severity="warning" />;
}

/** How many of what is made to order the material allows, by its ID; null where that cannot be told. */
function madeToOrder(left: readonly StockItem[], recipes: readonly Recipe[]): ReadonlyMap<number, number | null> {
  return new Map(
    left.flatMap(({ id, madeBy }): [number, number | null][] => {
      const recipe = madeBy?.mode === 'toOrder' ? recipes.find((x) => x.product?.itemId === id) : undefined;
      return recipe === undefined ? [] : [[id, canMake(recipe, left)]];
    }),
  );
}
