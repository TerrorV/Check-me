// Typed client for the store endpoints (docs/stores-v2.md). Apart from src/api/client.ts, so that a build without
// the feature `stores` does not contain it.
import createClient from 'openapi-fetch';
import { call, failure, type ApiResult } from '../api/client';
import type { components, paths } from '../api/schema';
import type { StoreOp } from './types';

type Schemas = components['schemas'];
export type StoreDto = Schemas['StoreDto'];
export type StoreOpResultDto = Schemas['StoreOpResultDto'];

export interface StoresApi {
  createStore(id: string, name: string): Promise<ApiResult<StoreDto>>;
  /** `knownVersion` is the version this browser has; null as value: the server has nothing newer (`304`). */
  getStore(id: string, knownVersion: number | null): Promise<ApiResult<StoreDto | null>>;
  postOps(id: string, ops: readonly StoreOp[]): Promise<ApiResult<Schemas['StoreOpsResponse']>>;
}

export function createStoresApi(
  baseUrl: string,
  fetchImpl: (input: Request) => Promise<Response> = (input) => fetch(input),
): StoresApi {
  const client = createClient<paths>({ baseUrl, fetch: fetchImpl });
  return {
    createStore: (id, name) => call(() => client.POST('/api/v2/stores', { body: { id, name } })),
    getStore: async (storeId, knownVersion) => {
      let result: { data?: StoreDto; error?: unknown; response: Response };
      try {
        result = await client.GET('/api/v2/stores/{storeId}', {
          // The ETag is the version in double quotes (stores-v2.md).
          params: { path: { storeId }, header: knownVersion === null ? {} : { 'If-None-Match': `"${knownVersion}"` } },
          // The app keeps the store itself; the browser's HTTP cache stays out of it.
          cache: 'no-store',
        });
      } catch {
        return { ok: false, status: 0 };
      }
      if (result.response.status === 304) {
        return { ok: true, value: null };
      }
      return result.data === undefined ? failure(result.response, result.error) : { ok: true, value: result.data };
    },
    postOps: (storeId, ops) =>
      call(() => client.POST('/api/v2/stores/{storeId}/ops', { params: { path: { storeId } }, body: { ops: [...ops] } })),
  };
}
