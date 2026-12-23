// Typed Checkme v2 client. Types come from src/api/schema.ts, generated from api/openapi-v2.json
// (a copy of Checkme.API docs/openapi-v2.json) by `npm run gen:api`.
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

type Schemas = components['schemas'];
export type ListDto = Schemas['ListDto'];
export type ItemDto = Schemas['ItemDto'];
export type OpDto = Schemas['OpDto'];
export type OpResultDto = Schemas['OpResultDto'];
export type OpsResponse = Schemas['OpsResponse'];
export type ChangeDto = Schemas['ChangeDto'];
export type ChangesResponse = Schemas['ChangesResponse'];

/** A call that did not succeed. `status` 0 means no response at all (offline, DNS, CORS, aborted). */
export interface ApiFailure {
  readonly ok: false;
  readonly status: number;
  /** From `Retry-After`, when the server sent one. */
  readonly retryAfterMs?: number;
}

export type ApiResult<T> = { readonly ok: true; readonly value: T } | ApiFailure;

export interface CheckmeApi {
  createList(listId: string): Promise<ApiResult<ListDto>>;
  getList(listId: string): Promise<ApiResult<ListDto>>;
  postOps(listId: string, ops: readonly OpDto[]): Promise<ApiResult<OpsResponse>>;
  getChanges(listId: string, since: number): Promise<ApiResult<ChangesResponse>>;
}

export function retryAfterMs(header: string | null, now = Date.now()): number | undefined {
  if (header === null || header.trim() === '') {
    return undefined;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }
  const at = Date.parse(header);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

export function failure(response: Response): ApiFailure {
  const wait = retryAfterMs(response.headers.get('Retry-After'));
  return wait === undefined ? { ok: false, status: response.status } : { ok: false, status: response.status, retryAfterMs: wait };
}

export async function call<T>(request: () => Promise<{ data?: T; response: Response }>): Promise<ApiResult<T>> {
  let result: { data?: T; response: Response };
  try {
    result = await request();
  } catch {
    return { ok: false, status: 0 };
  }
  if (result.response.ok && result.data !== undefined) {
    return { ok: true, value: result.data };
  }
  return failure(result.response);
}

/**
 * @param baseUrl API origin without a trailing slash; empty means the page's own origin.
 * @param fetchImpl Injected in tests (fake server); defaults to the browser's fetch.
 */
export function createCheckmeApi(
  baseUrl: string,
  fetchImpl: (input: Request) => Promise<Response> = (input) => fetch(input),
): CheckmeApi {
  const client = createClient<paths>({ baseUrl, fetch: fetchImpl });
  return {
    createList: (listId) => call(() => client.POST('/api/v2/lists', { body: { id: listId } })),
    getList: (listId) => call(() => client.GET('/api/v2/lists/{listId}', { params: { path: { listId } } })),
    postOps: (listId, ops) =>
      call(() => client.POST('/api/v2/lists/{listId}/ops', { params: { path: { listId } }, body: { ops: [...ops] } })),
    getChanges: (listId, since) =>
      call(() =>
        client.GET('/api/v2/lists/{listId}/changes', { params: { path: { listId }, query: { since } } }),
      ),
  };
}
