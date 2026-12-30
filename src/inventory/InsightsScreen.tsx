import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { BasketWeek, InventoryApi, InventoryFailure, PeriodLength, StockItem } from './client';
import { describeFailure, isUnsupported } from './failures';
import { describeNoChange, describeTooFew, lastTwo, periodNames } from './insightsFormat';
import { createInsightsApi } from './insightsClient';
import { isSpendingHash, itemOfInsights, spendingHash } from './insightsRoute';
import { InsightsSection, PeriodChoice, ShowAll, type Months, type Periods } from './InsightsSection';
import { useInsightsTexts } from './insightsTexts';
import { ItemStock } from './ItemStock';
import { ProblemAlert } from './ProblemAlert';
import { inventoryHash } from './route';
import { ShareTable } from './ShareTable';
import { SpendingView } from './SpendingView';
import { formatQuantity } from './stockFormat';
import { ChartKey, TrendChart, type ChartRow } from './TrendChart';
import { boughtMostOften, byMeasure, dayOf, groupLines, mainChange, minPeriods, readTrends, startOfSpan, sum, weeksFrom, weeksSince, type Trends } from './trends';

/** So many products are bought most often. */
const oftenCount = 10;
/** So many products have a row before "Show all". */
const rowsAtFirst = 6;

interface Data {
  /** The first day of the first period that was asked for. */
  readonly from: string;
  readonly trends: Trends;
  /** What was bought, by week. */
  readonly weeks: readonly BasketWeek[];
  /** The household has its products sorted into food groups. */
  readonly hasGroups: boolean;
  readonly items: readonly StockItem[];
}

type Load = { readonly kind: 'failed'; readonly failure: InventoryFailure } | { readonly kind: 'ready'; readonly data: Data };

async function read(api: InventoryApi, by: PeriodLength, months: Months): Promise<Load> {
  const today = dayOf(new Date());
  const from = startOfSpan(today, months, by);
  const [trends, basket, groups, items] = await Promise.all([api.insights(createInsightsApi).getTrends(by, from), api.getBasket(weeksFrom(from, today)), api.getBasketEnabled(), api.getItems()]);
  if (!trends.ok) {
    return { kind: 'failed', failure: trends };
  }
  if (!basket.ok) {
    return { kind: 'failed', failure: basket };
  }
  if (!groups.ok) {
    return { kind: 'failed', failure: groups };
  }
  if (!items.ok) {
    return { kind: 'failed', failure: items };
  }
  return { kind: 'ready', data: { from, trends: readTrends(trends.value), weeks: basket.value.weeks, hasGroups: groups.value, items: items.value } };
}

/** "Insights": what was bought, sold and made (PLAN.md D31), and "Spending" (D32). Each has an address. */
export function InsightsScreen({ api }: { readonly api: InventoryApi }) {
  const t = useInsightsTexts();
  // The app draws the page again whenever the address changes.
  const isSpending = isSpendingHash(window.location.hash);
  return (
    <>
      <Tabs value={isSpending ? 1 : 0} variant="fullWidth" aria-label={t('insights.tabs')} sx={{ borderBottom: 1, borderColor: 'divider', '& .MuiTab-root': { textTransform: 'none' } }}>
        <Tab component="a" href={inventoryHash('insights')} label={t('insights.tab.trends')} />
        <Tab component="a" href={spendingHash} label={t('insights.tab.spending')} />
      </Tabs>
      {isSpending ? <SpendingView api={api} /> : <TrendsView api={api} />}
    </>
  );
}

/**
 * What was bought, sold and made over weeks or months, and the stock of an item. Read only, from what is recorded anyway.
 */
