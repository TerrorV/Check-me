// The settings of photo recognition (CM-087): each action, each error, and that the keys stay out of the browser.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createCheckmeApi } from '../api/client';
import App from '../App';
import type { InventoryFailure, InventoryResult } from '../inventory/client';
import { inventorySettingsKey } from '../inventory/settings';
import { openLocalDb } from '../store/localDb';
import { MemoryListStore } from '../store/MemoryListStore';
import { SyncedListStore } from '../store/SyncedListStore';
import type { ListStore } from '../store/types';
import { FakeInventoryApi } from '../test/fakeInventory';
import { FakeCheckmeServer } from '../test/fakeServer';
import { adminKey, configuredKey, engine, enteredKey, FakeRecognitionService } from '../test/fakeRecognition';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const newKey = 'sk-test-0123456789-WXYZ';

type User = ReturnType<typeof userEvent.setup>;

const failure = (status: number, code?: string, detail?: string): InventoryFailure => ({ ok: false, status, code, detail });
const button = (name: string | RegExp, within_: HTMLElement = document.body) => within(within_).getByRole('button', { name });
const card = (name: string) => screen.getByRole('region', { name });
const adminField = () => screen.findByLabelText('Admin key');
const keyField = () => screen.getByLabelText('New API key');

function openApp(service: FakeRecognitionService, hash = '#/inventory/recognition', store?: ListStore) {
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'household-key' }));
  window.history.replaceState(null, '', `/${hash}`);
  const api = new FakeInventoryApi({ recognition: service });
  render(<App store={store ?? new MemoryListStore({ lists: [{ id: listId, items: [] }] })} inventoryApi={() => api} />);
  return { api, user: userEvent.setup() };
}

async function unlock(user: User, key = adminKey): Promise<void> {
  await user.type(await adminField(), key);
  await user.click(button('Continue'));
}

/** The screen as it is after the admin key was accepted. */
async function openSettings(service = new FakeRecognitionService()) {
  const opened = openApp(service);
  await unlock(opened.user);
  await screen.findByRole('heading', { name: 'Engines' });
  return { ...opened, service };
}

async function enterKey(user: User, key = newKey, name = 'claude'): Promise<void> {
  await user.click(button(/^(Enter|Replace) key$/, card(name)));
  await user.type(keyField(), key);
  await user.click(button('Save key'));
}

