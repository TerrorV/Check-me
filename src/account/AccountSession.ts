import { setDeviceOwner } from '../deviceOwner';
import {
  signInUrl,
  type AccountFailure,
  type AccountResult,
  type AccountsApi,
  type FetchImpl,
  type Household,
  type Invitation,
  type InvitationPreview,
  type Me,
  type NewInvitation,
  type Party,
  type Provider,
  type Role,
} from './api';
import type { DeviceData, OpenDeviceData } from './deviceData';
import {
  accountKey,
  countUnsent,
  finishRemovals,
  hasRemovals,
  markForRemoval,
  readAccount,
  readHousehold,
  readInvitation,
  takeReturn,
  writeAccount,
  writeHousehold,
  writeInvitation,
  writeReturn,
  unmarkForRemoval,
} from './deviceStorage';
import { invitationFromHash } from './route';

/**
 * `unknown`: the server has not answered yet. `off`: it has no accounts. `ended`: someone was signed in on this
 * device and the server no longer takes their session; their data is still here.
 */
export type AccountStatus = 'unknown' | 'off' | 'signedOut' | 'signedIn' | 'ended';

export interface AccountState {
  readonly status: AccountStatus;
  /** Ways to sign in; null until the server named them. */
  readonly providers: readonly Provider[] | null;
  /** Who is signed in, or was until the session ended; as last heard. */
  readonly me: Me | null;
  /** The household chosen on this device; null when the account has none. */
  readonly household: Household | null;
  /** Null only until it is known whose data to open: just back from signing in. */
  readonly data: DeviceData | null;
  /** How the last try to sign in ended, when not well. */
  readonly signInProblem: 'cancelled' | 'failed' | null;
  /** Someone else signed in after a session ended: what the one before had not sent yet, and still waits here. */
  readonly leftBehind: { readonly name: string; readonly count: number } | null;
  /** The token of an invitation that was opened and waits for an answer. */
  readonly invitation: string | null;
}

/** What deleting the account does to its households, by name. */
export interface DeletionPreview {
  /** Nobody else is in them: they go too. */
  readonly deleted: readonly string[];
  /** They go on without this person. */
  readonly left: readonly string[];
  /** Others are in them, but no other owner: the account cannot be deleted. */
  readonly blocked: readonly string[];
}

export interface AccountSessionOptions {
  readonly api: AccountsApi;
  readonly openData: OpenDeviceData;
  /** For the calls about lists and stores. */
  readonly fetchImpl?: FetchImpl;
  /** Leaves the page to sign in. */
  readonly goTo?: (url: string) => void;
  /** How long a page that comes back from signing in waits to hear who it is, before it shows what the device has. */
  readonly answerWithinMs?: number;
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Takes `signin=cancelled` or `signin=failed` out of the address (accounts-v1.md). */
function takeSignInProblem(): AccountState['signInProblem'] {
  const url = new URL(window.location.href);
  const outcome = url.searchParams.get('signin');
  if (outcome === null) {
    return null;
  }
  url.searchParams.delete('signin');
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  return outcome === 'cancelled' ? 'cancelled' : 'failed';
}

function setHash(hash: string): void {
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
}

/** Takes the token of an invitation out of the address, before anything else sees it, and puts `hash` there instead. */
function takeInvitation(hash = ''): string | null {
  const token = invitationFromHash(window.location.hash);
  if (token !== null) {
    setHash(hash);
    writeInvitation(token);
  }
  return token;
}

const noAnswer: AccountFailure = { ok: false, status: 0 };

/**
 * Who is signed in (PLAN.md D21, accounts-v1.md), and whose data the app shows. Each account has its own databases on
 * the device, so switching the person switches everything on screen, and signing out removes that person's data only.
 *
 * Changes are sent only while the server says that the session belongs to the account that made them: before every
 * changing call the session is checked (`fetchAs`). Once it has ended they wait, and go out when the same account signs
 * in again; another account gets its own data and never sends them.
 */
export class AccountSession {
  private readonly options: AccountSessionOptions;
  private readonly fetchImpl: FetchImpl;
  private readonly listeners = new Set<() => void>();
  private state: AccountState;
  /** Goes up when the person changes: answers to earlier questions no longer count. */
  private epoch = 0;
  /** Signing out or deleting the account: until the server answered, nothing is sent and nobody is asked who it is. */
  private leaving = false;
  private checking: Promise<void> | null = null;
  /** The page to go back to, after coming back from signing in. */
  private returning: string | null;

