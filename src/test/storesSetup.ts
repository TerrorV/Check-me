import { createStoresApi } from '../stores/api';
import { openStoresDb } from '../stores/storesDb';
import { SyncedStores } from '../stores/SyncedStores';
import { FakeCheckmeServer } from './fakeServer';

let deviceCount = 0;

export interface Timer {
  readonly ms: number;
  readonly run: () => void;
  cancelled: boolean;
}

/** One device: its own IndexedDB database and its own connection to the shared fake server. */
export function device(server: FakeCheckmeServer) {
  const number = ++deviceCount;
  const dbName = `checkme-stores-test-${number}`;
  const connectivity = new EventTarget();
  const timers: Timer[] = [];
  let ids = 0;
  let online = true;
  const running: SyncedStores[] = [];

  /** Opens the app; doing so again after `close()` is a reload. */
  const start = (options: { readonly signedOut?: boolean } = {}): SyncedStores => {
    const stores = new SyncedStores({
      api: createStoresApi(server.baseUrl, (request) => (online ? server.fetch(request) : Promise.reject(new TypeError('Failed to fetch')))),
      db: openStoresDb(dbName),
      newId: () => `00000000-0000-4000-8000-${String(++ids + number * 10_000).padStart(12, '0')}`,
      retry: { baseMs: 100, maxMs: 1_000 },
      setTimer: (run, ms) => {
        const timer: Timer = { ms, run, cancelled: false };
        timers.push(timer);
        return () => {
          timer.cancelled = true;
        };
      },
      connectivity,
      log: () => {},
      ...options,
    });
    running.push(stores);
    return stores;
  };

  return {
    dbName,
    start,
    timers,
    goOffline: (): void => {
      online = false;
    },
    goOnline: async (): Promise<void> => {
      online = true;
      connectivity.dispatchEvent(new Event('online'));
      await Promise.all(running.map((stores) => stores.idle()));
    },
    closeAll: () => Promise.all(running.splice(0).map((stores) => stores.close())),
  };
}
