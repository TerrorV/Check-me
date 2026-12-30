// What is known of photo recognition since it was last asked, so that only the first photo has to wait for that (PLAN.md D29).
import type { Capabilities, InventoryApi, RecognitionMode } from '../inventory/client';
import { isUnsupported } from '../inventory/failures';
import type { PhotoPurpose } from './modes';

/** Whether a photo can be recognised: it is known that it can, it is being asked, or something is missing. */
export type Readiness = 'ready' | 'pending' | 'missing';

/** Nothing is missing for a photo any more. */
export interface Ready {
  readonly api: InventoryApi;
  readonly mode: RecognitionMode;
  /** The pictures of the items that are looked for on a shelf can go along (PLAN.md D34). */
  readonly takesPictures: boolean;
}

type Recognition = Pick<Capabilities, 'recognition' | 'modes' | 'pictures'>;

/** By the inventory, which is another one for another household or address; until the page is loaded again. */
const known = new WeakMap<InventoryApi, { readonly answer: Recognition; readonly lists: ReadonlySet<string> }>();

/** Whether a photo for this can be recognised now. A server that does not say which kinds it can read is taken at its word. */
export function canTake(purpose: PhotoPurpose, { recognition, modes }: Recognition): boolean {
  const canRead = purpose === 'shelf' ? modes.includes('shelf') : modes.length === 0 || modes.includes('auto') || modes.includes('cart');
  return recognition && canRead;
}

/** What to say of a photo: where the server can, it finds out itself what was bought is on (INV-102). */
function modeFor(purpose: PhotoPurpose, { modes }: Recognition): RecognitionMode {
  return purpose === 'shelf' ? 'shelf' : modes.includes('auto') ? 'auto' : 'cart';
}

export const toReady = (api: InventoryApi, purpose: PhotoPurpose, answer: Recognition): Ready => ({
  api,
  mode: modeFor(purpose, answer),
  takesPictures: purpose === 'shelf' && answer.pictures,
});

/** Nothing is missing for photos of this list. */
export function rememberReady(api: InventoryApi, listId: string, answer: Recognition): void {
  known.set(api, { answer, lists: new Set([...(known.get(api)?.lists ?? []), listId]) });
}

/** For a photo that can be taken without asking for anything first; null when that has to be found out. */
export function recallReady(api: InventoryApi, listId: string, purpose: PhotoPurpose): Ready | null {
  const found = known.get(api);
  return found?.lists.has(listId) && canTake(purpose, found.answer) ? toReady(api, purpose, found.answer) : null;
}

/**
 * After a photo: it may have been the last one included, or the key may no longer work. The next one then starts with what
 * is missing, and nobody waits for this meanwhile.
 */
export async function askAgain(api: InventoryApi): Promise<Capabilities | null> {
  const answer = await api.getCapabilities();
  const before = known.get(api);
  if (!answer.ok) {
    return null;
  }
  if (before !== undefined) {
    known.set(api, { ...before, answer: answer.value });
  }
  return answer.value;
}

/** Whether an inventory keeps receipts, as it said. */
const receiptsKnown = new WeakMap<InventoryApi, boolean>();

/**
 * Whether what was paid can be saved there. Only an InventoryService from before INV-110 says no; one that says nothing
 * in time is taken for a newer one, because a receipt can wait on this device.
 */
export async function keepsReceipts(api: InventoryApi, withinMs = 4_000): Promise<boolean> {
  const before = receiptsKnown.get(api);
  if (before !== undefined) {
    return before;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const answer = await Promise.race([
    api.findReceipts(),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), withinMs);
    }),
  ]);
  clearTimeout(timer);
  const isKept = answer === null || answer.ok || !isUnsupported(answer);
  if (answer !== null && (answer.ok || !isKept)) {
    receiptsKnown.set(api, isKept);
  }
  return isKept;
}
