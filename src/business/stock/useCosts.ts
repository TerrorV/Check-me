import { useEffect, useRef, useState } from 'react';
import type { InventoryApi, InventoryFailure } from '../../inventory/client';
import type { KnownStock } from '../counter/deviceStock';
import { readCosts, type Costs } from './costs';

export interface CostsState {
  /** Null while they are not known. While they are read again the earlier ones stay. */
  readonly costs: Costs | null;
  /** Why they could not be read just now. */
  readonly failure: InventoryFailure | null;
  readonly reread: () => void;
}

/** What everything costs, read when the page opens, when an item or a recipe is another one, and after `reread`. */
export function useCosts(api: InventoryApi, stock: KnownStock | null, seesPrices: boolean): CostsState {
  const [state, setState] = useState<Pick<CostsState, 'costs' | 'failure'>>({ costs: null, failure: null });
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(stock);
  useEffect(() => {
    latest.current = stock;
  });
  const key = stock === null || !seesPrices ? null : JSON.stringify([stock.items.map(({ id, name, baseUnit }) => [id, name, baseUnit]), stock.recipes]);

  useEffect(() => {
    if (key === null || latest.current === null) {
      return undefined;
    }
    let live = true;
    void readCosts(api, latest.current.items, latest.current.recipes).then((result) => {
      if (live) {
        setState((current) => (result.ok ? { costs: result.value, failure: null } : { ...current, failure: result }));
      }
    });
    return () => {
      live = false;
    };
  }, [api, key, attempt]);

  return { ...state, reread: () => setAttempt((n) => n + 1) };
}