// Loaded on first use by the app; here already, so that no test waits for them on a busy machine.
beforeAll(() => Promise.all([import('../inventory/InventorySection'), import('./RecognitionSettingsScreen')]));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('the admin key', () => {
  it('is asked for each time the screen opens, before anything is read', async () => {
    const service = new FakeRecognitionService();
    const { user } = openApp(service, '#/inventory/settings');
    await user.click(await screen.findByRole('button', { name: 'Photo recognition settings' }));
    expect(window.location.hash).toBe('#/inventory/recognition');
    const field = await adminField();
    expect(field).toHaveAttribute('type', 'password');
    expect(field).toHaveAttribute('autocomplete', 'new-password');
    expect(service.calls).toEqual([]);

    await unlock(user);
    expect(await screen.findByRole('heading', { name: 'Engines' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Admin key')).not.toBeInTheDocument();

    await user.click(button('Back to the inventory settings'));
    await user.click(await screen.findByRole('button', { name: 'Photo recognition settings' }));
    expect(await adminField()).toHaveValue('');
    expect(screen.queryByRole('heading', { name: 'Engines' })).not.toBeInTheDocument();
  });

  it('is refused when it is wrong, empty or cannot be a key', async () => {
    const service = new FakeRecognitionService();
    const { user } = openApp(service);
    await adminField();
    await user.click(button('Continue'));
    expect(screen.getByText('Enter the admin key.')).toBeInTheDocument();
    await unlock(user, 'ключ');
    expect(screen.getByText('This admin key is not accepted. Enter the right one.')).toBeInTheDocument();
    expect(service.calls).toEqual([]);

    await user.clear(await adminField());
    await unlock(user, 'wrong');
    expect(await screen.findByText('This admin key is not accepted. Enter the right one.')).toBeInTheDocument();
    await user.clear(await adminField());
    await unlock(user);
    expect(await screen.findByRole('heading', { name: 'Engines' })).toBeInTheDocument();
  });

  it('is asked for again when it is no longer accepted', async () => {
    const { user, service } = await openSettings();
    service.adminKey = 'another-admin-key';
    await enterKey(user);
    expect(await adminField()).toHaveValue('');
    expect(screen.getByText('This admin key is not accepted. Enter the right one.')).toBeInTheDocument();
    expect(service.keys).toEqual([]);
  });

  it.each([
    [failure(401), 'InventoryService refused the API key. Check the settings.'],
    [failure(501, 'no_engine'), 'InventoryService has no RecognitionService set up, so there is nothing to choose here.'],
    [failure(502, 'unreachable'), 'InventoryService cannot reach RecognitionService. Check that it is running.'],
    [failure(404), 'There is no InventoryService at this address, or it is an older version. Check the settings.'],
    [failure(0), 'Could not reach InventoryService. Check the address, and that it allows this page (CORS).'],
  ])('stays in the field when the settings cannot be read ($status $code)', async (problem, text) => {
    const service = new FakeRecognitionService();
    service.failNext.set('getSettings', problem);
    const { user } = openApp(service);
    await unlock(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    await user.click(button('Continue'));
    expect(await screen.findByRole('heading', { name: 'Engines' })).toBeInTheDocument();
  });

  it('is not asked for before InventoryService itself is set up', async () => {
    window.history.replaceState(null, '', '/#/inventory/recognition');
    render(<App store={new MemoryListStore()} inventoryApi={() => new FakeInventoryApi()} />);
    expect(await screen.findByLabelText('InventoryService address')).toBeInTheDocument();
    expect(screen.queryByLabelText('Admin key')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Photo recognition settings' })).not.toBeInTheDocument();
  });
});

it('explains who pays, where to stop the spending, where photos go and which key it takes', async () => {
  await openSettings();
  const about = within(screen.getByRole('region', { name: 'Before you enter a key' })).getAllByRole('listitem');
  expect(about.map((x) => x.textContent)).toEqual([
    expect.stringMatching(/owns the API key pays: the provider, .* bills them for every photo/),
    expect.stringMatching(/Set a spending limit with the provider first/),
    expect.stringMatching(/Every photo goes to that provider/),
    expect.stringMatching(/must be an API key\. A Claude login or subscription does not work/),
    expect.stringMatching(/^The photo goes to the server .* It is not kept\./),
  ]);
});

describe('an engine', () => {
  it.each([
    [engine('claude'), 'No key yet.', ['Enter key']],
    [engine('claude', { key: enteredKey('WXYZ') }), /^Key ending in WXYZ, set Dec 23, 2026, .*\.$/, ['Replace key', 'Test', 'Remove key']],
    [engine('claude', { key: enteredKey(null) }), /^Key set Dec 23, 2026, .*\.$/, ['Replace key', 'Test', 'Remove key']],
    [engine('claude', { key: configuredKey('WXYZ') }), 'Key ending in WXYZ, from the configuration of RecognitionService.', ['Replace key', 'Test']],
    [engine('claude', { key: configuredKey(null) }), 'Key from the configuration of RecognitionService.', ['Replace key', 'Test']],
    [engine('claude', { needsKey: false }), 'No key. This engine works without one.', ['Enter key', 'Test']],
  ])('shows its state and what can be done (%#)', async (shown, state, actions) => {
    await openSettings(new FakeRecognitionService({ engines: [shown] }));
    expect(within(card('claude')).getByText(state)).toBeInTheDocument();
    expect(within(card('claude')).getAllByRole('button').map((x) => x.textContent)).toEqual(actions);
  });

  it('says so when there is none', async () => {
    await openSettings(new FakeRecognitionService({ engines: [] }));
    expect(screen.getByText('RecognitionService offers no engine. Engines are added in its configuration.')).toBeInTheDocument();
  });
});

describe('entering a key', () => {
  it('sends it, clears the field and shows the last 4 characters', async () => {
    const { user, service } = await openSettings(new FakeRecognitionService({ engines: [engine('claude'), engine('other')] }));
    await user.click(button('Enter key', card('claude')));
    expect(keyField()).toHaveAttribute('type', 'password');
    expect(keyField()).toHaveAttribute('autocomplete', 'new-password');
    await user.type(keyField(), `  ${newKey} `);
    await user.click(button('Save key'));

    expect(await within(card('claude')).findByText(/^Key ending in WXYZ/)).toBeInTheDocument();
    expect(within(card('claude')).getByRole('alert')).toHaveTextContent('Key saved. Test it to see whether it works.');
    expect(service.keys).toEqual([{ engine: 'claude', key: newKey }]);
    expect(within(card('other')).getByText('No key yet.')).toBeInTheDocument();
    expect(screen.queryByLabelText('New API key')).not.toBeInTheDocument();
    await user.click(button('Replace key', card('claude')));
    expect(keyField()).toHaveValue('');
  });

  it('replaces the one there is', async () => {
    const { user, service } = await openSettings(new FakeRecognitionService({ engines: [engine('claude', { key: configuredKey('AAAA') })] }));
    await enterKey(user);
    expect(await screen.findByText(/^Key ending in WXYZ, set/)).toBeInTheDocument();
    expect(service.keys).toHaveLength(1);
  });

  it('is given up with Cancel, which clears the field', async () => {
    const { user, service } = await openSettings();
    await user.click(button('Enter key'));
    await user.type(keyField(), newKey);
    await user.click(button('Cancel'));
    await user.click(button('Enter key'));
    expect(keyField()).toHaveValue('');
    expect(service.keys).toEqual([]);
  });

  it('refuses nothing, and what cannot be a key, without sending it', async () => {
    const { user, service } = await openSettings();
    await user.click(button('Enter key'));
    await user.click(button('Save key'));
    expect(screen.getByText('Enter the API key.')).toBeInTheDocument();
    await user.type(keyField(), 'my Claude password');
    await user.click(button('Save key'));
    expect(screen.getByText(/^An API key is one word without spaces/)).toBeInTheDocument();
    expect(service.keys).toEqual([]);
  });

  it.each([
    [failure(400, 'bad_request', 'It must be one word.'), /did not accept this/],
    [failure(404, 'not_found'), /no longer has this engine/],
    [failure(413, 'too_large'), /too long for RecognitionService/],
    [failure(415, 'unsupported_type'), /cannot read what this app sends/],
    [failure(502, 'bad_answer'), /InventoryService cannot read/],
    [failure(502, 'internal_error'), /Photo recognition has a problem at the moment/],
    [failure(504, 'timeout'), /did not answer in time/],
  ])('says why it was not saved ($status $code) and keeps it in the field', async (problem, text) => {
    const { user, service } = await openSettings();
    service.failNext.set('setKey', problem);
    await enterKey(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(keyField()).toHaveValue(newKey);
    await user.click(button('Save key'));
    expect(await screen.findByText(/^Key ending in WXYZ/)).toBeInTheDocument();
  });

  it('says that the screen may be out of date when it cannot be read again', async () => {
    const { user, service } = await openSettings();
    service.failNext.set('getSettings', failure(504, 'timeout'));
    await enterKey(user);
    expect(await screen.findByText(/did not answer in time.*may be out of date/)).toBeInTheDocument();
    expect(screen.getByText('Key saved. Test it to see whether it works.')).toBeInTheDocument();
    await user.click(button('Try again'));
    expect(await screen.findByText(/^Key ending in WXYZ/)).toBeInTheDocument();
    expect(screen.queryByText(/may be out of date/)).not.toBeInTheDocument();
  });
});

describe('testing a key', () => {
  const withKey = () => new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('WXYZ') })] });

  it('says that it works', async () => {
    const { user, service } = await openSettings(withKey());
    await user.click(button('Test'));
    expect(await screen.findByText('It works: claude answered.')).toBeInTheDocument();
    expect(service.calls.filter((x) => x === 'test')).toHaveLength(1);
  });

  it('says that it is running, and lets nobody start another one', async () => {
    const service = withKey();
    let answer: () => void = () => undefined;
    const admin = service.admin.bind(service);
    service.admin = (key) => ({
      ...admin(key),
      test: () => new Promise<InventoryResult<{ ok: boolean; code: null }>>((resolve) => (answer = () => resolve({ ok: true, value: { ok: true, code: null } }))),
    });
    const { user } = await openSettings(service);
    await user.click(button('Test'));
    expect(screen.getByText('Testing. This can take a minute…')).toBeInTheDocument();
    for (const name of ['Replace key', 'Test', 'Remove key']) {
      expect(button(name)).toBeDisabled();
    }
    await act(async () => answer());
    expect(screen.getByText('It works: claude answered.')).toBeInTheDocument();
    expect(button('Test')).toBeEnabled();
  });

  it.each([
    ['key_refused', /does not accept this key/],
    ['no_credit', /no credit left or has reached its spending limit/],
    ['model_unavailable', /does not know the chosen model/],
    ['unreachable', /provider could not be reached/],
    ['rate_limited', /too many requests from this account/],
    ['no_key', /no key to test/],
    ['something_new', 'The test failed: something_new.'],
  ])('says why it does not (%s)', async (code, text) => {
    const service = withKey();
    service.testResult = { ok: false, code };
    const { user } = await openSettings(service);
    await user.click(button('Test'));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('says when the test could not be made', async () => {
    const service = withKey();
    service.failNext.set('test', failure(504, 'timeout'));
    const { user } = await openSettings(service);
    await user.click(button('Test'));
    expect(await screen.findByRole('alert')).toHaveTextContent('RecognitionService did not answer in time. Try again.');
  });
});

describe('removing a key', () => {
  const withKey = () => new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('WXYZ') })] });

  it('happens after confirming', async () => {
    const { user, service } = await openSettings(withKey());
    await user.click(button('Remove key'));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove the key of claude?' });
    expect(dialog).toHaveTextContent('delete it with the provider');
    expect(service.calls).not.toContain('removeKey');
    await user.click(button('Remove key', dialog));
    expect(await screen.findByText('No key yet.')).toBeInTheDocument();
    expect(screen.getByText('Key removed.')).toBeInTheDocument();
  });

  it('does not happen after Cancel', async () => {
    const { user, service } = await openSettings(withKey());
    await user.click(button('Remove key'));
    await user.click(button('Cancel', screen.getByRole('alertdialog')));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(service.calls).not.toContain('removeKey');
    expect(screen.getByText(/^Key ending in WXYZ/)).toBeInTheDocument();
  });

  it('shows the key of the configuration that counts again', async () => {
    const service = withKey();
    service.configured = { claude: configuredKey('CONF') };
    const { user } = await openSettings(service);
    await user.click(button('Remove key'));
    await user.click(button('Remove key', screen.getByRole('alertdialog')));
    expect(await screen.findByText('Key ending in CONF, from the configuration of RecognitionService.')).toBeInTheDocument();
  });

  it('says when it failed', async () => {
    const { user, service } = await openSettings(withKey());
    service.failNext.set('removeKey', failure(502, 'unreachable', 'Connection refused.'));
    await user.click(button('Remove key'));
    await user.click(button('Remove key', screen.getByRole('alertdialog')));
    const alert = await screen.findByText(/^InventoryService cannot reach RecognitionService/);
    expect(within(alert).getByText('Connection refused.')).toBeInTheDocument();
    expect(screen.getByText(/^Key ending in WXYZ/)).toBeInTheDocument();
  });
});

