// The bar with the main places and the bar at the top (CM-112, PLAN.md D26), in the whole app with a fake gateway: which
// places there are, their names for a keyboard and a screen reader, and the way to the other lists and a new one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { brandNames, loadBrand } from '../../brand/brand';
import { brand } from '../brand';
import { languageKey, type Language } from '../i18n/languages';
import { button, choose, freshBrowserPerTest, gateway, goTo, item, openPage, signInAs, user } from '../test/accountPages';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';
const storeId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';

freshBrowserPerTest();
afterEach(() => void vi.unstubAllGlobals());

const bar = () => screen.findByRole('navigation', { name: 'Main places' });
const places = async () => within(await bar()).getAllByRole('link').map((x) => x.textContent);
const current = async () => within(await bar()).getAllByRole('link', { current: 'page' }).map((x) => x.textContent);
const link = (name: string | RegExp) => screen.findByRole('link', { name });
const title = () => screen.getByRole('heading', { level: 1 });
const go = (hash: string) => act(() => void (window.location.hash = hash));

function useBrand(name: string): void {
  const { features } = loadBrand(name);
  vi.stubGlobal('__FEATURE_INVENTORY__', features.inventory);
  vi.stubGlobal('__FEATURE_SCAN__', features.scan);
  vi.stubGlobal('__FEATURE_RECOGNITION__', features.recognition);
  vi.stubGlobal('__FEATURE_STORES__', features.stores);
}

/** Ana's household Home with the list Groceries. */
function home(): string {
  const id = gateway.household('Home', ['Ana', 'Boris']);
  gateway.list(listId, id, ['milk']);
  return id;
}

it('is tested with brands that have everything and one that has nothing switched on', () => {
  expect(brandNames().map((name) => Object.values(loadBrand(name).features).filter((on) => on).length)).toEqual([4, 4, 0]);
});

describe.each(brandNames())('the brand %s', (brandName) => {
  const { inventory, stores, recognition } = loadBrand(brandName).features;
  const own = ['Lists', ...(inventory ? ['Inventory'] : []), ...(stores ? ['Stores'] : [])];

  it('has its own places and the household for someone signed in', async () => {
    useBrand(brandName);
    home();
    await signInAs('Ana');
    await link(/^Groceries/);
    expect(await places()).toEqual([...own, 'Household']);
    await goTo('Household');
    expect(await screen.findByRole('heading', { name: 'Members' })).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: 'Photo recognition settings' })).toHaveLength(recognition ? 1 : 0);
  });

  it('has them for someone who is not signed in, too', async () => {
    useBrand(brandName);
    await openPage('').started;
    await link('Household');
    expect(await places()).toEqual([...own, 'Household']);
  });

  it('has only its own where there are no accounts, and what is set once below the list', async () => {
    useBrand(brandName);
    gateway.accounts = 'page';
    await openPage('').started;
    await screen.findByLabelText('Add or search');
    expect(screen.queryAllByRole('link').map((x) => x.textContent)).toEqual(own.length > 1 ? own : []);
    expect(within(screen.getByRole('contentinfo')).getAllByRole('button').map((x) => x.textContent)).toEqual(['Language']);
  });

  it('shows a guest on a shared list that list and no places', async () => {
    useBrand(brandName);
    gateway.list(listId, home(), ['milk'], { access: 'link' });
    gateway.cookie = null;
    await openPage(`#/l/${listId}`).started;
    await item('milk');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(within(await screen.findByRole('contentinfo')).getAllByRole('button').map((x) => x.textContent)).toEqual(['Sign in', 'Language']);
  });
});

