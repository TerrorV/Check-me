import { useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CircularProgress from '@mui/material/CircularProgress';
import Link from '@mui/material/Link';
import List from '@mui/material/List';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { documentsHash } from '../account/route';
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import type { InventoryApi, ItemForecast } from './client';
import { describeFailure, isUnsupported } from './failures';
import { ForecastEntry, ForecastRow } from './ForecastRow';
import { isEstimated, isSoon, isWanted } from './forecast';
import { NoticeAlert, type Notice } from './NoticeAlert';
import { ProblemAlert } from './ProblemAlert';
import { wantsQuestions } from './questions';
import type { HouseholdList } from './shoppingList';
import { StillHaveQuestion } from './StillHaveQuestion';
import { useOutlook } from './useOutlook';

interface ForecastScreenProps {
  readonly api: InventoryApi;
  /** Null without accounts. */
  readonly householdId: string | null;
  /** The household's open lists, null while they are not known; undefined without accounts. */
  readonly lists: readonly HouseholdList[] | null | undefined;
}

/** The estimates can be read before the lists are known; once they are, it shows what is on them. */
const notKnown: readonly HouseholdList[] = [];

interface PartProps {
  readonly id: string;
  readonly title: string;
  readonly children: ReactNode;
}

function Part({ id, title, children }: PartProps) {
  return (
    <section aria-labelledby={id}>
      <Typography id={id} variant="subtitle1" component="h2">
        {title}
      </Typography>
      <Card variant="outlined">
        <List disablePadding aria-labelledby={id}>
          {children}
        </List>
      </Card>
    </section>
  );
}

/** "Probably running out" (PLAN.md D33): every estimate, what was put off or switched off, and the question of the day. */
export function ForecastScreen({ api, householdId, lists }: ForecastScreenProps) {
  const texts = useTexts();
  const { t } = texts;
  const [notice, setNotice] = useState<Notice | null>(null);
  const outlook = useOutlook(api, lists === null ? notKnown : lists, isWanted, setNotice);
  const { load } = outlook;

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('inventory.forecast.loading')} />
      </Box>
    );
  }
  if (load.kind === 'failed') {
    return (
      <Stack spacing={2} sx={{ p: 2, alignItems: 'flex-start' }}>
        {isUnsupported(load.failure) ? (
          <ProblemAlert severity="info" problem={{ text: t('inventory.forecast.unsupported') }} />
        ) : (
          <>
            <ProblemAlert problem={describeFailure(load.failure, texts)} />
            <Button variant="outlined" onClick={outlook.retry}>
              {t('inventory.tryAgain')}
            </Button>
          </>
        )}
      </Stack>
    );
  }

  const { items } = load.outlook;
  const ask = wantsQuestions(householdId) ? load.outlook.ask : null;
  const wanted = items.filter(isWanted);
  const soon = wanted.filter(isSoon);
  const later = wanted.filter((item) => !isSoon(item));
  const putOff = items.filter((item) => !item.off && item.snoozedUntil !== null);
  const off = items.filter((item) => item.off);
  const unknown = items.filter((item) => !isEstimated(item)).length;

  const again = (item: ItemForecast, i: number, all: readonly ItemForecast[]) => (
    <ForecastEntry
      key={item.key}
      itemId={item.itemId}
      divider={i < all.length - 1}
      text={
        <ListItemText
          primary={item.name}
          secondary={item.snoozedUntil !== null && !item.off ? t('inventory.forecast.until', { date: texts.formatDate(toDate(item.snoozedUntil)) }) : undefined}
          sx={{ overflowWrap: 'anywhere' }}
        />
      }
    >
      <Button disabled={outlook.isBusy} aria-label={`${t('inventory.forecast.again')}: ${item.name}`} onClick={() => void outlook.showAgain(item)}>
        {t('inventory.forecast.again')}
      </Button>
    </ForecastEntry>
  );

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && <NoticeAlert notice={notice} onClose={() => setNotice(null)} />}
      <Typography color="text.secondary">{t(wanted.length > 0 ? 'inventory.forecast.intro' : 'inventory.forecast.empty')}</Typography>
      {ask !== null && (
        <Card variant="outlined">
          <StillHaveQuestion ask={ask} outlook={outlook} />
        </Card>
      )}
      {wanted.length > 0 && !outlook.hasList && lists !== null && (
        <Typography color="text.secondary">
          {t('inventory.basket.noList')} <Link href={documentsHash}>{t('account.documents')}</Link>
        </Typography>
      )}
      {soon.length > 0 && (
        <Part id="forecast-soon" title={t('inventory.forecast.soon')}>
          {soon.map((item, i) => (
            <ForecastRow key={item.key} item={item} outlook={outlook} canBeEnough divider={i < soon.length - 1} />
          ))}
        </Part>
      )}
      {later.length > 0 && (
        <Part id="forecast-later" title={t('inventory.forecast.later')}>
          {later.map((item, i) => (
            <ForecastRow key={item.key} item={item} outlook={outlook} canBeEnough={false} divider={i < later.length - 1} />
          ))}
        </Part>
      )}
      {putOff.length > 0 && (
        <Part id="forecast-put-off" title={t('inventory.forecast.enough')}>
          {putOff.map(again)}
        </Part>
      )}
      {off.length > 0 && (
        <Part id="forecast-off" title={t('inventory.forecast.isOff')}>
          {off.map(again)}
        </Part>
      )}
      {unknown > 0 && (
        <Typography variant="body2" color="text.secondary">
          {t('inventory.forecast.unknown', { count: unknown })}
        </Typography>
      )}
    </Stack>
  );
}
