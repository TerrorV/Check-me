import { useEffect, useRef, useState } from 'react';
import type { InventoryApi, InventoryFailure, StockMovement } from './client';
import type { LoadPeople, People } from './stockFormat';

export type History =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly movements: readonly StockMovement[] };

export interface ItemHistoryState {
  readonly history: History;
  /** Null while they are not known: the history then does not say who made what. */
  readonly people: People | null;
  /** It was recorded here just now. */
  readonly add: (movement: StockMovement) => void;
  /** Reads it again; until then the earlier one stays. */
  readonly reload: () => void;
  readonly retry: () => void;
}

/** @param api Null: this account may not read it. @param loadPeople Who can have made a movement; undefined without accounts. @param onGone InventoryService no longer has the item. */
export function useItemHistory(api: InventoryApi | null, itemId: number, loadPeople: LoadPeople | undefined, onGone: () => void): ItemHistoryState {
  const [history, setHistory] = useState<History>({ kind: 'loading' });
  const [people, setPeople] = useState<People | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The latest onGone, so a new closure from the parent does not reload the history.
  const goneRef = useRef(onGone);
  useEffect(() => {
    goneRef.current = onGone;
  });

  useEffect(() => {
    if (api === null) {
      return undefined;
    }
    let live = true;
    void api.getMovements(itemId).then((result) => {
      if (!live) {
        return;
      }
      if (result.ok) {
        setHistory({ kind: 'ready', movements: [...result.value].reverse() });
      } else if (result.status === 404) {
        goneRef.current();
      } else {
        setHistory({ kind: 'failed', failure: result });
      }
    });
    void loadPeople?.().then((result) => {
      if (live) {
        setPeople(result);
      }
    });
    return () => {
      live = false;
    };
  }, [api, loadPeople, itemId, attempt]);

  const reload = (): void => setAttempt((n) => n + 1);
  return {
    ...{ history, people, reload },
    add: (movement) => setHistory((current) => (current.kind === 'ready' ? { ...current, movements: [movement, ...current.movements] } : current)),
    retry: () => {
      setHistory({ kind: 'loading' });
      reload();
    },
  };
}
