// The portal for businesses (CM-135) with a fake gateway: for each role, for someone who has only households, and next to
// the app for the household on the same device.
import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { businessAccountKey, readAccount, readBusinessAccount, readHousehold } from '../account/accountStorage';
import { brand } from '../brand';
import { languageKey, languages } from '../i18n/languages';
import { button, confirm, freshBrowserPerTest, gateway, goTo, openHousehold, openPage, openPortal, signInAs, user } from '../test/accountPages';
import { readQrCode } from '../test/readQrCode';
import { placeFromHash, placesFor } from './places';
import { businessLanguages } from './texts';

freshBrowserPerTest();
await businessLanguages.load('en');

const portalName = brand.business?.name ?? '';
const places = async () =>
  within(await screen.findByRole('navigation', { name: 'Main places' })).getAllByRole('link').map((link) => link.textContent);
const row = (name: string) =>
  screen.findByText((_, element) => element?.tagName === 'LI' && (element.textContent ?? '').startsWith(name));
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const comeBack = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));

/** The bakery with one person of each role, open as one of them. */
async function openBakery(as: 'Ana' | 'Boris' | 'Vera', hash = '') {
  const bakery = gateway.business('Rye & Co', ['Ana', 'Boris', 'Vera'], { Vera: 'staff' });
  gateway.signIn(as);
  const page = openPortal(hash);
  await screen.findByRole('navigation');
  return { page, bakery };
}

describe('the places', () => {
  it.each([
    ['#/sell', 'staff', 'sell'],
    ['#/money', 'member', 'money'],
    ['#/money', 'staff', 'today'],
    ['#/team/', 'staff', 'team'],
    ['#/nowhere', 'owner', 'today'],
    ['', 'owner', 'today'],
  ] as const)('%j as %s is %s', (hash, role, place) => expect(placeFromHash(hash, role)).toBe(place));

  it('are all but the money for staff', () => {
    expect(placesFor('member')).toEqual(placesFor('owner'));
    expect(placesFor('owner').filter((id) => !placesFor('staff').includes(id))).toEqual(['money']);
  });
});