  constructor(options: AccountSessionOptions) {
    this.options = options;
    this.fetchImpl = options.fetchImpl ?? ((input) => fetch(input));
    const me = readAccount();
    this.returning = takeReturn();
    this.state = {
      status: me === null ? 'unknown' : 'signedIn',
      providers: null,
      me,
      household: this.chosenHousehold(me),
      data: null,
      signInProblem: takeSignInProblem(),
      leftBehind: null,
      invitation: takeInvitation() ?? readInvitation(),
    };
    if (this.returning === null && !hasRemovals()) {
      this.state = { ...this.state, data: this.open(me?.id ?? null) };
    }
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): AccountState => this.state;

  /** Asks the server who is signed in, and follows other tabs, the connection and the user coming back to the page. */
  async start(): Promise<void> {
    window.addEventListener('hashchange', this.onHashChange);
    window.addEventListener('storage', this.onStorage);
    window.addEventListener('online', this.onReturn);
    document.addEventListener('visibilitychange', this.onReturn);
    await finishRemovals();
    if (this.returning === null) {
      if (this.state.data === null) {
        this.publish({ data: this.open(this.state.me?.id ?? null) });
      }
      await this.check();
    } else {
      if (this.returning !== '') {
        setHash(this.returning);
      }
      // Whose data to show depends on the answer. Without one the app starts with what it knows, as it does offline.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const check = this.check();
      await Promise.race([
        check,
        new Promise((resolve) => {
          timer = setTimeout(resolve, this.options.answerWithinMs ?? 8_000);
        }),
      ]);
      clearTimeout(timer);
      this.returning = null;
      if (this.state.data === null) {
        this.publish({ data: this.open(this.state.me?.id ?? null) });
      }
      await check;
    }
  }

  /** Stops following and closes the data; for tests. */
  stop(): void {
    this.epoch += 1;
    window.removeEventListener('hashchange', this.onHashChange);
    window.removeEventListener('storage', this.onStorage);
    window.removeEventListener('online', this.onReturn);
    document.removeEventListener('visibilitychange', this.onReturn);
    this.state.data?.close();
  }

  /** Leaves for the provider. The page that is open is shown again afterwards. */
  signIn(provider: string): void {
    const { data } = this.state;
    const { hash, pathname } = window.location;
    const id = /[0-9a-f-]{36}/i.exec(hash)?.[0].toLowerCase();
    // What only this device has cannot be opened by the account.
    writeReturn(data?.owner === null && id !== undefined && data.isOnlyHere(id) ? '' : hash);
    (this.options.goTo ?? ((url) => window.location.assign(url)))(signInUrl(provider, pathname));
  }

  /** Ends the session, then removes everything of this account from the device. A failure changes nothing. */
  signOut(): Promise<AccountFailure | null> {
    return this.leave(() => this.options.api.signOut());
  }

  /** Deletes the account at the server, then does what signing out does. A failure changes nothing. */
  deleteAccount(): Promise<AccountFailure | null> {
    return this.leave(() => this.options.api.deleteMe());
  }

  async rename(displayName: string): Promise<AccountFailure | null> {
    const epoch = this.epoch;
    const result = await this.options.api.rename(displayName);
    if (epoch === this.epoch && result.ok) {
      this.keep(result.value);
    }
    return this.failureOf(result);
  }

  /** `id` is made by the caller and stays the same when it tries again, so that no try makes a second household. */
  async createHousehold(id: string, name: string): Promise<AccountFailure | null> {
    const epoch = this.epoch;
    const result = await this.options.api.createParty(id, name);
    const { me } = this.state;
    if (epoch === this.epoch && result.ok && me !== null) {
      const household: Household = { id: result.value.id, name: result.value.name, role: 'owner' };
      writeHousehold(me.id, household.id);
      this.keep({ ...me, parties: [...me.parties.filter((party) => party.id !== household.id), household] });
    }
    return this.failureOf(result);
  }

