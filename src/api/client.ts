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
  /** Only in answers of the gateway with accounts (accounts-v1.md); Checkme.API itself sends none. */
  readonly code?: string;
  /** Why Checkme.API refused a picture (api-v2.md), such as `pictures_full`. */
  readonly reason?: string;
  /** From `Retry-After`, when the server sent one. */
  readonly retryAfterMs?: number;
}

export type ApiResult<T> = { readonly ok: true; readonly value: T } | ApiFailure;

export interface CheckmeApi {
  createList(listId: string): Promise<ApiResult<ListDto>>;
  getList(listId: string): Promise<ApiResult<ListDto>>;
  postOps(listId: string, ops: readonly OpDto[]): Promise<ApiResult<OpsResponse>>;
  getChanges(listId: string, since: number): Promise<ApiResult<ChangesResponse>>;
  putPicture(listId: string, pictureId: string, picture: PictureContent): Promise<ApiResult<null>>;
  getPicture(listId: string, pictureId: string): Promise<ApiResult<PictureContent>>;
}

export interface PictureContent {
  /** `image/jpeg` or `image/webp`. */
  readonly type: string;
  readonly bytes: ArrayBuffer;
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

/** @param problem The body of the answer, parsed. */
export function failure(response: Response, problem?: unknown): ApiFailure {
  const wait = retryAfterMs(response.headers.get('Retry-After'));
  const { code, reason } = (typeof problem === 'object' && problem !== null ? problem : {}) as { code?: unknown; reason?: unknown };
  return {
    ok: false,
    status: response.status,
    ...(typeof code === 'string' && { code }),
    ...(typeof reason === 'string' && { reason }),
    ...(wait !== undefined && { retryAfterMs: wait }),
  };
}

/** The gateway lets nobody, or not this person, open the document (accounts-v1.md): it has ended, or is not theirs to open. */
export function isRefusedByGateway(result: { readonly ok: boolean; readonly status?: number; readonly code?: string }): boolean {
  return !result.ok && result.status === 404 && result.code === 'not_found';
}

/** The server takes a new list or store only once it is registered to a household (accounts-v1.md): it waits here until then. */
export function waitsForHousehold(refusal: ApiFailure): boolean {
  return refusal.status === 403 && refusal.code === 'not_registered';
}

export async function call<T>(request: () => Promise<{ data?: T; error?: unknown; response: Response }>): Promise<ApiResult<T>> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await request();
  } catch {
    return { ok: false, status: 0 };
  }
  if (result.response.ok && result.data !== undefined) {
    return { ok: true, value: result.data };
  }
  return failure(result.response, result.error);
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
    putPicture: (listId, pictureId, { type, bytes }) =>
      call(async () => {
        const { error, response } = await client.PUT('/api/v2/lists/{listId}/pictures/{pictureId}', {
          params: { path: { listId, pictureId } },
          headers: { 'Content-Type': type },
          body: '', // the schema has no type for bytes
          bodySerializer: () => bytes,
        });
        return { data: null, error, response };
      }),
    getPicture: (listId, pictureId) =>
      call(async () => {
        const { data, error, response } = await client.GET('/api/v2/lists/{listId}/pictures/{pictureId}', {
          params: { path: { listId, pictureId } },
          parseAs: 'arrayBuffer',
        });
        // Never another type, whatever the answer says: a picture is not to be opened as a page of this origin.
        const type = response.headers.get('Content-Type') === 'image/webp' ? 'image/webp' : 'image/jpeg';
        return { data: data === undefined ? undefined : { type, bytes: data }, error, response };
      }),
  };
}
