import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import { moneyText, sumOf } from '../receipts/money';
import { newId } from '../store/newId';
import type { InventoryApi, InventoryFailure, InventoryResult, StockItem } from './client';
import { describeFailure, isUnsupported } from './failures';
import { createInsightsApi, type InsightsApi, type Receipt, type ReceiptSummary } from './insightsClient';
import { describeNoChange, describeTooFew, lastTwo, periodNames } from './insightsFormat';
import { InsightsSection, PeriodChoice, ShowAll, type Periods } from './InsightsSection';
import { useInsightsTexts } from './insightsTexts';
import { PriceChanges } from './PriceChanges';
import { ProblemAlert } from './ProblemAlert';
import { PurchaseDialog } from './PurchaseDialog';
import { ReceiptDialog } from './ReceiptDialog';
import { toRequest } from './receiptDraft';
import { ReceiptList } from './ReceiptList';
import { SalesResult } from './SalesResult';
import { ShareTable, type ShareRow } from './ShareTable';
import { lastMonths, readSpending, type CurrencySpending, type Spending } from './spending';
import { TrendChart } from './TrendChart';
import { dayOf, mainChange, minPeriods, periodAfter, startOfSpan } from './trends';

/** So many shops have a row before "Show all". */
const rowsAtFirst = 6;

interface Data {
  readonly spending: Spending;
  /** By month, for this month and the last. */
  readonly months: Spending;
  readonly items: readonly StockItem[];
  /** Newest first, as far as they were asked for. */
  readonly receipts: readonly ReceiptSummary[];
  readonly receiptCount: number;
}

type Load = { readonly kind: 'failed'; readonly failure: InventoryFailure } | { readonly kind: 'ready'; readonly data: Data };

async function read(api: InventoryApi, insights: InsightsApi, { by, months }: Periods, pages: number): Promise<Load> {
  const today = dayOf(new Date());
  const [spending, byMonth, items, ...receipts] = await Promise.all([
    insights.getSpending(by, startOfSpan(today, months, by)),
    by === 'month' ? null : insights.getSpending('month', periodAfter(today, -1, 'month')),
    api.getItems(),
    ...Array.from({ length: pages }, (_, i) => insights.getReceipts(i + 1)),
  ]);
  const failure = [spending, byMonth, items, ...receipts].find((result): result is InventoryFailure => result !== null && !result.ok);
  if (failure !== undefined || !spending.ok || !items.ok || byMonth?.ok === false) {
    return { kind: 'failed', failure: failure as InventoryFailure };
  }
  const read = readSpending(spending.value);
  return {
    kind: 'ready',
    data: {
      ...{ spending: read, months: byMonth === null ? read : readSpending(byMonth.value), items: items.value },
      // One that was saved between two pages moves another to the next page too.
      receipts: [...new Map(receipts.flatMap((page) => (page.ok ? page.value.receipts.map((x) => [x.id, x] as const) : []))).values()],
      receiptCount: receipts.reduce((count, page) => (page.ok ? page.value.count : count), 0),
    },
  };
}

type Notice =
  | { readonly kind: 'said'; readonly text: string }
  /** `key`: with the same one it is saved once, however often it is tried. */
  | { readonly kind: 'deleted'; readonly receipt: Receipt; readonly key: string; readonly problem: string | null };

interface SpendingViewProps {
  readonly api: InventoryApi;
  /** What is left of the sales stands on a page of its own. */
  readonly withoutSales?: boolean;
  /** Another one: a receipt was saved beside this page, and it is read again. */
  readonly version?: number;
}

