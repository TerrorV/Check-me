// The household's lists and stores, sharing one by link, and what someone sees who may not open a list (CM-099), in the
// whole app with a fake gateway.
import { describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey, type Language } from '../i18n/languages';
import { lastListKey } from '../routing/lastList';
import { button, choose, confirm, freshBrowserPerTest, gateway, goTo, item, openHousehold, openPage, signInAs, user } from '../test/accountPages';
import { readQrCode } from '../test/readQrCode';
import type { HouseholdDocument } from './api';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';
const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
const offline = 'The server cannot be reached. Check the connection and try again.';

freshBrowserPerTest();

const link = (name: string | RegExp) => screen.findByRole('link', { name });
const names = (id = listId) => gateway.checkme.items(id).map((x) => x.name);
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const add = async (name: string) => user.type(await screen.findByLabelText('Add or search'), `${name}{Enter}`);
const back = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));
const option = async (name: string, chosen: string) => {
  await user.click(await button(`Options for ${name}`));
  await user.click(await screen.findByRole('menuitem', { name: chosen }));
};
/** The page's own button; the app bar has one too, as on every list. */
const newList = async () => user.click((await screen.findAllByRole('button', { name: 'New list' })).at(-1) as HTMLElement);
const fillName = async (name: string) => {
  const field = await screen.findByLabelText('Name');
  await user.clear(field);
  await user.type(field, name);
};

/** Ana's page of Home, where Boris is a member too, with a list and a store. */
async function openHome(part: Partial<HouseholdDocument> = {}) {
  const home = gateway.household('Home', ['Ana', 'Boris']);
  gateway.list(listId, home, ['milk'], part);
  gateway.store(storeId, home, 'Corner shop');
  const page = await signInAs('Ana');
  await link(/^Groceries/);
  return { page, home };
}

/** A browser without an account that has the link of the list. */
async function openAsGuest(part: Partial<HouseholdDocument> = { access: 'link' }) {
  gateway.list(listId, gateway.household('Home', ['Ana']), ['milk'], { name: 'Our secret name', ...part });
  gateway.cookie = null;
  const page = openPage(`#/l/${listId}`);
  await page.started;
  return page;
}

