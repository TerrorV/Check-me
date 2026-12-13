import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { createCheckmeApi } from './api/client';
import { apiBase } from './config';
import { openLocalDb } from './store/localDb';
import { SyncedListStore } from './store/SyncedListStore';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing #root element');
}

// Lists and unsent changes live in IndexedDB and sync with the Checkme v2 API (PLAN.md D4).
const store = new SyncedListStore({ api: createCheckmeApi(apiBase), db: openLocalDb() });

createRoot(root).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
);
