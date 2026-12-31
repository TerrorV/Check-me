import { useState } from 'react';
import Box from '@mui/material/Box';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import { moneyText, sumOf } from '../receipts/money';
import type { PeriodLength } from './client';
import { periodNames } from './insightsFormat';
import { InsightsSection, ShowAll } from './InsightsSection';
import { useInsightsTexts } from './insightsTexts';
import { shareText } from './priceFormat';
import { describeResult, isKnown } from './resultText';
import { round3 } from './shortage';
import type { ProductResult, Spending } from './spending';
import { formatQuantity } from './stockFormat';
import { ChartKey, TrendChart, type ChartRow } from './TrendChart';
import { minPeriods, sum } from './trends';

/** So many products show before "Show all". */
const shownAtFirst = 6;

/** For those who sell: turnover, cost and what is left, per product, and what is not known (InventoryService INV-112). Nothing without sales. */
export function SalesResult({ spending: { starts, products }, by }: { readonly spending: Spending; readonly by: PeriodLength }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [isAll, setIsAll] = useState(false);
  if (products.length === 0) {
    return null;
  }
  const id = 'insights-sales';
  const shown = isAll ? products : products.slice(0, shownAtFirst);
  const sentence = describeResult(products, texts, t);
  return (
    <InsightsSection
      id={id}
      title={t('insights.sales')}
      sentence={sentence}
      how={t('insights.sales.since', { date: texts.formatDate(toDate(starts[0])) })}
    >
      <Typography variant="body2">{t('insights.sales.overview')}</Typography>
      <List disablePadding aria-labelledby={id}>
        {shown.map((product) => (
          <Product key={product.key} {...{ product }} />
        ))}
      </List>
      {shown.length < products.length && <ShowAll count={products.length} onClick={() => setIsAll(true)} />}
      <SalesOverTime spending={{ starts, products: shown }} by={by} titleId={id} />
    </InsightsSection>
  );
}

interface SalesOverTimeProps {
  readonly spending: Pick<Spending, 'starts' | 'products'>;
  readonly by: PeriodLength;
  readonly titleId: string;
}

/** A chart for each product: its cost and what is left of the turnover. Nothing before there are enough periods to compare. */
export function SalesOverTime({ spending: { starts, products }, by, titleId }: SalesOverTimeProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const known = products.filter(isKnown);
  if (starts.length < minPeriods || known.length === 0) {
    return null;
  }
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {t(`insights.read.${by}`)}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
        {(['insights.sales.left', 'insights.cost.cost'] as const).map((key, i) => (
          <Typography key={key} variant="body2" sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <ChartKey kind={i === 0 ? 'first' : 'second'} />
            {t(key)}
          </Typography>
        ))}
      </Box>
      <TrendChart
        titleId={titleId}
        {...{ starts, by }}
        periodText={periodNames(starts, by, t(`insights.current.${by}`), texts)}
        periodLabel={t(`insights.period.${by}`)}
        first={starts.length - 2}
        isLastOpen
        rows={known.map(({ key, name, currency, turnover, cost, left }): ChartRow => {
          const columns = [
            { label: t('insights.sales.turnover'), text: (i: number) => moneyText(turnover[i], currency, texts) },
            { label: t('insights.cost.cost'), text: (i: number) => moneyText(cost[i], currency, texts) },
            { label: t('insights.sales.left'), text: (i: number) => moneyText(left[i], currency, texts) },
          ];
          return {
            ...{ key, label: name },
            // Together they are the turnover, or the cost where that was more.
            bars: [left.map((amount) => Math.max(0, amount)), cost],
            text: (i) => columns.map(({ label, text }) => `${label} ${text(i)}`).join(' · '),
            columns: columns.map(({ label, text }) => ({ label: `${name}: ${label}`, text })),
          };
        })}
      />
    </>
  );
}

/** What was sold of one product, all periods together. */
export function Product({ product }: { readonly product: ProductResult }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const { name, unit, currency } = product;
  const [quantity, unknown] = [round3(sum(product.quantity)), round3(sum(product.unknown))];
  const [turnover, cost, left] = [sumOf(product.turnover), sumOf(product.cost), sumOf(product.left)];
  const money = (amount: number): string => moneyText(amount, currency, texts);
  const amounts = [
    { label: t('insights.sales.turnover'), text: money(turnover) },
    { label: t('insights.cost.cost'), text: money(cost) },
    { label: t('insights.sales.left'), text: turnover === 0 ? money(left) : `${money(left)} (${shareText(left / turnover, texts)})` },
  ];
  return (
    <ListItem disableGutters divider sx={{ display: 'block' }}>
      <Typography sx={{ overflowWrap: 'anywhere' }}>{name}</Typography>
      {quantity > 0 && (
        <>
          <Typography variant="body2" color="text.secondary">
            {t('insights.sales.sold', { amount: formatQuantity(quantity, unit, texts) })}
          </Typography>
          <Box component="dl" sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 3, rowGap: 0.5, m: 0 }}>
            {amounts.map(({ label, text }) => (
              <div key={label}>
                <Typography component="dt" variant="body2" color="text.secondary">
                  {label}
                </Typography>
                <Typography component="dd" variant="body2" sx={{ m: 0 }}>
                  {text}
                </Typography>
              </div>
            ))}
          </Box>
        </>
      )}
      {unknown > 0 && <Typography variant="body2">{t('insights.sales.unknown', { amount: formatQuantity(unknown, unit, texts) })}</Typography>}
    </ListItem>
  );
}
