import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { createCheckmeApi } from './api/client';
import { apiBase } from './config';
import { registerAppUpdates } from './pwa/appUpdates';
import { LiveUpdates } from './store/LiveUpdates';
import { openLocalDb } from './store/localDb';
import { SyncedListStore } from './store/SyncedListStore';
import { createStoresApi } from './stores/api';
import { openStoresDb } from './stores/storesDb';
import { SyncedStores } from './stores/SyncedStores';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing #root element');
}

// Lists and unsent changes live in IndexedDB and sync with the Checkme v2 API (PLAN.md D4).
const store = new SyncedListStore({ api: createCheckmeApi(apiBase), db: openLocalDb() });
// The open list's event stream tells the store when another browser changed it (PLAN.md D6).
new LiveUpdates({ target: store, baseUrl: apiBase }).start();
// Shops with their sections (PLAN.md D16). Here and not in their screens, so that unsent changes go out on every start.
const stores = __FEATURE_STORES__ ? new SyncedStores({ api: createStoresApi(apiBase), db: openStoresDb() }) : undefined;
// The service worker caches the app shell so the app starts offline, and asks before switching to a new version.
const updates = registerAppUpdates(registerSW);

createRoot(root).render(
  <StrictMode>
    <App store={store} updates={updates} stores={stores} />
  </StrictMode>,
);
