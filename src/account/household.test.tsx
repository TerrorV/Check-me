// Members and invitations of a household (CM-098), in the whole app with a fake gateway.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { languageKey, type Language } from '../i18n/languages';
import type { CodeDetector, DetectedCode } from '../scan/detector';
import { button, confirm, freshBrowserPerTest, gateway, goTo, openHousehold, openPage, signInAs, user } from '../test/accountPages';
import { readQrCode } from '../test/readQrCode';
import { invitationFromHash, parseInvitation } from './route';

/** What the camera sees. */
let inView: DetectedCode[] = [];
vi.mock('../scan/detector', () => {
  const load = async (): Promise<CodeDetector> => ({ detect: async () => inView });
  return { loadQrDetector: load, loadDetector: load };
});

freshBrowserPerTest();

const offline = 'The server cannot be reached. Check the connection and try again.';
const invalid = /^This invitation is not valid\./;
const refusals: [number, string, string | RegExp][] = [
  [429, 'rate_limited', 'Too many tries. Wait a minute and try again.'],
  [500, 'error', 'That did not work. Try again later.'],
];

/** The row of a member. */
const row = (name: string) =>
  screen.findByText((_, element) => element?.tagName === 'LI' && (element.textContent ?? '').startsWith(name));
const change = async (name: string, item: string) => {
  await user.click(await button(`Options for ${name}`));
  await user.click(await screen.findByRole('menuitem', { name: item }));
};
const joinDialog = () => screen.findByRole('dialog', { name: 'Invitation to a household' });
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

/** Ana's page of Home, where Boris is a member and Vera another owner unless told otherwise. */
async function openHome(as = 'Ana', roles: Parameters<typeof gateway.household>[2] = { Vera: 'owner' }) {
  const home = gateway.household('Home', ['Ana', 'Boris', 'Vera'], roles);
  const page = await signInAs(as);
  await openHousehold();
  await row(as);
  return { page, home };
}

describe('the link of an invitation', () => {
  it.each([
    ['#/join/tok-_1', 'tok-_1'],
    ['#/join/tok-_1/', 'tok-_1'],
    ['#/join/tok%20', 'tok'],
    ['#/join/', ''],
    ['#/joined/tok', null],
    ['#/l/x', null],
    ['', null],
  ])('in the address %j gives %j', (hash, token) => expect(invitationFromHash(hash)).toBe(token));

  it.each([
    ['https://elsewhere.example/app/#/join/tok-_1', 'tok-_1'],
    [' #/join/tok ', 'tok'],
    ['tok-_1', null],
    ['https://elsewhere.example/join/tok', null],
    ['#/join/', null],
    ['#/join/a b', null],
    [`#/join/${'x'.repeat(201)}`, null],
  ])('typed or scanned %j gives %j', (text, token) => expect(parseInvitation(text)).toBe(token));
});

