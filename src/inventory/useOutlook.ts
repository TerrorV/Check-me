import { useCallback, useEffect, useState } from 'react';
import { useTexts } from '../i18n/context';
import { readLastListId } from '../routing/lastList';
import { listHash } from '../routing/shareLink';
import { sameName } from '../store/applyOp';
import { useListStore, useOpenList } from '../store/StoreContext';
import type { ListStore } from '../store/types';
import type { ForecastQuestion, InventoryApi, InventoryFailure, InventoryResult, ItemForecast, StockAnswer } from './client';
import { describeFailure } from './failures';
import { nextTime } from './forecast';
import type { Notice } from './NoticeAlert';
import { addToShoppingList, shoppingListOf, type HouseholdList } from './shoppingList';
import { useOnReturn } from './useOnReturn';

/** What runs out when, with what else is needed to show it. */
interface Outlook {
  readonly items: readonly ItemForecast[];
  readonly ask: ForecastQuestion | null;
  /** How much there is, by item. */
  readonly left: ReadonlyMap<number, number>;
}

type Load = { readonly kind: 'loading' } | { readonly kind: 'failed'; readonly failure: InventoryFailure } | { readonly kind: 'ready'; readonly outlook: Outlook };

const loading: Load = { kind: 'loading' };

/** The estimates, and how much is left of what is used when one of those is to be shown. */
async function loadOutlook(api: InventoryApi, isShown: (item: ItemForecast) => boolean): Promise<InventoryResult<Outlook>> {
  const forecast = await api.getForecast();
  if (!forecast.ok) {
    return forecast;
  }
  const stock = forecast.value.items.some((item) => item.use !== null && isShown(item)) ? await api.getItems() : null;
  // Without the stock, the reason says less.
  return { ok: true, value: { ...forecast.value, left: new Map(stock?.ok === true ? stock.value.map(({ id, amount }) => [id, amount]) : []) } };
}

/** What is still to be bought on any of these lists. */
async function readListed(store: ListStore, listIds: readonly string[]): Promise<readonly string[]> {
  const lists = await Promise.all(listIds.map((id) => store.readItems(id)));
  return lists.flat().flatMap(({ name, state }) => (state === 'outstanding' ? [name] : []));
}

/**
 * The estimates and what one can do about them. After each change they are read again; meanwhile what is shown is right already.
 * @param lists The household's open lists, null while they are not known; undefined without accounts.
 * @param isShown Which ones the caller shows; always the same function.
 */
export function useOutlook(
  api: InventoryApi,
  lists: readonly HouseholdList[] | null | undefined,
  isShown: (item: ItemForecast) => boolean,
  notify: (notice: Notice | null) => void,
) {
  const texts = useTexts();
  const { t } = texts;
  const store = useListStore();
  const open = useOpenList();
  const [found, setFound] = useState<Load>(loading);
  /** Names on the lists; null while they are not known. */
  const [listed, setListed] = useState<readonly string[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const read = useCallback(() => setAttempt((n) => n + 1), []);
  useOnReturn(read);

  useEffect(() => {
    let live = true;
    void loadOutlook(api, isShown).then((result) => {
      if (live) {
        // What was read before stays when there is no answer now.
        setFound((current) => (result.ok ? { kind: 'ready', outlook: result.value } : current.kind === 'ready' ? current : { kind: 'failed', failure: result }));
      }
    });
    return () => {
      live = false;
    };
  }, [api, isShown, attempt]);

  // The lists are read only when there is something that may be on them. The caller has a new array each time it renders.
  const isAnyShown = found.kind === 'ready' && found.outlook.items.some(isShown);
  const listIds = lists === null ? null : lists === undefined ? 'device' : lists.map(({ id }) => id).join(' ');
  useEffect(() => {
    if (listIds === null || !isAnyShown) {
      return;
    }
    let live = true;
    const ids = listIds === 'device' ? [store.getList()?.id ?? readLastListId() ?? ''] : listIds.split(' ');
    void readListed(store, ids.filter((id) => id !== '')).then((names) => {
      if (live) {
        setListed(names);
      }
    });
    return () => {
      live = false;
    };
  }, [store, listIds, isAnyShown, attempt]);
  const load = isAnyShown && listed === null ? loading : found;

  const change = (next: (outlook: Outlook) => Partial<Outlook>): void =>
    setFound((current) => (current.kind === 'ready' ? { kind: 'ready', outlook: { ...current.outlook, ...next(current.outlook) } } : current));
  const changeItem = (key: string, next: Partial<ItemForecast>): void =>
    change(({ items }) => ({ items: items.map((item) => (item.key === key ? { ...item, ...next } : item)) }));

  /** One at a time. After a failure too everything is read again: there may only have been no answer. */
  const send = async (request: () => Promise<InventoryResult<void>>, onDone: () => void): Promise<void> => {
    if (isBusy) {
      return;
    }
    setIsBusy(true);
    notify(null);
    const result = await request();
    setIsBusy(false);
    if (result.ok) {
      onDone();
    } else {
      notify({ severity: 'error', text: describeFailure(result, texts).text });
    }
    read();
  };

  const list = lists == null ? null : shoppingListOf(lists, open?.id);
  /** Takes back "Still enough" and "Do not ask about this". */
  const showAgain = (item: ItemForecast): Promise<void> =>
    send(
      () => api.snoozeForecast(item.key, null),
      () => changeItem(item.key, { snoozedUntil: null, off: false }),
    );
  const undo = (item: ItemForecast): Notice['action'] => ({ label: t('inventory.undo'), onClick: () => void showAgain(item) });

  return {
    load,
    isBusy,
    /** Without accounts there is always a list, or one is made. */
    hasList: lists === undefined || list !== null,
    isListed: ({ name }: ItemForecast): boolean => listed?.some((x) => sameName(x, name)) === true,
    retry: () => {
      setFound(loading);
      read();
    },
    add: async ({ name }: ItemForecast): Promise<void> => {
      await addToShoppingList(store, list?.id ?? null, name);
      const opened = store.getList();
      notify({
        text: list === null ? t('inventory.basket.added', { item: name }) : t('inventory.basket.addedTo', { item: name, list: list.name }),
        ...(opened !== null && { action: { label: t('inventory.basket.openList'), href: listHash(opened.id) } }),
      });
      setListed((names) => [...(names ?? []), name]);
      read();
    },
    enough: (item: ItemForecast): Promise<void> => {
      const until = nextTime();
      return send(
        () => api.snoozeForecast(item.key, until),
        () => {
          changeItem(item.key, { snoozedUntil: until });
          notify({ text: t('inventory.forecast.enough.done', { name: item.name }), action: undo(item) });
        },
      );
    },
    switchOff: (item: ItemForecast): Promise<void> =>
      send(
        () => api.switchOffForecast(item.key),
        () => {
          changeItem(item.key, { off: true });
          notify({ text: t('inventory.forecast.off.done', { name: item.name }), action: undo(item) });
        },
      ),
    showAgain,
    answer: ({ itemId, name }: ForecastQuestion, answer: StockAnswer): Promise<void> =>
      send(
        () => api.answerForecastQuestion(itemId, answer),
        () => {
          change(() => ({ ask: null }));
          notify({ text: t('inventory.forecast.ask.done', { name, answer: t(`inventory.forecast.ask.${answer}`) }) });
        },
      ),
  };
}

export type OutlookActions = ReturnType<typeof useOutlook>;
