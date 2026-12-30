// Failed InventoryService calls in the user's language, worded from the status and the problem's fields: its own title
// and detail are English.
import type { Texts } from '../i18n/messages';
import type { InventoryFailure } from './client';
import { formatQuantity, unitChoice, unitText } from './stockFormat';

/** What to tell the user; `ProblemAlert` shows it. */
export interface Problem {
  readonly text: string;
  /** InventoryService's own explanation, in English; only when `text` is a general sentence. */
  readonly details?: string;
}

/** A sentence with InventoryService's own explanation behind "Details". */
export function general(text: string, { detail, title }: InventoryFailure): Problem {
  const details = detail ?? title;
  return { text, ...(details !== undefined && { details }) };
}

/** A 422: the item does not take the unit. */
export function describeUnitRefusal(name: string, unit: string, allowed: readonly string[], texts: Texts): string {
  const refused = { name, unit: unitText(unit, 2, texts) };
  return allowed.length === 0
    ? texts.t('inventory.failure.unitOnly', refused)
    : texts.t('inventory.failure.unit', { ...refused, units: unitChoice(allowed, texts) });
}

/** A 409 `insufficient-stock` of a movement of one item. */
export function describeShortStock(name: string, itemUnit: string, failure: InventoryFailure, texts: Texts): string {
  const { available, required, baseUnit = itemUnit } = failure;
  return available === undefined || required === undefined
    ? texts.t('inventory.failure.stockOnly', { name })
    : texts.t('inventory.failure.stock', {
        name,
        available: formatQuantity(available, baseUnit, texts),
        required: formatQuantity(required, baseUnit, texts),
      });
}

/** An address that InventoryService does not have. The gateway's own 404 is about the household. */
export function isUnsupported({ status, code }: InventoryFailure): boolean {
  return status === 404 && code !== 'not_found';
}

/** A 404 from InventoryService itself: what the call was for is gone. The gateway's own is about the household. */
export function isGone({ status, code, title, detail }: InventoryFailure): boolean {
  return status === 404 && code !== 'not_found' && (title !== undefined || detail !== undefined);
}

/** There was no answer about what was sent, so nobody knows whether it was recorded. */
export function mayHaveArrived({ status }: InventoryFailure): boolean {
  return status < 400 || status === 408 || status >= 500;
}

/**
 * InventoryService itself refused to record something: with this key nothing is recorded, now or earlier, because it looks
 * for the key first. A 401, 403, 404 or 429, and a refusal without its explanation, come from something on the way there.
 */
export function isNotRecorded({ status, code, title }: InventoryFailure): boolean {
  return status === 409
    ? code !== undefined && code !== 'idempotency-key-conflict'
    : // Those with a code are about the household or the member.
      (status === 400 || status === 422) && title !== undefined && code === undefined;
}

/** One sentence about a failed call, for whatever the screen has no words of its own for. */
export function describeFailure(failure: InventoryFailure, texts: Texts): Problem {
  const { t } = texts;
  const { status, code } = failure;
  if (failure.ofHousehold === true) {
    // The gateway's own answers, and no answer.
    if (status === 0) {
      return { text: t('account.problem.offline') };
    }
    if (status === 401) {
      return { text: t('account.problem.signedOut') };
    }
    if (status === 404) {
      return isGone(failure) ? general(t('inventory.failure.other', { status: String(status) }), failure) : { text: t('inventory.failure.noHousehold') };
    }
  }
  if (status === 0) {
    return { text: t('inventory.failure.unreachable') };
  }
  if (status === 401) {
    return { text: t('inventory.failure.key') };
  }
  if (status === 409 && code === 'insufficient-stock') {
    return general(t('inventory.failure.stockOfSome'), failure);
  }
  if (status === 409 && code === 'idempotency-key-conflict') {
    return { text: t('inventory.failure.repeated') };
  }
  if (status === 409 && code === 'barcode-taken' && failure.barcode !== undefined && failure.itemName !== undefined) {
    return { text: t('inventory.failure.barcodeTaken', { barcode: failure.barcode, name: failure.itemName }) };
  }
  if (status === 422 && failure.unit !== undefined) {
    return general(t('inventory.failure.unitOfSome', { unit: unitText(failure.unit, 2, texts) }), failure);
  }
  if (status === 404) {
    return general(t('inventory.failure.notThere'), failure);
  }
  if (status >= 500) {
    return general(t('inventory.failure.server'), failure);
  }
  return general(t('inventory.failure.other', { status: String(status) }), failure);
}
