// What was paid. Amounts are numbers with at most 2 decimals, as InventoryService takes them; they are added up in cents.
import type { Texts } from '../i18n/messages';

/** InventoryService takes no more than this in one amount. */
const largest = 1_000_000;

export const toCents = (amount: number): number => Math.round(amount * 100);

/** The sum of these, without the errors of binary fractions. */
export const sumOf = (amounts: readonly number[]): number => amounts.reduce((sum, amount) => sum + toCents(amount), 0) / 100;

/** Reads an amount someone typed: up to 2 decimals after `.` or `,`. Undefined when it is none, null for nothing. */
export function parseMoney(typed: string): number | null | undefined {
  const text = typed.trim();
  if (text === '') {
    return null;
  }
  const amount = /^\d{1,7}(?:[.,]\d{1,2})?$/.test(text) ? Number(text.replace(',', '.')) : Number.NaN;
  return amount <= largest ? amount : undefined;
}

/** An amount as its field shows it: "2.50", "2,50". */
export function moneyInput(amount: number | undefined, { decimalSign }: Texts): string {
  return amount === undefined ? '' : amount.toFixed(2).replace('.', decimalSign);
}

/** "29.75 EUR", "29,75 EUR": on a receipt the currency comes last in every language here. */
export function moneyText(amount: number, currency: string, { language }: Texts): string {
  const number = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  return `${number}\u00a0${currency}`;
}
