import { Suspense, useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import InsightsRounded from '@mui/icons-material/InsightsRounded';
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import type { Unit } from '../store/types';
import type { InventoryApi, InventoryFailure, StockItem, StockMovement } from './client';
import { formatExpiry } from './expiry';
import { describeFailure } from './failures';
import { itemInsightsHash } from './insightsRoute';
import { lazyPart } from './lazyPart';
import { MadeOfCard } from './MadeOfCard';
import { MovementForm } from './MovementForm';
import { ProblemAlert } from './ProblemAlert';
import { describeReorder } from './reorderFormat';
import { ReorderSettingsForm } from './ReorderSettingsForm';
import { SellAndMake } from './SellAndMake';
import { formatChange, formatQuantity, formatWhen, movementMaker, movementNote, type LoadPeople, type People } from './stockFormat';

// Not part of the start: it brings the texts and the calls of "Insights". Without a connection there is none.
const PricesCard = lazyPart(() => import('./PricesCard').then((module) => module.PricesCard));

type History =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly movements: readonly StockMovement[] };

interface StockItemViewProps {
  readonly item: StockItem;
  /** Every item, for what this one is made of. */
  readonly items: readonly StockItem[];
  readonly api: InventoryApi;
  /** Who can have made a movement; undefined without accounts. */
  readonly loadPeople?: LoadPeople;
  readonly onBack: () => void;
  /** The item changed here (new amount, narrowed units, reorder settings). */
  readonly onChange: (item: StockItem) => void;
  /** The items as InventoryService has them now; some may have been added here. */
  readonly onItems: (items: readonly StockItem[]) => void;
  /** Something was sold or made, or a recipe changed: the items are to be read again. */
  readonly onStockChange: () => void;
  /** InventoryService no longer has the item. */
  readonly onGone: () => void;
}

