import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { MemoryListStore } from './store/MemoryListStore';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing #root element');
}

// In-memory until the IndexedDB + v2 API store lands (CM-032); lists do not survive a reload yet.
const store = new MemoryListStore();

createRoot(root).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
);
