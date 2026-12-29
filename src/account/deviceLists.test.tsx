// Lists of someone who is not signed in where there are accounts (CM-101, PLAN.md D24): they live on the device only, and
// the server is never asked about them. The whole app with the real stores on IndexedDB and a fake gateway.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey } from '../i18n/languages';
import { readLastListId } from '../routing/lastList';
import { button, freshBrowserPerTest, gateway, item, openPage, signInAs, user } from '../test/accountPages';

const sharedId = '254aff23-20dd-4438-a07c-1569d28eb70e';

/** Addresses of the event streams the app opened; jsdom has no EventSource. */
let streams: string[] = [];

freshBrowserPerTest();
beforeEach(() => {
  streams = [];
  vi.stubGlobal(
    'EventSource',
    class {
      constructor(url: string) {
        streams.push(url);
      }
      addEventListener(): void {}
      close(): void {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

type Page = ReturnType<typeof openPage>;

const add = async (name: string) => {
  await user.type(await screen.findByLabelText('Add or search'), `${name}{Enter}`);
  await item(name);
};
const documentCalls = () => gateway.calls.filter(({ path }) => path.startsWith('/api/')).map(({ method, path }) => `${method} ${path}`);
const openedId = () => window.location.hash.replace('#/l/', '');

/** Everything that makes the app send: the connection is back, the user returns to the page, and a pass by hand. */
/** One of the main places; that of the household shows once the server is known to have accounts. */
const link = (name: string) => screen.findByRole('link', { name });

async function nudge(page: Page): Promise<void> {
  await act(async () => {
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    await page.account.check();
    await page.account.sendUnsent();
  });
}

describe('a list made with nobody signed in', () => {
  it('can be used in every way and is there after a reload, without a request about it', async () => {
    const page = openPage('');
    await link('Household');
    for (const name of ['milk', 'bread', 'tea']) {
      await add(name);
    }
    await user.click(await button('Edit milk'));
    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'oat milk');
    await user.type(screen.getByLabelText('Quantity'), '2');
    await user.click(await button('Save'));
    await user.click(await item('bread'));
    await item('oat milk 2 pcs');
    await user.click(await button('Edit tea'));
    await user.click(await button('Remove'));
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'tea' })).not.toBeInTheDocument());
    await nudge(page);
    const id = openedId();
    page.close();

    const next = openPage('');
    await next.started;
    expect(await item('oat milk 2 pcs')).not.toBeChecked();
    expect(await item('bread')).toBeChecked();
    expect(openedId()).toBe(id);
    await nudge(next);
    expect(documentCalls()).toEqual([]);
    expect(streams).toEqual([]);
  });

  it('works when the server was never reached, and is not sent once it is', async () => {
    gateway.checkme.online = false;
    const page = openPage('');
    await add('milk');
    page.close();
    const next = openPage('');
    await item('milk');
    gateway.checkme.online = true;
    await nudge(next);
    await link('Household');
    await add('eggs');
    await nudge(next);
    expect(documentCalls()).toEqual([]);
    expect(streams).toEqual([]);
  });

  it('is sent once the server turns out to have no accounts', async () => {
    gateway.accounts = 'page';
    gateway.checkme.online = false;
    const page = openPage('');
    await add('milk');
    await waitFor(() => expect(openedId()).toHaveLength(36));
    gateway.checkme.online = true;
    await nudge(page);
    await waitFor(() => expect(gateway.checkme.items(openedId()).map((x) => x.name)).toEqual(['milk']));
    await waitFor(() => expect(streams).toEqual([expect.stringContaining(`/lists/${openedId()}/events`)]));
  });

  it('does not hold up a list that someone shared', async () => {
    const page = openPage('');
    await add('milk');
    gateway.checkme.seed(sharedId, ['cake']);
    act(() => void (window.location.hash = `#/l/${sharedId}`));
    await item('cake');
    await add('candles');
    await waitFor(() => expect(gateway.checkme.items(sharedId).map((x) => x.name)).toEqual(['cake', 'candles']));
    await nudge(page);
    expect(documentCalls().every((call) => call.includes(sharedId))).toBe(true);
    expect(streams).toHaveLength(1);
  });

  it.runIf(__FEATURE_STORES__)('goes for a store too', async () => {
    const page = openPage('#/stores');
    await user.click(await button('New store'));
    await user.type(await screen.findByLabelText('Name'), 'Corner shop{Enter}');
    await user.click(await button('Share store'));
    expect(await screen.findByText(/^The link does not work for others: only this device has the store\./)).toBeInTheDocument();
    await nudge(page);
    expect(documentCalls()).toEqual([]);
  });
});

