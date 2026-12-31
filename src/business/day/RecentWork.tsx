import { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Household, Me, Member } from '../../account/api';
import type { Batch, InventoryApi, Sale, StockItem } from '../../inventory/client';
import { describeWhat } from '../../inventory/recordFormat';
import { formatWhen } from '../../inventory/stockFormat';
import { useOnReturn } from '../../inventory/useOnReturn';
import { useTexts } from '../../i18n/context';
import type { BusinessSession } from '../BusinessSession';
import { lastHash } from '../places';
import { useBusinessTexts } from '../texts';
import { useDayTexts } from './dayTexts';
import { isUndone, keyOf, madeAt, recentWork } from './recent';

/** So many of each person show here; all of them are under the last sales. */
const shownOfEach = 3;

interface RecentWorkProps {
  readonly session: BusinessSession;
  readonly me: Me;
  readonly business: Household;
  readonly api: InventoryApi;
}

interface Known {
  readonly members: readonly Member[];
  readonly sales: readonly Sale[];
  readonly batches: readonly Batch[];
  readonly items: readonly StockItem[];
  readonly at: number;
}

/** Who sold and made what in the last seven days. Without a word about money: staff see it too. */
export function RecentWork({ session, me, business, api }: RecentWorkProps) {
  const texts = useTexts();
  const { t: own } = useBusinessTexts();
  const t = useDayTexts();
  /** What was read stays when it cannot be read again. */
  const [known, setKnown] = useState<Known | 'unread' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const again = useCallback(() => setAttempt((n) => n + 1), []);
  useOnReturn(again);

  useEffect(() => {
    let live = true;
    void Promise.all([session.loadHousehold(business.id), api.getSales(), api.getBatches(), api.getItems()]).then(([party, sales, batches, items]) => {
      if (live) {
        setKnown((before) =>
          party.ok && sales.ok && batches.ok && items.ok
            ? { members: party.value.members, sales: sales.value, batches: batches.value, items: items.value, at: Date.now() }
            : (before ?? 'unread'),
        );
      }
    });
    return () => {
      live = false;
    };
  }, [session, business.id, api, attempt]);

  const nameOf = (memberId: string | null, members: readonly Member[]): string => {
    const name = members.find(({ accountId }) => accountId === memberId)?.displayName;
    return memberId === null ? t('day.who.unknown') : name === undefined ? t('day.who.former') : memberId === me.id ? texts.t('account.you', { name }) : name;
  };
  const people = known === null || known === 'unread' ? [] : recentWork(known.sales, known.batches, known.at);

  return (
    <Stack component="section" spacing={1} aria-labelledby="team-recent">
      <Typography id="team-recent" variant="subtitle1" component="h2">
        {t('day.who')}
      </Typography>
      {known === null && <CircularProgress size={24} aria-label={t('day.who')} />}
      {known === 'unread' && (
        <Box>
          <Typography color="text.secondary">{t('day.who.unread')}</Typography>
          <Button
            onClick={() => {
              setKnown(null);
              again();
            }}
          >
            {own('common.tryAgain')}
          </Button>
        </Box>
      )}
      {known !== null && known !== 'unread' && (
        <>
          <Typography variant="body2" color="text.secondary">
            {t(people.length === 0 ? 'day.who.none' : 'day.who.span')}
          </Typography>
          {people.length > 0 && (
            <Stack component="ul" spacing={1.5} sx={{ m: 0, p: 0, listStyle: 'none' }}>
              {people.map(({ memberId, sales, batches, records }) => (
                <Box component="li" key={memberId ?? ''} sx={{ overflowWrap: 'anywhere' }}>
                  <Typography sx={{ fontWeight: 500 }}>{nameOf(memberId, known.members)}</Typography>
                  {sales + batches > 0 && (
                    <Typography variant="body2">
                      {[...(sales > 0 ? [t('day.who.sales', { count: sales })] : []), ...(batches > 0 ? [t('day.who.batches', { count: batches })] : [])].join(' · ')}
                    </Typography>
                  )}
                  <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                    {records.slice(0, shownOfEach).map((record) => (
                      <Typography component="li" key={keyOf(record)} variant="body2" color="text.secondary">
                        {[formatWhen(madeAt(record), texts), describeWhat(record, known.items, texts), ...(isUndone(record) ? [t('day.who.undone')] : [])].join(' · ')}
                      </Typography>
                    ))}
                  </Box>
                </Box>
              ))}
            </Stack>
          )}
          <Box>
            <Button component="a" href={lastHash('sell')}>
              {t('day.who.all')}
            </Button>
          </Box>
        </>
      )}
    </Stack>
  );
}
