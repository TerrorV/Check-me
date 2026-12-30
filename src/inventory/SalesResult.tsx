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
  const isKnown = ({ quantity }: ProductResult): boolean => sum(quantity) > 0;
  const shown = isAll ? products : products.slice(0, shownAtFirst);
  const known = shown.filter(isKnown);
  // Never across currencies; today InventoryService has one for all sales.
  const currencies = [...new Set(products.filter(isKnown).map(({ currency }) => currency))];
  const sentence = (currency: string): string => {
    const all = products.filter((product) => product.currency === currency);
    const total = (part: 'turnover' | 'cost' | 'left'): number => sumOf(all.flatMap((product) => product[part]));
    const money = (amount: number): string => moneyText(amount, currency, texts);
    const [said, left] = [{ turnover: money(total('turnover')), cost: money(total('cost')) }, total('left')];
    return left < 0 ? t('insights.sales.loss', { ...said, loss: money(-left) }) : t('insights.sales.sum', { ...said, left: money(left) });
  };
  return (
    <InsightsSection
      id={id}
      title={t('insights.sales')}
      sentence={currencies.length === 0 ? t('insights.sales.none', { madeOf: texts.t('inventory.recipes.madeOf') }) : currencies.map(sentence).join(' ')}
      how={t('insights.sales.since', { date: texts.formatDate(toDate(starts[0])) })}
    >
      <Typography variant="body2">{t('insights.sales.overview')}</Typography>
      <List disablePadding aria-labelledby={id}>
        {shown.map((product) => (
          <Product key={product.key} {...{ product }} />
        ))}
      </List>
      {shown.length < products.length && <ShowAll count={products.length} onClick={() => setIsAll(true)} />}
      {starts.length >= minPeriods && known.length > 0 && (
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
            titleId={id}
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
      )}
    </InsightsSection>
  );
}

function Product({ product }: { readonly product: ProductResult }) {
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
