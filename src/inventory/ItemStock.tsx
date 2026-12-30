import { useEffect, useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { InventoryApi, InventoryFailure, PeriodLength, StockItem } from './client';
import { describeFailure, isGone } from './failures';
import { createInsightsApi } from './insightsClient';
import { describeTooFew, periodNames } from './insightsFormat';
import { useInsightsTexts } from './insightsTexts';
import { ProblemAlert } from './ProblemAlert';
import { formatQuantity } from './stockFormat';
import { TrendChart } from './TrendChart';
import { readHistory, roughly, type History } from './trends';

interface ItemStockProps {
  readonly api: InventoryApi;
  readonly items: readonly StockItem[];
  readonly by: PeriodLength;
  /** The first day of the first period to show. */
  readonly from: string;
  readonly item: StockItem | null;
  readonly onPick: (item: StockItem | null) => void;
}

/** One item, to be picked here: its stock over time, and how much of it is used in a week. */
export function ItemStock({ api, items, by, from, item, onPick }: ItemStockProps) {
  const { t: general } = useTexts();
  const t = useInsightsTexts();
  return (
    <Stack component="section" spacing={1.5} aria-labelledby="insights-stock">
      <Typography id="insights-stock" variant="subtitle1" component="h2">
        {t('insights.stock')}
      </Typography>
      <Autocomplete
        size="small"
        options={[...items].sort((a, b) => a.name.localeCompare(b.name))}
        value={item}
        onChange={(_, next) => onPick(next)}
        getOptionLabel={({ name }) => name}
        getOptionKey={({ id }) => id}
        isOptionEqualToValue={(option, value) => option.id === value.id}
        renderInput={(params) => <TextField {...params} label={general('inventory.item')} helperText={item === null ? t('insights.stock.ask') : undefined} />}
      />
      {item !== null && <StockOverTime key={`${item.id} ${by} ${from}`} api={api} item={item} by={by} from={from} />}
    </Stack>
  );
}

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly history: History };

function StockOverTime({ api, item, by, from }: Pick<ItemStockProps, 'api' | 'by' | 'from'> & { readonly item: StockItem }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void api.insights(createInsightsApi).getItemHistory(item.id, by).then((result) => {
      if (live) {
        setLoad(result.ok ? { kind: 'ready', history: readHistory(result.value, from) } : { kind: 'failed', failure: result });
      }
    });
    return () => {
      live = false;
    };
  }, [api, item.id, by, from, attempt]);

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
        <CircularProgress aria-label={t('insights.stock.loading')} />
      </Box>
    );
  }
  if (load.kind === 'failed') {
    return isGone(load.failure) ? (
      <Typography role="alert">{texts.t('inventory.itemGone', { name: item.name })}</Typography>
    ) : (
      <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
        <ProblemAlert problem={describeFailure(load.failure, texts)} />
        <Button
          variant="outlined"
          onClick={() => {
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        >
          {texts.t('inventory.tryAgain')}
        </Button>
      </Stack>
    );
  }

  const { starts, stock, unit, averageUsePerWeek } = load.history;
  if (starts.length === 0) {
    return <Typography color="text.secondary">{t('insights.stock.empty')}</Typography>;
  }
  const amount = (quantity: number): string => formatQuantity(quantity, unit, texts);
  const use = averageUsePerWeek === null ? null : roughly(averageUsePerWeek, unit);
  const usage = use === null ? t('insights.stock.useLater') : use.quantity === 0 ? t('insights.stock.unused') : t('insights.stock.use', { amount: formatQuantity(use.quantity, use.unit, texts) });
  const tooFew = describeTooFew(starts, by, texts, t);
  const [then, now] = stock.slice(-2);
  const kind = now === then ? 'same' : now > then ? 'more' : 'less';
  const highest = Math.max(...stock);
  return (
    <Stack spacing={1.5}>
      <Typography>{usage}</Typography>
      {tooFew !== null ? (
        <Typography color="text.secondary">{tooFew}</Typography>
      ) : (
        <>
          <Typography id="insights-stock-chart" variant="subtitle2" component="h3" sx={{ overflowWrap: 'anywhere' }}>
            {t(`insights.stock.${by}`, { name: item.name })}
          </Typography>
          {highest <= 0 ? (
            <Typography color="text.secondary">{t('insights.stock.nothing')}</Typography>
          ) : (
            <>
              <Typography>{t(`insights.stock.${kind}.${by}`, { now: amount(now), then: amount(then) })}</Typography>
              <TrendChart
                titleId="insights-stock-chart"
                starts={starts}
                by={by}
                rows={[
                  {
                    ...{ key: 'stock', label: null, bars: [stock] },
                    text: (i) => amount(stock[i]),
                    columns: [{ label: texts.t('inventory.stock.amount'), text: (i) => amount(stock[i]) }],
                  },
                ]}
                periodText={periodNames(starts, by, t('insights.now'), texts)}
                periodLabel={t(`insights.period.${by}`)}
                first={starts.length - 1}
                isLastOpen={false}
                highest={amount(highest)}
              />
            </>
          )}
        </>
      )}
    </Stack>
  );
}
