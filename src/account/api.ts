// Client for the gateway's accounts (Checkme.API docs/accounts-v1.md). There is no OpenAPI document for them, so the
// types are written by hand and answers are checked for the fields the app uses. The session is an HttpOnly cookie of
// this origin: the browser sends it by itself, and no script can read it.
import { retryAfterMs } from '../api/client';

export interface Provider {
  readonly name: string;
  readonly displayName: string;
}

export type Role = 'owner' | 'member';

/** A household as `Me` lists it. */
export interface Household {
  readonly id: string;
  readonly name: string;
  readonly role: Role;
}

export interface Me {
  readonly id: string;
  readonly displayName: string;
  readonly parties: readonly Household[];
}

export interface Party {
  readonly id: string;
  readonly name: string;
  readonly members: readonly { readonly accountId: string; readonly displayName: string; readonly role: Role }[];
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

const base = '/accounts/v1';

export type FetchImpl = (input: Request) => Promise<Response>;

export interface AccountsApi {
  /** `off`: this server has no accounts. */
  providers(): Promise<AccountResult<readonly Provider[]> | 'off'>;
  me(): Promise<AccountResult<Me>>;
  rename(displayName: string): Promise<AccountResult<Me>>;
  createParty(id: string, name: string): Promise<AccountResult<Party>>;
  party(id: string): Promise<AccountResult<Party>>;
  signOut(): Promise<AccountResult<null>>;
  deleteMe(): Promise<AccountResult<null>>;
}

/** Where the browser goes to sign in; it comes back to `returnUrl`. That ends up in logs: no IDs in it. */
export function signInUrl(provider: string, returnUrl: string): string {
  return `${base}/signin/${encodeURIComponent(provider)}?returnUrl=${encodeURIComponent(returnUrl)}`;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function isNamed(value: unknown): value is { readonly id: string; readonly name: string } {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';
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
  return isNamed(value) && Array.isArray((value as { members?: unknown }).members);
}

function isProviders(value: unknown): value is readonly Provider[] {
  return Array.isArray(value) && value.every((x) => isRecord(x) && typeof x.name === 'string' && typeof x.displayName === 'string');
}

const noAnswer: AccountFailure = { ok: false, status: 0 };

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

export function createAccountsApi(
  origin: string = window.location.origin,
  fetchImpl: FetchImpl = (input) => fetch(input),
): AccountsApi {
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
    createParty: (id, name) => call('POST', '/parties', isParty, { id, name }),
    party: (id) => call('GET', `/parties/${encodeURIComponent(id)}`, isParty),
    signOut: () => run('POST', '/signout', {}),
    deleteMe: () => run('DELETE', '/me'),
  };
}
