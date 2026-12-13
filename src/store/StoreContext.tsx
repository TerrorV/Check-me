import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { ListStore, ListView } from './types';

const StoreContext = createContext<ListStore | null>(null);

export function ListStoreProvider({ store, children }: { store: ListStore; children: ReactNode }) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useListStore(): ListStore {
  const store = useContext(StoreContext);
  if (store === null) {
    throw new Error('useListStore needs a ListStoreProvider');
  }
  return store;
}

/** The open list; re-renders when it changes. */
// eslint-disable-next-line react-refresh/only-export-components
export function useOpenList(): ListView | null {
  const store = useListStore();
  return useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getList(),
  );
}
