import { brand } from '../brand';
import { setDeviceOwner } from '../deviceOwner';
import type { HouseholdInventory } from '../inventory/client';
import { clearInventorySettings } from '../inventory/settings';
import type { KnownList } from '../store/SyncedListStore';
import {
  copyIncomplete,
  copyUnfinished,
  documentEnded,
  signInUrl,
  type AccountFailure,
  type AccountResult,
  type AccountsApi,
  type FetchImpl,
  type Household,
  type HouseholdDocument,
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
  dropDeviceList,
  finishRemovals,
  hadAccounts,
  hasRemovals,
  markForRemoval,
  readAccount,
  readDeviceLists,
  readDevicePictures,
  readDocuments,
  readHousehold,
  readInvitation,
  readNotCopied,
  takeReturn,
  writeAccount,
  writeDocuments,
  writeHadAccounts,
  writeHousehold,
  writeInvitation,
  writeNotCopied,
  writeReturn,
  unmarkForRemoval,
  type HouseholdDocuments,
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
  /** The lists and stores of the account's households, as last heard; a household that was never asked for is not in it. */
  readonly documents: HouseholdDocuments;
  /** Null only until it is known whose data to open: just back from signing in. */
  readonly data: DeviceData | null;
  /** How the last try to sign in ended, when not well. */
  readonly signInProblem: 'cancelled' | 'failed' | null;
  /** Someone else signed in after a session ended: what the one before had not sent yet, and still waits here. */
  readonly leftBehind: { readonly name: string; readonly count: number } | null;
  /** The token of an invitation that was opened and waits for an answer. */
  readonly invitation: string | null;
  /** Lists made on this device with nobody signed in, which the account can copy to a household (PLAN.md D24). */
  readonly toCopy: readonly LooseDocument[];
  /** The user is being asked about them. */
  readonly offersCopy: boolean;
}

/** A list or a store this device has and no household of the account is known to have. */
export interface LooseDocument {
  readonly id: string;
  readonly kind: 'list' | 'store';
  /** A store's name; lists have none. */
  readonly name: string;
  /** The names of a list's items, those left to get first. */
  readonly items: readonly string[];
  /** Never sent: nobody else can have it. */
  readonly onlyHere: boolean;
}

function toLoose({ id, items, onlyHere }: KnownList): LooseDocument {
  const names = [...items.filter((x) => x.state === 'outstanding'), ...items.filter((x) => x.state === 'done')].map((x) => x.name);
  return { id, kind: 'list', name: '', items: names, onlyHere };
}

function listsWithItems(lists: readonly KnownList[]): readonly LooseDocument[] {
  return lists.filter((list) => list.items.length > 0).map(toLoose);
}

/** Whether the server is known to have accounts. */
export function hasAccounts({ status, providers }: Pick<AccountState, 'status' | 'providers'>): boolean {
  return providers !== null || (status !== 'off' && status !== 'unknown');
}

