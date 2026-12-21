import type { InventoryApi, Product } from '../inventory/client';
import { normalizeName } from '../store/applyOp';
import { maxNameLength } from '../store/types';
import { answerInTime } from './resolveBarcode';

/**
 * What InventoryService's product lookup says about an unknown barcode (PLAN.md D15), to pre-fill the add form.
 * Null when the lookup is off, finds nothing, fails or takes too long: the user then types as without it.
 *
 * @param enabled Remembers a positive or negative capability answer while the scanner is open; no answer is not kept.
 */
export async function lookUpProduct(
  api: InventoryApi,
  barcode: string,
  enabled: { current: boolean | null },
): Promise<Product | null> {
  const ask = async (): Promise<Product | null> => {
    if (enabled.current === null) {
      const capabilities = await api.getCapabilities();
      if (!capabilities.ok) {
        return null;
      }
      enabled.current = capabilities.value.productLookup;
    }
    if (!enabled.current) {
      return null;
    }
    const found = await api.getProduct(barcode);
    if (!found.ok) {
      return null;
    }
    const name = normalizeName(found.value.name).slice(0, maxNameLength).trim();
    return name === '' ? null : { ...found.value, name };
  };
  // One wait for both calls together.
  const result = await answerInTime<Product | null>(ask().then((value) => ({ ok: true as const, value })));
  return result.ok ? result.value : null;
}