describe('the members', () => {
  it('shows who is in the household and what they are', async () => {
    await openHome();
    expect(window.location.hash).toBe('#/household');
    expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(await row('Ana (you)')).toHaveTextContent('Owner');
    expect(await row('Boris')).toHaveTextContent('Member');
    expect(await row('Vera')).toHaveTextContent('Owner');
    // No list was open: the household's lists show, to choose one.
    await goTo('Lists');
    expect(await screen.findByRole('heading', { name: 'Lists' })).toBeInTheDocument();
  });

  it('offers a member only to leave', async () => {
    await openHome('Boris');
    expect(screen.queryByRole('button', { name: /^Options for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Invite someone' })).not.toBeInTheDocument();
    expect(await button('Leave household')).toBeEnabled();
    expect(gateway.calls.filter(({ path }) => path.endsWith('/invitations'))).toEqual([]);
  });

  it('makes a member an owner and back', async () => {
    const { home } = await openHome();
    await change('Boris', 'Make owner');
    await waitFor(async () => expect(await row('Boris')).toHaveTextContent('Owner'));
    await change('Boris', 'Make member');
    await waitFor(async () => expect(await row('Boris')).toHaveTextContent('Member'));
    expect(gateway.members(home)).toEqual({ Ana: 'owner', Boris: 'member', Vera: 'owner' });
  });

  it('lets an owner step down, after asking', async () => {
    const { page, home } = await openHome();
    await change('Ana', 'Stop being an owner');
    expect(await screen.findByText('You stay a member. Only another owner can make you an owner again.')).toBeInTheDocument();
    await confirm('Stop being an owner');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Invite someone' })).not.toBeInTheDocument());
    expect(gateway.members(home).Ana).toBe('member');
    expect(page.account.getState().household?.role).toBe('member');
  });

  it('does not let the only owner step down', async () => {
    const { home } = await openHome('Ana', {});
    await change('Ana', 'Stop being an owner');
    await confirm('Stop being an owner');
    expect(await screen.findByText('A household needs an owner. Make another member an owner first.')).toBeInTheDocument();
    expect(gateway.members(home).Ana).toBe('owner');
  });

  it('removes a member, after saying what that does', async () => {
    const { home } = await openHome();
    gateway.invite(home);
    await change('Boris', 'Remove from household');
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove Boris?' });
    expect(within(dialog).getByText('Boris can no longer open the lists, stores and stock of this household.')).toBeInTheDocument();
    expect(within(dialog).getByText(/^All open invitations are withdrawn too/)).toBeInTheDocument();
    await confirm('Remove from household');
    await waitFor(() => expect(screen.queryByText('Boris')).not.toBeInTheDocument());
    expect(gateway.members(home)).toEqual({ Ana: 'owner', Vera: 'owner' });
    expect(gateway.openInvitations()).toEqual([]);
    expect(screen.queryByRole('heading', { name: 'Open invitations' })).not.toBeInTheDocument();
  });

  it('takes a member who is gone already for removed', async () => {
    const { home } = await openHome();
    await change('Boris', 'Remove from household');
    gateway.setMember(home, 'Boris', null);
    await confirm('Remove from household');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.queryByText('Boris')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says so when the user is no owner any more', async () => {
    const { home } = await openHome();
    gateway.setMember(home, 'Ana', 'member');
    await change('Boris', 'Make owner');
    expect(await screen.findByText('Only an owner can do that.')).toBeInTheDocument();
    expect(await row('Ana (you)')).toHaveTextContent('Member');
    expect(screen.queryByRole('button', { name: 'Invite someone' })).not.toBeInTheDocument();
  });

  it.each(refusals)('says why a role was not changed: %s %s', async (status, code, message) => {
    const { home } = await openHome();
    gateway.refusals.set(`PATCH /parties/${home}/members/${gateway.accountId('Boris')}`, { status, code });
    await change('Boris', 'Make owner');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(await row('Boris')).toHaveTextContent('Member');
  });

  it.each(refusals)('says in the dialog why nobody was removed: %s %s', async (status, code, message) => {
    const { home } = await openHome();
    gateway.refusals.set(`DELETE /parties/${home}/members/${gateway.accountId('Boris')}`, { status, code });
    await change('Boris', 'Remove from household');
    await confirm('Remove from household');
    expect(await within(await screen.findByRole('alertdialog')).findByText(message)).toBeInTheDocument();
    expect(await screen.findByText('Boris')).toBeInTheDocument();
  });

  it('sees who joined meanwhile when the user comes back to the page', async () => {
    const { home } = await openHome();
    gateway.signIn('Gast');
    gateway.setMember(home, 'Gast', 'member');
    gateway.signIn('Ana');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await row('Gast')).toHaveTextContent('Member');
  });

  it('needs a connection, and tries again', async () => {
    gateway.household('Home', ['Ana']);
    (await signInAs('Ana')).close();
    gateway.checkme.online = false;
    openPage('#/household');
    expect(await screen.findByText(offline)).toBeInTheDocument();
    gateway.checkme.online = true;
    await user.click(await button('Try again'));
    expect(await row('Ana (you)')).toHaveTextContent('Owner');
  });

  it('asks to sign in again when the session has ended', async () => {
    gateway.household('Home', ['Ana']);
    (await signInAs('Ana')).close();
    gateway.cookie = null;
    openPage('#/household');
    expect(await screen.findByText('You are no longer signed in. Sign in again first.')).toBeInTheDocument();
    expect(await button('Sign in again')).toBeInTheDocument();
  });

  it('says so when the user was removed, and goes on with the next household', async () => {
    const { home } = await openHome('Boris');
    gateway.household('Cabin', ['Boris']);
    gateway.setMember(home, 'Boris', null);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByText('You are no longer a member of Home.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Cabin' })).toBeInTheDocument();
  });

  it('asks someone to sign in who is not, and stays there', async () => {
    openPage('#/household');
    expect(await screen.findByText('Sign in to share lists, stores and stock with your household.')).toBeInTheDocument();
    expect(await button('Sign in')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/household');
  });

  it('is the shopping list where there are no accounts', async () => {
    gateway.accounts = 'page';
    openPage('#/household');
    expect(await screen.findByLabelText('Add or search')).toBeInTheDocument();
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/l\//));
    expect(screen.queryByRole('link', { name: 'Household' })).not.toBeInTheDocument();
  });
});

describe('leaving', () => {
  it('goes back to the list, and its page has no household any more', async () => {
    const { page, home } = await openHome('Boris');
    await user.click(await button('Leave household'));
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave Home?' });
    expect(within(dialog).getByText(/^You can no longer open its lists, stores and stock\./)).toBeInTheDocument();
    await confirm('Leave household');
    expect(await screen.findByLabelText('Add or search')).toBeInTheDocument();
    expect(gateway.members(home)).toEqual({ Ana: 'owner', Vera: 'owner' });
    expect(page.account.getState()).toMatchObject({ household: null, me: { parties: [] } });
    const place = await openHousehold();
    expect(within(place).getByText(/^You are not in a household\./)).toBeInTheDocument();
    expect(within(place).queryByRole('heading', { name: 'Members' })).not.toBeInTheDocument();
  });

  it('says first what is unsent', async () => {
    const { page } = await openHome('Boris');
    vi.spyOn(page.account, 'unsent').mockResolvedValue(2);
    await user.click(await button('Leave household'));
    expect(await screen.findByText(/^2 changes on this device have not been sent yet\./)).toBeInTheDocument();
  });

  it.each([
    ['the only member', [], /^You are the only member, so you cannot leave\./],
    ['the only owner', ['Boris'], /^You are the only owner, so you cannot leave yet\./],
  ])('is not possible for %s', async (_, others, message) => {
    gateway.household('Home', ['Ana', ...others]);
    await signInAs('Ana');
    await openHousehold();
    await user.click(await button('Leave household'));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(await button('Leave household')).toBeDisabled();
  });

  it('is refused when the other owner was faster', async () => {
    const { home } = await openHome();
    await user.click(await button('Leave household'));
    gateway.setMember(home, 'Vera', null);
    await confirm('Leave household');
    expect(await screen.findByText(/^You are the only owner, so you cannot leave yet\./)).toBeInTheDocument();
    expect(gateway.members(home).Ana).toBe('owner');
  });

  it('is done when the answer got lost, at the second try', async () => {
    const { home } = await openHome('Boris');
    gateway.loseAnswerTo = `DELETE /parties/${home}/members/${gateway.cookie}`;
    await user.click(await button('Leave household'));
    await confirm('Leave household');
    expect(await screen.findByText('You are no longer a member of Home.')).toBeInTheDocument();
  });

  it('changes nothing without a connection', async () => {
    const { home } = await openHome('Boris');
    await user.click(await button('Leave household'));
    gateway.checkme.online = false;
    await confirm('Leave household');
    expect(await within(await screen.findByRole('alertdialog')).findByText(offline)).toBeInTheDocument();
    expect(gateway.members(home).Boris).toBe('member');
  });
});

describe('inviting', () => {
  it('shows a new invitation as link and QR code, which can be withdrawn', async () => {
    const { home } = await openHome();
    await user.click(await button('Invite someone'));
    const dialog = await screen.findByRole('dialog', { name: 'Invite someone' });
    const [token] = gateway.openInvitations();
    const link = `${window.location.origin}/#/join/${token}`;
    expect(within(dialog).getByTestId('invitation-link')).toHaveTextContent(link);
    expect(await readQrCode(within(dialog).getByRole('img', { name: 'QR code with the invitation' }))).toEqual([link]);
    expect(within(dialog).getByText(/^Whoever opens this link and signs in can join Home,/)).toBeInTheDocument();
    expect(within(dialog).getByText(/^The link works until Jan 3, 2027/)).toBeInTheDocument();
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(token);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await noDialog();

    expect(await screen.findByText('For 20 more people')).toBeInTheDocument();
    await user.click(await button(/^Withdraw: until/));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Open invitations' })).not.toBeInTheDocument());
    expect(gateway.openInvitations()).toEqual([]);
    expect(gateway.members(home)).toHaveProperty('Boris');
  });

  it.each<[number, string, string | RegExp]>([[403, 'owner_only', 'Only an owner can do that.'], ...refusals])(
    'says why it did not work: %s %s',
    async (status, code, message) => {
      const { home } = await openHome();
      gateway.refusals.set(`POST /parties/${home}/invitations`, { status, code });
      await user.click(await button('Invite someone'));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );

  it('says so when the open invitations cannot be read', async () => {
    const home = gateway.household('Home', ['Ana']);
    gateway.refusals.set(`GET /parties/${home}/invitations`, { status: 429, code: 'rate_limited' });
    await signInAs('Ana');
    await openHousehold();
    expect(await screen.findByText('Too many tries. Wait a minute and try again.')).toBeInTheDocument();
    expect(await row('Ana (you)')).toBeInTheDocument();
  });
});

describe('an invitation that was opened', () => {
  /** Home is Ana's; the token is hers. */
  const invited = () => {
    const home = gateway.household('Home', ['Ana']);
    return { home, token: gateway.invite(home) };
  };
  /** The token is in nothing that others can read, or that stays. */
  const expectNoTrace = (token: string) => {
    expect(window.location.href).not.toContain(token);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(token);
    expect(gateway.calls.filter(({ path }) => path.includes(token))).toEqual([]);
  };

  it('says which household it is and who invites, and joins only when told to', async () => {
    const { home, token } = invited();
    (await signInAs('Boris')).close();
    const page = openPage(`#/join/${token}`);
    expect(window.location.href).not.toContain(token); // before anything is asked
    const dialog = await joinDialog();
    expect(await within(dialog).findByText('Ana invites you to the household Home.')).toBeInTheDocument();
    expect(within(dialog).getByText(/Its members will see your name: Boris\.$/)).toBeInTheDocument();
    expect(gateway.members(home)).toEqual({ Ana: 'owner' });

    await user.click(within(dialog).getByRole('button', { name: 'Join' }));
    expect(await row('Boris (you)')).toHaveTextContent('Member');
    expect(await row('Ana')).toHaveTextContent('Owner');
    await noDialog();
    expect(window.location.hash).toBe('#/household');
    expect(gateway.members(home)).toEqual({ Ana: 'owner', Boris: 'member' });
    expect(page.account.getState().household).toEqual({ id: home, name: 'Home', kind: 'household', role: 'member' });
    expectNoTrace(token);
  });

  it('switches to the household that was joined, and a new page keeps that', async () => {
    const { home, token } = invited();
    gateway.household('Cabin', ['Boris']);
    (await signInAs('Boris')).close();
    const page = openPage(`#/join/${token}`);
    await user.click(await button('Join'));
    await row('Boris (you)');
    page.close();
    const next = openPage('');
    await next.started;
    expect(next.account.getState().household?.id).toBe(home);
  });

  it('waits for someone who must sign in first', async () => {
    const { home, token } = invited();
    const page = openPage(`#/join/${token}`);
    const dialog = await joinDialog();
    expect(await within(dialog).findByText(/^Sign in to see which household it is and who invites you\./)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Test sign-in' }));
    expect(page.goTo).toHaveBeenCalledExactlyOnceWith('/accounts/v1/signin/test?returnUrl=%2F');
    const next = await signInAs('Boris', page);
    expect(await screen.findByText('Ana invites you to the household Home.')).toBeInTheDocument();
    await user.click(await button('Join'));
    await row('Boris (you)');
    expect(gateway.members(home)).toEqual({ Ana: 'owner', Boris: 'member' });
    expect(next.account.getState().invitation).toBeNull();
    expectNoTrace(token);
  });

  it('is still there after signing in was cancelled', async () => {
    const { token } = invited();
    const page = openPage(`#/join/${token}`);
    await page.started;
    await waitFor(() => expect(window.location.hash).not.toBe('')); // the list of the device is being stored until then
    page.account.signIn('test');
    page.close();
    openPage('?signin=cancelled');
    const dialog = await joinDialog();
    expect(await within(dialog).findByText('Signing in was cancelled.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Test sign-in' })).toBeInTheDocument();
  });

  it('asks to sign in when the session has ended', async () => {
    const { token } = invited();
    (await signInAs('Boris')).close();
    gateway.cookie = null;
    openPage(`#/join/${token}`);
    expect(await within(await joinDialog()).findByRole('button', { name: 'Test sign-in' })).toBeInTheDocument();
  });

  it('is kept over a reload, and forgotten after "Not now"', async () => {
    const { home, token } = invited();
    (await signInAs('Boris')).close();
    openPage(`#/join/${token}`).close();
    openPage();
    await screen.findByText('Ana invites you to the household Home.');
    await user.click(await button('Not now'));
    await noDialog();
    expectNoTrace(token);
    expect(gateway.members(home)).toEqual({ Ana: 'owner' });
  });

  it('leaves the page that is open where it is', async () => {
    const { token } = invited();
    await signInAs('Boris');
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/l\//));
    const before = window.location.hash;
    window.location.hash = `#/join/${token}`;
    await screen.findByText('Ana invites you to the household Home.');
    expect(window.location.hash).toBe(before);
    await user.keyboard('{Escape}');
    await noDialog();
    expectNoTrace(token);
  });

  it('counts nothing for someone who is a member already', async () => {
    const { home, token } = invited();
    (await signInAs('Ana')).close();
    openPage(`#/join/${token}`);
    await user.click(await button('Join'));
    expect(await row('Ana (you)')).toHaveTextContent('Owner');
    expect(gateway.members(home)).toEqual({ Ana: 'owner' });
  });

  it('is joined once when the first answer got lost', async () => {
    const { home, token } = invited();
    (await signInAs('Boris')).close();
    openPage(`#/join/${token}`);
    gateway.loseAnswerTo = 'POST /invitations/accept';
    await user.click(await button('Join'));
    expect(await screen.findByText(offline)).toBeInTheDocument();
    await user.click(await button('Join'));
    expect(await row('Boris (you)')).toBeInTheDocument();
    expect(gateway.members(home)).toEqual({ Ana: 'owner', Boris: 'member' });
  });

  it('is not joined as someone else who signed in meanwhile', async () => {
    const { home, token } = invited();
    (await signInAs('Boris')).close();
    openPage(`#/join/${token}`);
    const join = await button('Join');
    gateway.signIn('Vera'); // in another tab
    fireEvent.click(join); // at once, before anything else notices
    expect(await screen.findByText(/Its members will see your name: Vera\.$/)).toBeInTheDocument();
    expect(gateway.members(home)).toEqual({ Ana: 'owner' });
  });

  it.each(['tok-unknown', ''])('that is not valid says so and can only be closed (%j)', async (token) => {
    (await signInAs('Boris')).close();
    openPage(`#/join/${token}`);
    const dialog = await joinDialog();
    expect(await within(dialog).findByText(invalid)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Join|Try again/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await noDialog();
  });

  it('that was withdrawn before joining says so', async () => {
    const { home, token } = invited();
    (await signInAs('Boris')).close();
    openPage(`#/join/${token}`);
    const join = await button('Join');
    gateway.refusals.set('POST /invitations/accept', { status: 404, code: 'invitation_invalid' });
    await user.click(join);
    expect(await screen.findByText(invalid)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join' })).not.toBeInTheDocument();
    expect(gateway.members(home)).toEqual({ Ana: 'owner' });
  });

  describe.each(refusals)('when the server answers %s %s', (status, code, message) => {
    it('says so instead of the household, and looks again', async () => {
      const { token } = invited();
      (await signInAs('Boris')).close();
      gateway.refusals.set('POST /invitations/look', { status, code });
      openPage(`#/join/${token}`);
      expect(await screen.findByText(message)).toBeInTheDocument();
      gateway.refusals.clear();
      await user.click(await button('Try again'));
      expect(await button('Join')).toBeEnabled();
    });

    it('says so after "Join", which can be tried again', async () => {
      const { token } = invited();
      (await signInAs('Boris')).close();
      gateway.refusals.set('POST /invitations/accept', { status, code });
      openPage(`#/join/${token}`);
      await user.click(await button('Join'));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(await button('Join')).toBeEnabled();
    });
  });

  it('waits for a connection', async () => {
    const { token } = invited();
    gateway.checkme.online = false;
    openPage(`#/join/${token}`);
    expect(await screen.findByText(offline)).toBeInTheDocument();
    gateway.checkme.online = true;
    await user.click(await button('Try again'));
    expect(await button('Test sign-in')).toBeInTheDocument();
  });

  it('cannot be used where there are no accounts', async () => {
    gateway.accounts = 'page';
    openPage('#/join/tok');
    expect(await screen.findByText('There are no accounts here, so the invitation cannot be used.')).toBeInTheDocument();
    expect(window.location.hash).not.toContain('tok');
    await user.click(await button('Close'));
    await noDialog();
  });
});

describe('an invitation in the app', () => {
  beforeEach(() => {
    inView = [];
    vi.stubGlobal('isSecureContext', true);
    const track = Object.assign(new EventTarget(), { stop: () => {} });
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => stream } });
    // jsdom has no media playback.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { configurable: true, writable: true, value: null });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject');
  });

  const scan = (token: string) => {
    inView = [{ rawValue: `https://elsewhere.example/#/join/${token}`, format: 'qr_code' }];
  };

  it.each([
    ['a list', async () => user.click(await button('Open list'))],
    [
      'a store',
      async () => {
        await goTo('Stores');
        await user.click(await button('Open by link'));
      },
    ],
  ])('is scanned where %s is opened; the address in the code is not followed', async (_, open) => {
    const token = gateway.invite(gateway.household('Home', ['Ana']));
    await signInAs('Boris');
    await open();
    await user.click(await button('Scan a code'));
    const { origin } = window.location;
    scan(token);
    expect(await screen.findByText('Ana invites you to the household Home.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect(window.location.origin).toBe(origin);
    expect(window.location.href).not.toContain(token);
  });

  it('is entered as a link', async () => {
    const token = gateway.invite(gateway.household('Home', ['Ana']));
    await signInAs('Boris');
    await user.click(await button('Open list'));
    await user.type(await screen.findByLabelText('List ID or share link'), `${window.location.origin}/#/join/${token}{Enter}`);
    expect(await screen.findByText('Ana invites you to the household Home.')).toBeInTheDocument();
  });

  it('is like any other code where there are no accounts', async () => {
    gateway.accounts = 'page';
    await openPage('').started;
    await user.click(await button('Open list'));
    await user.click(await button('Scan a code'));
    scan('tok');
    expect(await screen.findByText(/^There is no list in that code\./)).toBeInTheDocument();
  });
});

describe.each<[Language, Readonly<Record<'household' | 'members' | 'you' | 'invite' | 'invited' | 'join' | 'close' | 'invalid', string>>]>([
  [
    'bg',
    {
      household: 'Домакинство',
      members: 'Членове',
      you: 'Boris (ти)',
      invite: 'Покани някого',
      invited: 'Кани те „Ana“. Домакинство: „Home“.',
      join: 'Присъедини се',
      close: 'Затвори',
      invalid: 'Тази покана не е валидна. Може да е изтекла, оттеглена или изчерпана. Поискай нова.',
    },
  ],
  [
    'es',
    {
      household: 'Hogar',
      members: 'Miembros',
      you: 'Boris (tú)',
      invite: 'Invitar a alguien',
      invited: '«Ana» te invita al hogar «Home».',
      join: 'Unirme',
      close: 'Cerrar',
      invalid: 'Esta invitación no es válida. Puede haber caducado, haberse retirado o haberse agotado. Pide una nueva.',
    },
  ],
])('in %s', (language, words) => {
  it('words joining, the members and inviting', async () => {
    localStorage.setItem(languageKey, language);
    const home = gateway.household('Home', ['Ana']);
    (await signInAs('Boris')).close();
    openPage(`#/join/${gateway.invite(home)}`);
    expect(await screen.findByText(words.invited)).toBeInTheDocument();
    await user.click(await button(words.join));
    expect(await row(words.you)).toBeInTheDocument();
    gateway.setMember(home, 'Boris', 'owner');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await user.click(await button(words.invite));
    await user.click(await button(words.close));
    await noDialog();
    window.location.hash = '#/join/tok-unknown';
    expect(await screen.findByText(words.invalid)).toBeInTheDocument();
    await user.click(await button(words.close));
    await noDialog();
    window.location.hash = '';
    await user.click(await screen.findByRole('link', { name: words.household }));
    expect(await screen.findByRole('heading', { name: words.members })).toBeInTheDocument();
  });
});