/** One item: amount, locations, what is left of each best-before date, "Sold" and "Made a batch", a form to record a movement, what it is made of and costs, its last prices, its reorder settings and its history, newest first, with the way to its stock over time. */
export function StockItemView({ item, items, api, loadPeople, onBack, onChange, onItems, onStockChange, onGone }: StockItemViewProps) {
  const texts = useTexts();
  const { t } = texts;
  const [history, setHistory] = useState<History>({ kind: 'loading' });
  /** Null while they are not known: the history then does not say who made what. */
  const [people, setPeople] = useState<People | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // The latest onGone, so a new closure from the parent does not reload the history.
  const goneRef = useRef(onGone);
  useEffect(() => {
    goneRef.current = onGone;
  });

  useEffect(() => {
    let live = true;
    void api.getMovements(item.id).then((result) => {
      if (!live) {
        return;
      }
      if (result.ok) {
        setHistory({ kind: 'ready', movements: [...result.value].reverse() });
      } else if (result.status === 404) {
        goneRef.current();
      } else {
        setHistory({ kind: 'failed', failure: result });
      }
    });
    void loadPeople?.().then((result) => {
      if (live) {
        setPeople(result);
      }
    });
    return () => {
      live = false;
    };
  }, [api, loadPeople, item.id, attempt]);

  /** What is left of each date, only InventoryService knows. */
  const readDates = (): void => {
    if (item.portions !== undefined) {
      onStockChange();
    }
  };

  const recorded = (movement: StockMovement, message: string): void => {
    setNotice(message);
    onChange({ ...item, amount: movement.amountAfter });
    readDates();
    setHistory((current) => (current.kind === 'ready' ? { ...current, movements: [movement, ...current.movements] } : current));
  };

  const titleId = `stock-item-${item.id}-title`;
  const portions = item.portions?.some(({ expiresAt }) => expiresAt !== null) === true ? item.portions : [];

  return (
    <Stack spacing={2} sx={{ p: 2 }} component="section" aria-labelledby={titleId}>
      <Box>
        <Button startIcon={<ArrowBackRounded />} onClick={onBack}>
          {t('inventory.stock.all')}
        </Button>
      </Box>
      <Box>
        <Typography id={titleId} variant="h5" component="h2" sx={{ overflowWrap: 'anywhere' }}>
          {item.name}
        </Typography>
        <Typography variant="h6" component="p" aria-label={t('inventory.stock.amount')}>
          {formatQuantity(item.amount, item.baseUnit, texts)}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {item.locations.length > 0
            ? t('inventory.keptIn', { locations: item.locations.map((l) => l.name).join(', ') })
            : t('inventory.noLocation')}
        </Typography>
      </Box>
      {portions.length > 0 && (
        <Box>
          <Typography variant="subtitle1" component="h3" id={`${titleId}-dates`}>
            {t('inventory.expiry.bestBefore')}
          </Typography>
          <List dense disablePadding aria-labelledby={`${titleId}-dates`}>
            {portions.map(({ expiresAt, amount }) => (
              <ListItem key={expiresAt} disablePadding>
                <ListItemText primary={`${expiresAt === null ? t('inventory.expiry.none') : formatExpiry(expiresAt, texts)}: ${formatQuantity(amount, item.baseUnit, texts)}`} />
              </ListItem>
            ))}
          </List>
        </Box>
      )}
      <SellAndMake
        key={item.id}
        api={api}
        items={items}
        item={item}
        onChanged={() => {
          setNotice(null);
          setAttempt((n) => n + 1);
          onStockChange();
        }}
      />
      {notice !== null && (
        <Alert severity="success" role="status" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      <Card variant="outlined">
        <CardContent>
          <MovementForm
            key={item.id}
            item={item}
            api={api}
            onRecorded={recorded}
            onAllowedUnits={(allowed: readonly Unit[]) => onChange({ ...item, allowedUnits: allowed })}
            onAmount={(amount) => {
              onChange({ ...item, amount });
              readDates();
            }}
            onGone={onGone}
          />
        </CardContent>
      </Card>
      <Card variant="outlined">
        <CardContent>
          <MadeOfCard
            key={item.id}
            item={item}
            items={items}
            api={api}
            onItems={onItems}
            onChanged={(message) => {
              if (message !== null) {
                setNotice(message);
              }
              onStockChange();
            }}
            onItem={onChange}
            onNotice={setNotice}
          />
        </CardContent>
      </Card>
      <Suspense fallback={null}>
        <PricesCard key={item.id} api={api} item={item} onChange={onChange} onNotice={setNotice} />
      </Suspense>
      <Card variant="outlined">
        <CardContent>
          <ReorderSettingsForm
            key={item.id}
            item={item}
            api={api}
            onSaved={(saved) => {
              setNotice(t('inventory.reorder.saved', { state: describeReorder(saved, texts) }));
              onChange(saved);
            }}
            onGone={onGone}
          />
        </CardContent>
      </Card>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 2 }}>
        <Typography variant="subtitle1" component="h3" id={`${titleId}-history`}>
          {t('inventory.stock.history')}
        </Typography>
        <Button href={itemInsightsHash(item.id)} startIcon={<InsightsRounded />}>
          {t('inventory.insights.title')}
        </Button>
      </Box>
      {history.kind === 'loading' && (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
          <CircularProgress aria-label={t('inventory.stock.historyLoading')} />
        </Box>
      )}
      {history.kind === 'failed' && (
        <Stack spacing={1}>
          <ProblemAlert problem={describeFailure(history.failure, texts)} />
          <Box>
            <Button
              variant="outlined"
              onClick={() => {
                setHistory({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
            >
              {t('inventory.tryAgain')}
            </Button>
          </Box>
        </Stack>
      )}
      {history.kind === 'ready' &&
        (history.movements.length === 0 ? (
          <Typography color="text.secondary">{t('inventory.stock.historyEmpty')}</Typography>
        ) : (
          <List dense disablePadding aria-labelledby={`${titleId}-history`}>
            {history.movements.map((movement) => {
              const note = movementNote(movement, texts);
              const maker = movementMaker(movement, people, texts);
              const change = formatChange(movement.enteredQuantity, movement.enteredUnit, texts);
              return (
                <ListItem key={movement.id} divider disableGutters>
                  <ListItemText
                    primary={`${t(movement.waste === true ? 'inventory.useSoon.discard' : `inventory.movement.${movement.reason}`)} ${change}`}
                    secondary={[
                      formatWhen(movement.createdAt, texts),
                      t('inventory.stock.after', { stock: formatQuantity(movement.amountAfter, item.baseUnit, texts) }),
                      ...(movement.expiresAt !== undefined ? [t('inventory.expiry.until', { date: texts.formatDate(toDate(movement.expiresAt)) })] : []),
                      ...(maker !== null ? [maker] : []),
                      ...(note !== null ? [note] : []),
                    ].join(' · ')}
                  />
                </ListItem>
              );
            })}
          </List>
        ))}
    </Stack>
  );
}
