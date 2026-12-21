import type { InventoryApi } from '../inventory/client';
import { normalizeName, sameName } from '../store/applyOp';
import type { Item } from '../store/types';
import { sameBarcode } from './barcode';
import { recallBarcode } from './knownBarcodes';

export type Resolution =
  | { readonly kind: 'match'; readonly item: Item }
  /** The user decides. `candidates`: outstanding items that all carry the barcode; `knownName`: what the product is called. */
  | { readonly kind: 'ask'; readonly candidates: readonly Item[]; readonly knownName: string | null };

/** How long to wait for InventoryService: away from home its address may not answer at all. */
export const lookupTimeoutMs = 4000;

/** The name of the inventory item with this barcode; null when there is none or InventoryService does not answer in time. */
export async function inventoryName(api: InventoryApi, barcode: string): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), lookupTimeoutMs);
  });
  const result = await Promise.race([api.getItemByBarcode(barcode), timeout]);
  clearTimeout(timer);
  const name = result?.ok === true ? normalizeName(result.value.name) : '';
  return name === '' ? null : name;
}

/**
 * Finds the outstanding item a barcode stands for (PLAN.md D13): the item that carries it, else the item named
 * as this browser remembers the barcode, else the item named as InventoryService knows it.
 *
 * @param items The list's items now; read again after the lookup, which takes time.
 * @param lookup Asks InventoryService for the product's name; null when it is not configured.
 */
export async function resolveBarcode(
  barcode: string,
  items: () => readonly Item[],
  lookup: ((barcode: string) => Promise<string | null>) | null,
): Promise<Resolution> {
  const outstanding = (): readonly Item[] => items().filter((item) => item.state === 'outstanding');
  const named = (name: string): Item | undefined => outstanding().find((item) => sameName(item.name, name));

  const carrying = outstanding().filter((item) => item.barcode !== undefined && sameBarcode(item.barcode, barcode));
  if (carrying.length > 0) {
    return carrying.length === 1
      ? { kind: 'match', item: carrying[0] }
      : { kind: 'ask', candidates: carrying, knownName: null };
  }

  const remembered = recallBarcode(barcode);
  const rememberedItem = remembered === null ? undefined : named(remembered);
  if (rememberedItem !== undefined) {
    return { kind: 'match', item: rememberedItem };
  }

  const inventory = lookup === null ? null : await lookup(barcode);
  const inventoryItem = inventory === null ? undefined : named(inventory);
  if (inventoryItem !== undefined) {
    return { kind: 'match', item: inventoryItem };
  }
  return { kind: 'ask', candidates: [], knownName: remembered ?? inventory };
}
