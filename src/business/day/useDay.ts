import { useCallback, useEffect, useRef, useState } from 'react';
import type { InventoryApi, InventoryFailure, InventoryResult } from '../../inventory/client';
import type { Counter } from '../counter/Counter';
import type { SalesOutbox } from '../counter/SalesOutbox';
import { dayFromStock, type Day } from './day';
import { createDayApi } from './dayClient';

/** While the page is open others sell and make too, and one day follows another. */
const rereadMs = 60_000;

/** What staff may read: the products are those of the counter, which is asked for them anyway. */
async function readForStaff(api: InventoryApi, counter: Counter): Promise<InventoryResult<Day>> {
  const [sales, batches] = await Promise.all([api.getSales(), api.getBatches(), counter.refresh()]);
  const { stock, failure } = counter.getState();
  if (!sales.ok) {
    return sales;
  }
  if (!batches.ok) {
    return batches;
  }
  return stock === null ? (failure ?? { ok: false, status: 0 }) : { ok: true, value: dayFromStock(sales.value, batches.value, stock.items) };
}

export interface ReadDay {
  /** As last read; null while it never was. */
  readonly known: { readonly day: Day; readonly at: string } | null;
  /** Why it could not be read just now. */
  readonly failure: InventoryFailure | null;
  readonly again: () => void;
}

interface DayOptions {
  readonly api: InventoryApi;
  readonly counter: Counter;
  readonly outbox: SalesOutbox;
  readonly seesPrices: boolean;
}

/** Today, read when the page opens, when the user is back at it, every minute, and once a sale that waited is sent. */
export function useDay({ api, counter, outbox, seesPrices }: DayOptions): ReadDay {
  const [known, setKnown] = useState<(NonNullable<ReadDay['known']> & { readonly seesPrices: boolean }) | null>(null);
  const [failure, setFailure] = useState<InventoryFailure | null>(null);
  const [dayApi] = useState(() => api.insights(createDayApi));
  /** Only the newest question counts. */
  const asked = useRef(0);

  const again = useCallback(() => {
    asked.current += 1;
    const mine = asked.current;
    void (seesPrices ? dayApi.getToday() : readForStaff(api, counter)).then((result) => {
      if (mine === asked.current) {
        setFailure(result.ok ? null : result);
        if (result.ok) {
          setKnown({ day: result.value, at: new Date().toISOString(), seesPrices });
        }
      }
    });
  }, [api, dayApi, counter, seesPrices]);

  useEffect(() => {
    const whenSeen = (): void => {
      if (document.visibilityState === 'visible') {
        again();
      }
    };
    again();
    const timer = setInterval(whenSeen, rereadMs);
    const stopSent = outbox.onSent(again);
    document.addEventListener('visibilitychange', whenSeen);
    window.addEventListener('online', whenSeen);
    return () => {
      asked.current += 1;
      clearInterval(timer);
      stopSent();
      document.removeEventListener('visibilitychange', whenSeen);
      window.removeEventListener('online', whenSeen);
    };
  }, [again, outbox]);

  // Whoever has become staff meanwhile sees no money for another moment.
  return { known: known?.seesPrices === seesPrices ? known : null, failure, again };
}
