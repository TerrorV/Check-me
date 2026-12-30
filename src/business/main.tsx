// The portal for businesses (PLAN.md D35): the second app of this repository, built by vite.business.config.ts for
// `/business/`. It shares the account and the look with the first one, and has none of its code for lists and stores.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { createPeopleApi } from '../account/api';
import { registerAppUpdates } from '../pwa/appUpdates';
import { BusinessApp } from './BusinessApp';
import { BusinessSession } from './BusinessSession';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing #root element');
}

const updates = registerAppUpdates(registerSW);
const session = new BusinessSession({ api: createPeopleApi() });
void session.start();

createRoot(root).render(
  <StrictMode>
    <BusinessApp session={session} updates={updates} />
  </StrictMode>,
);
