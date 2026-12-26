// The InventoryService address and API key, kept in this browser's localStorage only (PLAN.md D11).
// They are never sent anywhere but to that address, in the X-Api-Key header.
import { ownedName } from '../deviceOwner';

export interface InventorySettings {
  /** e.g. http://openclaw-engineering:5190, without a trailing slash. */
  readonly baseUrl: string;
  readonly apiKey: string;
}

export const inventorySettingsKey = 'checkme.inventory.settings';

export function readInventorySettings(): InventorySettings | null {
  try {
    const raw = localStorage.getItem(ownedName(inventorySettingsKey));
    if (raw === null) {
      return null;
    }
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const { baseUrl, apiKey } = value as Record<string, unknown>;
    return typeof baseUrl === 'string' && typeof apiKey === 'string' && baseUrl !== '' && apiKey !== ''
      ? { baseUrl, apiKey }
      : null;
  } catch {
    return null;
  }
}

/** False when the browser refused to store them (private mode, storage full). */
export function writeInventorySettings(settings: InventorySettings): boolean {
  try {
    localStorage.setItem(ownedName(inventorySettingsKey), JSON.stringify({ baseUrl: settings.baseUrl, apiKey: settings.apiKey }));
    return true;
  } catch {
    return false;
  }
}

export function clearInventorySettings(): void {
  try {
    localStorage.removeItem(ownedName(inventorySettingsKey));
  } catch {
    // Nothing stored then.
  }
}

/** An http(s) address with no path, query or credentials, or null. */
export function parseBaseUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username !== '' || url.password !== '') {
    return null;
  }
  if (url.search !== '' || url.hash !== '' || url.pathname.replace(/\/+$/, '') !== '') {
    return null;
  }
  return url.origin;
}