  /** Switches the household, on this device. */
  chooseHousehold(id: string): void {
    const { me } = this.state;
    if (me !== null) {
      writeHousehold(me.id, id);
      this.publish({ household: this.chosenHousehold(me) });
    }
  }

  /** The household with its members, as the server has it now. */
  loadHousehold(id: string): Promise<AccountResult<Party>> {
    return this.ask(
      this.options.api.party(id),
      (party) => this.keepParty(party),
      (failure) => {
        if (failure.code === 'not_found') {
          this.dropParty(id); // removed by an owner, or the household is gone
        }
      },
    );
  }

  setRole(id: string, accountId: string, role: Role): Promise<AccountResult<Party>> {
    return this.ask(this.options.api.setRole(id, accountId, role), (party) => this.keepParty(party));
  }

  removeMember(id: string, accountId: string): Promise<AccountResult<null>> {
    return this.ask(this.options.api.removeMember(id, accountId));
  }

  async leaveHousehold(id: string): Promise<AccountFailure | null> {
    const { me } = this.state;
    if (me === null) {
      return noAnswer;
    }
    const result = await this.ask(this.options.api.removeMember(id, me.id), () => this.dropParty(id));
    if (!result.ok && result.code === 'not_found') {
      this.dropParty(id); // out of it already, such as when an earlier answer got lost
      return null;
    }
    return result.ok ? null : result;
  }

  /** The answer has the token; the server does not show it again. */
  invite(id: string): Promise<AccountResult<NewInvitation>> {
    return this.ask(this.options.api.invite(id));
  }

  invitations(id: string): Promise<AccountResult<readonly Invitation[]>> {
    return this.ask(this.options.api.invitations(id));
  }

  withdraw(id: string, invitationId: string): Promise<AccountResult<null>> {
    return this.ask(this.options.api.withdraw(id, invitationId));
  }

  /** An invitation was scanned or entered. */
  openInvitation(token: string): void {
    writeInvitation(token);
    this.publish({ invitation: token });
  }

  dismissInvitation(): void {
    writeInvitation(null);
    this.publish({ invitation: null });
  }

  /** Which household the open invitation is for, and who invites. */
  lookAtInvitation(): Promise<AccountResult<InvitationPreview>> {
    return this.ask(this.options.api.look(this.state.invitation ?? ''));
  }

  /** Joins the household of the open invitation and switches to it. */
  async acceptInvitation(): Promise<AccountFailure | null> {
    const { me, invitation } = this.state;
    if (me === null || invitation === null) {
      return noAnswer;
    }
    // The one who joins is the one on screen, not someone who signed in meanwhile.
    if ((await this.askWho()) !== me.id) {
      return noAnswer;
    }
    const result = await this.ask(this.options.api.accept(invitation), (party) => {
      writeHousehold(me.id, party.id);
      this.keepParty(party);
      this.dismissInvitation();
    });
    return result.ok ? null : result;
  }

  /** Asks the server, so that the warning before deleting the account is right. */
  async previewDeletion(): Promise<AccountResult<DeletionPreview>> {
    const { api } = this.options;
    const me = await api.me();
    if (!me.ok) {
      this.failureOf(me);
      return me;
    }
    const names = { deleted: [] as string[], left: [] as string[], blocked: [] as string[] };
    for (const { id, name, role } of me.value.parties) {
      const party = await api.party(id);
      if (!party.ok) {
        if (party.status === 404) {
          continue; // left or deleted this moment
        }
        return party;
      }
      const others = party.value.members.filter((member) => member.accountId !== me.value.id);
      const isLastOwner = role === 'owner' && !others.some((member) => member.role === 'owner');
      names[others.length === 0 ? 'deleted' : isLastOwner ? 'blocked' : 'left'].push(name);
    }
    return { ok: true, value: names };
  }

  /** Changes of this account that the server does not have yet. */
  async unsent(): Promise<number> {
    return (await this.state.data?.unsent()) ?? 0;
  }

  /** Tries to send them. */
  async sendUnsent(): Promise<void> {
    await this.state.data?.sync();
  }

  dismissSignInProblem(): void {
    this.publish({ signInProblem: null });
  }

