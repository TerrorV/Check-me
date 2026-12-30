import { useCallback, useEffect, useState } from 'react';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { useTexts } from '../i18n/context';
import { basketWeeks, seenIn, withGroup } from './basket';
import { BasketIdeas } from './BasketIdeas';
import { markSeenThisWeek } from './basketNotes';
import type { Basket, BasketWeek, FoodGroup, InventoryApi, InventoryFailure } from './client';
import { describeFailure, type Problem } from './failures';
import { FoodGroupDialog } from './FoodGroupDialog';
import { ProblemAlert } from './ProblemAlert';
import { SeenGroups, type TappedProduct } from './SeenGroups';
import type { HouseholdList } from './shoppingList';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  /** An InventoryService from before INV-106. */
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'off' }
  | { readonly kind: 'on'; readonly basket: Basket; readonly canSort: boolean };

/** Names are sorted in the background: when to look again whether they are. The service may never know some of them. */
const lookAgainMs = [1_500, 4_000, 10_000];

/** An address that InventoryService does not have. The gateway's own 404 is about the household. */
const isUnsupported = ({ status, code }: InventoryFailure): boolean => status === 404 && code !== 'not_found';

interface BasketScreenProps {
  readonly api: InventoryApi;
  /** Null without accounts. */
  readonly householdId: string | null;
  /** The household's open lists, null while they are not known; undefined without accounts. */
  readonly lists: readonly HouseholdList[] | null | undefined;
}

/**
 * "Our basket" (PLAN.md D31): which food groups were seen in the last weeks, and up to three ideas for next time. For the
 * household as a whole and only once it is switched on, because names of products then go to photo recognition.
 */