describe('an owner', () => {
  it('has every place, each with what it is for and the way to the other app until it is ready', async () => {
    const { page, bakery } = await openBakery('Ana');
    expect(await places()).toEqual(['Today', 'Sell', 'Make', 'Stock', 'Money', 'Team']);
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    await goTo('Stock');
    expect(await screen.findByText('Your products and materials, and how much is left of each.')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/stock');
    const link = screen.getByRole('link', { name: 'Open the stock' });
    expect(link).toHaveAttribute('href', '/#/inventory/stock');
    await goTo('Money');
    expect(await screen.findByRole('link', { name: 'Open the spending' })).toHaveAttribute('href', '/#/inventory/insights/spending');

    // The other app then opens with this person and this business, also on its first start here.
    expect(readAccount()).toBeNull();
    page.session.prepareFamily(page.session.getState().business);
    expect(readAccount()?.displayName).toBe('Ana');
    expect(readHousehold(gateway.accountId('Ana'))).toBe(bakery);
  });

  it('sees who works there, and changes what they are', async () => {
    const { bakery } = await openBakery('Ana', '#/team');
    expect(await row('Ana (you)')).toHaveTextContent('Owner');
    expect(await row('Boris')).toHaveTextContent('Member');
    expect(await row('Vera')).toHaveTextContent('Staff');
    expect(screen.getByText(/^Owners and members see and change everything, prices too\./)).toBeInTheDocument();
    const change = async (name: string, item: string) => {
      await user.click(await button(`Options for ${name}`));
      await user.click(await screen.findByRole('menuitem', { name: item }));
    };
    await change('Boris', 'Make staff');
    await waitFor(async () => expect(await row('Boris')).toHaveTextContent('Staff'));
    await change('Vera', 'Make member');
    await waitFor(async () => expect(await row('Vera')).toHaveTextContent('Member'));
    await change('Vera', 'Make owner');
    await waitFor(async () => expect(await row('Vera')).toHaveTextContent('Owner'));
    expect(gateway.members(bakery)).toEqual({ Ana: 'owner', Boris: 'staff', Vera: 'owner' });
    await change('Boris', 'Remove from business');
    expect(await screen.findByText('Boris can no longer open this business.')).toBeInTheDocument();
    await confirm('Remove from business');
    await waitFor(() => expect(gateway.members(bakery)).toEqual({ Ana: 'owner', Vera: 'owner' }));
  });

  it('cannot leave a business without an owner', async () => {
    const { bakery } = await openBakery('Ana', '#/team');
    await user.click(await button('Options for Ana'));
    await user.click(await screen.findByRole('menuitem', { name: 'Stop being an owner' }));
    expect(await screen.findByText(/^You stay a member and still see everything\./)).toBeInTheDocument();
    await confirm('Stop being an owner');
    expect(await screen.findByText('A business needs an owner. Make someone else an owner first.')).toBeInTheDocument();
    expect(gateway.members(bakery).Ana).toBe('owner');
  });

  it.each([
    ['Staff', 'staff', /^Whoever opens this link and signs in can join Rye & Co as staff,/],
    ['Member', 'member', /^Whoever opens this link and signs in can join Rye & Co, and then sees and changes everything/],
  ] as const)('invites someone as %s, by link and QR code', async (choice, role, text) => {
    const { bakery } = await openBakery('Ana', '#/team');
    await user.click(await button('Invite someone'));
    const asks = await screen.findByRole('dialog', { name: 'Invite someone' });
    expect(within(asks).getByRole('radio', { name: /^Staff/ })).toBeChecked(); // the one who sees least
    await user.click(within(asks).getByRole('radio', { name: new RegExp(`^${choice}`) }));
    await user.click(within(asks).getByRole('button', { name: 'Make invitation' }));

    const link = await screen.findByTestId('invitation-link');
    const [token] = gateway.openInvitations();
    expect(link).toHaveTextContent(`${window.location.origin}/business/#/join/${token}`);
    expect(await readQrCode(screen.getByRole('img', { name: 'QR code with the invitation' }))).toEqual([link.textContent]);
    expect(screen.getByText(text)).toBeInTheDocument();
    await user.click(await button('Close'));
    await noDialog();
    expect(await screen.findByText(`${choice} · For 20 more people`)).toBeInTheDocument();

    gateway.signIn('Gast');
    await gateway.fetch(new Request(`${gateway.checkme.baseUrl}/accounts/v1/invitations/accept`, { method: 'POST', body: JSON.stringify({ token }) }));
    expect(gateway.members(bakery).Gast).toBe(role);
  });

  it('is told in the dialog why there is no invitation', async () => {
    const { bakery } = await openBakery('Ana', '#/team');
    gateway.refusals.set(`POST /parties/${bakery}/invitations`, { status: 429, code: 'rate_limited' });
    await user.click(await button('Invite someone'));
    await confirm('Make invitation');
    expect(await within(await screen.findByRole('dialog')).findByText('Too many tries. Wait a minute and try again.')).toBeInTheDocument();
  });
});

describe('a member', () => {
  it('has every place, and on "Team" invites and changes nobody', async () => {
    await openBakery('Boris', '#/team');
    expect(await places()).toEqual(['Today', 'Sell', 'Make', 'Stock', 'Money', 'Team']);
    expect(await row('Boris (you)')).toHaveTextContent('Member');
    expect(screen.queryByRole('button', { name: /^(Options for|Invite)/ })).not.toBeInTheDocument();
    expect(gateway.calls.filter(({ path }) => path.endsWith('/invitations'))).toEqual([]);
  });

  it('who becomes staff loses the money at once', async () => {
    const { bakery } = await openBakery('Boris', '#/money');
    expect(await screen.findByRole('heading', { level: 1, name: 'Money' })).toBeInTheDocument();
    gateway.setMember(bakery, 'Boris', 'staff');
    comeBack();
    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    expect(await places()).not.toContain('Money');
  });

  it('leaves, after hearing what that does', async () => {
    const { bakery } = await openBakery('Boris', '#/team');
    await user.click(await button('Leave business'));
    expect(await screen.findByText(/^You can no longer open this business\./)).toBeInTheDocument();
    await confirm('Leave business');
    expect(await screen.findByText(/^You are not in a business yet\./)).toBeInTheDocument();
    expect(screen.queryByText('You are no longer in Rye & Co.')).not.toBeInTheDocument(); // they know
    expect(gateway.members(bakery)).toEqual({ Ana: 'owner', Vera: 'staff' });
  });
});

describe('staff', () => {
  it('sell and make, and see no money, no invitations and no way to pages they cannot open', async () => {
    await openBakery('Vera', '#/money');
    expect(await places()).toEqual(['Today', 'Sell', 'Make', 'Stock', 'Team']);
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    for (const place of ['Sell', 'Make', 'Stock']) {
      await goTo(place);
      expect(await screen.findByRole('heading', { level: 1, name: place })).toBeInTheDocument();
      expect(within(screen.getByRole('main')).queryByRole('link')).not.toBeInTheDocument();
    }
    await goTo('Team');
    expect(await row('Vera (you)')).toHaveTextContent('Staff');
    expect(await row('Ana')).toHaveTextContent('Owner');
    expect(screen.queryByRole('button', { name: /^(Options for|Invite)/ })).not.toBeInTheDocument();
    expect(await button('Leave business')).toBeEnabled();
    expect(gateway.calls.filter(({ path }) => /invitations|documents|inventory/.test(path))).toEqual([]);
  });
});

describe('someone who is only in households', () => {
  it('is told what this is, where their household is, and makes a business', async () => {
    gateway.household('Home', ['Ana', 'Boris']);
    gateway.household('Cabin', ['Ana']);
    gateway.signIn('Ana');
    const page = openPortal('');
    expect(await screen.findByText(/^For small businesses such as a bakery/)).toBeInTheDocument();
    expect(await screen.findByText(/^You are not in a business yet\./)).toBeInTheDocument();
    expect(screen.getByText(`Your households are in ${brand.name}: Home and Cabin.`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: `Open ${brand.name}` })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

    await user.click(await button('New business'));
    const dialog = await screen.findByRole('dialog', { name: 'New business' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Lamps');
    const trades = within(dialog).getByRole('radiogroup', { name: 'What do you do?' });
    expect(within(trades).getAllByRole('radio').map((x) => x.closest('label')?.textContent)).toEqual(['Bakery', 'Café', 'Workshop or 3D printing', 'Something else']);
    await user.click(within(trades).getByRole('radio', { name: 'Workshop or 3D printing' }));
    gateway.loseAnswerTo = 'POST /parties';
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByText(/^The server cannot be reached\./)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    await goTo('Make');
    expect(await screen.findByText(/6 phone stands from 300 g of filament/)).toBeInTheDocument();
    const { me, business } = page.session.getState();
    expect(business).toMatchObject({ name: 'Lamps', kind: 'business', role: 'owner' });
    expect(me?.parties.map(({ name }) => name)).toEqual(['Home', 'Cabin', 'Lamps']); // once, for all that was tried twice
    await noDialog();

    // It only changes the examples, and it can be changed.
    await goTo('Team');
    await user.click(await screen.findByRole('radio', { name: 'Bakery' }));
    await goTo('Make');
    expect(await screen.findByText(/40 rolls from 3 kg of flour/)).toBeInTheDocument();
  });

  it('needs a name for a business', async () => {
    gateway.signIn('Ana');
    openPortal('');
    await user.click(await button('New business'));
    await user.click(await button('Create'));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    expect(gateway.calls.filter(({ method }) => method === 'POST')).toEqual([]);
  });
});

describe('someone in several businesses', () => {
  it('chooses one, which this device remembers, and switches in the bar', async () => {
    gateway.business('Rye', ['Ana']);
    gateway.business('Lamps', ['Boris', 'Ana'], { Ana: 'staff' });
    gateway.signIn('Ana');
    const page = openPortal('');
    const list = await screen.findByRole('list', { name: 'Which business?' });
    expect(within(list).getAllByRole('button').map((x) => x.textContent)).toEqual(['Rye', 'Lamps']);
    await user.click(within(list).getByRole('button', { name: 'Lamps' }));
    expect(await places()).not.toContain('Money');
    page.close();

    openPortal('');
    await user.click(await button('Business: Lamps'));
    expect(await screen.findByRole('menuitemradio', { name: 'Lamps' })).toBeChecked();
    await user.click(await screen.findByRole('menuitemradio', { name: 'Rye' }));
    expect(await button('Business: Rye')).toBeInTheDocument();
    expect(await places()).toContain('Money');
  });

  it('goes on with the other one when they are taken out of one', async () => {
    const rye = gateway.business('Rye', ['Boris', 'Ana']);
    gateway.business('Lamps', ['Ana']);
    gateway.signIn('Ana');
    openPortal('');
    await user.click(await button('Rye'));
    await button('Business: Rye');
    gateway.setMember(rye, 'Ana', null);
    comeBack();
    expect(await screen.findByText('You are no longer in Rye.')).toBeInTheDocument();
    expect(await button('Business: Lamps')).toBeInTheDocument();
  });
});

describe('an invitation', () => {
  it('is joined as staff after signing in, and leaves no trace of its token', async () => {
    const bakery = gateway.business('Rye', ['Ana']);
    const token = gateway.invite(bakery, 'staff');
    const page = openPortal(`#/join/${token}`);
    expect(window.location.href).not.toContain(token);
    const dialog = await screen.findByRole('dialog', { name: 'Invitation to a business' });
    expect(await within(dialog).findByText(/^Sign in to see which business it is/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Test sign-in' }));
    expect(page.goTo).toHaveBeenCalledExactlyOnceWith('/accounts/v1/signin/test?returnUrl=%2Fbusiness%2F');
    page.close();

    gateway.signIn('Vera');
    openPortal('');
    expect(await screen.findByText('Ana invites you to the business Rye.')).toBeInTheDocument();
    expect(screen.getByText('You will sell and make there. You see no prices. The others see your name: Vera.')).toBeInTheDocument();
    await user.click(await button('Join'));
    expect(await places()).toEqual(['Today', 'Sell', 'Make', 'Stock', 'Team']);
    expect(gateway.members(bakery)).toEqual({ Ana: 'owner', Vera: 'staff' });
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(token);
  });

  it('to a household is joined here too, and opens in the other app', async () => {
    const home = gateway.household('Home', ['Ana']);
    gateway.signIn('Boris');
    const page = openPortal(`#/join/${gateway.invite(home)}`);
    expect(await screen.findByRole('dialog', { name: 'Invitation to a household' })).toBeInTheDocument();
    await user.click(await button('Join'));
    await waitFor(() => expect(page.goTo).toHaveBeenCalledExactlyOnceWith('/#/household'));
    expect(readHousehold(gateway.accountId('Boris'))).toBe(home);
    expect(gateway.members(home).Boris).toBe('member');
  });
});

describe('signing in and out', () => {
  it('says what this is and offers the providers', async () => {
    const page = openPortal('');
    expect(screen.getByRole('heading', { level: 1, name: portalName })).toBeInTheDocument();
    expect(await screen.findByText(`Your account is the same one as in ${brand.name}.`)).toBeInTheDocument();
    await user.click(await button('Test sign-in'));
    expect(page.goTo).toHaveBeenCalledOnce();
  });

  it('comes back to the page that was open', async () => {
    gateway.business('Rye', ['Ana']);
    const page = openPortal('#/stock');
    await page.started;
    page.session.signIn('test');
    page.close();
    gateway.signIn('Ana');
    openPortal('');
    expect(await screen.findByRole('heading', { level: 1, name: 'Stock' })).toBeInTheDocument();
  });

  it('says that it did not work, once', async () => {
    openPortal('?signin=cancelled');
    expect(await screen.findByText('Signing in was cancelled.')).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });

  it('starts without a connection for someone who was here before', async () => {
    const { page } = await openBakery('Vera');
    page.close();
    gateway.checkme.online = false;
    openPortal('#/sell');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sell' })).toBeInTheDocument();
  });

  it('says so when the server does not answer, and tries again', async () => {
    gateway.checkme.online = false;
    openPortal('');
    expect(await screen.findByText(/^The server cannot be reached\./)).toBeInTheDocument();
    gateway.checkme.online = true;
    await user.click(await button('Try again'));
    expect(await button('Test sign-in')).toBeInTheDocument();
  });

  it('cannot be used where there are no accounts', async () => {
    gateway.accounts = 'page';
    openPortal('');
    expect(await screen.findByText(`Nobody can sign in on this server, so ${portalName} cannot be used here.`)).toBeInTheDocument();
  });

  it('asks to sign in again when the session has ended', async () => {
    await openBakery('Ana');
    gateway.cookie = null;
    comeBack();
    expect(await screen.findByText('You are no longer signed in. Sign in again to go on.')).toBeInTheDocument();
    gateway.signIn('Ana');
    comeBack();
    expect(await button('Business: Rye & Co')).toBeInTheDocument();
  });

  it('signs out of both apps, after saying what the other one has not sent', async () => {
    gateway.business('Rye', ['Ana']);
    const home = gateway.household('Home', ['Ana']);
    gateway.list('10000000-0000-4000-8000-000000000001', home, ['milk']);
    const family = await signInAs('Ana');
    window.location.hash = '#/l/10000000-0000-4000-8000-000000000001';
    await screen.findByRole('checkbox', { name: 'milk' });
    gateway.checkme.online = false;
    await user.click(await screen.findByRole('checkbox', { name: 'milk' }));
    await waitFor(async () => expect(await family.account.unsent()).toBe(1));
    family.close();
    gateway.checkme.online = true;

    openPortal('#/team');
    await user.click(await button('Sign out'));
    expect(await screen.findByText('1 change has not been sent yet and will be lost.')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`^You are then signed out of ${brand.name} on this device too`))).toBeInTheDocument();
    await confirm('Sign out');
    expect(await button('Test sign-in')).toBeInTheDocument();
    expect(gateway.cookie).toBeNull();
    const id = gateway.accountId('Ana');
    await waitFor(() => expect(Object.entries({ ...localStorage }).filter((entry) => entry.join().includes(id))).toEqual([]));
    expect((await indexedDB.databases()).filter(({ name }) => name?.includes(id))).toEqual([]);
  });

  it('makes no database only to count what waits', async () => {
    await openBakery('Ana', '#/team');
    await user.click(await button('Sign out'));
    await waitFor(async () => expect(await button('Sign out')).toBeEnabled());
    expect(await indexedDB.databases()).toEqual([]);
  });

  it('stays signed in when the server does not take it', async () => {
    await openBakery('Ana', '#/team');
    await user.click(await button('Sign out'));
    gateway.checkme.online = false;
    await confirm('Sign out');
    expect(await screen.findByText(/^The server cannot be reached\./)).toBeInTheDocument();
    expect(readBusinessAccount()?.displayName).toBe('Ana');
  });

  it('follows another tab that signed out', async () => {
    await openBakery('Ana');
    gateway.cookie = null;
    localStorage.removeItem(businessAccountKey);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: businessAccountKey })));
    expect(await button('Test sign-in')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});

describe('the app for the household', () => {
  it('shows a business with the way to the portal, and keeps working for it', async () => {
    const bakery = gateway.business('Rye', ['Ana', 'Vera'], { Vera: 'staff' });
    gateway.list('10000000-0000-4000-8000-000000000002', bakery, ['flour'], { name: 'Supplies' });
    const page = await signInAs('Ana');
    await openHousehold();
    expect(await screen.findByText(`${portalName} is the app for this business: for selling, making and the team.`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: `Open ${portalName}` })).toHaveAttribute('href', '/business/');
    expect(await row('Vera')).toHaveTextContent('Staff');
    await user.click(await button('Invite someone'));
    await confirm('Make invitation');
    expect(await screen.findByTestId('invitation-link')).toHaveTextContent('/business/#/join/');
    await user.click(await button('Close'));
    await noDialog();
    await goTo('Lists');
    expect(await screen.findByText('Supplies')).toBeInTheDocument();
    expect(page.account.getState().household).toMatchObject({ id: bakery, kind: 'business' });
  });

  it('says nothing of a portal in a household', async () => {
    gateway.household('Home', ['Ana']);
    await signInAs('Ana');
    await openHousehold();
    await row('Ana (you)');
    expect(screen.queryByRole('link', { name: `Open ${portalName}` })).not.toBeInTheDocument();
    await user.click(await button('Invite someone'));
    expect(await screen.findByTestId('invitation-link')).toHaveTextContent(`${window.location.origin}/#/join/`);
  });

  it('is not for the lists of a business one is staff of, and leads to the portal', async () => {
    const bakery = gateway.business('Rye', ['Ana', 'Vera'], { Vera: 'staff' });
    const home = gateway.household('Home', ['Vera']);
    const page = await signInAs('Vera');
    expect(page.account.getState().household?.id).toBe(home);
    await openHousehold();
    const works = await screen.findByRole('list', { name: 'Where you work' });
    expect(within(works).getByRole('link', { name: /^Rye/ })).toHaveAttribute('href', '/business/');
    expect(screen.queryByRole('list', { name: 'Your households' })).not.toBeInTheDocument();
    expect(gateway.calls.filter(({ path }) => path.includes(`${bakery}/`))).toEqual([]);
  });

  it('forgets the lists of a business when the user becomes staff there', async () => {
    const bakery = gateway.business('Rye', ['Ana', 'Boris']);
    gateway.list('10000000-0000-4000-8000-000000000003', bakery, ['flour'], { name: 'Supplies' });
    const page = await signInAs('Boris');
    await waitFor(() => expect(page.account.getState().documents[bakery]).toHaveLength(1));
    gateway.setMember(bakery, 'Boris', 'staff');
    comeBack();
    await waitFor(() => expect(page.account.getState()).toMatchObject({ household: null, documents: {} }));
  });

  it('sends whoever joins as staff to the portal', async () => {
    const token = gateway.invite(gateway.business('Rye', ['Ana']), 'staff');
    (await signInAs('Vera')).close();
    const page = openPage(`#/join/${token}`);
    expect(await screen.findByRole('dialog', { name: 'Invitation to a business' })).toBeInTheDocument();
    await user.click(await button('Join'));
    await waitFor(() => expect(page.goTo).toHaveBeenCalledExactlyOnceWith('/business/'));
  });
});

describe.each(languages)('in %s', (language) => {
  it('has words for everything, and no names of texts', async () => {
    localStorage.setItem(languageKey, language);
    const { page } = await openBakery('Ana');
    for (const link of within(screen.getByRole('navigation')).getAllByRole('link')) {
      await user.click(link);
      await waitFor(() => expect(link).toHaveAttribute('aria-current', 'page'));
      await within(screen.getByRole('main')).findAllByText(/\p{L}{3}/u);
      expect(document.body.textContent).not.toMatch(/(business|household|account|common|app)\.[a-z]/);
    }
    expect(document.documentElement.lang).toBe(language);
    page.close();
    gateway.signIn('Gast');
    localStorage.removeItem(businessAccountKey);
    openPortal('');
    await waitFor(() => expect(screen.getByRole('main').textContent).toContain('Gast'));
    expect(document.body.textContent).not.toMatch(/(business|household|account|common|app)\.[a-z]/);
  });
});
