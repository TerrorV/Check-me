import { useEffect, useSyncExternalStore } from 'react';
import type { SyncedStores } from './SyncedStores';
import type { StoreView } from './types';

/** The stores this device knows; null until they were read. */
export function useStoreViews(stores: SyncedStores): readonly StoreView[] | null {
  return useSyncExternalStore(
    (listener) => stores.subscribe(listener),
    () => stores.getStores(),
  );
}

/**
 * Tells `stores` what is on screen (a store's ID, all of them, or none), and reads that again when the page gets the
 * focus back.
 */
export function useShown(stores: SyncedStores, shown: string | null): void {
  useEffect(() => {
    if (shown === null) {
      return;
    }
    void stores.show(shown === 'all' ? 'all' : { id: shown });
    const refresh = (): void => {
      if (document.visibilityState === 'visible') {
        void stores.refresh();
      }
    };
    window.addEventListener('focus', refresh);
    // An installed app that comes back from the background may only get this one.
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      void stores.show(null);
    };
  }, [stores, shown]);
}