  dismissLeftBehind(): void {
    this.publish({ leftBehind: null });
  }

  /** Asks the server whether it has accounts, once, and who is signed in. */
  check(): Promise<void> {
    if (this.leaving || this.state.status === 'off') {
      return Promise.resolve();
    }
    if (this.checking === null) {
      const check = this.askServer().finally(() => {
        if (this.checking === check) {
          this.checking = null;
        }
      });
      this.checking = check;
    }
    return this.checking;
  }

  private readonly onReturn = (): void => {
    if (document.visibilityState === 'visible') {
      this.followStorage(); // a page that slept has not heard what other tabs did
      void this.check();
    }
  };

  /** An invitation was opened in a page that is there already: the page stays as it is. */
  private readonly onHashChange = (event: HashChangeEvent): void => {
    const token = takeInvitation(new URL(event.oldURL).hash);
    if (token !== null) {
      this.publish({ invitation: token });
    }
  };

  private readonly onStorage = (event: StorageEvent): void => {
    if (event.key === accountKey || event.key === null) {
      this.followStorage();
    }
  };

  /** Another tab signed out, or someone else signed in there. */
  private followStorage(): void {
    const me = readAccount();
    const { data, status } = this.state;
    if (data === null || this.leaving || status === 'off') {
      return;
    }
    if ((me?.id ?? null) !== data.owner) {
      this.switchTo(me);
      void this.check();
    } else if (me !== null && !sameJson(me, this.state.me)) {
      this.publish({ me, household: this.chosenHousehold(me) });
    }
  }

  private async askServer(): Promise<void> {
    const epoch = this.epoch;
    if (this.state.providers === null) {
      const answer = await this.options.api.providers();
      if (epoch !== this.epoch) {
        return;
      }
      if (answer === 'off') {
        this.goOff();
        return;
      }
      if (!answer.ok) {
        return; // no answer: what the device knows still counts
      }
      this.publish({ providers: answer.value });
    }
    await this.askWho();
  }

  /** The account of this browser's session; null when there is none or the server did not say. */
  private async askWho(): Promise<string | null> {
    if (this.leaving) {
      return null;
    }
    const epoch = this.epoch;
    const result = await this.options.api.me();
    if (epoch !== this.epoch) {
      return null;
    }
    if (result.ok) {
      this.signedInAs(result.value);
      return result.value.id;
    }
    this.failureOf(result);
    return null;
  }

  private signedInAs(me: Me): void {
    const { data, status } = this.state;
    const before = readAccount();
    if (data?.owner === me.id) {
      this.keep(me);
      if (status === 'ended') {
        void data.sync();
      }
      return;
    }
    const other = before !== null && before.id !== me.id ? before : null;
    // Coming back from signing in, the page from before is still right, unless it was someone else's.
    const keepPage = data === null && other === null;
    this.switchTo(me, keepPage);
    if (other !== null) {
      void this.keepUnsentOf(other);
    }
  }

  /** After someone else signed in: what `before` has not sent stays for them; without that, their data goes. */
  private async keepUnsentOf(before: Me): Promise<void> {
    const epoch = this.epoch;
    const count = await countUnsent(before.id);
    if (count === 0) {
      markForRemoval(before.id);
      await finishRemovals();
    } else if (epoch === this.epoch) {
      this.publish({ leftBehind: { name: before.displayName, count } });
    }
  }

  private goOff(): void {
    const { data } = this.state;
    if (data !== null && data.owner === null) {
      this.publish({ status: 'off' });
      return;
    }
    // Accounts were switched off since: the app is what it was without them. The account's data stays for later.
    this.switchTo(null, true, 'off');
  }

  /** The session is gone. With an account's data on the device it "ended"; that data stays. */
  private notSignedIn(): void {
    this.publish({ status: this.state.me === null ? 'signedOut' : 'ended' });
  }

  /** Waits for an answer to the account that is signed in now. One that comes after the person changed changes nothing. */
  private async ask<T>(
    call: Promise<AccountResult<T>>,
    onOk?: (value: T) => void,
    onFailure?: (failure: AccountFailure) => void,
  ): Promise<AccountResult<T>> {
    const epoch = this.epoch;
    const result = await call;
    if (epoch === this.epoch) {
      if (result.ok) {
        onOk?.(result.value);
      } else {
        this.failureOf(result);
        onFailure?.(result);
      }
    }
    return result;
  }

