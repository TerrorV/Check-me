// The QR code of a Bulgarian fiscal receipt: `<number of the fiscal memory>*<number of the receipt>*<YYYY-MM-DD>*<HH:MM:SS>*<total>`.
import { isReceiptDay } from './day';
import { parseMoney } from './money';

export interface FiscalCode {
  /** The whole text: two receipts never have the same one. */
  readonly id: string;
  readonly day: string;
  readonly total: number;
}

const pattern = /^\d{1,20}\*\d{1,20}\*(\d{4}-\d\d-\d\d)\*(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\*(\d{1,7}(?:\.\d{1,2})?)$/;

/** Reads the text of a QR code; null for any other code, such as an address or the receipt of another country. */
export function parseFiscalCode(text: string, now = new Date()): FiscalCode | null {
  const id = text.trim();
  const [, day, amount] = pattern.exec(id) ?? [];
  const total = amount === undefined ? undefined : parseMoney(amount);
  return total === undefined || total === null || !isReceiptDay(day, now) ? null : { id, day, total };
}

/** The fiscal code among the QR codes of a photo; null when there is none, or when it shows several receipts. */
export function findFiscalCode(texts: readonly string[], now = new Date()): FiscalCode | null {
  const codes = new Map(texts.flatMap((text) => parseFiscalCode(text, now) ?? []).map((code) => [code.id, code]));
  return codes.size === 1 ? [...codes.values()][0] : null;
}
