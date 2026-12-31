// Client for the gateway's accounts (Checkme.API docs/accounts-v1.md). There is no OpenAPI document for them, so the
// types are written by hand and answers are checked for the fields the app uses. The session is an HttpOnly cookie of
// this origin: the browser sends it by itself, and no script can read it.
import { retryAfterMs } from '../api/client';

export interface Provider {
  readonly name: string;
  readonly displayName: string;
}

/** `staff` only in a business: they sell and make, and reach nothing of its lists and stores. */
export type Role = 'owner' | 'member' | 'staff';

export type PartyKind = 'household' | 'business';

/** A household or a business as `Me` lists it. */
export interface Household {
  readonly id: string;
  readonly name: string;
  /** Absent for a household on a server that knows no businesses, and in what a device noted before there were any. */
  readonly kind?: PartyKind;
  readonly role: Role;
}

export interface Me {
  readonly id: string;
  readonly displayName: string;
  readonly parties: readonly Household[];
}

export interface Member {
  readonly accountId: string;
  readonly displayName: string;
  readonly role: Role;
}

export interface Party {
  readonly id: string;
  readonly name: string;
  readonly kind?: PartyKind;
  readonly members: readonly Member[];
}

export interface Invitation {
  readonly id: string;
  /** `member` when absent. */
  readonly role?: Role;
  readonly expiresAt: string;
  readonly usesLeft: number;
}

/** Only the answer that makes an invitation has its token. */
export interface NewInvitation extends Invitation {
  readonly token: string;
}

export interface InvitationPreview {
  readonly partyName: string;
  readonly invitedBy: string;
  readonly partyKind?: PartyKind;
  /** What one becomes by joining. */
  readonly role?: Role;
}

/** A list or a store as the household has it registered. */
export interface HouseholdDocument {
  readonly id: string;
  readonly kind: 'list' | 'store';
  readonly name: string;
  /** `members`: only members of the household. `link`: anyone who has the link, also without an account. */
  readonly access: 'members' | 'link';
  readonly feedsInventory: boolean;
  /** Nobody can open it any more. */
  readonly ended: boolean;
}

/** Everything a household or a business has, as a file to take away: the server makes one at a time and keeps it for a day. */
export interface PartyExport {
  readonly status: 'running' | 'ready' | 'failed';
  /** Once it is ready. */
  readonly bytes?: number;
  readonly expiresAt?: string;
}

/** About how large that file would be. */
export interface ExportSize {
  readonly lists: number;
  readonly stores: number;
  readonly pictures: number;
  readonly bytes: number;
}

export interface AccountFailure {
  readonly ok: false;
  /** 0: no answer, or one that is not from the gateway. */
  readonly status: number;
  readonly code?: string;
  readonly retryAfterMs?: number;
}

export type AccountResult<T> = { readonly ok: true; readonly value: T } | AccountFailure;

export const maxAccountNameLength = 60;
export const maxDocumentNameLength = 100;

const base = '/accounts/v1';

export type FetchImpl = (input: Request) => Promise<Response>;

/** What both apps ask for: who is signed in, and the households and businesses with their members. */
export interface PeopleApi {
  /** `off`: this server has no accounts. */
  providers(): Promise<AccountResult<readonly Provider[]> | 'off'>;
  me(): Promise<AccountResult<Me>>;
  rename(displayName: string): Promise<AccountResult<Me>>;
  createParty(id: string, name: string, kind?: PartyKind): Promise<AccountResult<Party>>;
  party(id: string): Promise<AccountResult<Party>>;
  setRole(partyId: string, accountId: string, role: Role): Promise<AccountResult<Party>>;
  removeMember(partyId: string, accountId: string): Promise<AccountResult<null>>;
  /** As a member, or as staff of a business. */
  invite(partyId: string, role?: Role): Promise<AccountResult<NewInvitation>>;
  invitations(partyId: string): Promise<AccountResult<readonly Invitation[]>>;
  withdraw(partyId: string, invitationId: string): Promise<AccountResult<null>>;
  exportSize(partyId: string): Promise<AccountResult<ExportSize>>;
  /** Begins a new one, in place of one that is finished. While one is being made it goes on. */
  startExport(partyId: string): Promise<AccountResult<PartyExport>>;
  /** Null when there is none, or none any more. */
  findExport(partyId: string): Promise<AccountResult<PartyExport | null>>;
  /** What an invitation is for. */
  look(token: string): Promise<AccountResult<InvitationPreview>>;
  accept(token: string): Promise<AccountResult<Party>>;
  signOut(): Promise<AccountResult<null>>;
  deleteMe(): Promise<AccountResult<null>>;
}

