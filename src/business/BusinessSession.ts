import { setHash, takeInvitation, takeSignInProblem } from '../account/address';
import {
  accountKey,
  businessAccountKey,
  countWaiting,
  finishRemovals,
  local,
  markForRemoval,
  readAccount,
  readBusiness,
  readBusinessAccount,
  readInvitation,
  readTrade,
  salesDatabase,
  takeReturn,
  unmarkForRemoval,
  write,
  writeAccount,
  writeBusiness,
  writeBusinessAccount,
  writeHousehold,
  writeInvitation,
  writeReturn,
  writeTrade,
} from '../account/accountStorage';
import {
  businessesOf,
  noAnswer,
  signInUrl,
  withParty,
  type AccountFailure,
  type AccountResult,
  type ExportSize,
  type FetchImpl,
  type Household,
  type Invitation,
  type InvitationPreview,
  type Me,
  type NewInvitation,
  type Party,
  type PartyExport,
  type PeopleApi,
  type Role,
} from '../account/api';
import type { JoinSession, JoinState, PeopleSession } from '../account/people';
import { familyPath, portalPath } from '../apps';
import { ownedName } from '../deviceOwner';
import { createInventoryApi, type InventoryApi } from '../inventory/client';
import { stockKey } from './counter/deviceStock';
import { SalesDb } from './counter/salesDb';
import { SalesOutbox, type SalesOutboxOptions } from './counter/SalesOutbox';
import { isTrade, type Trade } from './trades';

/** `unknown`: the server has not answered yet. `off`: it has no accounts. `ended`: the session of `me` is over. */
export interface BusinessState extends JoinState {
  /** The one on screen; null while there is none, or several and none was chosen on this device. */
  readonly business: Household | null;
  /** What it does, as chosen on this device. */
  readonly trade: Trade | null;
  /** The last question to the server got no answer. */
  readonly isUnreachable: boolean;
  /** The name of the business that was on screen, when someone else ended that. */
  readonly gone: string | null;
}

export interface BusinessSessionOptions {
  readonly api: PeopleApi;
  /** Leaves the page: to sign in, or for the app for the household. */
  readonly goTo?: (url: string) => void;
  /** Sends the calls about the stock of a business. */
  readonly fetchImpl?: FetchImpl;
  /** How long such a call may take; after that it counts as one without an answer. */
  readonly callWithinMs?: number;
  /** For tests. */
  readonly sales?: Partial<Pick<SalesOutboxOptions, 'patienceMs' | 'retry'>>;
}

/** Reading a photo can take a minute; the server gives up by itself before this. */
const photoPath = '/api/recognition';
const photoWithinMs = 180_000;

/** In the names of what is kept for signing in, which each app does for itself. */
const app = '.business';

