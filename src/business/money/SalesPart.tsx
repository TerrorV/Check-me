import { useCallback, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import List from '@mui/material/List';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import type { InventoryApi, InventoryFailure } from '../../inventory/client';
import { describeFailure } from '../../inventory/failures';
import { createInsightsApi } from '../../inventory/insightsClient';
import { periodName } from '../../inventory/insightsFormat';
import { InsightsSection } from '../../inventory/InsightsSection';
import { useInsightsTexts } from '../../inventory/insightsTexts';
import { shareText } from '../../inventory/priceFormat';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { describeResult, isKnown } from '../../inventory/resultText';
import { Product, SalesOverTime } from '../../inventory/SalesResult';
import { round3 } from '../../inventory/shortage';
import { readSpending, type ProductResult, type Spending } from '../../inventory/spending';
import { formatQuantity } from '../../inventory/stockFormat';
import { minPeriods, startOfSpan, sum } from '../../inventory/trends';
import { useOnReturn } from '../../inventory/useOnReturn';
import { useTexts } from '../../i18n/context';
import { dayOf } from '../../receipts/day';
import { moneyText, sumOf } from '../../receipts/money';
import { useMoneyTexts } from './moneyTexts';

/** So far back the months go. */
const monthsBack = 12;

type Load = { readonly kind: 'failed'; readonly failure: InventoryFailure } | { readonly kind: 'ready'; readonly spending: Spending };

/** What was sold in one month only; those that were not sold in it are left out. */
function inMonth(products: readonly ProductResult[], index: number): readonly ProductResult[] {
  const only = (amounts: readonly number[]): readonly number[] => [amounts[index] ?? 0];
  return products
    .map((x) => ({ ...x, quantity: only(x.quantity), turnover: only(x.turnover), cost: only(x.cost), left: only(x.left), unknown: only(x.unknown) }))
    .filter((x) => sum(x.quantity) + sum(x.unknown) > 0)
    .sort((a, b) => sumOf(b.turnover) - sumOf(a.turnover) || a.name.localeCompare(b.name));
}

/** What came in for each product, what it cost and what is left, month by month (PLAN.md D32, INV-112). */
export function SalesPart({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const t = useMoneyTexts();
  const say = useInsightsTexts();
  const isWide = useMediaQuery(useTheme().breakpoints.up('md'));
  const insights = useMemo(() => api.insights(createInsightsApi), [api]);
  const [load, setLoad] = useState<Load | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** The first day of the month; null for the current one, also when that is another one by now. */
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void insights.getSpending('month', startOfSpan(dayOf(new Date()), monthsBack, 'month')).then((result) => {
      if (live) {
        // What was read stays when it cannot be read again: whoever comes back to the page sees no error for that.
        setLoad((before) => (result.ok ? { kind: 'ready', spending: readSpending(result.value) } : before?.kind === 'ready' ? before : { kind: 'failed', failure: result }));
      }
    });
    return () => {
      live = false;
    };
  }, [insights, attempt]);
  const again = useCallback(() => setAttempt((n) => n + 1), []);
  useOnReturn(again);

  if (load === null) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('money.sales.loading')} />
      </Box>
    );
  }
  if (load.kind === 'failed') {
    return (
      <Box>
        <ProblemAlert problem={describeFailure(load.failure, texts)} />
        <Button
          onClick={() => {
            setLoad(null);
            again();
          }}
        >
          {texts.t('common.tryAgain')}
        </Button>
      </Box>
    );
  }
  const { starts, products } = load.spending;
  if (products.length === 0) {
    return <Typography>{t('money.sales.nothing')}</Typography>;
  }
  const index = chosen !== null && starts.includes(chosen) ? starts.indexOf(chosen) : starts.length - 1;
  const month = inMonth(products, index);
  return (
    <Stack spacing={3}>
      <TextField select size="small" label={t('money.month')} value={starts[index]} onChange={(e) => setChosen(e.target.value === starts.at(-1) ? null : e.target.value)} sx={{ maxWidth: 280 }}>
        {[...starts].reverse().map((start) => (
          <MenuItem key={start} value={start}>
            {periodName(start, 'month', texts)}
          </MenuItem>
        ))}
      </TextField>
      {month.length === 0 ? (
        <Typography>{t('money.sales.noneThen')}</Typography>
      ) : (
        <InsightsSection id="money-products" title={t('money.sales.products')} sentence={describeResult(month, texts, say)} how={t('money.sales.howCost')}>
          {isWide ? (
            <ProductTable products={month} titleId="money-products" />
          ) : (
            <List disablePadding aria-labelledby="money-products">
              {month.map((product) => (
                <Product key={product.key} product={product} />
              ))}
            </List>
          )}
        </InsightsSection>
      )}
      {starts.length >= minPeriods && products.some(isKnown) && (
        <InsightsSection id="money-time" title={t('money.sales.time')}>
          <SalesOverTime spending={load.spending} by="month" titleId="money-time" />
        </InsightsSection>
      )}
    </Stack>
  );
}

function ProductTable({ products, titleId }: { readonly products: readonly ProductResult[]; readonly titleId: string }) {
  const texts = useTexts();
  const t = useMoneyTexts();
  const say = useInsightsTexts();
  const known = products.filter(isKnown);
  const currencies = [...new Set(known.map(({ currency }) => currency))];
  const cells = (rows: readonly ProductResult[], currency: string) => {
    const [turnover, cost, left] = (['turnover', 'cost', 'left'] as const).map((part) => sumOf(rows.flatMap((row) => row[part])));
    return (
      <>
        <TableCell align="right">{moneyText(turnover, currency, texts)}</TableCell>
        <TableCell align="right">{moneyText(cost, currency, texts)}</TableCell>
        <TableCell align="right">{turnover === 0 ? moneyText(left, currency, texts) : `${moneyText(left, currency, texts)} (${shareText(left / turnover, texts)})`}</TableCell>
      </>
    );
  };
  return (
    <TableContainer>
      <Table size="small" aria-labelledby={titleId}>
        <TableHead>
          <TableRow>
            <TableCell>{t('money.sales.product')}</TableCell>
            <TableCell align="right">{t('money.sales.sold')}</TableCell>
            <TableCell align="right">{say('insights.sales.turnover')}</TableCell>
            <TableCell align="right">{say('insights.cost.cost')}</TableCell>
            <TableCell align="right">{say('insights.sales.left')}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {products.map((product) => {
            const unknown = round3(sum(product.unknown));
            return (
              <TableRow key={product.key}>
                <TableCell component="th" scope="row" sx={{ overflowWrap: 'anywhere' }}>
                  {product.name}
                  {unknown > 0 && (
                    <Typography variant="body2" color="text.secondary">
                      {say('insights.sales.unknown', { amount: formatQuantity(unknown, product.unit, texts) })}
                    </Typography>
                  )}
                </TableCell>
                {isKnown(product) ? (
                  <>
                    <TableCell align="right">{formatQuantity(round3(sum(product.quantity)), product.unit, texts)}</TableCell>
                    {cells([product], product.currency)}
                  </>
                ) : (
                  <TableCell colSpan={4} />
                )}
              </TableRow>
            );
          })}
          {known.length > 1 &&
            currencies.map((currency) => (
              <TableRow key={currency} sx={{ '& > *': { fontWeight: 600 } }}>
                <TableCell component="th" scope="row" colSpan={2}>
                  {t('money.sales.all')}
                </TableCell>
                {cells(
                  known.filter((product) => product.currency === currency),
                  currency,
                )}
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