/** With the lists and stores of a household, which the portal for businesses has nothing to do with. */
export interface AccountsApi extends PeopleApi {
  documents(partyId: string): Promise<AccountResult<readonly HouseholdDocument[]>>;
  /** Registers a list or a store to the household, or changes it. One that has ended stays as it is. */
  putDocument(partyId: string, document: Omit<HouseholdDocument, 'ended'>): Promise<AccountResult<HouseholdDocument>>;
  endDocument(partyId: string, id: string): Promise<AccountResult<null>>;
}

/** Where the browser goes to sign in; it comes back to `returnUrl`. That ends up in logs: no IDs in it. */
export function signInUrl(provider: string, returnUrl: string): string {
  return `${base}/signin/${encodeURIComponent(provider)}?returnUrl=${encodeURIComponent(returnUrl)}`;
}

/** Where the browser gets the file that is ready; it names it by itself. */
export function exportFileUrl(partyId: string): string {
  return `${base}${partyPath(partyId, '/export/file')}`;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function isNamed(value: unknown): value is { readonly id: string; readonly name: string } {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';
}

/** Those whose lists, stores and stock this app can open: all but the businesses in which one is staff. */
export function householdsOf(me: Me | null): readonly Household[] {
  return me?.parties.filter((party) => party.role !== 'staff') ?? [];
}

export function businessesOf(me: Me | null): readonly Household[] {
  return me?.parties.filter((party) => party.kind === 'business') ?? [];
}

export function roleIn({ members }: Party, accountId: string): Role {
  return members.find((member) => member.accountId === accountId)?.role ?? 'member';
}

/** The account with what the server said of a household or a business it is in. */
export function withParty(me: Me, party: Party): Me {
  const { id, name, kind } = party;
  const known: Household = { id, name, kind, role: roleIn(party, me.id) };
  const isKnown = me.parties.some((x) => x.id === id);
  return { ...me, parties: isKnown ? me.parties.map((x) => (x.id === id ? known : x)) : [...me.parties, known] };
}

export function isMe(value: unknown): value is Me {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.displayName === 'string' &&
    Array.isArray(value.parties) &&
    value.parties.every(isNamed)
  );
}

function isParty(value: unknown): value is Party {
  if (!isRecord(value)) {
    return false;
  }
  const { members } = value;
  return (
    isNamed(value) &&
    Array.isArray(members) &&
    members.every((x) => isRecord(x) && typeof x.accountId === 'string' && typeof x.displayName === 'string' && typeof x.role === 'string')
  );
}

function isInvitation(value: unknown): value is Invitation {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.usesLeft === 'number' &&
    typeof value.expiresAt === 'string' &&
    !Number.isNaN(Date.parse(value.expiresAt))
  );
}

function isInvitations(value: unknown): value is readonly Invitation[] {
  return Array.isArray(value) && value.every(isInvitation);
}

function isNewInvitation(value: unknown): value is NewInvitation {
  return isInvitation(value) && typeof (value as { readonly token?: unknown }).token === 'string';
}

function isPreview(value: unknown): value is InvitationPreview {
  return isRecord(value) && typeof value.partyName === 'string' && typeof value.invitedBy === 'string';
}

function isExportSize(value: unknown): value is ExportSize {
  return isRecord(value) && [value.lists, value.stores, value.pictures, value.bytes].every((x) => typeof x === 'number');
}

function isExport(value: unknown): value is PartyExport {
  if (!isRecord(value)) {
    return false;
  }
  const { status, bytes, expiresAt } = value;
  return status === 'running' || status === 'failed' || (status === 'ready' && typeof bytes === 'number' && typeof expiresAt === 'string' && !Number.isNaN(Date.parse(expiresAt)));
}

function isDocument(value: unknown): value is HouseholdDocument {
  if (!isRecord(value)) {
    return false;
  }
  const { kind, access, feedsInventory, ended } = value;
  return (
    isNamed(value) &&
    (kind === 'list' || kind === 'store') &&
    (access === 'members' || access === 'link') &&
    typeof feedsInventory === 'boolean' &&
    typeof ended === 'boolean'
  );
}

export function isDocuments(value: unknown): value is readonly HouseholdDocument[] {
  return Array.isArray(value) && value.every(isDocument);
}

function isProviders(value: unknown): value is readonly Provider[] {
  return Array.isArray(value) && value.every((x) => isRecord(x) && typeof x.name === 'string' && typeof x.displayName === 'string');
}

export const noAnswer: AccountFailure = { ok: false, status: 0 };

/** Made here: the server answers a change of a list or a store that has ended with what it was. */
export const documentEnded = { ok: false, status: 410, code: 'document_ended' } as const satisfies AccountFailure;

/** Made here: a list was given to a household, and some of it still has to be sent. */
export const copyUnfinished = { ok: false, status: 0, code: 'copy_unfinished' } as const satisfies AccountFailure;

/** Made here: the server did not take everything on a list, and never will. */
export const copyIncomplete = { ok: false, status: 409, code: 'copy_incomplete' } as const satisfies AccountFailure;

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

