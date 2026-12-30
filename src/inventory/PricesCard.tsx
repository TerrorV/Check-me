import { Component, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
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
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import { moneyText } from '../receipts/money';
import type { InventoryApi, InventoryFailure, StockItem } from './client';
import { describeFailure, isUnsupported, type Problem } from './failures';
import { createInsightsApi, householdCurrency, type ItemPrice } from './insightsClient';
import { ShowAll } from './InsightsSection';
import { useInsightsTexts } from './insightsTexts';
import { PackDialog } from './PackDialog';
import { askedOf, countedAs, missingAmount, type PackUnit } from './packSize';
import { unitPriceText } from './priceFormat';
import { ProblemAlert } from './ProblemAlert';
import { PurchaseDialog } from './PurchaseDialog';
import { formatQuantity } from './stockFormat';

/** So many show before "Show all". */
const shownAtFirst = 3;

interface PricesCardProps {
  readonly api: InventoryApi;
  readonly item: StockItem;
  /** It takes another unit now. */
  readonly onChange: (item: StockItem) => void;
  readonly onNotice: (message: string) => void;
}

/** What failed to load leaves the rest of the item's page alone. */
class WithoutFailure extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

/** On an item: what was paid for it lately (PLAN.md D32). Loads with the texts of "Insights", apart from the start. */
export function PricesCard(props: PricesCardProps): ReactNode {
  return (
    <WithoutFailure>
      <Suspense fallback={null}>
        <Prices {...props} />
      </Suspense>
    </WithoutFailure>
  );
}

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly prices: readonly ItemPrice[] };

function Prices({ api, item, onChange, onNotice }: PricesCardProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const insights = useMemo(() => api.insights(createInsightsApi), [api]);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [isAll, setIsAll] = useState(false);
  const [asking, setAsking] = useState<{ readonly price: ItemPrice; readonly asked: PackUnit } | null>(null);
  const [isEntering, setIsEntering] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const titleId = `prices-${item.id}-title`;

  useEffect(() => {
    let live = true;
    void insights.getPrices(item.id).then((result) => {
      if (live) {
        setLoad(result.ok ? { kind: 'ready', prices: result.value } : { kind: 'failed', failure: result });
      }
    });
    return () => {
      live = false;
    };
  }, [insights, item.id, attempt]);

  const refresh = (): void => setAttempt((n) => n + 1);

  /** Says on the receipt how much it was, where the receipt does not. */
  const count = async ({ line, quantity, unit }: ItemPrice): Promise<void> => {
    if (line !== null && (quantity === null || unit === null)) {
      setProblem(null);
      setBusy(true);
      const result = await insights.changeReceipt(line.receiptId, { lines: [{ id: line.lineId, ...countedAs({ quantity, unit }) }] });
      setBusy(false);
      if (!result.ok) {
        setProblem(describeFailure(result, texts));
      }
    }
    refresh();
  };

  if (load.kind === 'failed' && isUnsupported(load.failure)) {
    return null;
  }

  const prices = load.kind === 'ready' ? load.prices : [];
  return (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={1} component="section" aria-labelledby={titleId}>
          <Typography id={titleId} variant="subtitle1" component="h3">
            {t('insights.prices.last')}
          </Typography>
          {load.kind === 'loading' && (
            <Box>
              <CircularProgress size={24} aria-label={t('insights.prices.loading')} />
            </Box>
          )}
          {load.kind === 'failed' && (
            <>
              <ProblemAlert problem={describeFailure(load.failure, texts)} />
              <Box>
                <Button
                  variant="outlined"
                  onClick={() => {
                    setLoad({ kind: 'loading' });
                    refresh();
                  }}
                >
                  {texts.t('inventory.tryAgain')}
                </Button>
              </Box>
            </>
          )}
          {load.kind === 'ready' && prices.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              {t('insights.prices.noneOfItem')}
            </Typography>
          )}
          {prices.length > 0 && (
            <List dense disablePadding aria-labelledby={titleId}>
              {(isAll ? prices : prices.slice(0, shownAtFirst)).map((price) => (
                <PriceRow
                  key={price.line === null ? 'entered' : price.line.lineId}
                  {...{ price, item, busy }}
                  onAsk={(asked) => setAsking({ price, asked })}
                  onCount={() => void count(price)}
                />
              ))}
            </List>
          )}
          {!isAll && prices.length > shownAtFirst && <ShowAll count={prices.length} onClick={() => setIsAll(true)} />}
          {problem !== null && <ProblemAlert problem={problem} />}
          {load.kind === 'ready' && (
            <div>
              <Button variant="outlined" onClick={() => setIsEntering(true)}>
                {t('insights.purchase.enter')}
              </Button>
            </div>
          )}
        </Stack>
      </CardContent>
      {asking !== null && (
        <PackDialog
          api={insights}
          item={item}
          asked={asking.asked}
          onSaved={(saved) => {
            const { price } = asking;
            setAsking(null);
            onChange(saved);
            void count(price);
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {isEntering && (
        <PurchaseDialog
          api={insights}
          item={item}
          items={[item]}
          onSaved={(_, saved) => {
            setIsEntering(false);
            setLoad({ kind: 'ready', prices: saved });
            onNotice(t('insights.purchase.saved', { name: item.name }));
          }}
          onClose={() => setIsEntering(false)}
        />
      )}
    </Card>
  );
}

interface PriceRowProps {
  readonly price: ItemPrice;
  readonly item: StockItem;
  readonly busy: boolean;
  readonly onAsk: (asked: PackUnit) => void;
  readonly onCount: () => void;
}

/** "13.96 EUR/kg", with the day and the shop; where that cannot be said, the way to it. */
function PriceRow({ price, item, busy, onAsk, onCount }: PriceRowProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const { day, shop, line, paid, currency, quantity, unit, unitPrice, priceUnit } = price;
  // A price in another currency does not count, whatever the pack.
  const isOpen = unitPrice === null && paid !== null && line !== null && currency === householdCurrency;
  const asked = isOpen ? askedOf(price, item) : null;
  const missing = isOpen ? missingAmount(price, item) : null;
  const amount = quantity === null ? null : formatQuantity(quantity, unit ?? '', texts);
  const whole = paid === null ? null : amount === null ? moneyText(paid, currency, texts) : t('insights.prices.paidFor', { paid: moneyText(paid, currency, texts), amount });
  const about = [texts.formatDate(toDate(day)), line === null ? t('insights.prices.byHand') : (shop ?? t('insights.spending.shopUnknown'))];
  return (
    <ListItem disableGutters divider sx={{ flexWrap: 'wrap', columnGap: 1 }}>
      <ListItemText
        primary={unitPrice === null ? (whole ?? t('insights.receipt.noPrice')) : unitPriceText(unitPrice, currency, priceUnit, texts)}
        secondary={[...about, ...(unitPrice === null || whole === null ? [] : [whole])].join(' · ')}
        slotProps={{ secondary: { sx: { overflowWrap: 'anywhere' } } }}
      />
      {asked !== null && (
        <Button size="small" onClick={() => onAsk(asked)}>
          {t(`insights.pack.${asked}`)}
        </Button>
      )}
      {missing !== null && (
        <Button size="small" disabled={busy} onClick={onCount}>
          {t('insights.prices.countAs', { amount: formatQuantity(missing.quantity, missing.unit, texts) })}
        </Button>
      )}
    </ListItem>
  );
}
