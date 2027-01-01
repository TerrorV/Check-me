// The lists of a business (accounts-v1.md, api-v2.md), for what the portal does with them: putting on what to buy, and
// connecting one to the stock.
// The app for the household has the rest, with its store on the device; here an answer of the server is what counts.
import createClient from 'openapi-fetch';
import { createAccountsApi, documentEnded, maxDocumentNameLength, type AccountResult, type FetchImpl, type HouseholdDocument } from '../../account/api';
import { call, type ApiFailure, type ApiResult } from '../../api/client';
import type { components, paths } from '../../api/schema';
import { nameKey } from '../../store/applyOp';
import { newId } from '../../store/newId';

/** As many changes as Checkme.API takes at once. */
const opsAtOnce = 100;

/** A list of the business that can be opened. */
export type BusinessList = Pick<HouseholdDocument, 'id' | 'name' | 'feedsInventory' | 'access'>;

export interface ListsOf {
  /** Those that have not ended: what feeds the stock first, as what is bought from it then arrives there. */
  lists(): Promise<AccountResult<readonly BusinessList[]>>;
  /** The first list of a business: its members open it, and what is ticked off on it goes into the stock. Repeating it is safe. */
  register(id: string, name: string): Promise<AccountResult<BusinessList>>;
  /** What is ticked off on it goes into the stock from now on. */
  connect(id: string): Promise<AccountResult<BusinessList>>;
  /** What is on it and not ticked off, as `nameKey` writes it. */
  toBuy(id: string): Promise<AccountResult<ReadonlySet<string>>>;
  /** Puts these on it. What is there already stays, once; what was ticked off is to be bought again. `list_full`: not all of them. */
  put(id: string, names: readonly string[]): Promise<AccountResult<null>>;
}

/** Registered, and nobody has opened it yet. The gateway's own 404 has a code: then it has ended, or is not theirs. */
const isNotMade = ({ status, code }: ApiFailure): boolean => status === 404 && code === undefined;

export function createLists(partyId: string, send: FetchImpl, origin = window.location.origin): ListsOf {
  const accounts = createAccountsApi(origin, send);
  const client = createClient<paths>({ baseUrl: origin, fetch: send });
  const path = (listId: string) => ({ params: { path: { listId } } });

  const post = async (id: string, ops: readonly components['schemas']['OpDto'][]): Promise<ApiResult<components['schemas']['OpsResponse']>> => {
    const send = () => call(() => client.POST('/api/v2/lists/{listId}/ops', { ...path(id), body: { ops: [...ops] } }));
    const result = await send();
    if (result.ok || !isNotMade(result)) {
      return result;
    }
    const made = await call(() => client.POST('/api/v2/lists', { body: { id } }));
    return made.ok || made.status === 409 ? send() : made; // 409: somebody else made it just now
  };

  return {
    lists: async () => {
      const result = await accounts.documents(partyId);
      if (!result.ok) {
        return result;
      }
      const lists = result.value.filter(({ kind, ended }) => kind === 'list' && !ended);
      return { ok: true, value: [...lists.filter((x) => x.feedsInventory), ...lists.filter((x) => !x.feedsInventory)] };
    },
    register: (id, name) => accounts.putDocument(partyId, { id, kind: 'list', name: name.slice(0, maxDocumentNameLength), access: 'members', feedsInventory: true }),
    connect: async (id) => {
      // The call replaces all of it: what somebody else changed since must stay.
      const now = await accounts.documents(partyId);
      if (!now.ok) {
        return now;
      }
      const found = now.value.find((x) => x.id === id);
      return found === undefined || found.ended ? documentEnded : accounts.putDocument(partyId, { ...found, feedsInventory: true });
    },
    toBuy: async (id) => {
      const result = await call(() => client.GET('/api/v2/lists/{listId}', path(id)));
      if (!result.ok) {
        return isNotMade(result) ? { ok: true, value: new Set() } : result;
      }
      return { ok: true, value: new Set(result.value.items.filter(({ state }) => state === 'outstanding').map(({ name }) => nameKey(name))) };
    },
    put: async (id, names) => {
      const ops = names.map((name) => ({ opId: newId(), type: 'add' as const, itemId: newId(), name }));
      for (let from = 0; from < ops.length; from += opsAtOnce) {
        const result = await post(id, ops.slice(from, from + opsAtOnce));
        if (!result.ok) {
          return result;
        }
        const refused = result.value.results.find(({ status }) => status === 'rejected');
        if (refused !== undefined) {
          return { ok: false, status: 409, ...(refused.reason !== undefined && { code: refused.reason }) };
        }
      }
      return { ok: true, value: null };
    },
  };
}
