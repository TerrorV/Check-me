// Display helpers for stock amounts and movements.
import { formatAmount } from '../screens/amount';
import type { Unit } from '../store/types';
import type { ConsumptionKind, MovementReason } from './client';

/** "2 l", "1,250 g". */
export function formatStock(quantity: number, unit: Unit): string {
  return formatAmount({ quantity, unit }) ?? '';
}

/** "+2 l", "−250 g": a movement as entered. */
export function formatChange(quantity: number, unit: Unit | null): string {
  const magnitude = formatAmount({ quantity: Math.abs(quantity), ...(unit !== null && { unit }) }) ?? '';
  return `${quantity < 0 ? '−' : '+'}${magnitude}`;
}

export const reasonLabels: Record<MovementReason, string> = {
  consumption: 'Used',
  sale: 'Sold',
  intake: 'Added',
  correction: 'Correction',
};

export const kindLabels: Record<ConsumptionKind, string> = {
  sale: 'Sale',
  recipe: 'Recipe',
  manual: 'Manual',
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The movement's time in the browser's locale, or the raw text when it does not parse. */
export function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date);
}

const quantityFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

/** "250 ml", "1.5 kg": any unit InventoryService sends, including ones this client has no type for. */
export function formatQuantity(quantity: number, unit: string): string {
  const number = quantityFormat.format(quantity);
  return unit === '' ? number : `${number} ${unit}`;
}
