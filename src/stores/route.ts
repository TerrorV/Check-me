// `#/stores` is the overview of the stores this device knows, `#/s/{storeId}` one store. The latter is also the share
// link: a store's GUID is its access secret, as for lists (routing/shareLink.ts). `#/s/{storeId}/map` edits its map.
import { isListId as isGuid } from '../routing/shareLink';

export const storesHash = '#/stores';
const storePattern = /#\/s\/([^/?#]+)(\/map)?\/?$/;

export type StoresPage = { readonly kind: 'overview' } | { readonly kind: 'store' | 'map'; readonly id: string };

export function storeHash(storeId: string): string {
  return `#/s/${storeId}`;
}

export function storeMapHash(storeId: string): string {
  return `${storeHash(storeId)}/map`;
}

function storePageFromHash(hash: string): (StoresPage & { readonly id: string }) | null {
  const match = storePattern.exec(hash);
  return match !== null && isGuid(match[1]) ? { kind: match[2] === undefined ? 'store' : 'map', id: match[1].toLowerCase() } : null;
}

/** The stores page in a location hash, or null when the hash is not one. */
export function storesPageFromHash(hash: string): StoresPage | null {
  return hash.replace(/\/+$/, '') === storesHash ? { kind: 'overview' } : storePageFromHash(hash);
}

/** Accepts a bare store ID or a share link and returns the store ID, or null if it is neither. */
export function parseStoreRef(input: string): string | null {
  const value = input.trim();
  return isGuid(value) ? value.toLowerCase() : (storePageFromHash(value)?.id ?? null);
}

export function storeLink(storeId: string, location: Pick<Location, 'origin' | 'pathname'> = window.location): string {
  return `${location.origin}${location.pathname}${storeHash(storeId)}`;
}
