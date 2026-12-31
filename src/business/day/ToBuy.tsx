import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckRounded from '@mui/icons-material/CheckRounded';
import PlaylistAddRounded from '@mui/icons-material/PlaylistAddRounded';
import type { AccountFailure, Household } from '../../account/api';
import { describePartyFailure } from '../../account/partyFailures';
import { familyPath } from '../../apps';
import { formatExpiry } from '../../inventory/expiry';
import { formatQuantity } from '../../inventory/stockFormat';
import { useOnReturn } from '../../inventory/useOnReturn';
import { useSharedTexts, useTexts } from '../../i18n/context';
import type { Texts } from '../../i18n/messages';
import { listHash } from '../../routing/shareLink';
import { nameKey } from '../../store/applyOp';
import { newId } from '../../store/newId';
import type { BusinessSession } from '../BusinessSession';
import { itemHash } from '../places';
import { useBusinessTexts } from '../texts';
import type { LowItem } from './day';
import { DayRow, DayRows } from './DayCard';
import { useDayTexts, type TranslateDay } from './dayTexts';
import { createLists, type BusinessList } from './listClient';

function notesOf({ item, runsOutOn }: LowItem, t: TranslateDay, own: ReturnType<typeof useBusinessTexts>['t'], texts: Texts): readonly string[] {
  return [
    item.amount <= 0 ? own('business.stock.none') : own('business.stock.left', { amount: formatQuantity(item.amount, item.baseUnit, texts) }),
    ...(item.reorderThreshold !== null && item.reorderThreshold > 0 && item.amount > 0 && item.amount <= item.reorderThreshold
      ? [t('day.buy.lowAt', { amount: formatQuantity(item.reorderThreshold, item.baseUnit, texts) })]
      : []),
    ...(runsOutOn !== null ? [t('day.buy.lasts', { date: formatExpiry(runsOutOn, texts) })] : []),
  ];
}

/** What runs low, for staff: the lists of the business are not theirs. */
export function RunningLow({ low }: { readonly low: readonly LowItem[] }) {
  const texts = useTexts();
  const { t: own } = useBusinessTexts();
  const t = useDayTexts();
  return (
    <DayRows>
      {low.map((x) => (
        <DayRow key={x.item.id} name={x.item.name} href={itemHash(x.item.id)} notes={notesOf(x, t, own, texts)} />
      ))}
    </DayRows>
  );
}

interface ToBuyProps {
  readonly session: BusinessSession;
  readonly business: Household;
  readonly low: readonly LowItem[];
}

/** What is on the list, as last read; of the list with this ID. */
interface Written {
  readonly id: string;
  readonly keys: ReadonlySet<string>;
}