describe('sharing it', () => {
  const shared = () => screen.queryByTestId('share-link');

  it('says that it needs an account, and offers to sign in', async () => {
    const page = openPage('');
    await add('milk');
    await link('Household');
    await user.click(await button('Open list'));
    const dialog = await screen.findByRole('dialog', { name: 'Open a list' });
    expect(within(dialog).getByText('This list is only on this device. To share lists, you need an account.')).toBeInTheDocument();
    expect(shared()).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('img')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }));
    await user.click(await button('Test sign-in'));
    expect(page.goTo).toHaveBeenCalledOnce();
  });

  it('says so offline as well, once the server was seen to have accounts', async () => {
    const page = openPage('');
    await add('milk');
    await link('Household');
    page.close();
    gateway.checkme.online = false;
    await openPage('').started;
    await item('milk');
    await user.click(await button('Open list'));
    const dialog = await screen.findByRole('dialog', { name: 'Open a list' });
    expect(within(dialog).getByText(/you need an account\.$/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument(); // no way to do it now
  });

  it('claims nothing about accounts before the server was reached, and shows the link when there are none', async () => {
    gateway.accounts = 'page';
    gateway.checkme.online = false;
    const page = openPage('');
    await add('milk');
    await user.click(await button('Open list'));
    expect(await screen.findByText('This list is only on this device. It cannot be shared while the server cannot be reached.')).toBeInTheDocument();
    expect(shared()).not.toBeInTheDocument();
    gateway.checkme.online = true;
    await nudge(page);
    await waitFor(() => expect(shared()).toHaveTextContent(openedId()));
    expect(screen.queryByText(/only on this device/)).not.toBeInTheDocument();
  });

  it.each([
    ['bg', 'Отвори списък', 'Този списък е само на това устройство. За да споделяш списъци, ти трябва профил.'],
    ['es', 'Abrir lista', 'Esta lista solo está en este dispositivo. Para compartir listas necesitas una cuenta.'],
  ])('is worded in %s', async (language, open, message) => {
    localStorage.setItem(languageKey, language);
    await openPage('').started;
    await user.click(await button(open));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('several lists on the device', () => {
  it('are offered to go back to, also from a list that someone shared', async () => {
    openPage('');
    await add('milk');
    await add('bread');
    const first = openedId();
    await user.click(await button('New list'));
    await waitFor(() => expect(openedId()).not.toBe(first));
    await add('nails');

    gateway.checkme.seed(sharedId, ['cake']);
    act(() => void (window.location.hash = `#/l/${sharedId}`));
    await item('cake');
    await user.click(await button('Open list'));
    expect(await screen.findByTestId('share-link')).toBeInTheDocument();
    const lists = await screen.findByRole('list', { name: 'Other lists on this device' });
    expect(within(lists).getAllByRole('button').map((x) => x.textContent)).toEqual(expect.arrayContaining(['milk and bread', 'nails']));
    await user.click(within(lists).getByRole('button', { name: 'milk and bread' }));
    await item('milk');
    expect(openedId()).toBe(first);

    await user.click(await button('Open list'));
    expect(within(await screen.findByRole('list', { name: 'Other lists on this device' })).getAllByRole('button')).toHaveLength(1);
  });

  it('are not shown to someone who is signed in', async () => {
    const page = openPage('');
    await add('milk');
    const own = readLastListId();
    const next = await signInAs('Ana', page);
    await user.click(await button('Not now')); // to copying them (copyLists.test.tsx)
    expect(await next.account.deviceLists()).toEqual([]);
    await user.click(await button('Open list'));
    await screen.findByRole('dialog', { name: 'Open a list' });
    expect(screen.queryByText('Other lists on this device')).not.toBeInTheDocument();
    expect(openedId()).not.toBe(own);
  });
});
