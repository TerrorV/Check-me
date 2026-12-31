import { useMemo, type ReactElement } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Household } from '../../account/api';
import { useAccount } from '../../account/useAccount';
import type { InventoryApi } from '../../inventory/client';
import { formatExpiry } from '../../inventory/expiry';
import { describeFailure } from '../../inventory/failures';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { itemName } from '../../inventory/recordFormat';
import { formatQuantity, formatWhen } from '../../inventory/stockFormat';
import { useTexts } from '../../i18n/context';
import { dayOf } from '../../receipts/day';
import { moneyText } from '../../receipts/money';
import type { BusinessSession } from '../BusinessSession';
import { amountText } from '../counter/amountText';
import type { Counter } from '../counter/Counter';
import type { SalesOutbox } from '../counter/SalesOutbox';
import { NothingYet, StockState } from '../counter/StockState';
import { useStockPage } from '../counter/useStockPage';
import { itemHash, placeHash } from '../places';
import { useBusinessTexts } from '../texts';
import type { Trade } from '../trades';
import { lowItems, nextToMake, soonItems, type Day, type NextToMake } from './day';
import { DayCard, DayRow, DayRows } from './DayCard';
import { useDayTexts } from './dayTexts';
import { RunningLow, ToBuy } from './ToBuy';
import { useDay } from './useDay';

interface TodayPageProps {
  readonly session: BusinessSession;
  readonly business: Household;
  readonly trade: Trade;
  readonly api: InventoryApi;
  readonly counter: Counter;
  readonly outbox: SalesOutbox;
}

