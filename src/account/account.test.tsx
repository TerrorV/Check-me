// Signing in and out, the account menu, and what happens to the data on the device (CM-097), in the whole app with the
// real stores on IndexedDB. A "page load" is a new session on the same browser storage, as after coming back from the
// provider or after a reload.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { languageKey, type Language } from '../i18n/languages';
import { lastListKey } from '../routing/lastList';
import { rememberBarcode } from '../scan/knownBarcodes';
import { FakeGateway } from '../test/fakeAccounts';
import { AccountApp } from './AccountApp';
import { AccountSession } from './AccountSession';
import { createAccountsApi } from './api';
import { openDeviceData, type DeviceData } from './deviceData';
import { accountKey } from './deviceStorage';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';

const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';

let gateway: FakeGateway;
const pages: { readonly close: () => void }[] = [];

/** Opens the app in this browser. `hash` null: the address stays what it is. */
function openPage(hash: string | null = null, options: { readonly answerWithinMs?: number } = {}) {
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
async function signInAs(name: string, page = openPage('')) {
  await page.started;
  page.account.signIn('test');
  page.close();
  gateway.signIn(name);
  window.history.replaceState(null, '', '/');
  const next = openPage();
  await next.started;
  return next;
}

const user = userEvent.setup();
const button = (name: string) => screen.findByRole('button', { name });
const item = (name: string) => screen.findByRole('checkbox', { name });
const nothingLeft = () => waitFor(() => expect(screen.getByText('Nothing left to get.')).toBeInTheDocument());
/** Confirms a dialog, once it lets one. */
const confirm = async (name: string) => {
  const found = await button(name);
  await waitFor(() => expect(found).toBeEnabled());
  await user.click(found);
};
/** Opens the household's list, once the app has opened one of its own, and waits for an item. */
const openList = async (name: string) => {
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/l\//));
  window.location.hash = `#/l/${listId}`;
  await item(name);
};
const openMenu = async () => {
  await user.click(await button('Account'));
  return screen.findByRole('menu', { name: 'Account' });
};
const choose = async (name: string) => user.click(within(await openMenu()).getByRole('menuitem', { name }));
const add = async (name: string) => user.type(await screen.findByLabelText('Add or search'), `${name}{Enter}`);
const serverNames = () => gateway.checkme.items(listId).map((x) => x.name);
const unsent = (page: { readonly account: AccountSession }) => page.account.unsent();

/** Everything the browser keeps, as one text. */
async function browserStorage(): Promise<string> {
  const databases = await Promise.all(
    (await indexedDB.databases()).map(async ({ name = '' }) => {
      const db = await new Promise<IDBDatabase | null>((resolve) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onupgradeneeded = () => request.transaction?.abort(); // it was deleted this moment
        request.onerror = () => resolve(null);
      });
      if (db === null) {
        return null;
      }
      const rows = await Promise.all(
        [...db.objectStoreNames].map(
          (store) =>
            new Promise((resolve) => {
              const request = db.transaction(store).objectStore(store).getAll();
              request.onsuccess = () => resolve(request.result);
            }),
        ),
      );
      db.close();
      return { name, rows };
    }),
  );
  return JSON.stringify([databases, { ...localStorage }, { ...sessionStorage }]);
}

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