describe('the bar of places', () => {
  it('marks the open one, also on the pages below it and on the old addresses', async () => {
    home();
    gateway.checkme.seedStore(storeId, 'Lidl');
    await signInAs('Ana');
    await link(/^Groceries/);
    for (const [hash, place] of [
      ['#/lists', 'Lists'],
      [`#/l/${listId}`, 'Lists'],
      ['#/inventory', 'Inventory'],
      ['#/inventory/stock', 'Inventory'],
      ['#/inventory/deductions', 'Inventory'],
      ['#/inventory/reorder', 'Inventory'],
      ['#/inventory/settings', 'Inventory'],
      ['#/inventory/recognition', 'Household'],
      ['#/stores', 'Stores'],
      [`#/s/${storeId}`, 'Stores'],
      [`#/s/${storeId}/map`, 'Stores'],
      ['#/household', 'Household'],
    ]) {
      go(hash);
      expect(await current(), hash).toEqual([place]);
      expect(window.location.hash).toBe(hash);
    }
  });

  it('is reached and used with the keyboard, and keeps the focus when the page changes', async () => {
    home();
    await signInAs('Ana');
    await link(/^Groceries/);
    (await link('Lists')).focus();
    await user.tab();
    expect(await link('Inventory')).toHaveFocus();
    await user.tab();
    expect(await link('Stores')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await current()).toEqual(['Stores']);
    expect(await link('Stores')).toHaveFocus();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(await current()).toEqual(['Household']);
    expect(await link('Household')).toHaveFocus();
  });

  it('leads back to the list one was on, and from there to all lists', async () => {
    home();
    await signInAs('Ana');
    await user.click(await link(/^Groceries/));
    await item('milk');
    await goTo('Inventory');
    await goTo('Lists');
    expect(await item('milk')).toBeInTheDocument();
    await goTo('Lists');
    expect(window.location.hash).toBe('#/lists');
    expect(await link(/^Groceries/)).toBeInTheDocument();
  });

  it('is there for a guest who came to a store, with the way to the lists', async () => {
    gateway.checkme.seedStore(storeId, 'Lidl');
    await openPage(`#/s/${storeId}`).started;
    expect(await screen.findByRole('heading', { name: 'Lidl' })).toBeInTheDocument();
    expect(await current()).toEqual(['Stores']);
    await goTo('Lists');
    expect(await screen.findByLabelText('Add or search')).toBeInTheDocument();
  });
});

describe('the bar at the top', () => {
  it('has the name of the open list, the way to the other lists, and a new one', async () => {
    const id = home();
    gateway.list(otherListId, id, ['cake'], { name: 'Party' });
    await signInAs('Ana');
    await user.click(await link(/^Groceries/));
    await item('milk');
    expect(title()).toHaveTextContent('Groceries');
    await user.click(await link('All lists'));
    expect(title()).toHaveTextContent('Lists and stores');
    await user.click(await link(/^Party/));
    await item('cake');
    expect(title()).toHaveTextContent('Party');
    await user.click(await button('New list'));
    await user.type(await screen.findByLabelText('Name'), 'Weekend{Enter}');
    await waitFor(() => expect(title()).toHaveTextContent('Weekend'));
  });

  it('has the name of the app for a list without a name, and the other lists of the device', async () => {
    await openPage('').started;
    await screen.findByLabelText('Add or search');
    expect(title()).toHaveTextContent(brand.name);
    expect(await button('Open list')).toBeInTheDocument();
    expect(await button('New list')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All lists' })).not.toBeInTheDocument();
  });
});

describe('the place Household', () => {
  it('holds members, invitations, photo recognition, the account and the language', async () => {
    home();
    await signInAs('Ana');
    await goTo('Household');
    expect(await button('Invite someone')).toBeInTheDocument();
    expect(title()).toHaveTextContent('Home');
    expect(screen.getAllByRole('heading', { level: 2 }).map((x) => x.textContent)).toEqual([
      'Members',
      'Take your data with you',
      'Photo recognition',
      'Probably running out',
      'Your households',
      'Account',
    ]);
    for (const name of ['New household', 'Change your name', 'Sign out', 'Delete account', 'Language']) {
      expect(await button(name)).toBeInTheDocument();
    }
  });

  it('switches the language, and the names of the places with it', async () => {
    home();
    await signInAs('Ana');
    await choose('Language');
    await user.click(await screen.findByRole('menuitemradio', { name: 'Español' }));
    expect(await screen.findByRole('navigation', { name: 'Lugares principales' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hogar', current: 'page' })).toBeInTheDocument();
  });

  it('offers to sign in and the language to someone who is not signed in', async () => {
    await openPage('').started;
    await goTo('Household');
    expect(title()).toHaveTextContent('Household');
    await user.click(await button('Sign in'));
    expect(await button('Test sign-in')).toBeInTheDocument();
  });
});

it.each<[Language, string, string[]]>([
  ['bg', 'Основни места', ['Списъци', 'Наличности', 'Магазини', 'Домакинство']],
  ['es', 'Lugares principales', ['Listas', 'Inventario', 'Tiendas', 'Hogar']],
])('names the places in %s', async (language, name, expected) => {
  localStorage.setItem(languageKey, language);
  await openPage('').started;
  await link(expected[3]);
  const nav = await screen.findByRole('navigation', { name });
  expect(within(nav).getAllByRole('link').map((x) => x.textContent)).toEqual(expected);
});
