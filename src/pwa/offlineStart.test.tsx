// Offline start (CM-035): the service worker serves the app shell, and the app comes up with no
// network from what IndexedDB holds. Each "session" is a new store on the same IndexedDB database
// with nothing carried over in memory, as after closing the installed app and opening it again.
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { createCheckmeApi } from '../api/client';
import { lastListKey } from '../routing/lastList';
import { listIdFromHash } from '../routing/shareLink';
import { openLocalDb } from '../store/localDb';
import { SyncedListStore } from '../store/SyncedListStore';
import { FakeCheckmeServer } from '../test/fakeServer';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
let dbCount = 0;
const stores: SyncedListStore[] = [];

function setup() {
  const server = new FakeCheckmeServer();
  const dbName = `checkme-offline-start-${++dbCount}`;
  const connectivity = new EventTarget();
  let ids = 0;

  /** Opens the app on a fresh store; `hash` null is a start from the installed app's icon (`start_url`). */
  const startApp = (hash: string | null) => {
    window.history.replaceState(null, '', hash === null ? '/' : `/${hash}`);
    const store = new SyncedListStore({
      api: createCheckmeApi(server.baseUrl, server.fetch),
      db: openLocalDb(dbName),
      newId: () => `00000000-0000-4000-8000-${String(++ids + dbCount * 10_000).padStart(12, '0')}`,
      setTimer: () => () => {}, // retries fire only when a test says so
      connectivity,
      log: () => {},
    });
    stores.push(store);
    const view = render(<App store={store} />);
    return { store, unmount: view.unmount };
  };

  const quit = async (session: { store: SyncedListStore; unmount: () => void }): Promise<void> => {
    session.unmount();
    await session.store.close();
  };

  const goOnline = async (store: SyncedListStore): Promise<void> => {
    server.online = true;
    connectivity.dispatchEvent(new Event('online'));
    await store.idle();
  };

  return { server, startApp, quit, goOnline };
}

const outstandingNames = () =>
  within(screen.getByRole('list', { name: 'Outstanding' }))
    .getAllByRole('checkbox')
    .map((x) => x.textContent);

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});

describe('offline start', () => {
  it('opens the last list from IndexedDB with no network, keeps edits, and sends them once online', async () => {
    const { server, startApp, quit, goOnline } = setup();
    server.seed(listId, ['milk', 'bread']);
    const user = userEvent.setup();

    // Online once: the list is fetched and stored in the browser.
    const first = startApp(`#/l/${listId}`);
    expect(await screen.findByRole('checkbox', { name: 'bread' })).toBeInTheDocument();
    await first.store.idle();
    expect(localStorage.getItem(lastListKey)).toBe(listId);
    await quit(first);

    // Started again from the home screen with no network at all.
    server.online = false;
    const requestsBefore = server.requests.length;
    const second = startApp(null);
    expect(await screen.findByRole('checkbox', { name: 'milk' })).toBeInTheDocument();
    expect(outstandingNames()).toEqual(['milk', 'bread']);
    expect(listIdFromHash(window.location.hash)).toBe(listId);

    await user.click(screen.getByRole('checkbox', { name: 'milk' }));
    await user.type(screen.getByLabelText('Add or search'), 'eggs{Enter}');
    expect(outstandingNames()).toEqual(['bread', 'eggs']);
    await second.store.idle();
    expect(server.requests.length).toBe(requestsBefore); // nothing reached the server
    expect(second.store.status().pendingOps).toBe(2);

    // Network back: the queued edits reach the server once.
    await goOnline(second.store);
    await waitFor(() =>
      expect(server.items(listId).map((x) => `${x.name}:${x.state}`)).toEqual([
        'milk:done',
        'bread:outstanding',
        'eggs:outstanding',
      ]),
    );
    expect(second.store.status().pendingOps).toBe(0);
    await quit(second);
  });

  it('a first start with no network creates a list the user can fill, and the server gets it later', async () => {
    const { server, startApp, goOnline } = setup();
    server.online = false;
    const user = userEvent.setup();

    const session = startApp(null);
    const input = await screen.findByLabelText('Add or search');
    await waitFor(() => expect(listIdFromHash(window.location.hash)).not.toBeNull());
    const createdId = listIdFromHash(window.location.hash) as string;

    await user.type(input, 'tea{Enter}');
    expect(outstandingNames()).toEqual(['tea']);

    await goOnline(session.store);
    await waitFor(() => expect(server.items(createdId).map((x) => x.name)).toEqual(['tea']));
  });
});