async function codeOf(response: Response): Promise<unknown> {
  try {
    return ((await response.json()) as { readonly code?: unknown } | null)?.code;
  } catch {
    return undefined;
  }
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Who is signed in, and the business on screen. The account and the session are those of the app for the household
 * (accounts-v1.md, "The second app"), but this has none of its data: of that it only counts what waits (`unsent`) and
 * removes everything when the person signs out here.
 */
export class BusinessSession implements PeopleSession, JoinSession {
  private readonly options: BusinessSessionOptions;
  private readonly api: PeopleApi;
  private readonly goTo: (url: string) => void;
  /** What was sold and is not at the server yet, of whoever is signed in. */
  private outbox: SalesOutbox | null = null;
  private readonly inventories = new Map<string, InventoryApi>();
  private readonly listeners = new Set<() => void>();
  private state: BusinessState;
  /** Goes up when the person changes: answers to earlier questions no longer count. */
  private epoch = 0;
  private leaving = false;
  private checking: Promise<void> | null = null;

  constructor(options: BusinessSessionOptions) {
    this.options = options;
    this.api = options.api;
    this.goTo = options.goTo ?? ((url) => window.location.assign(url));
    const returning = takeReturn(app);
    if (returning !== null && returning !== '') {
      setHash(returning);
    }
    const me = readBusinessAccount();
    this.state = {
      status: me === null ? 'unknown' : 'signedIn',
      providers: null,
      me,
      ...this.chosen(me, null),
      signInProblem: takeSignInProblem(),
      invitation: takeInvitation() ?? readInvitation(),
      isUnreachable: false,
      gone: null,
    };
    this.openSales(me);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): BusinessState => this.state;

  /** Asks the server who is signed in, and follows other tabs, the connection and the user coming back to the page. */
  async start(): Promise<void> {
    window.addEventListener('hashchange', this.onHashChange);
    window.addEventListener('storage', this.onStorage);
    window.addEventListener('online', this.onReturn);
    document.addEventListener('visibilitychange', this.onReturn);
    await finishRemovals();
    this.followStorage();
    void this.outbox?.sync(); // what is left from last time
    await this.check();
  }

  /** Stops following; for tests. */
  stop(): void {
    this.epoch += 1;
    window.removeEventListener('hashchange', this.onHashChange);
    window.removeEventListener('storage', this.onStorage);
    window.removeEventListener('online', this.onReturn);
    document.removeEventListener('visibilitychange', this.onReturn);
    void this.outbox?.close();
  }

  /** What was sold and still waits on this device; null while nobody is signed in. */
  get sales(): SalesOutbox | null {
    return this.outbox;
  }

  /** The inventory of a business, for the account that is signed in now and nobody after it. */
  inventoryOf(businessId: string): InventoryApi {
    const known = this.inventories.get(businessId);
    if (known !== undefined) {
      return known;
    }
    const api = createInventoryApi({ householdId: businessId, send: this.sender() });
    this.inventories.set(businessId, api);
    return api;
  }

  /** Sends calls in the name of the account that is signed in now, and of nobody after it. */
  sender(): FetchImpl {
    const owner = this.state.me?.id ?? null;
    return (request) => this.sendAs(owner, request);
  }

  signIn(provider: string): void {
    writeReturn(window.location.hash, app);
    this.goTo(signInUrl(provider, portalPath));
  }

  /** Ends the session, then removes everything of this account from the device, also what the other app has. */
  async signOut(): Promise<AccountFailure | null> {
    const { me } = this.state;
    if (me === null || this.leaving) {
      return null;
    }
    this.leaving = true;
    this.epoch += 1;
    let result: AccountResult<null>;
    try {
      result = await this.api.signOut();
    } finally {
      this.leaving = false;
    }
    if (!result.ok) {
      return this.failureOf(result);
    }
    markForRemoval(me.id);
    if (readAccount()?.id === me.id) {
      writeAccount(null); // its open tabs see that and let go of the data
    }
    this.switchTo(null);
    await finishRemovals();
    return null;
  }

  /** `id` is made by the caller and stays the same when it tries again, so that no try makes a second business. */
  async createBusiness(id: string, name: string, trade: Trade): Promise<AccountFailure | null> {
    const { me } = this.state;
    const result = await this.ask(this.api.createParty(id, name, 'business'), (party) => {
      if (me !== null) {
        writeTrade(me.id, party.id, trade);
        writeBusiness(me.id, party.id);
        this.keepParty(party, party.id);
      }
    });
    return result.ok ? null : result;
  }

  /** Switches the business, on this device. */
  chooseBusiness(id: string): void {
    const { me } = this.state;
    if (me !== null) {
      writeBusiness(me.id, id);
      this.publish({ ...this.chosen(me, id), gone: null });
    }
  }

  setTrade(trade: Trade): void {
    const { me, business } = this.state;
    if (me !== null && business !== null) {
      writeTrade(me.id, business.id, trade);
      this.publish({ trade });
    }
  }

  loadHousehold(id: string): Promise<AccountResult<Party>> {
    return this.ask(
      this.api.party(id),
      (party) => this.keepParty(party),
      (failure) => {
        if (failure.code === 'not_found') {
          this.dropParty(id); // removed by an owner, or the business is gone
        }
      },
    );
  }

  setRole(id: string, accountId: string, role: Role): Promise<AccountResult<Party>> {
    return this.ask(this.api.setRole(id, accountId, role), (party) => this.keepParty(party));
  }

  removeMember(id: string, accountId: string): Promise<AccountResult<null>> {
    return this.ask(this.api.removeMember(id, accountId));
  }

  async leaveHousehold(id: string): Promise<AccountFailure | null> {
    const { me } = this.state;
    if (me === null) {
      return noAnswer;
    }
    const left = (): void => {
      this.dropParty(id);
      this.publish({ gone: null }); // the user knows
    };
    const result = await this.ask(this.api.removeMember(id, me.id), left);
    if (!result.ok && result.code === 'not_found') {
      left(); // out of it already, such as when an earlier answer got lost
      return null;
    }
    return result.ok ? null : result;
  }

  invite(id: string, role?: Role): Promise<AccountResult<NewInvitation>> {
    return this.ask(this.api.invite(id, role));
  }

  invitations(id: string): Promise<AccountResult<readonly Invitation[]>> {
    return this.ask(this.api.invitations(id));
  }

  withdraw(id: string, invitationId: string): Promise<AccountResult<null>> {
    return this.ask(this.api.withdraw(id, invitationId));
  }

  exportSize(id: string): Promise<AccountResult<ExportSize>> {
    return this.ask(this.api.exportSize(id));
  }

  startExport(id: string): Promise<AccountResult<PartyExport>> {
    return this.ask(this.api.startExport(id));
  }

  findExport(id: string): Promise<AccountResult<PartyExport | null>> {
    return this.ask(this.api.findExport(id));
  }

  dismissInvitation(): void {
    writeInvitation(null);
    this.publish({ invitation: null });
  }

  lookAtInvitation(): Promise<AccountResult<InvitationPreview>> {
    return this.ask(this.api.look(this.state.invitation ?? ''));
  }

  /** Joins the business of the open invitation and switches to it. A household is for the other app to show (`openFamily`). */
  async acceptInvitation(): Promise<AccountResult<Party>> {
    const { me, invitation } = this.state;
    if (me === null || invitation === null) {
      return noAnswer;
    }
    // The one who joins is the one on screen, not someone who signed in meanwhile.
    await this.askWho();
    if (this.state.me?.id !== me.id || this.state.status !== 'signedIn') {
      return noAnswer;
    }
    return this.ask(this.api.accept(invitation), (party) => {
      const isBusiness = party.kind === 'business';
      (isBusiness ? writeBusiness : writeHousehold)(me.id, party.id);
      this.keepParty(party, isBusiness ? party.id : undefined);
      this.dismissInvitation();
    });
  }

  /** Sales that wait here, and what the other app has not sent yet; signing out loses both. */
  async unsent(): Promise<number> {
    const { me } = this.state;
    return me === null ? 0 : (await countWaiting(me.id)) + (this.outbox?.inMemory ?? 0);
  }

  /** Only what was sold: what the other app has not sent, only that app can send. */
  async sendUnsent(): Promise<void> {
    await this.outbox?.sync();
  }

  /**
   * Before a link into the other app: it opens with this person and, unless `party` is null, with this household or
   * business. On its first start on this device it would not know either, and would not keep the page of the link.
   */
  prepareFamily(party: Household | null): void {
    const { me } = this.state;
    if (me !== null) {
      if (readAccount() === null) {
        writeAccount(me);
      }
      if (party !== null) {
        writeHousehold(me.id, party.id);
      }
    }
  }

  openFamily(hash: string): void {
    this.prepareFamily(null);
    this.goTo(`${familyPath}${hash}`);
  }

  dismissSignInProblem(): void {
    this.publish({ signInProblem: null });
  }

  dismissGone(): void {
    this.publish({ gone: null });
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
      this.followStorage();
      void this.check();
      void this.outbox?.sync();
    }
  };

  private readonly onHashChange = (event: HashChangeEvent): void => {
    const token = takeInvitation(new URL(event.oldURL).hash);
    if (token !== null) {
      this.publish({ invitation: token });
    }
  };

  private readonly onStorage = ({ key }: StorageEvent): void => {
    if (key === businessAccountKey || key === accountKey || key === null) {
      this.followStorage();
      void this.check(); // also when only the other app changed: the session is the same one
    }
  };

  /** Another tab signed out, or someone else signed in there. */
  private followStorage(): void {
    const me = readBusinessAccount();
    if (this.leaving || this.state.status === 'off') {
      return;
    }
    if (me?.id !== this.state.me?.id) {
      this.switchTo(me);
    } else if (me !== null) {
      this.publish({ me, ...this.chosen(me, this.state.business?.id ?? null) });
    }
  }

  private async askServer(): Promise<void> {
    const epoch = this.epoch;
    if (this.state.providers === null) {
      const answer = await this.api.providers();
      if (epoch !== this.epoch) {
        return;
      }
      if (answer === 'off') {
        this.publish({ status: 'off', isUnreachable: false });
        return;
      }
      if (!answer.ok) {
        this.publish({ isUnreachable: true });
        return;
      }
      this.publish({ providers: answer.value });
    }
    await this.askWho();
  }

  /** Gives the account that the server named just now; null without an answer. */
  private async askWho(): Promise<string | null> {
    if (this.leaving) {
      return null;
    }
    const epoch = this.epoch;
    const result = await this.api.me();
    if (epoch !== this.epoch) {
      return null;
    }
    if (!result.ok) {
      this.failureOf(result);
      this.publish({ isUnreachable: result.status !== 401 });
      return null;
    }
    if (result.value.id === this.state.me?.id) {
      this.keep(result.value);
    } else {
      this.switchTo(result.value);
    }
    return result.value.id;
  }

  /** Sends a call about the stock or the lists in the name of this account: nothing is changed in the name of anybody else. */
  private async sendAs(owner: string | null, request: Request): Promise<Response> {
    if (request.method !== 'GET' && (await this.askWho()) !== owner) {
      if (this.state.status === 'ended' && this.state.me?.id === owner) {
        return Response.json({ code: 'signed_out' }, { status: 401 }); // what the user has to know, not "no connection"
      }
      throw new Error('The session is not confirmed'); // like no connection: tried again later
    }
    if (owner === null || this.state.me?.id !== owner) {
      throw new Error('Someone else is signed in by now');
    }
    const response = await this.withinTime((this.options.fetchImpl ?? ((x) => fetch(x)))(request), new URL(request.url).pathname.endsWith(photoPath) ? photoWithinMs : undefined);
    const code = response.status === 403 || response.status === 404 ? await codeOf(response.clone()) : null;
    if (response.status === 401 || code === 'not_found' || code === 'owner_or_member_only') {
      void this.check(); // the session is over, or they are not in the business any more, or not as what they were
    }
    return response;
  }

  /** A call that hangs would keep everything after it from being sent. Sent again it still counts once. */
  private async withinTime(answer: Promise<Response>, ms = this.options.callWithinMs ?? 20_000): Promise<Response> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('No answer in time')), ms);
    });
    try {
      return await Promise.race([answer, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** What this account sold and has not sent, on this device. */
  private openSales(me: Me | null): void {
    void this.outbox?.close();
    this.inventories.clear();
    this.outbox =
      me === null
        ? null
        : new SalesOutbox({
            ...this.options.sales,
            db: new SalesDb(ownedName(salesDatabase, me.id)),
            owner: me.id,
            apiOf: (place) => (this.state.me?.id === me.id && businessesOf(this.state.me).some(({ id }) => id === place) ? this.inventoryOf(place) : null),
          });
  }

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

  private failureOf(failure: AccountFailure): AccountFailure {
    if (failure.status === 401 && !this.leaving) {
      this.publish({ status: this.state.me === null ? 'signedOut' : 'ended' });
    }
    return failure;
  }

  /** Someone else is on screen from now on, or nobody. */
  private switchTo(me: Me | null): void {
    this.epoch += 1;
    this.checking = null;
    if (this.state.me !== null) {
      setHash(''); // the page of one account means nothing to the next
    }
    writeBusinessAccount(me);
    if (me !== null) {
      unmarkForRemoval(me.id); // they are back: what they do from now on stays
    }
    this.openSales(me);
    this.publish({ status: me === null ? 'signedOut' : 'signedIn', me, ...this.chosen(me, null), isUnreachable: false, gone: null });
    void this.outbox?.sync();
  }

  /** Takes over what the server says about the account that is signed in already. `businessId`: the one to show. */
  private keep(me: Me, businessId: string | null = this.state.business?.id ?? null): void {
    const { business } = this.state;
    if (!sameJson(me, readBusinessAccount())) {
      writeBusinessAccount(me);
    }
    const isGone = business !== null && !businessesOf(me).some(({ id }) => id === business.id);
    if (isGone) {
      write(local, stockKey(me.id, business.id), null);
    }
    this.publish({ status: 'signedIn', me, ...this.chosen(me, businessId), isUnreachable: false, ...(isGone && { gone: business.name }) });
  }

  private keepParty(party: Party, businessId?: string): void {
    const { me } = this.state;
    if (me !== null) {
      this.keep(withParty(me, party), businessId);
    }
  }

  private dropParty(id: string): void {
    const { me } = this.state;
    if (me !== null) {
      this.keep({ ...me, parties: me.parties.filter((party) => party.id !== id) });
    }
  }

  /** The one on screen if it is still there, else the one chosen on this device, else the only one. */
  private chosen(me: Me | null, currentId: string | null): Pick<BusinessState, 'business' | 'trade'> {
    const businesses = businessesOf(me);
    if (me === null || businesses.length === 0) {
      return { business: null, trade: null };
    }
    const noted = readBusiness(me.id);
    const business =
      businesses.find(({ id }) => id === currentId) ??
      businesses.find(({ id }) => id === noted) ??
      (businesses.length === 1 ? businesses[0] : null);
    const trade = business === null ? null : readTrade(me.id, business.id);
    return { business, trade: isTrade(trade) ? trade : null };
  }

  private publish(part: Partial<BusinessState>): void {
    const next = { ...this.state, ...part };
    // The same people and businesses as before are the same objects, so that nothing is drawn again for every check.
    if (sameJson(next.me, this.state.me)) {
      next.me = this.state.me;
    }
    if (sameJson(next.business, this.state.business)) {
      next.business = this.state.business;
    }
    const keys = Object.keys(next) as (keyof BusinessState)[];
    if (keys.every((key) => next[key] === this.state[key])) {
      return;
    }
    this.state = next;
    for (const listener of this.listeners) {
      listener();
    }
  }
}
