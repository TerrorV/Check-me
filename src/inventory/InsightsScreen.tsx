import { useEffect, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { BasketWeek, InventoryApi, InventoryFailure, PeriodLength, StockItem } from './client';
import { describeFailure, isUnsupported } from './failures';
import { describeNoChange, describeTooFew, lastTwo, periodNames } from './insightsFormat';
import { itemOfInsights } from './insightsRoute';
import { useInsightsTexts } from './insightsTexts';
import { ItemStock } from './ItemStock';
import { OftenTable } from './OftenTable';
import { ProblemAlert } from './ProblemAlert';
import { formatQuantity } from './stockFormat';
import { ChartKey, TrendChart, type ChartRow } from './TrendChart';
import { boughtMostOften, byMeasure, dayOf, groupLines, mainChange, minPeriods, readTrends, startOfSpan, sum, weeksFrom, weeksSince, type Trends } from './trends';

const periodLengths: readonly PeriodLength[] = ['week', 'month'];
const spans = [3, 6, 12] as const;
type Months = (typeof spans)[number];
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
  const [trends, basket, groups, items] = await Promise.all([api.getTrends(by, from), api.getBasket(weeksFrom(from, today)), api.getBasketEnabled(), api.getItems()]);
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

/**
 * "Insights" (PLAN.md D31): what was bought, sold and made over weeks or months, and the stock of an item. Read only, from what is
 * recorded anyway.
 */
export function InsightsScreen({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [by, setBy] = useState<PeriodLength>('week');
  const [months, setMonths] = useState<Months>(3);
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

  const choice = { size: 'small', exclusive: true, color: 'primary' } as const;
  return (
    <Stack spacing={3} sx={{ p: 2 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        <ToggleButtonGroup
          {...choice}
          aria-label={t('insights.by')}
          value={by}
          onChange={(_, next: PeriodLength | null) => {
            if (next !== null) {
              setLoad(null);
              setBy(next);
            }
          }}
        >
          {periodLengths.map((x) => (
            <ToggleButton key={x} value={x} sx={{ textTransform: 'none' }}>
              {t(`insights.by.${x}`)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <ToggleButtonGroup
          {...choice}
          aria-label={t('insights.span')}
          value={months}
          onChange={(_, next: Months | null) => {
            if (next !== null) {
              setLoad(null);
              setMonths(next);
            }
          }}
        >
          {spans.map((x) => (
            <ToggleButton key={x} value={x} sx={{ textTransform: 'none' }}>
              {t('insights.span.months', { count: x })}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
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

interface SectionProps {
  readonly id: string;
  readonly title: string;
  /** What changed most, or what stands out. */
  readonly sentence?: string;
  /** What is counted. */
  readonly how?: string;
  readonly children: ReactNode;
}

function Section({ id, title, sentence, how, children }: SectionProps) {
  return (
    <Stack component="section" spacing={1.5} aria-labelledby={id}>
      <div>
        <Typography id={id} variant="subtitle1" component="h2">
          {title}
        </Typography>
        {sentence !== undefined && <Typography sx={{ overflowWrap: 'anywhere' }}>{sentence}</Typography>}
        {how !== undefined && (
          <Typography variant="body2" color="text.secondary">
            {how}
          </Typography>
        )}
      </div>
      {children}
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
      <Section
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
      </Section>
      {hasGroups && <FoodGroups weeks={weeks} chart={chart} />}
      {often.length > 0 && (
        <Section id="insights-often" title={t('insights.often')} sentence={t('insights.often.first', { name: often[0].name, count: often[0].weeks, all: weeks.length })}>
          <OftenTable titleId="insights-often" products={often} weeks={weeks.length} />
        </Section>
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
    <Section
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
    </Section>
  );
}

/** A button for the products that have no row yet. */
function ShowAll({ count, onClick }: { readonly count: number; readonly onClick: () => void }) {
  const t = useInsightsTexts();
  return (
    <Box>
      <Button onClick={onClick}>{t('insights.showAll', { count })}</Button>
    </Box>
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
    <Section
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
    </Section>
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
    <Section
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
    </Section>
  );
}
