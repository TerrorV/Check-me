// What the pages Sell and Make keep on this device: the products as they were last read, so that selling starts without a
// connection, and the order of the tiles.
import { local, readJson, write } from '../../account/accountStorage';
import { ownedName } from '../../deviceOwner';
import type { Recipe, StockItem } from '../../inventory/client';

export interface KnownStock {
  readonly items: readonly StockItem[];
  readonly recipes: readonly Recipe[];
  /** How often each was sold lately, by its ID; null while that was never read. */
  readonly sold: Readonly<Record<string, number>> | null;
  /** When it was read. */
  readonly at: string;
}

/** With the account in it: it goes when that account signs out here. */
export const stockKey = (accountId: string, businessId: string): string => ownedName(`checkme.business.stock.${businessId}`, accountId);

/** Without prices: for staff, also when the account was something else before. */
export function withoutPrices({ items, recipes, ...rest }: KnownStock): KnownStock {
  return { ...rest, items: items.map((item) => ({ ...item, sellingPrice: undefined })), recipes: recipes.map((recipe) => ({ ...recipe, otherCost: undefined })) };
}

export function readStock(accountId: string, businessId: string): KnownStock | null {
  const value = readJson(local, stockKey(accountId, businessId)) as Partial<KnownStock> | null;
  return Array.isArray(value?.items) && Array.isArray(value.recipes) && typeof value.at === 'string' ? (value as KnownStock) : null;
}

export function writeStock(accountId: string, businessId: string, stock: KnownStock): void {
  write(local, stockKey(accountId, businessId), stock);
}

/** Of the device, not of an account: the owner sets it on the tablet at the counter, and whoever sells there sees it. */
const orderKey = (businessId: string): string => `checkme.business.tiles.${businessId}`;

/** The IDs of the products in the order the owner gave them here; null: the most sold first. */
export function readTileOrder(businessId: string): readonly number[] | null {
  const value = readJson(local, orderKey(businessId));
  return Array.isArray(value) ? value.filter((id) => typeof id === 'number') : null;
}

export function writeTileOrder(businessId: string, order: readonly number[] | null): void {
  write(local, orderKey(businessId), order);
}
