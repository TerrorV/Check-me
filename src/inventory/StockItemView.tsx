import { Suspense, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import InsightsRounded from '@mui/icons-material/InsightsRounded';
import { useTexts } from '../i18n/context';
import type { Unit } from '../store/types';
import type { InventoryApi, StockItem, StockMovement } from './client';
import { itemInsightsHash } from './insightsRoute';
import { ItemDates, ItemHistory } from './ItemHistory';
import { lazyPart } from './lazyPart';
import { MadeOfCard } from './MadeOfCard';
import { MovementForm } from './MovementForm';
import { describeReorder } from './reorderFormat';
import { ReorderSettingsForm } from './ReorderSettingsForm';
import { SellAndMake } from './SellAndMake';
import { formatQuantity, type LoadPeople } from './stockFormat';
import { useItemHistory } from './useItemHistory';

// Not part of the start: it brings the texts and the calls of "Insights". Without a connection there is none.
const PricesCard = lazyPart(() => import('./PricesCard').then((module) => module.PricesCard));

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
  const past = useItemHistory(api, item.id, loadPeople, onGone);
  const [notice, setNotice] = useState<string | null>(null);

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
    past.add(movement);
  };

  const titleId = `stock-item-${item.id}-title`;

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
      <ItemDates item={item} titleId={`${titleId}-dates`} />
      <SellAndMake
        key={item.id}
        api={api}
        items={items}
        item={item}
        onChanged={() => {
          setNotice(null);
          past.reload();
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
      <ItemHistory item={item} state={past} titleId={`${titleId}-history`} />
    </Stack>
  );
}
