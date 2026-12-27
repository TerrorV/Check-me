// The whole app with accounts, for the component tests: the real stores on IndexedDB and a fake gateway. A "page load" is
// a new session on the same browser storage, as after coming back from the provider or after a reload.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { AccountApp } from '../account/AccountApp';
import { AccountSession } from '../account/AccountSession';
import { createAccountsApi } from '../account/api';
import { openDeviceData, type DeviceData } from '../account/deviceData';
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

/** Leaves for the provider, signs in there under this name, and comes back. */
export async function signInAs(name: string, page = openPage('')) {
  await page.started;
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
export const openMenu = async () => {
  await user.click(await button('Account'));
  return screen.findByRole('menu', { name: 'Account' });
};
export const choose = async (name: string) => user.click(within(await openMenu()).getByRole('menuitem', { name }));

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
