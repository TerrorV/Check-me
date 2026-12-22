import type { Texts } from '../i18n/messages';
import type { Amount, Item, Unit } from '../store/types';

/** Digits, then up to 3 decimals after `.` or `,` (api-v2.md: quantity > 0, at most 3 places). */
const quantityPattern = /^(\d{1,9})(?:[.,](\d{1,3}))?$/;

/** What is wrong with the quantity: the key of the text that says so. */
export type AmountError = 'amount.decimals' | 'amount.tooSmall';

export type ParsedAmount = { readonly ok: true; readonly amount: Amount | null } | { readonly ok: false; readonly error: AmountError };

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
    return { ok: false, error: 'amount.decimals' };
  }
  const quantity = Number(match[2] === undefined ? match[1] : `${match[1]}.${match[2]}`);
  if (quantity <= 0) {
    return { ok: false, error: 'amount.tooSmall' };
  }
  return { ok: true, amount: unit === null ? { quantity } : { quantity, unit } };
}

/** The unit as the language writes it after `count` of it ("uds."); only for the screen. */
export function unitWord(unit: Unit, count: number, { t }: Texts): string {
  return t(`unit.${unit}`, { count });
}

/** "2 kg", "1.5 l" ("1,5 л"), "3": shown next to the item's name; null when the item has no amount. */
export function formatAmount(item: Pick<Item, 'quantity' | 'unit'>, texts: Texts): string | null {
  if (item.quantity === undefined) {
    return null;
  }
  const quantity = texts.formatNumber(item.quantity);
  return item.unit === undefined ? quantity : `${quantity} ${unitWord(item.unit, item.quantity, texts)}`;
}

/** The quantity as the field shows it for editing (no grouping, the language's decimal sign). */
export function quantityText(item: Pick<Item, 'quantity'>, { decimalSign }: Texts): string {
  return item.quantity === undefined ? '' : String(item.quantity).replace('.', decimalSign);
}