describe('the lists and stores of the household', () => {
  it('are what someone sees first who has no list open, and tell who can open each', async () => {
    const home = gateway.household('Home', ['Ana']);
    gateway.list(listId, home, ['milk']);
    gateway.list(otherListId, home, [], { name: 'Party', access: 'link' });
    gateway.list('00000000-0000-4000-8000-000000000001', home, [], { name: 'Old', ended: true });
    gateway.store(storeId, home, 'Corner shop');
    gateway.list('00000000-0000-4000-8000-000000000002', gateway.household('Cabin', ['Ana']), [], { name: 'Firewood' });
    await signInAs('Ana');
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/lists');
    const lists = await screen.findByRole('list', { name: 'Lists' });
    expect(within(lists).getAllByRole('link').map((x) => x.textContent)).toEqual([
      'GroceriesMembers only',
      'PartyAnyone with the link can see and change it',
    ]);
    expect(within(screen.getByRole('list', { name: 'Stores' })).getAllByRole('link').map((x) => x.textContent)).toEqual([
      'Corner shopMembers only',
    ]);
    await user.click(await link(/^Groceries/));
    expect(await item('milk')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Groceries' })).toBeInTheDocument();
    expect(screen.getByText('Home · Members only')).toBeInTheDocument();
    await user.click(await link('All lists'));
    expect(await link(/^Party/)).toBeInTheDocument();
  });

  it('give way to each other when going from one list to the next by its address', async () => {
    const { page, home } = await openHome();
    gateway.list(otherListId, home, ['cake'], { name: 'Party' });
    page.close();
    openPage(`#/l/${listId}`);
    await item('milk');
    act(() => void (window.location.hash = `#/l/${otherListId}`));
    await item('cake');
    expect(await screen.findByRole('heading', { name: 'Party' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Groceries' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'All lists' })).toHaveLength(1);
  });

  it('are those of the other household after switching', async () => {
    await openHome();
    gateway.list(otherListId, gateway.household('Cabin', ['Ana']), ['wood'], { name: 'Firewood' });
    back();
    await waitFor(async () => {
      expect(within(await openHousehold()).getByRole('button', { name: 'Cabin' })).toBeInTheDocument();
    });
    await goTo('Lists');
    await user.click(await link(/^Groceries/));
    await item('milk');
    await choose('Cabin');
    expect(await link(/^Firewood/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Groceries/ })).not.toBeInTheDocument();
  });

  it('show offline as last heard, and are read again when the connection is back', async () => {
    const { page, home } = await openHome();
    page.close();
    gateway.checkme.online = false;
    openPage('#/lists');
    expect(await link(/^Groceries/)).toBeInTheDocument();
    expect(await screen.findByText(offline)).toBeInTheDocument();
    gateway.checkme.online = true;
    gateway.list(otherListId, home, [], { name: 'Party' });
    await user.click(await button('Try again'));
    expect(await link(/^Party/)).toBeInTheDocument();
    expect(screen.queryByText(offline)).not.toBeInTheDocument();
  });

  it('are the shopping list for someone without a household, and without accounts', async () => {
    (await signInAs('Ana')).close();
    openPage('#/lists');
    expect(await screen.findByLabelText('Add or search')).toBeInTheDocument();
    expect(await screen.findByText(/^Only this device has this list\. To keep it/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All lists' })).not.toBeInTheDocument();
  });

  it('do not show without accounts, nor does anything about them', async () => {
    gateway.accounts = 'page';
    await openPage('#/lists').started;
    await add('milk');
    expect(await item('milk')).toBeInTheDocument();
    expect(screen.queryByText(/Only this device/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All lists' })).not.toBeInTheDocument();
    expect(await link('Stores')).toBeInTheDocument();
    expect(gateway.calls.filter(({ path }) => path.includes('/documents'))).toEqual([]);
  });
});

describe('making a list', () => {
  it('registers it for members only, opens it, and sends what is added', async () => {
    const { home } = await openHome();
    await newList();
    await fillName(' Weekend ');
    await user.click(await button('Create'));
    expect(await screen.findByRole('heading', { name: 'Weekend' })).toBeInTheDocument();
    const made = gateway.documentsOf(home).at(-1) as HouseholdDocument;
    expect(made).toMatchObject({ kind: 'list', name: 'Weekend', access: 'members', feedsInventory: true });
    expect(window.location.hash).toBe(`#/l/${made.id}`);
    await add('charcoal');
    await waitFor(() => expect(names(made.id)).toEqual(['charcoal']));
  });

  it('makes one list when the first answer got lost', async () => {
    const { home } = await openHome();
    await newList();
    await fillName('Weekend');
    gateway.loseAnswerTo = /^PUT .*\/documents\//;
    await user.click(await button('Create'));
    expect(await screen.findByText(offline)).toBeInTheDocument();
    await user.click(await button('Create'));
    await noDialog();
    expect(gateway.documentsOf(home).filter((x) => x.name === 'Weekend')).toHaveLength(1);
  });

  it('needs a name', async () => {
    const { home } = await openHome();
    await newList();
    await user.click(await button('Create'));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    expect(gateway.documentsOf(home)).toHaveLength(2);
  });

  it.each([
    [401, 'signed_out', 'You are no longer signed in. Sign in again first.'],
    [429, 'rate_limited', 'Too many tries. Wait a minute and try again.'],
    [500, 'error', 'That did not work. Try again later.'],
  ])('says why it did not work: %s %s', async (status, code, message) => {
    const { home } = await openHome();
    await newList();
    await fillName('Weekend');
    gateway.refusing = { call: /^PUT .*\/documents\//, status, code };
    await user.click(await button('Create'));
    expect(await within(await screen.findByRole('dialog')).findByText(message)).toBeInTheDocument();
    expect(gateway.writes()).toEqual([]);
    gateway.refusing = null;
    await user.click(await button('Create'));
    await noDialog();
    expect(gateway.documentsOf(home).map((x) => x.name)).toContain('Weekend');
  });
});

describe('sharing for an event', () => {
  it('makes a list anyone can open and shows its code at once; then the list opens', async () => {
    const { home } = await openHome();
    await user.click(await button('Share for an event'));
    const dialog = await screen.findByRole('dialog', { name: 'Share for an event' });
    expect(within(dialog).getByText(/Anyone with its link or QR code can see and change it, without an account\..* goes to your inventory, also by guests\. You can switch that off/)).toBeInTheDocument();
    expect((within(dialog).getByLabelText('Name') as HTMLInputElement).value).toMatch(/^Event, .*20\d\d$/);
    await fillName('Birthday');
    await user.click(within(dialog).getByRole('button', { name: 'Create and share' }));

    const shared = await screen.findByRole('dialog', { name: 'Birthday' });
    const made = gateway.documentsOf(home).at(-1) as HouseholdDocument;
    expect(made).toMatchObject({ kind: 'list', name: 'Birthday', access: 'link', feedsInventory: true });
    const address = `${window.location.origin}/#/l/${made.id}`;
    expect(within(shared).getByTestId('document-link')).toHaveTextContent(address);
    expect(await readQrCode(within(shared).getByRole('img', { name: 'QR code with the link to this list' }))).toEqual([address]);
    expect(within(shared).queryByText(/once this device has been online/)).not.toBeInTheDocument();
    expect(gateway.checkme.has(made.id)).toBe(true); // whoever scans it now finds it
    await user.click(within(shared).getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('heading', { name: 'Birthday' })).toBeInTheDocument();
    expect(screen.getByText('Anyone with the link can see and change it · Ticked items go to the inventory')).toBeInTheDocument();
  });

  it('says so when the list could not be made at the server yet', async () => {
    await openHome();
    gateway.checkme.fail('POST', /lists$/, 503, { times: 1000 });
    await user.click(await button('Share for an event'));
    await user.click(await button('Create and share'));
    expect(await screen.findByText('The link works for others once this device has been online.')).toBeInTheDocument();
  });
});

describe('changing a list', () => {
  it('renames it, and keeps what another member changed meanwhile', async () => {
    await openHome();
    gateway.changeDocument(listId, { access: 'link', feedsInventory: true });
    await option('Groceries', 'Rename');
    await fillName('Food');
    await user.click(await button('Save'));
    expect(await link(/^Food/)).toBeInTheDocument();
    expect(gateway.document(listId)).toMatchObject({ name: 'Food', access: 'link', feedsInventory: true });
  });

  it('opens it to anyone with the link, after saying what they can do, and closes it again', async () => {
    await openHome();
    await option('Groceries', 'Who can open it');
    const dialog = await screen.findByRole('dialog', { name: 'Who can open “Groceries”?' });
    expect(within(dialog).getByRole('radio', { name: 'Members only' })).toBeChecked();
    const anyone = within(dialog).getByRole('radio', { name: 'Anyone with the link' });
    expect(anyone).toHaveAccessibleDescription(/^Also people without an account\. They can change the whole list: add, tick off/);
    await user.click(anyone);
    await user.click(await button('Save'));
    expect(await link('Groceries Anyone with the link can see and change it')).toBeInTheDocument();
    expect(gateway.document(listId)?.access).toBe('link');
    await noDialog();

    await option('Groceries', 'Who can open it');
    await user.click(await screen.findByRole('radio', { name: 'Members only' }));
    expect(await screen.findByText('People outside the household who have the link can then no longer open it.')).toBeInTheDocument();
    await user.click(await button('Save'));
    expect(await link('Groceries Members only')).toBeInTheDocument();
    expect(gateway.document(listId)?.access).toBe('members');
  });

  it('shows its link and who can open it, also from the list itself', async () => {
    await openHome();
    await option('Groceries', 'Show link and QR code');
    expect(await screen.findByText('Only members of Home can open this link:')).toBeInTheDocument();
    await user.click(await button('Close'));
    await noDialog();
    await user.click(await link(/^Groceries/));
    await item('milk');
    await user.click(await button('Open list'));
    expect(await screen.findByText(/^Only members of Home can open this link\. You can change that/)).toBeInTheDocument();
  });

  it('ends it for good after asking, and removes it from this device', async () => {
    const { page } = await openHome();
    await user.click(await link(/^Groceries/));
    await item('milk');
    await user.click(await link('All lists'));
    await option('Groceries', 'End list');
    const dialog = await screen.findByRole('alertdialog', { name: 'End “Groceries”?' });
    expect(within(dialog).getByText(/^Nobody can open it any more: no member, and nobody who has the link\./)).toBeInTheDocument();
    await confirm('End list');
    expect(await screen.findByText('No lists yet.')).toBeInTheDocument();
    expect(gateway.document(listId)?.ended).toBe(true);
    expect((await page.data[0].store.known()).map((x) => x.id)).toEqual([]);
    window.location.hash = `#/l/${listId}`;
    expect(await screen.findByText(/^This list has ended\./)).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(`${lastListKey}@${gateway.cookie}`)).toBeNull());
  });

  it('does not end it without a connection', async () => {
    await openHome();
    await option('Groceries', 'End list');
    gateway.checkme.online = false;
    await confirm('End list');
    expect(await within(await screen.findByRole('alertdialog')).findByText(offline)).toBeInTheDocument();
    expect(gateway.document(listId)?.ended).toBe(false);
  });

  it('that has ended meanwhile says so', async () => {
    await openHome();
    await option('Groceries', 'Rename');
    gateway.changeDocument(listId, { ended: true });
    await fillName('Food');
    await user.click(await button('Save'));
    expect(await screen.findByText('It has ended, so nobody can open or change it any more.')).toBeInTheDocument();
    expect(gateway.document(listId)?.name).toBe('Groceries');
  });
});

describe('a guest', () => {
  it('sees the list and nothing else, ticks an item off, and is told when the list ends', async () => {
    await openAsGuest();
    await user.click(await item('milk'));
    await waitFor(() => expect(gateway.checkme.items(listId)[0].state).toBe('done'));
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    // What is set once has no place of its own then, and stands below the list.
    expect(within(await screen.findByRole('contentinfo')).getAllByRole('button').map((x) => x.textContent)).toEqual(['Sign in', 'Language']);
    expect(document.body).not.toHaveTextContent(/Home|Our secret name|Ana|All lists/);
    expect(gateway.calls.filter(({ path }) => path.includes('/parties'))).toEqual([]);

    gateway.changeDocument(listId, { ended: true });
    await user.click(await item('milk'));
    expect(await screen.findByText(/^This list has ended\. Someone from its household closed it/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Add or search')).not.toBeInTheDocument();
    expect(gateway.checkme.items(listId)[0].state).toBe('done');
  });

  it('is told when coming back to the page, without doing anything', async () => {
    await openAsGuest();
    await item('milk');
    gateway.changeDocument(listId, { ended: true });
    back();
    expect(await screen.findByText(/^This list has ended\./)).toBeInTheDocument();
  });

  it('is told within a minute while just looking at it', async () => {
    const every = vi.spyOn(globalThis, 'setInterval');
    await openAsGuest();
    await item('milk');
    gateway.changeDocument(listId, { ended: true });
    const recheck = every.mock.calls.find(([, ms]) => ms === 60_000)?.[0] as () => void;
    act(() => recheck());
    expect(await screen.findByText(/^This list has ended\./)).toBeInTheDocument();
  });

  it('is asked to sign in when the list is for members only, and comes back to it', async () => {
    const page = await openAsGuest({ access: 'members' });
    expect(await screen.findByText(/^This list is only for members of its household\./)).toBeInTheDocument();
    await user.click(await button('Sign in'));
    await user.click(await button('Test sign-in'));
    page.close();
    gateway.signIn('Ana');
    window.history.replaceState(null, '', '/');
    openPage();
    expect(await item('milk')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Our secret name' })).toBeInTheDocument();
  });

  it('is told that a link leads to no list', async () => {
    await openPage(`#/l/${otherListId}`).started;
    expect(await screen.findByText(/^There is no list at this link\./)).toBeInTheDocument();
  });

  it('still has their own stores from before', async () => {
    gateway.checkme.seedStore(storeId, 'My shop');
    const before = openPage(`#/s/${storeId}`);
    await screen.findByRole('heading', { name: 'My shop' });
    before.close();
    await openAsGuest();
    await item('milk');
    expect(await link('Stores')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((x) => x.textContent)).toEqual(['Lists', 'Stores']);
  });

  it('is asked to sign in for a store that is for members only', async () => {
    gateway.store(storeId, gateway.household('Home', ['Ana']), 'Corner shop');
    gateway.cookie = null;
    openPage(`#/s/${storeId}`);
    expect(await screen.findByText(/^This store is only for members of its household\./)).toBeInTheDocument();
  });
});

describe('someone with an account', () => {
  it('is told when another member has ended the open list', async () => {
    await openHome();
    await user.click(await link(/^Groceries/));
    await item('milk');
    gateway.changeDocument(listId, { ended: true });
    await add('eggs');
    expect(await screen.findByText(/^This list has ended\./)).toBeInTheDocument();
    await user.click(await link('Lists and stores'));
    expect(await screen.findByText('No lists yet.')).toBeInTheDocument();
  });

  it('cannot open a list of a household they are not in', async () => {
    gateway.list(listId, gateway.household('Home', ['Ana']), ['milk']);
    const page = await signInAs('Vera');
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/l\//));
    window.location.hash = `#/l/${listId}`;
    expect(await screen.findByText(/^You can no longer open this list\. It has ended, or it is only for members/)).toBeInTheDocument();
    expect(page.account.getState().status).toBe('signedIn');
  });

  it('keeps nothing of a household on the device after leaving it or being removed', async () => {
    const { page, home } = await openHome();
    await user.click(await link(/^Groceries/));
    await item('milk');
    await act(async () => page.data[0].stores?.show({ id: storeId }));
    gateway.checkme.fail('POST', /ops/, 503, { times: 1000 });
    await add('eggs');
    gateway.setMember(home, 'Ana', null);
    back();
    expect(await screen.findByText(/^You can no longer open this list\./)).toBeInTheDocument();
    await waitFor(() => expect(page.account.getState().documents).toEqual({}));
    expect(await page.data[0].store.known()).toEqual([]);
    expect(page.data[0].stores?.getStores()?.filter((x) => x.state === 'ready')).toEqual([]);
    expect(await page.account.unsent()).toBe(0);
    expect(JSON.stringify({ ...localStorage })).not.toContain('Groceries');
  });
});

describe('a list from before', () => {
  /** A list anyone with its link can open, in this browser before signing in. */
  async function knownBefore() {
    gateway.checkme.seed(listId, ['milk', 'bread', 'tea', 'salt', 'rice']);
    const page = openPage(`#/l/${listId}`);
    await item('milk');
    await page.started;
    return page;
  }

  it('is added to the household with what this device had not sent; it stays open to its link unless told otherwise', async () => {
    const home = gateway.household('Home', ['Ana']);
    const page = await knownBefore();
    gateway.checkme.fail('POST', /ops/, 503, { times: 1000 });
    await add('eggs');
    await signInAs('Ana', page);
    gateway.checkme.clearFaults();
    window.location.hash = '#/lists';
    expect(await screen.findByRole('heading', { name: 'Not in the household' })).toBeInTheDocument();
    await user.click(await button('Add: milk, bread, tea and 2 more'));
    const dialog = await screen.findByRole('dialog', { name: 'Add to Home' });
    expect(within(dialog).getByRole('radio', { name: 'Anyone with the link' })).toBeChecked();
    await fillName('Groceries');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await link('Groceries Anyone with the link can see and change it')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Not in the household' })).not.toBeInTheDocument());
    expect(gateway.documentsOf(home)).toMatchObject([{ id: listId, kind: 'list', name: 'Groceries', access: 'link' }]);
    await waitFor(() => expect(names()).toEqual(['milk', 'bread', 'tea', 'salt', 'rice', 'eggs']));
    await user.click(await link(/^Groceries/));
    expect(await item('eggs')).toBeInTheDocument();
  });

  it('cannot be added when it is another household\'s', async () => {
    gateway.household('Home', ['Ana']);
    const page = await knownBefore();
    gateway.list(listId, gateway.household('Cabin', ['Boris']), ['milk'], { access: 'link' });
    await signInAs('Ana', page);
    window.location.hash = '#/lists';
    await user.click(await button(/^Add: milk/));
    await fillName('Groceries');
    await user.click(await button('Add'));
    expect(await screen.findByText('It belongs to another household, so it cannot be added to yours.')).toBeInTheDocument();
  });

  it('that was never sent is not offered: copying it is something else', async () => {
    gateway.household('Home', ['Ana']);
    const page = openPage('');
    await page.started;
    await add('candles');
    await signInAs('Ana', page);
    window.location.hash = '#/lists';
    expect(await screen.findByText('No lists yet.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Not in the household' })).not.toBeInTheDocument();
  });

  it('made without a household reaches the server once it is added, from the list itself', async () => {
    await signInAs('Ana');
    await add('milk');
    await choose('New household');
    await user.type(await screen.findByLabelText('Name'), 'Home{Enter}');
    await noDialog();
    await goTo('Lists');
    await user.click(await button('Add to household'));
    const dialog = await screen.findByRole('dialog', { name: 'Add to Home' });
    expect(within(dialog).getByRole('radio', { name: 'Members only' })).toBeChecked();
    await fillName('Groceries');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('heading', { name: 'Groceries' })).toBeInTheDocument();
    const id = window.location.hash.slice('#/l/'.length);
    await waitFor(() => expect(names(id)).toEqual(['milk']));
    await waitFor(() => expect(screen.queryByText(/^Only this device/)).not.toBeInTheDocument());
    expect(gateway.document(id)?.access).toBe('members');
  });
});

describe('the stores', () => {
  it('get a new one from the household\'s page and from the stores\' own', async () => {
    const { home } = await openHome();
    await user.click(await button('New store'));
    await fillName('Lidl');
    await user.click(await button('Create'));
    expect(await screen.findByRole('heading', { name: 'Lidl' })).toBeInTheDocument();
    window.location.hash = '#/stores';
    await user.click(await button('New store'));
    await fillName('Aldi');
    await user.click(await button('Create store'));
    expect(await screen.findByRole('heading', { name: 'Aldi' })).toBeInTheDocument();
    const made = gateway.documentsOf(home).slice(-2);
    expect(made).toMatchObject([
      { kind: 'store', name: 'Lidl', access: 'members' },
      { kind: 'store', name: 'Aldi', access: 'members' },
    ]);
    await waitFor(() => expect(made.map((x) => gateway.checkme.storeContent(x.id)?.name)).toEqual(['Lidl', 'Aldi']));
  });

  it('have one name, wherever it is changed', async () => {
    await openHome();
    await user.click(await link(/^Corner shop/));
    await screen.findByRole('heading', { name: 'Corner shop' });
    await user.click(await button('More'));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename store' }));
    await fillName('Lidl');
    await user.click(await button('Save'));
    await waitFor(() => expect(gateway.document(storeId)?.name).toBe('Lidl'));
    await noDialog();
    window.location.hash = '#/lists';
    await option('Lidl', 'Rename');
    await fillName('Aldi');
    await user.click(await button('Save'));
    expect(await link(/^Aldi/)).toBeInTheDocument();
    await waitFor(() => expect(gateway.checkme.storeContent(storeId)?.name).toBe('Aldi'));
    expect(gateway.document(storeId)?.name).toBe('Aldi');
  });

  it('say who can open their link, and that forgetting one leaves it in the household', async () => {
    await openHome();
    await user.click(await link(/^Corner shop/));
    await user.click(await button('Share store'));
    expect(await screen.findByText('Only members of Home can open this link:')).toBeInTheDocument();
    await user.click(await button('Close'));
    await noDialog();
    await user.click(await button('More'));
    await user.click(await screen.findByRole('menuitem', { name: 'Forget store' }));
    expect(await screen.findByText(/^The store stays in the household\./)).toBeInTheDocument();
  });
});

describe.each<[Language, Readonly<Record<'lists' | 'options' | 'access' | 'anyone' | 'canChange' | 'save' | 'link' | 'event' | 'ended' | 'membersOnly', string>>]>([
  [
    'bg',
    {
      lists: 'Списъци',
      options: 'Възможности за „Groceries“',
      access: 'Кой може да отваря',
      anyone: 'Всеки с връзката',
      canChange: 'И хора без профил. Те могат да променят целия списък: да добавят, отмятат, редактират и премахват продукти.',
      save: 'Запази',
      link: 'Всеки с връзката може да вижда и променя',
      event: 'Сподели за събитие',
      ended: 'Този списък е закрит. Направи го човек от домакинството му, затова вече никой не може да го отвори. По-късните промени не са запазени.',
      membersOnly: 'Този списък е само за членовете на домакинството си. Ако си един от тях, влез в профила си.',
    },
  ],
  [
    'es',
    {
      lists: 'Listas',
      options: 'Opciones de «Groceries»',
      access: 'Quién puede abrirla',
      anyone: 'Cualquiera con el enlace',
      canChange: 'También personas sin cuenta. Pueden cambiar toda la lista: añadir, tachar, editar y quitar productos.',
      save: 'Guardar',
      link: 'Cualquiera con el enlace puede verla y cambiarla',
      event: 'Compartir para un evento',
      ended: 'Esta lista está cerrada. La ha cerrado alguien de su hogar, así que ya nadie puede abrirla. Los cambios posteriores no se han guardado.',
      membersOnly: 'Esta lista es solo para los miembros de su hogar. Si eres uno de ellos, inicia sesión.',
    },
  ],
])('in %s', (language, words) => {
  it('words the overview, who can open a list, and what a guest is told', async () => {
    localStorage.setItem(languageKey, language);
    const { page } = await openHome();
    expect(await screen.findByRole('heading', { name: words.lists })).toBeInTheDocument();
    expect(await button(words.event)).toBeInTheDocument();
    await user.click(await button(words.options));
    await user.click(await screen.findByRole('menuitem', { name: words.access }));
    const anyone = await screen.findByRole('radio', { name: words.anyone });
    expect(anyone).toHaveAccessibleDescription(words.canChange);
    await user.click(anyone);
    await user.click(await button(words.save));
    expect(await screen.findByText(words.link)).toBeInTheDocument();
    page.close();

    gateway.cookie = null;
    localStorage.removeItem('checkme.account');
    openPage(`#/l/${listId}`);
    await item('milk');
    gateway.changeDocument(listId, { access: 'members' });
    back();
    expect(await screen.findByText(words.membersOnly)).toBeInTheDocument();
    gateway.changeDocument(listId, { ended: true });
    back();
    expect(await screen.findByText(words.ended)).toBeInTheDocument();
  });
});
