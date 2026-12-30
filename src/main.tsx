import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { AccountApp } from './account/AccountApp';
import { AccountSession } from './account/AccountSession';
import { createAccountsApi } from './account/api';
import { openDeviceData } from './account/deviceData';
import App from './App';
import { apiBase } from './config';
import { registerAppUpdates } from './pwa/appUpdates';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing #root element');
}

// The service worker caches the app shell so the app starts offline, and asks before switching to a new version.
const updates = registerAppUpdates(registerSW);

let app;
if (apiBase === '') {
  // The app and the API share an origin, so there may be accounts (PLAN.md D21); the session asks the server.
  const account = new AccountSession({
    api: createAccountsApi(),
    openData: (owner, fetchImpl) => openDeviceData(apiBase, owner, fetchImpl),
  });
  void account.start();
  app = <AccountApp account={account} updates={updates} />;
} else {
  // An API elsewhere is reached without the gateway, which is what has the accounts.
  const { store, stores, receipts } = openDeviceData(apiBase, null, (request) => fetch(request));
  app = <App store={store} updates={updates} stores={stores} receipts={receipts} />;
}

createRoot(root).render(<StrictMode>{app}</StrictMode>);