/** "Spending" (PLAN.md D32): what the scanned receipts say was paid, and the receipts themselves. */
export function SpendingView({ api, withoutSales = false, version = 0 }: SpendingViewProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const insights = useMemo(() => api.insights(createInsightsApi), [api]);
  const [periods, setPeriods] = useState<Periods>({ by: 'month', months: 6 });
  const [pages, setPages] = useState(1);
  /** Null while it is being read. After a change here the earlier data stays until there is new. */
  const [load, setLoad] = useState<Load | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [receiptId, setReceiptId] = useState<number | null>(null);
  const [isEntering, setIsEntering] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    let live = true;
    void read(api, insights, periods, pages).then((result) => {
      if (live) {
        setLoad(result);
      }
    });
    return () => {
      live = false;
    };
  }, [api, insights, periods, pages, attempt, version]);

  const refresh = (): void => setAttempt((n) => n + 1);
  const reload = (): void => {
    setLoad(null);
    refresh();
  };

  const nameOf = ({ total, currency, shop }: ReceiptSummary): string => {
    const amount = moneyText(total, currency, texts);
    return shop === null ? amount : t('insights.receipt.what', { amount, shop });
  };

  const restore = async (deleted: Extract<Notice, { kind: 'deleted' }>): Promise<void> => {
    setRestoring(true);
    const result: InventoryResult<unknown> = await api.createReceipt(toRequest(deleted.receipt), deleted.key);
    setRestoring(false);
    // Somebody scanned it again meanwhile: it is back as well.
    if (result.ok || result.code === 'receipt-exists') {
      setNotice({ kind: 'said', text: t('insights.receipt.restored', { what: nameOf(deleted.receipt) }) });
      refresh();
    } else {
      setNotice({ ...deleted, problem: describeFailure(result, texts).text });
    }
  };

  if (load?.kind === 'failed' && isUnsupported(load.failure)) {
    return (
      <Alert severity="info" sx={{ m: 2 }}>
        {t('insights.spending.unsupported')}
      </Alert>
    );
  }

  const data = load?.kind === 'ready' ? load.data : null;
  return (
    <>
      <Stack spacing={3} sx={{ p: 2 }}>
        <PeriodChoice
          value={periods}
          onChange={(next) => {
            setLoad(null);
            setPeriods(next);
          }}
        />
        <Typography variant="body2" color="text.secondary">
          {t('insights.spending.only')}
        </Typography>
        {load?.kind === 'failed' && (
          <>
            <ProblemAlert problem={describeFailure(load.failure, texts)} />
            <Box>
              <Button variant="outlined" onClick={reload}>
                {texts.t('inventory.tryAgain')}
              </Button>
            </Box>
          </>
        )}
        {load === null && (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress aria-label={t('insights.spending.loading')} />
          </Box>
        )}
        {data !== null &&
          (data.receiptCount === 0 ? (
            <>
              <Typography>{t('insights.spending.empty')}</Typography>
              {!withoutSales && <SalesResult spending={data.spending} by={periods.by} />}
            </>
          ) : (
            <>
              <Totals data={data} by={periods.by} />
              {!withoutSales && <SalesResult spending={data.spending} by={periods.by} />}
              <PriceChanges spending={data.spending} onOpen={setReceiptId} />
              <ReceiptList receipts={data.receipts} hasMore={data.receipts.length < data.receiptCount} onMore={() => setPages(pages + 1)} onOpen={setReceiptId} />
            </>
          ))}
        {data !== null && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {data.items.length > 0 && (
              <Button variant="outlined" startIcon={<AddRounded />} onClick={() => setIsEntering(true)}>
                {t('insights.purchase.enter')}
              </Button>
            )}
            <Button onClick={reload}>{texts.t('inventory.refresh')}</Button>
          </Box>
        )}
        {data !== null && receiptId !== null && (
          <ReceiptDialog
            {...{ api, receiptId, items: data.items }}
            onSaved={() => {
              setReceiptId(null);
              setNotice({ kind: 'said', text: t('insights.receipt.saved') });
              refresh();
            }}
            onDeleted={(receipt) => {
              setReceiptId(null);
              setNotice({ kind: 'deleted', receipt, key: newId(), problem: null });
              refresh();
            }}
            onClose={(isStale) => {
              setReceiptId(null);
              if (isStale) {
                refresh();
              }
            }}
          />
        )}
        {data !== null && isEntering && (
          <PurchaseDialog
            api={insights}
            item={null}
            items={data.items}
            onSaved={({ name }) => {
              setIsEntering(false);
              setNotice({ kind: 'said', text: t('insights.purchase.saved', { name }) });
            }}
            onClose={() => setIsEntering(false)}
          />
        )}
      </Stack>
      {/* Not in the stack, which takes away the margin that keeps it above the bar of a phone. */}
      {notice !== null && (
        <Snackbar
          key={notice.kind === 'said' ? notice.text : `${notice.key} ${notice.problem === null}`}
          open
          // What was not restored would be lost with the message.
          autoHideDuration={notice.kind === 'deleted' && (notice.problem !== null || restoring) ? null : 10_000}
          onClose={(_, reason) => reason !== 'clickaway' && !restoring && setNotice(null)}
          message={
            notice.kind === 'said'
              ? notice.text
              : notice.problem === null
                ? t('insights.receipt.deleted', { what: nameOf(notice.receipt) })
                : t('insights.receipt.notRestored', { what: nameOf(notice.receipt), reason: notice.problem })
          }
          action={
            notice.kind === 'deleted' && (
              <>
                <Button color="inherit" size="small" disabled={restoring} onClick={() => void restore(notice)}>
                  {texts.t(notice.problem === null ? 'inventory.undo' : 'inventory.tryAgain')}
                </Button>
                {notice.problem !== null && (
                  <Button color="inherit" size="small" disabled={restoring} onClick={() => setNotice(null)}>
                    {texts.t('common.close')}
                  </Button>
                )}
              </>
            )
          }
          slotProps={{ content: { sx: { overflowWrap: 'anywhere' } } }}
        />
      )}
    </>
  );
}

