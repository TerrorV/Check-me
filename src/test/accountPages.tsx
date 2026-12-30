// The whole app with accounts, for the component tests: the real stores on IndexedDB and a fake gateway. A "page load" is
// a new session on the same browser storage, as after coming back from the provider or after a reload.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { AccountApp } from '../account/AccountApp';
import { AccountSession } from '../account/AccountSession';
import { createAccountsApi, createPeopleApi } from '../account/api';
import { openDeviceData, type DeviceData } from '../account/deviceData';
import { portalPath } from '../apps';
import { BusinessApp } from '../business/BusinessApp';
import { BusinessSession, type BusinessSessionOptions } from '../business/BusinessSession';
import { FakeGateway } from './fakeAccounts';

export let gateway: FakeGateway;
const pages: { readonly close: () => void }[] = [];

/** Opens the app in this browser. `hash` null: the address stays what it is. */
export function openPage(hash: string | null = null, options: { readonly answerWithinMs?: number } = {}) {
  if (hash !== null) {
    window.history.replaceState(null, '', `/${hash}`);
  }
  const data: DeviceData[] = [];
  const goTo = vi.fn();
  const account = new AccountSession({
    api: createAccountsApi(gateway.checkme.baseUrl, gateway.fetch),
    openData: (owner, fetchImpl) => {
      const opened = openDeviceData(gateway.checkme.baseUrl, owner, fetchImpl);
      data.push(opened);
      return opened;
    },
    fetchImpl: gateway.fetch,
    goTo,
    ...options,
  });
  const started = account.start();
  const view = render(<AccountApp account={account} />);
  const page = {
    account,
    goTo,
    started,
    data,
    close: () => {
      view.unmount();
      account.stop();
    },
  };
  pages.push(page);
  return page;
}

/** Opens the portal for businesses (src/business/) in this browser, in the same way. */
export function openPortal(hash: string | null = null, options: Pick<BusinessSessionOptions, 'sales' | 'callWithinMs'> = {}) {
  if (hash !== null) {
    window.history.replaceState(null, '', `${portalPath}${hash}`);
  }
  const goTo = vi.fn();
  const session = new BusinessSession({ api: createPeopleApi(gateway.checkme.baseUrl, gateway.fetch), goTo, fetchImpl: gateway.fetch, ...options });
  const started = session.start();
  const view = render(<BusinessApp session={session} />);
  const page = {
    session,
    goTo,
    started,
    close: () => {
      view.unmount();
      session.stop();
    },
  };
  pages.push(page);
  return page;
}

/** Leaves for the provider, signs in there under this name, and comes back. */
export async function signInAs(name: string, page = openPage('')) {
  await page.started;
  // Someone who is not signed in gets a list; its database must not be closed while that is being stored.
  await waitFor(() => expect(window.location.hash).not.toBe(''));
  page.account.signIn('test');
  page.close();
  gateway.signIn(name);
  window.history.replaceState(null, '', '/');
  const next = openPage();
  await next.started;
  return next;
}

export const user = userEvent.setup();
export const button = (name: string | RegExp) => screen.findByRole('button', { name });
export const item = (name: string) => screen.findByRole('checkbox', { name });
/** Confirms a dialog, once it lets one. */
export const confirm = async (name: string) => {
  const found = await button(name);
  await waitFor(() => expect(found).toBeEnabled());
  await user.click(found);
};
/** Goes to one of the main places by its name in the bar. */
export const goTo = async (name: string) =>
  user.click(await within(await screen.findByRole('navigation', { name: 'Main places' })).findByRole('link', { name }));
/** The page with what is set once: household, account, language. */
export const openHousehold = async () => {
  await goTo('Household');
  return screen.findByRole('main');
};
/** Someone is signed in, or nobody is: the page of the household offers the one or the other. */
export const signInButton = async () => within(await openHousehold()).findByRole('button', { name: 'Sign in' });
export const choose = async (name: string) => user.click(await within(await openHousehold()).findByRole('button', { name }));

/** Call this once in a test file: every test gets a gateway and a browser of its own. */
export function freshBrowserPerTest(): void {
  beforeEach(() => {
    gateway = new FakeGateway();
    vi.spyOn(console, 'warn').mockImplementation(() => {}); // the stores log every refused call
  });

  afterEach(async () => {
    pages.splice(0).forEach((page) => page.close());
    vi.restoreAllMocks();
    for (const { name = '' } of await indexedDB.databases()) {
      await new Promise((resolve) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = resolve;
        request.onblocked = resolve;
      });
    }
  });
}