describe('without accounts', () => {
  it.each(['missing', 'page'] as const)('shows nothing of them (%s)', async (accounts) => {
    gateway.accounts = accounts;
    const page = openPage('');
    await page.started;
    await screen.findByLabelText('Add or search');
    expect(page.account.getState().status).toBe('off');
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Account' })).not.toBeInTheDocument();
    expect(gateway.calls.filter((call) => call.path.startsWith('/accounts/'))).toHaveLength(1);

    await page.account.check(); // as on every return to the page
    expect(gateway.calls.filter((call) => call.path.startsWith('/accounts/'))).toHaveLength(1);
  });

  it('shows nothing of them while the server cannot be reached', async () => {
    gateway.checkme.online = false;
    await openPage('').started;
    await screen.findByLabelText('Add or search');
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('shows the device\'s own data again when they were switched off, and the account\'s once they are back', async () => {
    gateway.list(listId, gateway.household('Home', ['Ana']), ['milk']);
    const page = await signInAs('Ana');
    await openList('milk');
    page.close();
    gateway.accounts = 'page';
    const off = openPage('');
    await off.started;
    expect(off.account.getState()).toMatchObject({ status: 'off', me: null, data: { owner: null } });
    off.close();
    gateway.accounts = 'on';
    const on = openPage('');
    await on.started;
    expect(on.account.getState()).toMatchObject({ status: 'signedIn', me: { displayName: 'Ana' } });
    expect(await item('milk')).toBeInTheDocument();
  });
});

describe('signing in', () => {
  it('offers the providers, leaves for the chosen one and comes back to the same page', async () => {
    gateway.checkme.seed(listId, ['bread']);
    const page = openPage(`#/l/${listId}`);
    await item('bread');
    await user.click(await button('Sign in'));
    await user.click(await button('Test sign-in'));
    // The list's ID gives access to it, so it is not in an address that ends up in logs.
    expect(page.goTo).toHaveBeenCalledExactlyOnceWith('/accounts/v1/signin/test?returnUrl=%2F');

    page.close();
    gateway.signIn('Ana');
    window.history.replaceState(null, '', '/');
    openPage();
    expect(await item('bread')).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/l/${listId}`);
    expect(within(await openMenu()).getByText('Signed in as Ana')).toBeInTheDocument();
  });

  it('shows nothing of the device\'s own data while it waits to hear who came back', async () => {
    const page = openPage('');
    await add('secret of the device');
    await page.started;
    page.account.signIn('test');
    page.close();
    gateway.signIn('Ana');
    window.history.replaceState(null, '', '/');
    const next = openPage();
    expect(next.account.getState().data).toBeNull();
    await next.started;
    expect(next.data.map((x) => x.owner)).toEqual([gateway.cookie]);
    await nothingLeft();
  });

  it('starts with what the device has when the answer takes too long', async () => {
    const page = await signInAs('Ana');
    page.account.signIn('test');
    page.close();
    gateway.silent = true;
    const slow = openPage('', { answerWithinMs: 20 });
    expect(await button('Account')).toBeInTheDocument();
    expect(slow.account.getState()).toMatchObject({ status: 'signedIn', data: { owner: gateway.cookie } });
  });

  it.each([
    ['cancelled', 'Signing in was cancelled.'],
    ['failed', 'Signing in did not work. Try again later.'],
  ])('says so when it was %s, and takes that out of the address', async (outcome, message) => {
    const page = openPage(`?a=1&signin=${outcome}#/l/${listId}`);
    await page.started;
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(window.location.href).toMatch(new RegExp(`/\\?a=1#/l/${listId}$`));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  it('keeps the device\'s own list apart, and shows it again after signing out', async () => {
    const page = openPage('');
    await add('candles');
    const own = localStorage.getItem(lastListKey);
    await signInAs('Ana', page);
    await nothingLeft();
    expect(screen.queryByRole('checkbox', { name: 'candles' })).not.toBeInTheDocument();
    await choose('Sign out');
    await confirm('Sign out');
    expect(await item('candles')).toBeInTheDocument();
    expect(localStorage.getItem(lastListKey)).toBe(own);
  });
});

describe('the account menu', () => {
  it('changes the name', async () => {
    await signInAs('Ana');
    await choose('Change your name');
    const field = await screen.findByLabelText('Name');
    expect(field).toHaveValue('Ana');
    await user.clear(field);
    await user.type(field, ' Ana Maria {Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(await openMenu()).getByText('Signed in as Ana Maria')).toBeInTheDocument();
  });

  it('creates a household and switches between households; a new page keeps the choice', async () => {
    const page = await signInAs('Ana');
    for (const name of ['Home', 'Cabin']) {
      await choose('New household');
      await user.type(await screen.findByLabelText('Name'), `${name}{Enter}`);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(page.account.getState().household?.name).toBe(name); // the new one is the chosen one
    }
    const menu = await openMenu();
    expect(within(menu).getByRole('menuitemradio', { name: 'Cabin' })).toBeChecked();
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Home' }));
    page.close();

    const next = openPage('');
    await next.started;
    expect(next.account.getState().household?.name).toBe('Home');
    expect(within(await openMenu()).getByRole('menuitemradio', { name: 'Home' })).toBeChecked();
  });

  it('makes one household when the first try got no answer', async () => {
    const page = await signInAs('Ana');
    await choose('New household');
    await user.type(await screen.findByLabelText('Name'), 'Home');
    gateway.loseAnswerTo = 'POST /parties';
    await user.click(await button('Create'));
    expect(await screen.findByText('The server cannot be reached. Check the connection and try again.')).toBeInTheDocument();
    await user.click(await button('Create'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await act(() => page.account.check());
    expect(page.account.getState().me?.parties.map((x) => x.name)).toEqual(['Home']);
  });

  it('falls back to another household when the chosen one is gone', async () => {
    gateway.household('Home', ['Ana']);
    (await signInAs('Ana')).close();
    localStorage.setItem(`checkme.household@${gateway.cookie}`, '"gone"');
    const next = openPage('');
    await next.started;
    expect(next.account.getState().household?.name).toBe('Home');
  });

  it('works offline as far as it can: the name and the households are still there', async () => {
    gateway.household('Home', ['Ana']);
    (await signInAs('Ana')).close();
    gateway.checkme.online = false;
    await openPage('').started;
    const menu = await openMenu();
    expect(within(menu).getByText('Signed in as Ana')).toBeInTheDocument();
    expect(within(menu).getByRole('menuitemradio', { name: 'Home' })).toBeInTheDocument();
  });
});

describe('signing out', () => {
  it('leaves nothing of the household in the browser', async () => {
    const home = gateway.household('Our home', ['Ana']);
    gateway.list(listId, home, ['oat milk']);
    gateway.store(storeId, home, 'Corner shop');
    const page = await signInAs('Ana');
    const accountId = gateway.cookie as string;
    await openList('oat milk');
    rememberBarcode('4006381333931', 'oat milk');
    await act(async () => page.data[0].stores?.show({ id: storeId }));
    expect(await unsent(page)).toBe(0);
    const traces = ['oat milk', listId, 'Our home', home, 'Ana', accountId, 'Corner shop', storeId];
    const before = await browserStorage();
    expect(traces.filter((x) => !before.includes(x))).toEqual([]);

    await choose('Sign out');
    const dialog = await screen.findByRole('alertdialog', { name: 'Sign out?' });
    expect(within(dialog).queryByText(/not been sent/)).not.toBeInTheDocument();
    await confirm('Sign out');

    expect(await button('Sign in')).toBeInTheDocument();
    expect(gateway.cookie).toBeNull();
    await waitFor(async () => {
      const after = await browserStorage();
      expect(traces.filter((x) => after.includes(x))).toEqual([]);
    });
    expect(window.location.hash).not.toContain(listId);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('says first how many changes are unsent, and loses them only after that', async () => {
    gateway.list(listId, gateway.household('Home', ['Ana']), ['milk']);
    const page = await signInAs('Ana');
    await openList('milk');
    gateway.checkme.fail('POST', /ops/, 503, { times: 1000 });
    await add('eggs');
    await add('tea');

    await choose('Sign out');
    expect(await screen.findByText('2 changes have not been sent yet and will be lost.')).toBeInTheDocument();
    await user.click(await button('Cancel'));
    expect(await unsent(page)).toBe(2);
    expect(gateway.cookie).not.toBeNull();

    await choose('Sign out');
    await screen.findByText('2 changes have not been sent yet and will be lost.');
    await confirm('Sign out');
    expect(await button('Sign in')).toBeInTheDocument();
    expect(serverNames()).toEqual(['milk']);
  });

  it('sends what it can while it asks, and then no longer warns', async () => {
    gateway.list(listId, gateway.household('Home', ['Ana']), ['milk']);
    await signInAs('Ana');
    await openList('milk');
    gateway.checkme.fail('POST', /ops/, 503);
    await add('eggs');
    await choose('Sign out');
    await waitFor(() => expect(serverNames()).toEqual(['milk', 'eggs']));
    await waitFor(() => expect(screen.queryByText(/not been sent/)).not.toBeInTheDocument());
  });

  it('warns again when more is unsent than it said', async () => {
    const page = await signInAs('Ana');
    const unsentNow = vi.spyOn(page.account, 'unsent').mockResolvedValue(0);
    await choose('Sign out');
    const found = await button('Sign out');
    await waitFor(() => expect(found).toBeEnabled());
    unsentNow.mockResolvedValue(1); // another tab
    await user.click(found);
    expect(await screen.findByText('1 change has not been sent yet and will be lost.')).toBeInTheDocument();
    expect(gateway.cookie).not.toBeNull();
    await confirm('Sign out');
    expect(await button('Sign in')).toBeInTheDocument();
  });

  it('changes nothing without a connection, because the session would live on', async () => {
    const page = await signInAs('Ana');
    await choose('Sign out');
    gateway.checkme.online = false;
    await confirm('Sign out');
    expect(await screen.findByText('The server cannot be reached. Check the connection and try again.')).toBeInTheDocument();
    expect(page.account.getState()).toMatchObject({ status: 'signedIn', data: { owner: gateway.cookie } });
  });

  it('is not undone by an answer that was on its way', async () => {
    const page = await signInAs('Ana');
    let arrive = (): void => {};
    gateway.slowMe = new Promise((resolve) => {
      arrive = resolve;
    });
    const check = page.account.check();
    await act(async () => expect(await page.account.signOut()).toBeNull());
    arrive();
    await act(() => check);
    expect(page.account.getState()).toMatchObject({ status: 'signedOut', me: null, data: { owner: null } });
    expect(localStorage.getItem(accountKey)).toBeNull();
  });

  it('finishes at the next start what a closed page left undone', async () => {
    gateway.list(listId, gateway.household('Home', ['Ana']), ['oat milk']);
    const page = await signInAs('Ana');
    await openList('oat milk');
    page.close();
    // The page was closed right after the server had answered.
    localStorage.setItem('checkme.accountRemovals', JSON.stringify([gateway.cookie]));
    localStorage.removeItem(accountKey);
    gateway.cookie = null;
    await openPage('').started;
    expect(await browserStorage()).not.toContain('oat milk');
    expect(localStorage.getItem('checkme.accountRemovals')).toBeNull();
  });

  it('does not remove what someone made who signed in again after removing had failed', async () => {
    const page = await signInAs('Ana');
    page.close();
    localStorage.setItem('checkme.accountRemovals', JSON.stringify([gateway.cookie]));
    const failing = vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation(() => {
      throw new Error('refused');
    });
    const next = openPage('');
    await next.started;
    failing.mockRestore();
    expect(localStorage.getItem('checkme.accountRemovals')).toBeNull();
    await add('eggs');
    next.close();
    await openPage('').started;
    expect(await item('eggs')).toBeInTheDocument();
  });
});

describe('a session that ended', () => {
  /** Ana's session ended elsewhere, and she adds "eggs" after that. */
  async function endedWithChange() {
    gateway.list(listId, gateway.household('Home', ['Ana', 'Boris']), ['milk']);
    const page = await signInAs('Ana');
    await openList('milk');
    const ana = gateway.cookie as string;
    gateway.cookie = null;
    await add('eggs');
    await screen.findByText(/You are no longer signed in\./);
    return { page, ana };
  }

  it('asks to sign in again, keeps the changes and sends them after that', async () => {
    const { page, ana } = await endedWithChange();
    expect(await item('eggs')).toBeInTheDocument();
    expect(await unsent(page)).toBe(1);
    expect(serverNames()).toEqual(['milk']);

    await user.click(await button('Sign in again'));
    expect(await screen.findByText(/^Sign in as Ana\. Only that account gets the changes/)).toBeInTheDocument();
    await user.click(await button('Test sign-in'));
    expect(page.goTo).toHaveBeenCalledOnce();
    const next = await signInAs('Ana', page);

    expect(await item('eggs')).toBeInTheDocument();
    await waitFor(() => expect(serverNames()).toEqual(['milk', 'eggs']));
    expect(gateway.writes().every(({ by }) => by === ana)).toBe(true);
    expect(await unsent(next)).toBe(0);
    expect(screen.queryByText(/no longer signed in/)).not.toBeInTheDocument();
  });

  it('keeps the changes over a reload without a session', async () => {
    const { page } = await endedWithChange();
    page.close();
    const next = openPage();
    await next.started;
    expect(next.account.getState().status).toBe('ended');
    expect(await item('eggs')).toBeInTheDocument();
    expect(await screen.findByText(/You are no longer signed in\./)).toBeInTheDocument();
  });

  it('never sends them as someone else, also not as a member of the same household', async () => {
    const { page, ana } = await endedWithChange();
    const boris = await signInAs('Boris', page);
    expect(await screen.findByText(/^1 change by Ana is still on this device\./)).toBeInTheDocument();
    expect(window.location.hash).not.toContain(listId);
    await openList('milk');
    expect(screen.queryByRole('checkbox', { name: 'eggs' })).not.toBeInTheDocument();
    await add('bread');
    await waitFor(() => expect(serverNames()).toEqual(['milk', 'bread']));

    // He signs out; hers still wait for her.
    boris.close();
    const again = await signInAs('Ana');
    await waitFor(() => expect(serverNames()).toEqual(['milk', 'bread', 'eggs']));
    expect(again.account.getState().me?.id).toBe(ana);
    expect(gateway.writes().at(-1)?.by).toBe(ana);
  });

  it('does not send them when the next start finds someone else\'s session', async () => {
    const { page } = await endedWithChange();
    page.close();
    // Signed in without the app's own way: no note that the page is coming back.
    const boris = gateway.signIn('Boris');
    // The first question gets no good answer, so that only the check before sending can notice.
    gateway.refusals.set('GET /providers', { status: 503, code: 'unavailable' });
    const next = openPage();
    await next.started;
    expect(next.data[0].owner).not.toBe(boris);
    await waitFor(() => expect(next.account.getState().data?.owner).toBe(boris));
    await act(() => next.account.sendUnsent());
    expect(serverNames()).toEqual(['milk']);
    expect(gateway.writes().filter(({ by, path }) => by === boris && path.includes(listId))).toEqual([]);
  });

  it('removes the data of the one before when nothing of it is unsent', async () => {
    gateway.list(listId, gateway.household('Home', ['Ana']), ['oat milk']);
    const page = await signInAs('Ana');
    await openList('oat milk');
    gateway.cookie = null;
    await signInAs('Boris', page);
    await waitFor(async () => expect(await browserStorage()).not.toContain('oat milk'));
    expect(screen.queryByText(/still on this device/)).not.toBeInTheDocument();
  });

  it('can be signed out of, after the warning', async () => {
    await endedWithChange();
    await choose('Sign out');
    expect(await screen.findByText('1 change has not been sent yet and will be lost.')).toBeInTheDocument();
    await confirm('Sign out');
    expect(await button('Sign in')).toBeInTheDocument();
    expect(await browserStorage()).not.toContain('eggs');
  });

  it('goes on by itself when the session is there again', async () => {
    const { page } = await endedWithChange();
    gateway.signIn('Ana'); // in another tab
    await act(() => page.account.check());
    await waitFor(() => expect(serverNames()).toEqual(['milk', 'eggs']));
    expect(screen.queryByText(/no longer signed in/)).not.toBeInTheDocument();
  });
});

describe('another tab', () => {
  const changed = (value: string | null) => {
    if (value === null) {
      localStorage.removeItem(accountKey);
    } else {
      localStorage.setItem(accountKey, value);
    }
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: accountKey })));
  };

  it('that signs out takes this one along', async () => {
    gateway.list(listId, gateway.household('Home', ['Ana']), ['milk']);
    const page = await signInAs('Ana');
    await openList('milk');
    gateway.cookie = null;
    changed(null);
    expect(await button('Sign in')).toBeInTheDocument();
    expect(page.account.getState().data?.owner).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'milk' })).not.toBeInTheDocument();
  });

  it('lets go of the databases, so that they can be deleted', async () => {
    await signInAs('Ana');
    await nothingLeft();
    const blocked = vi.fn();
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase(`checkme@${gateway.cookie}`);
      request.onblocked = blocked;
      request.onsuccess = () => resolve();
    });
    expect(blocked).not.toHaveBeenCalled();
  });

  it('where someone else signs in shows their data here too', async () => {
    const page = await signInAs('Ana');
    const boris = gateway.signIn('Boris');
    changed(JSON.stringify({ id: boris, displayName: 'Boris', parties: [] }));
    await waitFor(() => expect(page.account.getState().data?.owner).toBe(boris));
    expect(within(await openMenu()).getByText('Signed in as Boris')).toBeInTheDocument();
  });
});