/** What to buy, and onto a list of the business with it in one tap. Without a list the first one is made for it. */
export function ToBuy({ session, business, low }: ToBuyProps) {
  const texts = useTexts();
  const shared = useSharedTexts();
  const { t: own } = useBusinessTexts();
  const t = useDayTexts();
  const api = useMemo(() => createLists(business.id, session.sender()), [business.id, session]);
  const [lists, setLists] = useState<readonly BusinessList[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [written, setWritten] = useState<Written | null>(null);
  const [failure, setFailure] = useState<{ readonly of: 'read' | 'put'; readonly why: AccountFailure } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The same one when it is tried again, so that no try makes a second list. */
  const [firstId] = useState(newId);
  /** Only the newest question counts, and none that was asked before something was put on a list. */
  const asked = useRef(0);

  const list = lists?.find(({ id }) => id === chosen) ?? lists?.at(0) ?? null;

  const read = useCallback(
    async (wanted: string | null) => {
      const known = await api.lists();
      const open = known.ok ? (known.value.find(({ id }) => id === wanted) ?? known.value.at(0)) : undefined;
      return { known, open, items: open === undefined ? null : await api.toBuy(open.id) };
    },
    [api],
  );
  const show = useCallback(({ known, open, items }: Awaited<ReturnType<typeof read>>): void => {
    if (!known.ok) {
      setFailure({ of: 'read', why: known });
      return;
    }
    setLists(known.value);
    setWritten(open !== undefined && items?.ok === true ? { id: open.id, keys: items.value } : null);
    setFailure((before) => (items !== null && !items.ok ? { of: 'read', why: items } : before?.of === 'put' ? before : null));
  }, []);
  const again = useCallback(
    async (wanted: string | null): Promise<void> => {
      asked.current += 1;
      const mine = asked.current;
      const answer = await read(wanted);
      if (mine === asked.current) {
        show(answer);
      }
    },
    [read, show],
  );

  useEffect(() => {
    const asks = asked;
    asks.current += 1;
    const mine = asks.current;
    void read(chosen).then((answer) => {
      if (mine === asks.current) {
        show(answer);
      }
    });
    return () => {
      asks.current += 1;
    };
  }, [read, show, chosen]);
  useOnReturn(
    useCallback(() => {
      void again(chosen);
    }, [again, chosen]),
  );

  const isOn = ({ item }: LowItem): boolean => list !== null && written?.id === list.id && written.keys.has(nameKey(item.name));
  const missing = low.filter((x) => !isOn(x));

  const put = async (items: readonly LowItem[]): Promise<void> => {
    const names = [...new Map(items.map(({ item }) => [nameKey(item.name), item.name])).values()];
    asked.current += 1;
    setBusy(true);
    setFailure(null);
    setDone(null);
    let target = list;
    if (target === null) {
      const made = await api.register(firstId, t('day.buy.listName'));
      if (!made.ok) {
        setBusy(false);
        setFailure({ of: 'put', why: made });
        return;
      }
      target = made.value;
      setLists([made.value]);
    }
    const result = await api.put(target.id, names);
    setBusy(false);
    if (result.ok) {
      const { id, name } = target;
      setWritten((before) => ({ id, keys: new Set([...(before?.id === id ? before.keys : []), ...names.map(nameKey)]) }));
      setDone(t('day.buy.done', { list: name, names: texts.formatList(names) }));
    } else {
      setFailure({ of: 'put', why: result });
    }
    void again(target.id); // others write on it too, and some of it may be there although not all of it went well
  };

  return (
    <Stack spacing={1.5}>
      {lists !== null && lists.length > 1 && list !== null && (
        <TextField select size="small" fullWidth label={t('day.buy.which')} value={list.id} disabled={busy} onChange={(e) => setChosen(e.target.value)}>
          {lists.map(({ id, name }) => (
            <MenuItem key={id} value={id}>
              {name}
            </MenuItem>
          ))}
        </TextField>
      )}
      <DayRows>
        {low.map((x) => (
          <DayRow
            key={x.item.id}
            name={x.item.name}
            href={itemHash(x.item.id)}
            notes={notesOf(x, t, own, texts)}
            end={
              isOn(x) ? (
                <Stack component="span" direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'success.main' }}>
                  <CheckRounded fontSize="small" aria-hidden />
                  <span>{t('day.buy.on')}</span>
                </Stack>
              ) : (
                missing.length > 1 && (
                  <Button size="small" disabled={busy || lists === null} aria-label={t('day.buy.putThis', { name: x.item.name })} onClick={() => void put([x])} sx={{ textTransform: 'none' }}>
                    {t('day.buy.put')}
                  </Button>
                )
              )
            }
          />
        ))}
      </DayRows>
      {failure !== null && (
        <Alert
          severity="error"
          action={
            failure.of === 'read' ? (
              <Button color="inherit" onClick={() => void again(chosen)}>
                {own('common.tryAgain')}
              </Button>
            ) : undefined
          }
        >
          {failure.why.code === 'list_full' ? t('day.buy.full') : `${failure.of === 'read' ? `${t('day.buy.unread')} ` : ''}${describePartyFailure(failure.why, shared)}`}
        </Alert>
      )}
      {done !== null && (
        <Alert severity="success" role="status" onClose={() => setDone(null)} sx={{ overflowWrap: 'anywhere' }}>
          {done}
        </Alert>
      )}
      {lists?.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          {t('day.buy.newList', { list: t('day.buy.listName') })}
        </Typography>
      )}
      {done === null && list !== null && missing.length === 0 && <Typography color="text.secondary">{t('day.buy.allOn', { list: list.name })}</Typography>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {missing.length > 0 && (
          <Button variant="contained" startIcon={<PlaylistAddRounded />} disabled={busy || lists === null} onClick={() => void put(missing)} sx={{ textTransform: 'none' }}>
            {missing.length === 1 ? t('day.buy.putThis', { name: missing[0].item.name }) : t('day.buy.putAll', { count: missing.length })}
          </Button>
        )}
        {/* Not while something is being put on it: leaving this page would end that. */}
        {list !== null && (
          <Button component="a" disabled={busy} href={`${familyPath}${listHash(list.id)}`} onClick={() => session.prepareFamily(business)} sx={{ textTransform: 'none' }}>
            {t('day.buy.open')}
          </Button>
        )}
      </Box>
    </Stack>
  );
}