/** The household a list or a store is known to belong to; null when it is not known to be in one. */
export function findDocument(
  { me, documents }: Pick<AccountState, 'me' | 'documents'>,
  id: string,
): { readonly household: Household; readonly document: HouseholdDocument } | null {
  for (const household of me?.parties ?? []) {
    const document = documents[household.id]?.find((x) => x.id === id);
    if (document !== undefined) {
      return { household, document };
    }
  }
  return null;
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

/** A call that makes a list or a store. */
function makesDocument({ method, url }: Request): boolean {
  return method === 'POST' && /\/api\/v2\/(lists|stores)$/.test(new URL(url).pathname);
}

/** The `code` of a problem document; null for any other body. */
async function codeOf(response: Response): Promise<unknown> {
  try {
    return ((await response.json()) as { readonly code?: unknown } | null)?.code ?? null;
  } catch {
    return null;
  }
}

/** How often the open list is asked for although its event stream is up: the stream does not say that a list has ended. */
const recheckMs = 60_000;

/**
 * Who is signed in (PLAN.md D21, accounts-v1.md), and whose data the app shows. Each account has its own databases on
 * the device, so switching the person switches everything on screen, and signing out removes that person's data only.
 *
 * Changes are sent only while the server says that the session belongs to the account that made them: before every
 * changing call the session is checked (`fetchAs`). Once it has ended they wait, and go out when the same account signs
 * in again; another account gets its own data and never sends them.
 *
 * With nobody signed in, a list or a store made here stays on the device (PLAN.md D24): with accounts the server takes
 * new ones only from someone signed in, so it is not asked.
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
  /** The data for which it is settled what of the device can be copied, and nothing is left half copied. */
  private copiesSettledFor: DeviceData | null = null;
  /** One copy at a time, whether the user asked for it or it is being finished. */
  private copies: Promise<unknown> = Promise.resolve();
  private rechecks: ReturnType<typeof setInterval> | undefined;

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
      documents: me === null ? {} : readDocuments(me.id),
      data: null,
      signInProblem: takeSignInProblem(),
      leftBehind: null,
      invitation: takeInvitation() ?? readInvitation(),
      toCopy: [],
      offersCopy: false,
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
    this.rechecks = setInterval(() => this.recheckList(), recheckMs);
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
    clearInterval(this.rechecks);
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

  /** The lists and stores of a household, as the server has them now. */
  async loadDocuments(id: string): Promise<AccountResult<readonly HouseholdDocument[]>> {
    const { data } = this.state;
    const result = await this.ask(this.options.api.documents(id), undefined, (failure) => {
      if (failure.code === 'not_found') {
        this.dropParty(id);
      }
    });
    if (result.ok) {
      await this.keepDocuments(data, id, result.value);
    }
    return result;
  }

  /** Makes a list or a store of the household. `id` stays the same when the caller tries again, as for a household. */
  async createDocument(
    householdId: string,
    { id, kind, name, access }: Pick<HouseholdDocument, 'id' | 'kind' | 'name' | 'access'>,
  ): Promise<AccountFailure | null> {
    const { data } = this.state;
    // The server takes a new list only when the household has its ID already.
    const failure = await this.putDocument(householdId, { id, kind, name, access, feedsInventory: false });
    if (failure !== null || data === null || data !== this.state.data) {
      return failure;
    }
    if (kind === 'list') {
      await data.store.create(id);
      await data.store.sync();
    } else {
      await data.stores?.create(name, id);
    }
    return null;
  }

  /** Changes the name of a list or a store, who may open it, or whether what is ticked on it goes to the inventory. */
  async changeDocument(
    householdId: string,
    id: string,
    change: Partial<Pick<HouseholdDocument, 'name' | 'access' | 'feedsInventory'>>,
  ): Promise<AccountFailure | null> {
    // The call replaces all of it: what another member changed since must stay.
    const now = await this.loadDocuments(householdId);
    if (!now.ok) {
      return now;
    }
    const document = now.value.find((x) => x.id === id);
    return document === undefined || document.ended ? documentEnded : this.putDocument(householdId, { ...document, ...change });
  }

  /** Nobody can open it any more, for good. */
  async endDocument(householdId: string, id: string): Promise<AccountFailure | null> {
    const { data } = this.state;
    const result = await this.ask(this.options.api.endDocument(householdId, id));
    if (!result.ok) {
      return result;
    }
    const documents = this.state.documents[householdId] ?? [];
    await this.keepDocuments(data, householdId, documents.map((x) => (x.id === id ? { ...x, ended: true } : x)));
    return null;
  }

  /** What could be added to a household. Lists without items are left out: there is nothing to tell them by, or to lose. */
  async looseDocuments(): Promise<readonly LooseDocument[]> {
    const { data } = this.state;
    if (data === null || data.owner === null) {
      return [];
    }
    const own = await data.store.known();
    // Those of the device that never reached the server are copied, not added (`copyList`).
    const fromBefore = (await readDeviceLists()).filter((list) => !list.onlyHere && !own.some((x) => x.id === list.id));
    const stores = (data.stores?.getStores() ?? [])
      .filter((store) => store.state === 'ready' && !store.gone)
      .map(({ id, name, onlyHere }): LooseDocument => ({ id, kind: 'store', name, items: [], onlyHere }));
    return [...listsWithItems([...own, ...fromBefore]), ...stores].filter(({ id }) => findDocument(this.state, id) === null);
  }

  /** The lists only this device has, made here with nobody signed in. Those without items are left out, as above. */
  async deviceLists(): Promise<readonly LooseDocument[]> {
    const { data } = this.state;
    return data === null || data.owner !== null ? [] : listsWithItems((await data.store.known()).filter((list) => list.onlyHere));
  }

  /**
   * What is missing before a list or a store that only this device has can be shared by someone who is not signed in:
   * an account, or an answer of the server, which may have none. Null: nothing, it is sent as soon as possible.
   */
  sharingNeeds(): 'account' | 'server' | null {
    const { me, status } = this.state;
    return me !== null || status === 'off' ? null : hasAccounts(this.state) || hadAccounts() ? 'account' : 'server';
  }

  /** Adds a list or a store this device has to a household, with what this device had not sent of it. */
  async addToHousehold(
    householdId: string,
    { id, kind, name, access }: Pick<HouseholdDocument, 'id' | 'kind' | 'name' | 'access'>,
  ): Promise<AccountFailure | null> {
    const { data } = this.state;
    const failure = await this.putDocument(householdId, { id, kind, name, access, feedsInventory: false });
    if (failure !== null || data === null || data !== this.state.data) {
      return failure;
    }
    const fromBefore = kind === 'list' ? (await readDeviceLists()).find((list) => list.id === id) : undefined;
    if (fromBefore !== undefined && !fromBefore.onlyHere) {
      await data.store.adopt(id, fromBefore.unsent, readDevicePictures(id));
    }
    await data.sync();
    return null;
  }

  /**
   * Copies a list of the device to a household. Its IDs stay, those of its items and changes too, so that every step can
   * be repeated: the household registers it, the account takes over its changes in one go and sends them, and only when the
   * server has them all does the device drop its own. Whatever breaks off is finished by the next try, or by `findCopies`.
   */
  async copyList(householdId: string, id: string, name: string): Promise<AccountFailure | null> {
    const { data } = this.state;
    return this.inTurn(async () => {
      if (data === null || data.owner === null || data !== this.state.data) {
        return noAnswer;
      }
      // Registered by an earlier try: it stays with that household, under the name it has there.
      const known = findDocument(this.state, id)?.document;
      const failure =
        known === undefined
          ? await this.putDocument(householdId, { id, kind: 'list', name, access: 'members', feedsInventory: false })
          : known.ended
            ? documentEnded
            : null;
      return failure ?? (await this.finishCopy(data, id));
    });
  }

  /**
   * This list, with or without items, when only this device has it: `isCopy` when it was made with nobody signed in, so that
   * the account cannot open it yet. Null for any other.
   */
  async findOnlyHere(id: string): Promise<{ readonly list: LooseDocument; readonly isCopy: boolean } | null> {
    const { data } = this.state;
    if (data === null || data.owner === null) {
      return null;
    }
    const [own, before] = [await data.store.known(), await readDeviceLists()].map((lists) => lists.find((x) => x.id === id && x.onlyHere));
    const list = own ?? before;
    return list === undefined ? null : { list: toLoose(list), isCopy: own === undefined };
  }

  /** Gives such a list to a household, for its members only. */
  async moveToHousehold(householdId: string, id: string, name: string): Promise<AccountFailure | null> {
    return this.state.data?.store.isOnlyHere(id) === true
      ? this.addToHousehold(householdId, { id, kind: 'list', name, access: 'members' })
      : this.copyList(householdId, id, name);
  }

  /** Asks the user about the lists of the device, also those they did not want copied before. */
  offerCopy(): void {
    this.publish({ offersCopy: this.state.toCopy.length > 0 });
  }

  /** Not asked again about those that are left, unless the user wants to be. */
  dismissCopy(): void {
    const { me } = this.state;
    const toCopy = this.state.toCopy.filter(({ id }) => findDocument(this.state, id) === null); // what broke off is finished
    if (me !== null) {
      writeNotCopied(me.id, toCopy.map(({ id }) => id));
    }
    this.publish({ toCopy, offersCopy: false });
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

  /** The way to the inventory of a household, for the account that is signed in now and nobody after it. */
  inventoryOf(householdId: string): HouseholdInventory {
    const owner = this.state.me?.id ?? null;
    const fetchAs = this.fetchAs(owner);
    const send: FetchImpl = async (request) => {
      let response: Response;
      try {
        response = await fetchAs(request);
      } catch (error) {
        // A change that was not sent because the session is over: that is what the user has to know, not "no connection".
        if (this.state.status === 'ended' && this.state.me?.id === owner) {
          return Response.json({ code: 'signed_out' }, { status: 401 });
        }
        throw error;
      }
      const code = response.status === 403 || response.status === 404 ? await codeOf(response.clone()) : null;
      if (code === 'not_found' || code === 'owner_only') {
        void this.check(); // perhaps no longer a member, or no longer an owner
      }
      return response;
    };
    return { householdId, send };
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
      this.recheckList();
    }
  };

  private recheckList(): void {
    const { data, status } = this.state;
    if (data !== null && status !== 'off' && status !== 'unknown' && document.visibilityState === 'visible') {
      void data.store.sync();
    }
  }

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
      if (__FEATURE_INVENTORY__) {
        clearInventorySettings(); // with accounts the gateway has the key; one entered here before must not stay
      }
      writeHadAccounts(true);
      this.publish({ providers: answer.value });
    }
    if ((await this.askWho()) !== null) {
      void this.inTurn(() => this.findCopies());
    }
  }

  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const turn = this.copies.then(run);
    this.copies = turn.catch(() => null);
    return turn;
  }

  /**
   * Finds the lists of the device that can be copied. One that a household of the account has registered was being copied
   * when something broke off: that is finished without asking again.
   */
  private async findCopies(): Promise<void> {
    const { data, me, toCopy } = this.state;
    if (data === null || data.owner === null || me === null || (this.copiesSettledFor === data && toCopy.length === 0)) {
      return;
    }
    try {
      const lists = (await readDeviceLists()).filter((list) => list.onlyHere);
      for (const { id } of lists.length === 0 ? [] : me.parties) {
        const { ok } = await this.loadDocuments(id);
        if (!ok || data !== this.state.data) {
          return; // not known now: the next check asks again
        }
      }
      let isSettled = true;
      for (const { id } of lists) {
        if (findDocument(this.state, id)?.document.ended === false) {
          isSettled = (await this.finishCopy(data, id)) !== copyUnfinished && isSettled;
        }
      }
      if (data === this.state.data) {
        const left = listsWithItems(lists).filter(({ id }) => findDocument(this.state, id) === null);
        const notWanted = readNotCopied(data.owner);
        this.copiesSettledFor = isSettled ? data : null;
        this.publish({ toCopy: left, offersCopy: this.state.offersCopy ? left.length > 0 : left.some(({ id }) => !notWanted.includes(id)) });
      }
    } catch (error) {
      console.warn(`${brand.name}: the lists of this device could not be read`, error);
    }
  }

  /** Sends what the device has of a list that is registered, and drops the device's own once the server has it all. */
  private async finishCopy(data: DeviceData, id: string): Promise<AccountFailure | null> {
    this.copiesSettledFor = null;
    try {
      // Read anew: another tab may have copied it.
      const list = (await readDeviceLists()).find((x) => x.id === id);
      if (list !== undefined) {
        if (data !== this.state.data) {
          return copyUnfinished;
        }
        await data.store.adopt(id, list.unsent, readDevicePictures(id));
        await data.store.idle();
        if (!data.store.isSent(id)) {
          return copyUnfinished;
        }
        const refused = data.store.refusedItems(id);
        if (list.items.some((item) => refused.has(item.id))) {
          return copyIncomplete;
        }
        if (!(await dropDeviceList(id, new Set(list.unsent.map(({ opId }) => opId))))) {
          return copyUnfinished; // changed meanwhile
        }
      }
    } catch (error) {
      console.warn(`${brand.name}: copying a list broke off`, error);
      return copyUnfinished;
    }
    if (data === this.state.data) {
      this.publish({ toCopy: this.state.toCopy.filter((x) => x.id !== id) });
    }
    return null;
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
    writeHadAccounts(false);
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
    const documents = me === null ? {} : readDocuments(me.id);
    this.publish({ status, me, household: this.chosenHousehold(me), documents, data, leftBehind: null, toCopy: [], offersCopy: false });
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
        return makesDocument(request) && (await this.keepsNewHere())
          ? Response.json({ code: 'not_registered' }, { status: 403 }) // what someone signed in hears: it waits here
          : this.fetchImpl(request);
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

  /** Whether what is made with nobody signed in stays on the device. Fails, to be asked again, while the server has not said. */
  private async keepsNewHere(): Promise<boolean> {
    if (!hasAccounts(this.state)) {
      await this.check();
    }
    if (!hasAccounts(this.state) && this.state.status !== 'off') {
      throw new Error('It is not known whether the server has accounts');
    }
    return hasAccounts(this.state);
  }

  /** Takes over what the server says about the account that is signed in already. */
  private keep(me: Me): void {
    if (!sameJson(me, readAccount())) {
      writeAccount(me);
    }
    this.publish({ status: 'signedIn', me, household: this.chosenHousehold(me) });
    for (const id of Object.keys(this.state.documents)) {
      if (!me.parties.some((party) => party.id === id)) {
        void this.forgetHousehold(id);
      }
    }
  }

  /** Registers or changes it at the server. */
  private async putDocument(householdId: string, document: Omit<HouseholdDocument, 'ended'>): Promise<AccountFailure | null> {
    const { data } = this.state;
    const result = await this.ask(this.options.api.putDocument(householdId, document), undefined, (failure) => {
      if (failure.code === 'not_found') {
        this.dropParty(householdId);
      }
    });
    if (!result.ok) {
      return result;
    }
    const others = this.state.documents[householdId] ?? [];
    const isKnown = others.some((x) => x.id === document.id);
    const documents = isKnown ? others.map((x) => (x.id === document.id ? result.value : x)) : [...others, result.value];
    await this.keepDocuments(data, householdId, documents);
    return result.value.ended ? documentEnded : null;
  }

  /** Takes over the documents of a household. What has ended since goes from the device, before that is noted. */
  private async keepDocuments(data: DeviceData | null, householdId: string, documents: readonly HouseholdDocument[]): Promise<void> {
    if (data === null || data !== this.state.data) {
      return; // someone else is on screen by now
    }
    const before = this.state.documents[householdId] ?? [];
    const ended = documents.filter((x) => x.ended && !before.some((y) => y.id === x.id && y.ended));
    await Promise.all(ended.map(({ id }) => data.forget(id)));
    this.publishDocuments(data, { ...this.state.documents, [householdId]: documents });
  }

  /** The account is not in it any more: its lists and stores go from the device. What is closed meanwhile does it later. */
  private async forgetHousehold(householdId: string): Promise<void> {
    const { data, documents } = this.state;
    if (data !== null) {
      try {
        await Promise.all([data.forgetHousehold(householdId), ...(documents[householdId] ?? []).map(({ id }) => data.forget(id))]);
      } catch (error) {
        console.warn(`${brand.name}: a household could not be dropped from this device; trying again later`, error);
        return; // its documents stay noted
      }
      const left = Object.fromEntries(Object.entries(this.state.documents).filter(([id]) => id !== householdId));
      this.publishDocuments(data, left);
    }
  }

  private publishDocuments(data: DeviceData, documents: HouseholdDocuments): void {
    if (data === this.state.data && data.owner !== null) {
      writeDocuments(data.owner, documents);
      this.publish({ documents });
    }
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
    if (sameJson(next.documents, this.state.documents)) {
      next.documents = this.state.documents;
    }
    if (sameJson(next.toCopy, this.state.toCopy)) {
      next.toCopy = this.state.toCopy;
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