function TrendsView({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [periods, setPeriods] = useState<Periods>({ by: 'week', months: 3 });
  const { by, months } = periods;
  /** Null while it is being read. */
  const [load, setLoad] = useState<Load | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [itemId, setItemId] = useState(() => itemOfInsights(window.location.hash));

  useEffect(() => {
    let live = true;
    void read(api, by, months).then((result) => {
      if (live) {
        setLoad(result);
      }
    });
    return () => {
      live = false;
    };
  }, [api, by, months, attempt]);

  const reload = (): void => {
    setLoad(null);
    setAttempt((n) => n + 1);
  };

  if (load?.kind === 'failed' && isUnsupported(load.failure)) {
    return (
      <Alert severity="info" sx={{ m: 2 }}>
        {t('insights.unsupported')}
      </Alert>
    );
  }

  return (
    <Stack spacing={3} sx={{ p: 2 }}>
      <PeriodChoice
        value={periods}
        onChange={(next) => {
          setLoad(null);
          setPeriods(next);
        }}
      />
      {load === null ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <CircularProgress aria-label={t('insights.loading')} />
        </Box>
      ) : load.kind === 'failed' ? (
        <>
          <ProblemAlert problem={describeFailure(load.failure, texts)} />
          <Box>
            <Button variant="outlined" onClick={reload}>
              {texts.t('inventory.tryAgain')}
            </Button>
          </Box>
        </>
      ) : (
        <>
          <Overview data={load.data} by={by} />
          {load.data.items.length > 0 && (
            <ItemStock
              {...{ api, by, items: load.data.items, from: load.data.from }}
              item={load.data.items.find((item) => item.id === itemId) ?? null}
              onPick={(item) => setItemId(item?.id ?? null)}
            />
          )}
          <Box>
            <Button onClick={reload}>{texts.t('inventory.refresh')}</Button>
          </Box>
        </>
      )}
    </Stack>
  );
}

/** Everything but the stock of an item. */
function Overview({ data, by }: { readonly data: Data; readonly by: PeriodLength }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const { trends, hasGroups } = data;
  const { starts, purchases } = trends;
  if (starts.length < minPeriods) {
    return <Typography>{describeTooFew(starts, by, texts, t) ?? t(`insights.empty.${by}`)}</Typography>;
  }

  const count = (n: number): string => t('insights.purchases.count', { count: n });
  const change = mainChange([{ amounts: purchases }]);
  const weeks = weeksSince(data.weeks, starts[0]);
  const often = boughtMostOften(weeks, oftenCount);
  const chart = {
    ...{ starts, by },
    periodText: periodNames(starts, by, t(`insights.current.${by}`), texts),
    periodLabel: t(`insights.period.${by}`),
    // The last period that is over, which the sentence is about.
    first: starts.length - 2,
    isLastOpen: true,
  };
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {t(`insights.read.${by}`)}
      </Typography>
      <InsightsSection
        id="insights-purchases"
        title={t(`insights.purchases.${by}`)}
        sentence={
          sum(purchases) === 0
            ? t('insights.purchases.nothing')
            : 'of' in change
              ? t(`insights.purchases.${change.kind}`, { ...lastTwo(by, t), now: change.now, then: change.then })
              : describeNoChange(change.kind, by, t)
        }
        how={t('insights.purchases.how')}
      >
        {sum(purchases) > 0 && (
          <TrendChart
            {...chart}
            titleId="insights-purchases"
            rows={[
              {
                ...{ key: 'purchases', label: null, bars: [purchases] },
                text: (i) => count(purchases[i]),
                columns: [{ label: t(`insights.purchases.${by}`), text: (i) => texts.formatNumber(purchases[i]) }],
              },
            ]}
            highest={texts.formatNumber(Math.max(...purchases))}
          />
        )}
      </InsightsSection>
      {hasGroups && <FoodGroups weeks={weeks} chart={chart} />}
      {often.length > 0 && (
        <InsightsSection id="insights-often" title={t('insights.often')} sentence={t('insights.often.first', { name: often[0].name, count: often[0].weeks, all: weeks.length })}>
          <ShareTable
            titleId="insights-often"
            columns={[t('insights.often.product'), t('insights.often.weeks')]}
            rows={often.map(({ name, weeks: count }) => ({ key: name, name, share: count / weeks.length, text: t('insights.often.count', { count, all: weeks.length }) }))}
          />
        </InsightsSection>
      )}
      {trends.sold.length > 0 && <Sales sold={trends.sold} chart={chart} />}
      {trends.batches.length > 0 && <Batches batches={trends.batches} chart={chart} />}
    </>
  );
}

/** What the charts over the same periods have in common. */
type ChartOfPeriods = Omit<Parameters<typeof TrendChart>[0], 'titleId' | 'rows' | 'highest'>;

