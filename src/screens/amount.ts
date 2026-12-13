import type { Amount, Item, Unit } from '../store/types';

/** Digits, then up to 3 decimals after `.` or `,` (api-v2.md: quantity > 0, at most 3 places). */
const quantityPattern = /^(\d{1,9})(?:[.,](\d{1,3}))?$/;

export type ParsedAmount = { readonly ok: true; readonly amount: Amount | null } | { readonly ok: false; readonly error: string };

/**
 * Reads the amount fields. An empty quantity means no amount (the unit is then ignored, because
 * `unit` requires `quantity`). `null` unit means a bare number.
 */
export function parseAmount(quantityText: string, unit: Unit | null): ParsedAmount {
  const text = quantityText.trim();
  if (text === '') {
    return { ok: true, amount: null };
  }
  const match = quantityPattern.exec(text);
  if (match === null) {
    return { ok: false, error: 'Use a number with up to 3 decimals.' };
  }
  const quantity = Number(match[2] === undefined ? match[1] : `${match[1]}.${match[2]}`);
  if (quantity <= 0) {
    return { ok: false, error: 'Use a number above 0.' };
  }
  return { ok: true, amount: unit === null ? { quantity } : { quantity, unit } };
}

const quantityFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

/** "2 kg", "1.5 l", "3": shown next to the item's name; null when the item has no amount. */
export function formatAmount(item: Pick<Item, 'quantity' | 'unit'>): string | null {
  if (item.quantity === undefined) {
    return null;
  }
  const quantity = quantityFormat.format(item.quantity);
  return item.unit === undefined ? quantity : `${quantity} ${item.unit}`;
}

/** The quantity as the field shows it for editing (no grouping, `.` as the decimal mark). */
export function quantityText(item: Pick<Item, 'quantity'>): string {
  return item.quantity === undefined ? '' : String(item.quantity);
}
