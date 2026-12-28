import type { InventoryFailure, InventoryResult, RecognitionAdmin } from '../inventory/client';

/** The same calls; any answer that they are not allowed (any more) goes to `onRefused` too. */
export function watchAdmin(
  admin: RecognitionAdmin,
  isRefused: (failure: InventoryFailure) => boolean,
  onRefused: (failure: InventoryFailure) => void,
): RecognitionAdmin {
  const seen = async <T,>(request: Promise<InventoryResult<T>>): Promise<InventoryResult<T>> => {
    const result = await request;
    if (!result.ok && isRefused(result)) {
      onRefused(result);
    }
    return result;
  };
  return {
    getSettings: () => seen(admin.getSettings()),
    saveChoices: (choices) => seen(admin.saveChoices(choices)),
    setKey: (engine, key) => seen(admin.setKey(engine, key)),
    removeKey: (engine) => seen(admin.removeKey(engine)),
    test: (engine) => seen(admin.test(engine)),
    getUsage: () => seen(admin.getUsage()),
  };
}