function FoodGroups({ weeks, chart }: { readonly weeks: readonly BasketWeek[]; readonly chart: ChartOfPeriods }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const { by, starts } = chart;
  const lines = groupLines(weeks, starts, by);
  const sorted = lines.filter(({ group }) => group !== 'unsorted');
  if (lines.length === 0) {
    return null; // nothing was bought, which the first chart says
  }
  const nameOf = (group: (typeof lines)[number]['group']): string =>
    texts.t(group === 'unsorted' ? 'inventory.basket.unsorted' : `inventory.basket.group.${group}`);
  // What is not sorted yet says less: it has the sentence only when no group changed.
  const change = mainChange(sorted, lines.filter(({ group }) => group === 'unsorted'));
  return (
    <InsightsSection
      id="insights-food"
      title={t(`insights.food.${by}`)}
      sentence={
        sorted.length === 0
          ? t('insights.food.unsorted')
          : 'of' in change
            ? t(`insights.food.${change.of.group === 'unsorted' ? 'unsorted.' : ''}${change.kind}`, { ...lastTwo(by, t), name: nameOf(change.of.group), now: change.now, then: change.then })
            : describeNoChange(change.kind, by, t)
      }
      how={t(`insights.food.how.${by}`)}
    >
      {sorted.length > 0 && (
        <TrendChart
          {...chart}
          titleId="insights-food"
          rows={lines.map(({ group, amounts }): ChartRow => {
            const text = (i: number): string => texts.formatNumber(amounts[i]);
            return { key: group, label: nameOf(group), bars: [amounts], text, columns: [{ label: nameOf(group), text }] };
          })}
        />
      )}
    </InsightsSection>
  );
}

function Sales({ sold, chart }: { readonly sold: Trends['sold']; readonly chart: ChartOfPeriods }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [isAll, setIsAll] = useState(false);
  const { by } = chart;
  const change = mainChange(...byMeasure(sold));
  const shown = isAll ? sold : sold.slice(0, rowsAtFirst);
  return (
    <InsightsSection
      id="insights-sold"
      title={t(`insights.sold.${by}`)}
      sentence={
        'of' in change
          ? t(`insights.sold.${change.kind}`, {
              ...{ ...lastTwo(by, t), name: change.of.name },
              now: formatQuantity(change.now, change.of.unit, texts),
              then: formatQuantity(change.then, change.of.unit, texts),
            })
          : describeNoChange(change.kind, by, t)
      }
    >
      <TrendChart
        {...chart}
        titleId="insights-sold"
        rows={shown.map(({ key, name, unit, amounts }): ChartRow => {
          const text = (i: number): string => formatQuantity(amounts[i], unit, texts);
          return { key, label: name, bars: [amounts], text, columns: [{ label: name, text }] };
        })}
      />
      {shown.length < sold.length && <ShowAll count={sold.length} onClick={() => setIsAll(true)} />}
    </InsightsSection>
  );
}

function Batches({ batches, chart }: { readonly batches: Trends['batches']; readonly chart: ChartOfPeriods }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [isAll, setIsAll] = useState(false);
  const { by } = chart;
  const parts = batches.flatMap(({ name, unit, good, failed }) => [
    { name, unit, part: 'good' as const, amounts: good },
    { name, unit, part: 'failed' as const, amounts: failed },
  ]);
  const change = mainChange(...byMeasure(parts));
  const shown = isAll ? batches : batches.slice(0, rowsAtFirst);
  return (
    <InsightsSection
      id="insights-batches"
      title={t(`insights.batches.${by}`)}
      sentence={
        'of' in change
          ? t(`insights.batches.${change.of.part}.${change.kind}`, {
              ...{ ...lastTwo(by, t), name: change.of.name },
              now: formatQuantity(change.now, change.of.unit, texts),
              then: formatQuantity(change.then, change.of.unit, texts),
            })
          : describeNoChange(change.kind, by, t)
      }
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
        {(['good', 'failed'] as const).map((part) => (
          <Typography key={part} variant="body2" sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <ChartKey kind={part === 'good' ? 'first' : 'second'} />
            {t(`insights.batches.${part}`)}
          </Typography>
        ))}
      </Box>
      <TrendChart
        {...chart}
        titleId="insights-batches"
        rows={shown.map(({ key, name, unit, good, failed }): ChartRow => {
          const goodText = (i: number): string => formatQuantity(good[i], unit, texts);
          const failedText = (i: number): string => formatQuantity(failed[i], unit, texts);
          return {
            ...{ key, label: name, bars: [good, failed] },
            text: (i) => [goodText(i), ...(failed[i] > 0 ? [texts.t('inventory.batch.failedAmount', { amount: failedText(i) })] : [])].join(', '),
            columns: [
              { label: t('insights.batches.goodOf', { name }), text: goodText },
              { label: t('insights.batches.failedOf', { name }), text: failedText },
            ],
          };
        })}
      />
      {shown.length < batches.length && <ShowAll count={batches.length} onClick={() => setIsAll(true)} />}
    </InsightsSection>
  );
}