type OfPeriods = Pick<Periods, 'by'>;

/** What was paid, one currency below the other: nothing is converted or added. */
function Totals({ data: { spending, months }, by }: { readonly data: Data } & OfPeriods) {
  const t = useInsightsTexts();
  const { currencies } = spending;
  if (currencies.length === 0) {
    return <Typography>{t('insights.spending.nothing')}</Typography>;
  }
  return (
    <>
      {currencies.length > 1 && <Typography>{t('insights.spending.currencies')}</Typography>}
      {currencies.map((x) => (
        <CurrencyTotals key={x.currency} {...{ spending, months, by }} of={x} isAlone={currencies.length === 1} />
      ))}
    </>
  );
}

interface CurrencyTotalsProps extends OfPeriods {
  readonly spending: Spending;
  readonly months: Spending;
  readonly of: CurrencySpending;
  readonly isAlone: boolean;
}

function CurrencyTotals({ spending: { starts }, months, by, of: { currency, paid, receipts, shops, groups }, isAlone }: CurrencyTotalsProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [isAll, setIsAll] = useState(false);
  const id = (part: string): string => `insights-spending-${part}-${currency}`;
  const level = isAlone ? 'h2' : 'h3';
  const money = (amount: number): string => moneyText(amount, currency, texts);
  const change = mainChange([{ amounts: paid }]);
  const since = t('insights.spending.since', { date: texts.formatDate(toDate(starts[0])) });
  const rows = <Name,>(shares: readonly { readonly name: Name; readonly paid: number }[], nameOf: (name: Name) => string, count = shares.length): ShareRow[] => {
    const whole = shares.reduce((sum, x) => sum + Math.max(0, x.paid), 0);
    return shares.slice(0, count).map((x) => ({ key: String(x.name), name: nameOf(x.name), share: whole === 0 ? 0 : x.paid / whole, text: money(x.paid) }));
  };
  const parts = (
    <>
      <MonthsCompared {...{ months, currency }} />
      <InsightsSection
        id={id('chart')}
        level={level}
        title={t(`insights.spending.${by}`)}
        sentence={
          describeTooFew(starts, by, texts, t) ??
          ('of' in change
            ? t(change.kind === 'more' ? 'insights.spending.up' : 'insights.spending.down', { ...lastTwo(by, t), now: money(change.now), then: money(change.then) })
            : describeNoChange(change.kind, by, t))
        }
        how={starts.length >= minPeriods ? t(`insights.read.${by}`) : undefined}
      >
        {starts.length >= minPeriods && (
          <TrendChart
            titleId={id('chart')}
            {...{ starts, by }}
            periodText={periodNames(starts, by, t(`insights.current.${by}`), texts)}
            periodLabel={t(`insights.period.${by}`)}
            // The last period that is over, which the sentence is about.
            first={starts.length - 2}
            isLastOpen
            rows={[
              {
                ...{ key: 'paid', label: null, bars: [paid] },
                text: (i) => `${money(paid[i])} · ${t('insights.spending.receipts', { count: receipts[i] })}`,
                columns: [
                  { label: t('insights.spending.paid'), text: (i) => money(paid[i]) },
                  { label: t('insights.receipts'), text: (i) => texts.formatNumber(receipts[i]) },
                ],
              },
            ]}
            highest={money(Math.max(...paid))}
          />
        )}
      </InsightsSection>
      {shops.length > 0 && (
        <InsightsSection id={id('shops')} level={level} title={t('insights.spending.shops')} how={since}>
          <ShareTable
            titleId={id('shops')}
            columns={[t('insights.spending.shop'), t('insights.spending.paid')]}
            rows={rows(shops, (name) => name ?? t('insights.spending.shopUnknown'), isAll ? undefined : rowsAtFirst)}
          />
          {!isAll && shops.length > rowsAtFirst && <ShowAll count={shops.length} onClick={() => setIsAll(true)} />}
        </InsightsSection>
      )}
      {groups !== null && groups.length > 0 && (
        <InsightsSection id={id('groups')} level={level} title={t('insights.spending.groups')} how={since}>
          <ShareTable
            titleId={id('groups')}
            columns={[t('insights.spending.group'), t('insights.spending.paid')]}
            rows={rows(groups, (name) =>
              name === 'other' ? t('insights.spending.other') : texts.t(name === 'unsorted' ? 'inventory.basket.unsorted' : `inventory.basket.group.${name}`),
            )}
          />
        </InsightsSection>
      )}
    </>
  );
  return isAlone ? (
    parts
  ) : (
    <Stack component="section" spacing={3} aria-labelledby={id('title')}>
      <Typography id={id('title')} variant="h6" component="h2">
        {currency}
      </Typography>
      {parts}
    </Stack>
  );
}