export function BasketScreen({ api, householdId, lists }: BasketScreenProps) {
  const texts = useTexts();
  const { t } = texts;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [looks, setLooks] = useState(0);
  const [tapped, setTapped] = useState<TappedProduct | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const read = useCallback(async (): Promise<Load> => {
    const enabled = await api.getBasketEnabled();
    if (!enabled.ok) {
      return isUnsupported(enabled) ? { kind: 'unsupported' } : { kind: 'failed', failure: enabled };
    }
    if (!enabled.value) {
      return { kind: 'off' };
    }
    const [basket, capabilities] = await Promise.all([api.getBasket(basketWeeks), api.getCapabilities()]);
    return basket.ok
      ? { kind: 'on', basket: basket.value, canSort: capabilities.ok && capabilities.value.modes.includes('cart') }
      : { kind: 'failed', failure: basket };
  }, [api]);

  useEffect(() => {
    let live = true;
    markSeenThisWeek(householdId);
    void read().then((result) => {
      if (live) {
        setLoad(result);
      }
    });
    return () => {
      live = false;
    };
  }, [read, householdId]);

  const isSorting = load.kind === 'on' && load.canSort && looks < lookAgainMs.length && load.basket.weeks.some((week) => week.unsorted.length > 0);
  useEffect(() => {
    if (!isSorting) {
      return;
    }
    // Stops when a member sorts something meanwhile: an answer from before that must not take it back.
    let live = true;
    const timer = setTimeout(() => {
      void api.getBasket(basketWeeks).then((result) => {
        if (live) {
          setLooks(looks + 1);
          if (result.ok) {
            setLoad({ ...load, basket: result.value });
          }
        }
      });
    }, lookAgainMs[looks]);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, isSorting, load, looks]);

  const reload = async (): Promise<void> => {
    setLoad({ kind: 'loading' });
    setLooks(0);
    setNotice(null);
    setProblem(null);
    setLoad(await read());
  };

  const switchTo = async (enabled: boolean): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const result = await api.setBasketEnabled(enabled);
    setBusy(false);
    if (result.ok) {
      await reload();
    } else {
      setProblem(describeFailure(result, texts));
    }
  };

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('inventory.basket.loading')} />
      </Box>
    );
  }

  if (load.kind === 'failed') {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <ProblemAlert problem={describeFailure(load.failure, texts)} />
        <Box>
          <Button variant="outlined" onClick={() => void reload()}>
            {t('inventory.tryAgain')}
          </Button>
        </Box>
      </Stack>
    );
  }

  if (load.kind === 'unsupported') {
    return (
      <Alert severity="info" sx={{ m: 2 }}>
        {t('inventory.basket.unsupported')}
      </Alert>
    );
  }

  if (load.kind === 'off') {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <Typography>{t('inventory.basket.intro')}</Typography>
        {problem !== null && <ProblemAlert problem={problem} />}
        <Box>
          <Button variant="contained" disabled={busy} onClick={() => void switchTo(true)}>
            {t('inventory.basket.switchOn')}
          </Button>
        </Box>
      </Stack>
    );
  }

  const { basket, canSort } = load;
  const all = seenIn(basket.weeks);
  const isEmpty = all.groups.length === 0 && all.unsorted.length === 0;

  const sorted = (name: string, group: FoodGroup): void => {
    setLoad({ ...load, basket: withGroup(basket, name, group) });
    setTapped(null);
    setNotice(t('inventory.basket.sorted', { name, group: t(`inventory.basket.group.${group}`) }));
  };

  const weekTitle = ({ start }: BasketWeek, weeksAgo: number): string =>
    weeksAgo === 0
      ? t('inventory.basket.thisWeek')
      : weeksAgo === 1
        ? t('inventory.basket.lastWeek')
        : t('inventory.basket.week', { date: texts.formatDate(new Date(`${start}T00:00`)) });

  return (
    <>
      <Stack spacing={3} sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {t('inventory.basket.onlySeen')}
        </Typography>
        {!isEmpty && <BasketIdeas basket={basket} householdId={householdId} lists={lists} />}
        <Stack component="section" spacing={2} aria-labelledby="basket-all">
          <Typography id="basket-all" variant="subtitle1" component="h2">
            {t('inventory.basket.all')}
          </Typography>
          {isEmpty ? (
            <Typography color="text.secondary">{t('inventory.basket.empty')}</Typography>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary">
                {t('inventory.basket.tap')}
              </Typography>
              {all.unsorted.length > 0 && (isSorting || !canSort) && (
                <Alert severity="info">{t(isSorting ? 'inventory.basket.sorting' : 'inventory.basket.byHand')}</Alert>
              )}
              <SeenGroups seen={all} span="all" onProduct={setTapped} />
            </>
          )}
        </Stack>
        {!isEmpty && (
          <Box component="section" aria-labelledby="basket-weeks">
            <Typography id="basket-weeks" variant="subtitle1" component="h2" sx={{ mb: 1 }}>
              {t('inventory.basket.weeks')}
            </Typography>
            {[...basket.weeks].reverse().map((week, weeksAgo) => {
              const seen = seenIn([week]);
              const products = seen.unsorted.length + seen.groups.reduce((sum, x) => sum + x.products.length, 0);
              return (
                <Accordion key={week.start} variant="outlined" disableGutters slotProps={{ transition: { unmountOnExit: true }, heading: { component: 'h3' } }}>
                  <AccordionSummary expandIcon={<ExpandMoreRounded />} sx={{ '& .MuiAccordionSummary-content': { flexWrap: 'wrap', columnGap: 1, alignItems: 'baseline' } }}>
                    <span>{weekTitle(week, weeksAgo)}</span>
                    <Typography component="span" variant="body2" color="text.secondary">
                      {t('inventory.basket.products', { count: products })}
                    </Typography>
                  </AccordionSummary>
                  <AccordionDetails>
                    {products === 0 ? (
                      <Typography color="text.secondary">{t('inventory.basket.emptyWeek')}</Typography>
                    ) : (
                      <SeenGroups seen={seen} span="week" onProduct={setTapped} />
                    )}
                  </AccordionDetails>
                </Accordion>
              );
            })}
          </Box>
        )}
        <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
          <Button onClick={() => void reload()}>{t('inventory.refresh')}</Button>
          <Typography variant="body2" color="text.secondary">
            {t('inventory.basket.isOn')}
          </Typography>
          {problem !== null && <ProblemAlert problem={problem} />}
          <Button color="inherit" disabled={busy} onClick={() => void switchTo(false)}>
            {t('inventory.basket.switchOff')}
          </Button>
        </Stack>
      </Stack>
      {/* Over the page, as the product may stand far down in one of the weeks; not in the stack, which would take away its distance from the bar of places. */}
      <Snackbar open={notice !== null} autoHideDuration={6_000} onClose={() => setNotice(null)} message={notice} sx={{ overflowWrap: 'anywhere' }} />
      {tapped !== null && (
        <FoodGroupDialog api={api} name={tapped.name} group={tapped.group} onSorted={(group) => sorted(tapped.name, group)} onClose={() => setTapped(null)} />
      )}
    </>
  );
}