describe('deleting the account', () => {
  it('says what goes and what stays, deletes, and leaves nothing in the browser', async () => {
    gateway.household('Cabin', ['Ana']);
    gateway.household('Our home', ['Boris', 'Ana']);
    await signInAs('Ana');
    const ana = gateway.cookie as string;
    await choose('Delete account');
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete your account?' });
    expect(
      await within(dialog).findByText('Deleted too, with all lists, stores and stock, because nobody else is a member: Cabin.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('These go on without you: Our home.')).toBeInTheDocument();
    await confirm('Delete account');
    expect(await button('Sign in')).toBeInTheDocument();
    expect(gateway.hasAccount(ana)).toBe(false);
    await waitFor(async () => {
      const after = await browserStorage();
      expect(['Cabin', 'Our home', ana].filter((x) => after.includes(x))).toEqual([]);
    });
  });

  it('cannot be done by the only owner of a household with others', async () => {
    gateway.household('Our home', ['Ana', 'Boris']);
    await signInAs('Ana');
    await choose('Delete account');
    expect(await screen.findByText(/^You are the only owner of Our home\./)).toBeInTheDocument();
    expect(await button('Delete account')).toBeDisabled();
  });

  it('is possible for an owner next to another owner', async () => {
    gateway.household('Our home', ['Ana', 'Boris'], { Boris: 'owner' });
    await signInAs('Ana');
    await choose('Delete account');
    expect(await screen.findByText('These go on without you: Our home.')).toBeInTheDocument();
  });

  it.each([
    [409, 'last_owner', /^You are the only owner of a household with other members\./],
    [404, 'not_found', 'That did not work. Try again later.'],
    [429, 'rate_limited', 'Too many tries. Wait a minute and try again.'],
    [401, 'signed_out', 'You are no longer signed in. Sign in again first.'],
  ])('keeps everything when the server refuses with %s %s', async (status, code, message) => {
    const page = await signInAs('Ana');
    gateway.refusals.set('DELETE /me', { status, code });
    await choose('Delete account');
    await confirm('Delete account');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(page.account.getState().data?.owner).toBe(gateway.cookie);
    expect(localStorage.getItem(accountKey)).not.toBeNull();
  });

  it('is not offered blindly without a connection', async () => {
    await signInAs('Ana');
    gateway.checkme.online = false;
    await choose('Delete account');
    expect(await screen.findByText('The server cannot be reached. Check the connection and try again.')).toBeInTheDocument();
    expect(await button('Delete account')).toBeDisabled();
  });
});

describe.each<[Language, Readonly<Record<'account' | 'signedIn' | 'signOut' | 'title' | 'one' | 'two' | 'again' | 'ended', string>>]>([
  [
    'bg',
    {
      account: 'Профил',
      signedIn: 'Влязъл профил: Ana',
      signOut: 'Изход',
      title: 'Излизаш ли от профила?',
      one: '1 промяна още не е изпратена и ще се загуби.',
      two: '2 промени още не са изпратени и ще се загубят.',
      again: 'Влез отново',
      ended: 'Вече не си в профила си. Промените ти остават на това устройство и ще се изпратят, след като влезеш отново.',
    },
  ],
  [
    'es',
    {
      account: 'Cuenta',
      signedIn: 'Sesión iniciada: Ana',
      signOut: 'Cerrar sesión',
      title: '¿Cerrar sesión?',
      one: '1 cambio aún no se ha enviado y se perderá.',
      two: '2 cambios aún no se han enviado y se perderán.',
      again: 'Volver a iniciar sesión',
      ended: 'Tu sesión ha terminado. Tus cambios se quedan en este dispositivo y se envían cuando vuelvas a iniciar sesión.',
    },
  ],
])('in %s', (language, words) => {
  it('words the menu, the warning and the ended session', async () => {
    localStorage.setItem(languageKey, language);
    const page = await signInAs('Ana');
    await user.click(await button(words.account));
    expect(await screen.findByText(words.signedIn)).toBeInTheDocument();
    const unsentNow = vi.spyOn(page.account, 'unsent').mockResolvedValue(1);
    await user.click(screen.getByRole('menuitem', { name: words.signOut }));
    expect(await screen.findByRole('alertdialog', { name: words.title })).toBeInTheDocument();
    expect(await screen.findByText(words.one)).toBeInTheDocument();
    unsentNow.mockResolvedValue(2);
    await confirm(words.signOut);
    expect(await screen.findByText(words.two)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    gateway.cookie = null;
    await act(() => page.account.check());
    expect(await screen.findByText(words.ended)).toBeInTheDocument();
    expect(await button(words.again)).toBeInTheDocument();
  });
});