  private failureOf(result: AccountResult<unknown>): AccountFailure | null {
    if (result.ok) {
      return null;
    }
    if (result.status === 401 && !this.leaving) {
      this.notSignedIn();
    }
    return result;
  }

  private async leave(tellServer: () => Promise<AccountResult<null>>): Promise<AccountFailure | null> {
    const { me } = this.state;
    if (me === null || this.leaving) {
      return null;
    }
    this.leaving = true;
    this.epoch += 1;
    let result: AccountResult<null>;
    try {
      result = await tellServer();
    } finally {
      this.leaving = false;
    }
    if (!result.ok) {
      return this.failureOf(result);
    }
    markForRemoval(me.id);
    this.switchTo(null);
    await finishRemovals();
    return null;
  }

  /** Shows the data of another account, or the device's own for null. */
  private switchTo(me: Me | null, keepPage = false, status: AccountStatus = me === null ? 'signedOut' : 'signedIn'): void {
    this.epoch += 1;
    this.checking = null;
    if (!keepPage) {
      setHash(''); // the page of one account means nothing to the next, and may not be opened by it
    }
    const before = this.state.data;
    writeAccount(me);
    const data = this.open(me?.id ?? null);
    this.publish({ status, me, household: this.chosenHousehold(me), data, leftBehind: null });
    before?.close();
  }

  private open(owner: string | null): DeviceData {
    setDeviceOwner(owner);
    if (owner !== null) {
      unmarkForRemoval(owner); // they are back: what they make from now on stays
    }
    return this.options.openData(owner, this.fetchAs(owner));
  }

  /** Calls about the data of one account: nothing is changed at the server in the name of anyone else. */
  private fetchAs(owner: string | null): FetchImpl {
    return async (request) => {
      if (owner === null) {
        return this.fetchImpl(request);
      }
      if (this.state.data !== null && this.state.data.owner !== owner) {
        throw new Error('Someone else is signed in by now');
      }
      if (request.method !== 'GET' && (await this.askWho()) !== owner) {
        throw new Error('The session is not confirmed'); // like no connection: tried again later
      }
      const response = await this.fetchImpl(request);
      if (response.status === 401) {
        void this.check();
      }
      return response;
    };
  }

  /** Takes over what the server says about the account that is signed in already. */
  private keep(me: Me): void {
    if (!sameJson(me, readAccount())) {
      writeAccount(me);
    }
    this.publish({ status: 'signedIn', me, household: this.chosenHousehold(me) });
  }

  /** Takes over the name of a household, and the role in it, of the account that is signed in. */
  private keepParty({ id, name, members }: Party): void {
    const { me } = this.state;
    if (me !== null) {
      const household: Household = { id, name, role: members.find((member) => member.accountId === me.id)?.role ?? 'member' };
      const isKnown = me.parties.some((party) => party.id === id);
      const parties = isKnown ? me.parties.map((party) => (party.id === id ? household : party)) : [...me.parties, household];
      this.keep({ ...me, parties });
    }
  }

  private dropParty(id: string): void {
    const { me } = this.state;
    if (me !== null) {
      this.keep({ ...me, parties: me.parties.filter((party) => party.id !== id) });
    }
  }

  private chosenHousehold(me: Me | null): Household | null {
    if (me === null) {
      return null;
    }
    const chosen = readHousehold(me.id);
    return me.parties.find((party) => party.id === chosen) ?? me.parties[0] ?? null;
  }

  private publish(part: Partial<AccountState>): void {
    const next = { ...this.state, ...part };
    // The same people and households as before are the same objects, so that nothing is drawn again for every check.
    if (sameJson(next.me, this.state.me)) {
      next.me = this.state.me;
    }
    if (sameJson(next.household, this.state.household)) {
      next.household = this.state.household;
    }
    const keys = Object.keys(next) as (keyof AccountState)[];
    if (keys.every((key) => next[key] === this.state[key])) {
      return;
    }
    this.state = next;
    for (const listener of this.listeners) {
      listener();
    }
  }
}