describe('engines for the kinds of photos, and limits', () => {
  const two = () =>
    new FakeRecognitionService({
      engines: [engine('claude'), engine('local', { needsKey: false })],
      monthlyPhotoLimit: 100,
      monthlyCostLimit: 0.125,
    });
  const select = (name: string) => screen.getByRole('combobox', { name });
  const save = (user: User) => user.click(button('Save choices'));

  it('are saved together', async () => {
    const known = two();
    known.settings = { ...known.settings, modes: { ...known.settings.modes, shelf: { engine: 'claude', model: 'claude-large' } } };
    const { user, service } = await openSettings(known);
    expect(select('Single item')).toHaveDisplayValue('claude: claude-small');
    expect(select('Shelf')).toHaveDisplayValue('claude: claude-large');
    expect(within(select('Cart')).getAllByRole('option').map((x) => x.textContent)).toEqual([
      'Off',
      'claude: claude-small',
      'claude: claude-large',
      'local: local-small',
      'local: local-large',
    ]);
    await user.selectOptions(select('Receipt'), 'local: local-large');
    await user.selectOptions(select('Cart'), 'Off');
    await user.clear(screen.getByLabelText('Photos'));
    await user.type(screen.getByLabelText('Photos'), '250');
    await save(user);

    expect(await screen.findByText('Saved. It counts from the next photo on.')).toBeInTheDocument();
    expect(service.saved).toEqual([
      {
        modes: {
          item: { engine: 'claude', model: 'claude-small' },
          receipt: { engine: 'local', model: 'local-large' },
          cart: null,
          shelf: { engine: 'claude', model: 'claude-large' },
        },
        monthlyPhotoLimit: 250,
        // Not touched, so it keeps its third decimal.
        monthlyCostLimit: 0.125,
      },
    ]);
    expect(select('Cart')).toHaveDisplayValue('Off');
  });

  it('have no limit when a field is empty, and take a comma', async () => {
    const { user, service } = await openSettings(two());
    await user.clear(screen.getByLabelText('Photos'));
    await user.clear(screen.getByLabelText('Estimated cost'));
    await user.type(screen.getByLabelText('Estimated cost'), '2,50');
    await save(user);
    await screen.findByText('Saved. It counts from the next photo on.');
    expect(service.saved[0]).toMatchObject({ monthlyPhotoLimit: null, monthlyCostLimit: 2.5 });
  });

  it('refuse a limit that is none', async () => {
    const { user, service } = await openSettings(two());
    await user.clear(screen.getByLabelText('Photos'));
    await user.type(screen.getByLabelText('Photos'), '1.5');
    await user.clear(screen.getByLabelText('Estimated cost'));
    // A thousand in Bulgarian or Spanish, not 1.
    await user.type(screen.getByLabelText('Estimated cost'), '1.000');
    await save(user);
    expect(screen.getByText('Use a whole number, 0 or more.')).toBeInTheDocument();
    expect(screen.getByText('Use 0 or more, with up to 2 decimals.')).toBeInTheDocument();
    expect(service.saved).toEqual([]);
  });

  it('say what it means to switch everything off', async () => {
    const known = two();
    known.settings = { ...known.settings, modes: { ...known.settings.modes, shelf: { engine: 'claude', model: 'claude-large' } } };
    const { user } = await openSettings(known);
    for (const name of ['Single item', 'Receipt', 'Cart', 'Shelf']) {
      expect(screen.queryByText('With all of them off, no photo is recognized.')).not.toBeInTheDocument();
      await user.selectOptions(select(name), 'Off');
    }
    expect(screen.getByText('With all of them off, no photo is recognized.')).toBeInTheDocument();
  });

  it('keep what was chosen when saving fails, and when a key is saved meanwhile', async () => {
    const { user, service } = await openSettings(two());
    await user.selectOptions(select('Receipt'), 'local: local-large');
    await enterKey(user);
    await screen.findByText(/^Key ending in WXYZ/);
    service.failNext.set('saveChoices', failure(400, 'bad_request', 'modes.receipt must have an engine.'));
    await save(user);
    const alert = await screen.findByText(/^RecognitionService did not accept this/);
    expect(within(alert).getByText('modes.receipt must have an engine.')).toBeInTheDocument();
    expect(select('Receipt')).toHaveDisplayValue('local: local-large');
    await save(user);
    await screen.findByText('Saved. It counts from the next photo on.');
    expect(service.saved[0].modes.receipt).toEqual({ engine: 'local', model: 'local-large' });
  });
});

