/**
 * Product numbers (EAN/UPC). One product always gives the same text, whatever read it: UPC-A and
 * UPC-E become the EAN-13 with a leading 0, which is also how InventoryService stores them (INV-070).
 */
import type { DetectedCode } from './detector';

/** Check digit of a GTIN given without it: weights 3, 1, 3, ... from the right. */
function checkDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

function hasValidCheckDigit(code: string): boolean {
  return checkDigit(code.slice(0, -1)) === Number(code.slice(-1));
}

/** The 12 digit UPC-A that an 8 digit UPC-E (number system, 6 digits, check digit) stands for. */
function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) {
    return null;
  }
  const system = code[0];
  const digits = code.slice(1, 7);
  const last = digits[5];
  let body: string;
  if (last <= '2') {
    body = `${digits.slice(0, 2)}${last}0000${digits.slice(2, 5)}`;
  } else if (last === '3') {
    body = `${digits.slice(0, 3)}00000${digits.slice(3, 5)}`;
  } else if (last === '4') {
    body = `${digits.slice(0, 4)}00000${digits[4]}`;
  } else {
    body = `${digits.slice(0, 5)}0000${last}`;
  }
  return `${system}${body}${code[7]}`;
}

function toCanonical(digits: string): string | null {
  if (!/^(\d{8}|\d{12,13})$/.test(digits) || !hasValidCheckDigit(digits)) {
    return null;
  }
  return digits.length === 12 ? `0${digits}` : digits;
}

/** A code as the detector read it, or null when it is not a valid EAN/UPC (a misread). */
export function barcodeFromScan(rawValue: string, format: string): string | null {
  if (format === 'upc_e' && rawValue.length === 8) {
    const upcA = expandUpcE(rawValue);
    return upcA === null ? null : toCanonical(upcA);
  }
  return toCanonical(rawValue);
}

/** The first valid product number among the codes of a frame, as a list of at most one. */
export function readBarcode(codes: readonly DetectedCode[]): readonly string[] {
  return codes.flatMap((code) => barcodeFromScan(code.rawValue, code.format) ?? []).slice(0, 1);
}

/** On a receipt or a voucher and never on a product: GS1 keeps 980 for refund receipts, and 981 to 984 and 99 for coupons. */
export function isReceiptCode(barcode: string): boolean {
  return barcode.length === 13 && /^(98[0-4]|99)/.test(barcode);
}

/** The product number as a GTIN-14, the longest way to write it. */
export function gtin14(barcode: string): string {
  return barcode.padStart(14, '0');
}

/** The same product number, however many leading zeros it was stored with (a UPC-A, its EAN-13 or its GTIN-14). */
export function sameBarcode(a: string, b: string): boolean {
  return gtin14(a) === gtin14(b);
}

/** What is wrong with a typed number: the key of the text that says so. */
export type BarcodeError = 'scan.numberIncomplete' | 'scan.numberWrong';

export type TypedBarcode = { readonly ok: true; readonly barcode: string } | { readonly ok: false; readonly error: BarcodeError };

/** A number typed from the package; spaces and hyphens are ignored. */
export function parseTypedBarcode(text: string): TypedBarcode {
  const digits = text.replace(/[\s-]/g, '');
  if (!/^(\d{8}|\d{12,13})$/.test(digits)) {
    return { ok: false, error: 'scan.numberIncomplete' };
  }
  // Eight digits are an EAN-8, or a UPC-E when they only make sense as one.
  const barcode = toCanonical(digits) ?? (digits.length === 8 ? barcodeFromScan(digits, 'upc_e') : null);
  return barcode === null
    ? { ok: false, error: 'scan.numberWrong' }
    : { ok: true, barcode };
}