/** How the day goes (PLAN.md D35): sold, made, what to make next, what to buy and what to use soon. Staff see the same without money. */
export function TodayPage({ session, business, trade, api, counter, outbox }: TodayPageProps) {
  const texts = useTexts();
  const { t: own } = useBusinessTexts();
  const t = useDayTexts();
  const seesPrices = business.role !== 'staff';
  const state = useAccount(counter);
  const { sales } = useAccount(outbox);
  useStockPage(counter);
  const { known, failure, again } = useDay({ api, counter, outbox, seesPrices });
  const { stock, sold } = state;
  const today = known?.day.day ?? dayOf(new Date());
  const waiting = useMemo(() => sales.filter(({ place }) => place === business.id), [sales, business.id]);
  const isWaiting = waiting.some(({ isUndone, refusal }) => isUndone !== true && refusal === undefined);
  const lists = useMemo(() => {
    const runsOut: Day['runsOut'] = known?.day.runsOut ?? new Map<number, string>();
    const items = counter.left([], waiting);
    const recipes = stock?.recipes ?? [];
    return { items, next: nextToMake(items, recipes, runsOut, today), low: lowItems(items, recipes, runsOut, sold, today), soon: soonItems(items, today) };
  }, [counter, stock, sold, waiting, known, today]);

  if (stock !== null && stock.items.length === 0 && (known === null || known.day.sold.length === 0)) {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <StockState counter={counter} state={state} />
        <Typography>{own('business.today.text')}</Typography>
        <NothingYet business={business} place="sell" trade={trade} />
      </Stack>
    );
  }

  const isStaleDay = known !== null && known.day.day !== dayOf(new Date());
  const unread = (): ReactElement | null => {
    if (failure === null) {
      return null;
    }
    // The products say already that there is no connection.
    if (known !== null && (failure.status === 0 || failure.status >= 500)) {
      return <Alert severity="info">{t('day.old', { when: formatWhen(known.at, texts) })}</Alert>;
    }
    return (
      <Box>
        <ProblemAlert problem={{ ...describeFailure(failure, texts), text: `${t('day.unread')} ${describeFailure(failure, texts).text}` }} />
        <Button onClick={again}>{own('common.tryAgain')}</Button>
      </Box>
    );
  };
  const noneYet = (text: string): ReactElement => <Typography color="text.secondary">{text}</Typography>;
  const stillReading = failure === null ? <CircularProgress size={24} aria-label={t('day.loading')} /> : noneYet(t('day.unread'));

  const soldCard = (day: Day): ReactElement => (
    <>
      {day.turnover !== null && day.sold.length > 0 && (day.turnover.amount > 0 || !day.turnover.isComplete) && (
        <Typography>{t(day.turnover.isComplete ? 'day.sold.for' : 'day.sold.atLeast', { amount: moneyText(day.turnover.amount, day.turnover.currency, texts) })}</Typography>
      )}
      {day.sold.length === 0 ? (
        noneYet(t('day.sold.none'))
      ) : (
        <DayRows>
          {day.sold.map(({ itemId, name, quantity, unit, turnover, unpriced = 0 }) => (
            <DayRow
              key={`${itemId} ${unit}`}
              name={name}
              notes={[
                ...(day.turnover !== null && turnover != null ? [moneyText(turnover, day.turnover.currency, texts)] : []),
                ...(day.turnover !== null && unpriced > 0 ? [t('day.sold.unpriced', { amount: amountText(unpriced, unit, texts) })] : []),
              ]}
              end={amountText(quantity, unit, texts)}
            />
          ))}
        </DayRows>
      )}
    </>
  );
  const madeCard = (day: Day): ReactElement =>
    day.made.length === 0 ? (
      noneYet(t('day.made.none'))
    ) : (
      <DayRows>
        {day.made.map(({ itemId, name, good, failed, unit }) => (
          <DayRow
            key={`${itemId} ${unit}`}
            name={name}
            notes={failed > 0 ? [t('day.made.failed', { amount: amountText(failed, unit, texts) })] : []}
            end={amountText(good, unit, texts)}
          />
        ))}
      </DayRows>
    );
  const nextNotes = ({ item, recipe, runsOutOn, canMake, missing }: NextToMake): readonly string[] => [
    item.amount <= 0 ? own('business.stock.none') : own('business.stock.left', { amount: amountText(item.amount, item.baseUnit, texts) }),
    ...(item.reorderThreshold !== null && item.reorderThreshold > 0 && item.amount <= item.reorderThreshold
      ? [t('day.next.keep', { amount: amountText(item.reorderThreshold, item.baseUnit, texts) })]
      : []),
    ...(runsOutOn !== null ? [t('day.next.lasts', { date: formatExpiry(runsOutOn, texts) })] : []),
    ...(missing.length > 0
      ? [
          own('business.make.need', {
            amount: amountText(recipe.product?.quantity ?? 1, recipe.product?.unit ?? '', texts),
            items: texts.formatList(missing.map((line) => own('business.make.of', { amount: formatQuantity(line.quantity, line.unit, texts), name: itemName(line.itemId, lists.items, texts) }))),
          }),
        ]
      : canMake !== null
        ? [own('business.make.enoughFor', { amount: amountText(canMake, item.baseUnit, texts) })]
        : []),
  ];
  const isAnythingMade = stock?.recipes.some(({ product }) => product?.mode === 'forStock') === true;

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <StockState counter={counter} state={state} />
      {state.failure === null || known === null ? unread() : null}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, alignItems: 'start' }}>
        <DayCard title={t('day.sold')}>
          {known === null || isStaleDay ? stillReading : soldCard(known.day)}
          {isWaiting && (
            <Typography variant="body2" color="text.secondary">
              {t('day.sold.waiting')}
            </Typography>
          )}
          <Box>
            <Button component="a" href={placeHash('sell')}>
              {t('day.sell')}
            </Button>
          </Box>
        </DayCard>
        <DayCard title={t('day.made')}>
          {known === null || isStaleDay ? stillReading : madeCard(known.day)}
          <Box>
            <Button component="a" href={placeHash('make')}>
              {t('day.make')}
            </Button>
          </Box>
        </DayCard>
        {stock !== null && (
          <>
            <DayCard title={t('day.next')}>
              {lists.next.length === 0 ? (
                noneYet(t(isAnythingMade ? 'day.next.none' : 'day.next.nothing'))
              ) : (
                <DayRows>
                  {lists.next.map((next) => (
                    <DayRow key={next.item.id} name={next.item.name} href={placeHash('make')} notes={nextNotes(next)} />
                  ))}
                </DayRows>
              )}
            </DayCard>
            <DayCard title={t('day.buy')}>
              {lists.low.length === 0 ? noneYet(t('day.buy.none')) : seesPrices ? <ToBuy session={session} business={business} low={lists.low} /> : <RunningLow low={lists.low} />}
            </DayCard>
            <DayCard title={t('day.soon')}>
              {lists.soon.length === 0 ? (
                noneYet(t('day.soon.none'))
              ) : (
                <DayRows>
                  {lists.soon.map(({ itemId, itemName: name, unit, dates, locations }) => (
                    <DayRow
                      key={itemId}
                      name={name}
                      href={itemHash(itemId)}
                      notes={[
                        ...dates.map(({ expiresAt, amount }) => `${formatQuantity(amount, unit, texts)} · ${texts.t('inventory.expiry.until', { date: formatExpiry(expiresAt, texts) })}`),
                        ...(locations.length > 0 ? [texts.t('inventory.keptIn', { locations: locations.map((place) => place.name).join(', ') })] : []),
                      ]}
                    />
                  ))}
                </DayRows>
              )}
            </DayCard>
          </>
        )}
      </Box>
    </Stack>
  );
}