describe('usage of this month', () => {
  const usage = () => screen.getByRole('region', { name: /^This month/ });

  it('shows photos and the cost, marked as an estimate', async () => {
    const { user, service } = await openSettings(new FakeRecognitionService({}, { photos: 42, estimatedCost: 0.3125 }));
    expect(screen.getByRole('heading', { name: 'This month (December 2026)' })).toBeInTheDocument();
    expect(usage()).toHaveTextContent(/42 photosEstimated cost: USD\s0\.3125This is an estimate, not an invoice\./);
    expect(usage()).not.toHaveTextContent(/not included|limit is reached/);
    service.usage = { ...service.usage, photos: 43, estimatedCost: 0.5, photosWithoutCost: 1 };
    await user.click(button('Refresh'));
    await waitFor(() => expect(usage()).toHaveTextContent(/43 photosEstimated cost: USD\s0\.50/));
    expect(usage()).toHaveTextContent('The cost of 1 photo is not known and not included.');
  });

  it('does not call an unknown cost 0', async () => {
    await openSettings(new FakeRecognitionService({}, { photos: 2, photosWithoutCost: 2 }));
    expect(usage()).toHaveTextContent('Estimated cost: unknown');
  });

  it.each([
    [{ monthlyPhotoLimit: 42 }, true],
    [{ monthlyPhotoLimit: 43 }, false],
    [{ monthlyCostLimit: 0.5 }, true],
    [{ monthlyCostLimit: 0.51 }, false],
  ])('says when a limit is reached: %j %s', async (limits, reached) => {
    await openSettings(new FakeRecognitionService(limits, { photos: 42, estimatedCost: 0.5 }));
    expect(screen.queryAllByText(/^The monthly limit is reached/)).toHaveLength(reached ? 1 : 0);
  });

  it('says when it cannot be read, and shows the settings all the same', async () => {
    const service = new FakeRecognitionService();
    service.failNext.set('getUsage', failure(504, 'timeout'));
    const { user } = await openSettings(service);
    expect(within(usage()).getByRole('alert')).toHaveTextContent('RecognitionService did not answer in time.');
    expect(screen.getByText('No key yet.')).toBeInTheDocument();
    await user.click(button('Refresh'));
    expect(await screen.findByText('0 photos')).toBeInTheDocument();
  });
});