const defaultFetch: FetchImpl = (input) => fetch(input);

const partyPath = (id: string, rest = ''): string => `/parties/${encodeURIComponent(id)}${rest}`;

/** Calls of the gateway: `call` for those with an answer to read, `run` for those that answer `204`. */
function createCaller(origin: string, fetchImpl: FetchImpl) {
  const send = async (method: string, path: string, body?: unknown): Promise<Response | null> => {
    try {
      return await fetchImpl(
        new Request(`${origin}${base}${path}`, {
          method,
          cache: 'no-store',
          ...(body !== undefined && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
        }),
      );
    } catch {
      return null;
    }
  };

  const failed = async (response: Response): Promise<AccountFailure> => {
    const problem = await readJson(response);
    const wait = retryAfterMs(response.headers.get('Retry-After'));
    return {
      ok: false,
      status: response.status,
      ...(isRecord(problem) && typeof problem.code === 'string' && { code: problem.code }),
      ...(wait !== undefined && { retryAfterMs: wait }),
    };
  };

  const call = async <T>(method: string, path: string, isValue: (value: unknown) => value is T, body?: unknown): Promise<AccountResult<T>> => {
    const response = await send(method, path, body);
    if (response === null) {
      return noAnswer;
    }
    if (!response.ok) {
      return failed(response);
    }
    const value = await readJson(response);
    return isValue(value) ? { ok: true, value } : noAnswer;
  };

  /** For calls that answer `204`. Any other 2xx is not the gateway's answer. */
  const run = async (method: string, path: string, body?: unknown): Promise<AccountResult<null>> => {
    const response = await send(method, path, body);
    if (response === null) {
      return noAnswer;
    }
    return response.status === 204 ? { ok: true, value: null } : response.ok ? noAnswer : failed(response);
  };

  return { send, failed, call, run };
}

export function createPeopleApi(origin: string = window.location.origin, fetchImpl: FetchImpl = defaultFetch): PeopleApi {
  const { send, failed, call, run } = createCaller(origin, fetchImpl);
  const memberPath = (id: string, accountId: string): string => partyPath(id, `/members/${encodeURIComponent(accountId)}`);

  return {
    providers: async () => {
      const response = await send('GET', '/providers');
      if (response === null) {
        return noAnswer;
      }
      // A server without accounts may also answer with the app's own page, as it does for any address it does not know.
      if (response.status === 404 || (response.ok && !(response.headers.get('Content-Type') ?? '').includes('json'))) {
        return 'off';
      }
      if (!response.ok) {
        return failed(response);
      }
      const value = await readJson(response);
      return isProviders(value) ? { ok: true, value } : noAnswer;
    },
    me: () => call('GET', '/me', isMe),
    rename: (displayName) => call('PATCH', '/me', isMe, { displayName }),
    createParty: (id, name, kind) => call('POST', '/parties', isParty, { id, name, kind }),
    party: (id) => call('GET', partyPath(id), isParty),
    setRole: (id, accountId, role) => call('PATCH', memberPath(id, accountId), isParty, { role }),
    removeMember: (id, accountId) => run('DELETE', memberPath(id, accountId)),
    invite: (id, role) => call('POST', partyPath(id, '/invitations'), isNewInvitation, role === undefined ? undefined : { role }),
    invitations: (id) => call('GET', partyPath(id, '/invitations'), isInvitations),
    withdraw: (id, invitationId) => run('DELETE', partyPath(id, `/invitations/${encodeURIComponent(invitationId)}`)),
    exportSize: (id) => call('GET', partyPath(id, '/export/size'), isExportSize),
    startExport: (id) => call('POST', partyPath(id, '/export'), isExport),
    findExport: async (id) => {
      const result = await call('GET', partyPath(id, '/export'), isExport);
      return !result.ok && result.status === 404 ? { ok: true, value: null } : result;
    },
    look: (token) => call('POST', '/invitations/look', isPreview, { token }),
    accept: (token) => call('POST', '/invitations/accept', isParty, { token }),
    signOut: () => run('POST', '/signout', {}),
    deleteMe: () => run('DELETE', '/me'),
  };
}

export function createAccountsApi(origin: string = window.location.origin, fetchImpl: FetchImpl = defaultFetch): AccountsApi {
  const { call, run } = createCaller(origin, fetchImpl);
  const documentPath = (id: string, documentId: string): string => partyPath(id, `/documents/${encodeURIComponent(documentId)}`);

  return {
    ...createPeopleApi(origin, fetchImpl),
    documents: (id) => call('GET', partyPath(id, '/documents'), isDocuments),
    putDocument: (id, { id: documentId, kind, name, access, feedsInventory }) =>
      call('PUT', documentPath(id, documentId), isDocument, { kind, name, access, feedsInventory }),
    endDocument: (id, documentId) => run('DELETE', documentPath(id, documentId)),
  };
}