/** This month against all of the last one. */
function MonthsCompared({ months, currency }: { readonly months: Spending; readonly currency: string }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const money = (amount: number): string => moneyText(amount, currency, texts);
  const { now, before } = lastMonths(months, currency);
  const sentence = (): string => {
    if (before === null) {
      return t('insights.spending.first');
    }
    if (now.receipts === 0 && before.receipts === 0) {
      return t('insights.spending.neither');
    }
    const more = sumOf([now.paid, -before.paid]);
    return more === 0 ? t('insights.spending.same') : t(more > 0 ? 'insights.spending.more' : 'insights.spending.less', { amount: money(Math.abs(more)) });
  };
  return (
    <div>
      <Box component="dl" sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 4, rowGap: 1, m: 0, mb: 1 }}>
        {[{ key: 'now', label: t('insights.current.month'), of: now }, ...(before === null ? [] : [{ key: 'before', label: t('insights.spending.lastMonth'), of: before }])].map(({ key, label, of }) => (
          <div key={key}>
            <Typography component="dt" variant="body2" color="text.secondary">
              {label}
            </Typography>
            <Typography component="dd" variant={key === 'now' ? 'h5' : 'h6'} sx={{ m: 0 }}>
              {money(of.paid)}
            </Typography>
            <Typography component="dd" variant="body2" color="text.secondary" sx={{ m: 0 }}>
              {t('insights.spending.receipts', { count: of.receipts })}
            </Typography>
          </div>
        ))}
      </Box>
      <Typography>{sentence()}</Typography>
    </div>
  );
}