/** Everything this page's origin has stored, as one text. */
async function everythingStored(): Promise<string> {
  const databases = await Promise.all(
    (await indexedDB.databases()).map(async ({ name = '' }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const rows = await Promise.all(
        [...db.objectStoreNames].map(
          (store) =>
            new Promise<unknown>((resolve, reject) => {
              const request = db.transaction(store).objectStore(store).getAll();
              request.onsuccess = () => resolve([store, request.result]);
              request.onerror = () => reject(request.error);
            }),
        ),
      );
      db.close();
      return [name, rows];
    }),
  );
  return JSON.stringify([
    { ...localStorage },
    { ...sessionStorage },
    document.cookie,
    window.location.href,
    window.history.state,
    window.name,
    databases,
  ]);
}

describe('in the whole app', () => {
  it('a working key lets the list take photos without a reload', async () => {
    const service = new FakeRecognitionService();
    const { user } = openApp(service, `#/l/${listId}`);
    await screen.findByLabelText('Add or search');

    await user.click(screen.getByRole('link', { name: 'Inventory' }));
    await user.click(await screen.findByRole('button', { name: 'Inventory settings' }));
    await user.click(await screen.findByRole('button', { name: 'Photo recognition settings' }));
    await unlock(user);
    await screen.findByRole('heading', { name: 'Engines' });
    await enterKey(user);
    await user.click(await screen.findByRole('button', { name: 'Test' }));
    await screen.findByText('It works: claude answered.');

    await user.click(button('Back to the inventory settings'));
    await user.click(await screen.findByRole('button', { name: 'Back to inventory' }));
    await user.click(await screen.findByRole('link', { name: 'Lists' }));
    await user.click(await screen.findByRole('button', { name: 'Scan a receipt or cart' }));
    expect(await screen.findByLabelText('Photo from this device')).toBeInTheDocument();
  });

  it('neither key is in any storage of the browser, nor on the page', async () => {
    const server = new FakeCheckmeServer();
    const store = new SyncedListStore({ api: createCheckmeApi(server.baseUrl, server.fetch), db: openLocalDb() });
    const service = new FakeRecognitionService();
    const { user } = openApp(service, `#/l/${listId}`, store);
    await user.type(await screen.findByLabelText('Add or search'), 'an item in the database{Enter}');
    await screen.findByRole('list', { name: 'Outstanding' });
    await user.click(screen.getByRole('link', { name: 'Inventory' }));
    await user.click(await screen.findByRole('button', { name: 'Inventory settings' }));
    await user.click(await screen.findByRole('button', { name: 'Photo recognition settings' }));
    const check = async (): Promise<void> => {
      const stored = await everythingStored();
      // The search does find what is stored.
      expect(stored).toContain('household-key');
      expect(stored).toContain('an item in the database');
      expect(stored).not.toContain(adminKey);
      expect(stored).not.toContain(newKey);
    };
    await user.type(await adminField(), adminKey);
    await check();
    await user.click(button('Continue'));
    await screen.findByRole('heading', { name: 'Engines' });
    await user.click(button('Enter key'));
    await user.type(keyField(), newKey);
    await check();
    await user.click(button('Save key'));
    await screen.findByText(/^Key ending in WXYZ/);
    await user.click(button('Test'));
    await screen.findByText('It works: claude answered.');
    await check();
    expect(service.keys).toEqual([{ engine: 'claude', key: newKey }]);
    expect(document.documentElement.outerHTML).not.toMatch(new RegExp(`${adminKey}|${newKey}`));
    expect([...document.querySelectorAll('input')].map((x) => x.value).join()).not.toMatch(new RegExp(`${adminKey}|${newKey}`));
    await user.click(button('Back to the inventory settings'));
    await check();
  });
});
