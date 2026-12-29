import { describe, expect, it } from 'vitest';
import { barcodeFromScan, isReceiptCode, parseTypedBarcode } from './barcode';

describe('barcodeFromScan', () => {
  it.each([
    ['4006381333931', 'ean_13', '4006381333931'],
    ['96385074', 'ean_8', '96385074'],
    ['036000291452', 'upc_a', '0036000291452'],
    ['0036000291452', 'ean_13', '0036000291452'], // the same UPC-A, as other systems report it
    ['04252614', 'upc_e', '0042100005264'],
    ['0042100005264', 'upc_e', '0042100005264'], // the fallback expands UPC-E itself
  ])('gives one product one number: %s (%s) -> %s', (raw, format, expected) => {
    expect(barcodeFromScan(raw, format)).toBe(expected);
  });

  // One per way of dropping zeros; the expected numbers are UPC-As with their own check digit.
  it.each([
    ['01234505', '0012000003455'],
    ['01234531', '0012300000451'],
    ['01234543', '0012340000053'],
    ['01234565', '0012345000065'],
  ])('expands UPC-E %s to %s', (raw, expected) => {
    expect(barcodeFromScan(raw, 'upc_e')).toBe(expected);
  });

  it.each([
    ['4006381333932', 'ean_13'], // wrong check digit
    ['04252615', 'upc_e'],
    ['24252614', 'upc_e'], // no such number system
    ['ABC-123', 'code_39'],
    ['', 'ean_13'],
  ])('drops a misread: %s (%s)', (raw, format) => {
    expect(barcodeFromScan(raw, format)).toBeNull();
  });
});

describe('parseTypedBarcode', () => {
  it('ignores spaces and hyphens', () => {
    expect(parseTypedBarcode(' 4 006381-333931 ')).toEqual({ ok: true, barcode: '4006381333931' });
  });

  it('takes eight digits as EAN-8, or as UPC-E when only that fits', () => {
    expect(parseTypedBarcode('96385074')).toEqual({ ok: true, barcode: '96385074' });
    expect(parseTypedBarcode('04252614')).toEqual({ ok: true, barcode: '0042100005264' });
  });

  it('explains what is wrong', () => {
    expect(parseTypedBarcode('')).toEqual({ ok: false, error: 'scan.numberIncomplete' });
    expect(parseTypedBarcode('40063813339')).toEqual({ ok: false, error: 'scan.numberIncomplete' });
    expect(parseTypedBarcode('4006381333932')).toEqual({ ok: false, error: 'scan.numberWrong' });
  });
});

describe('isReceiptCode', () => {
  it.each([
    ['9801234567892', true], // a refund receipt
    ['9812345678901', true], // a coupon
    ['9912345678909', true],
    ['4006381333931', false],
    ['9783161484100', false], // a book
    ['9850000000000', false], // not in use
    ['99123456', false], // an EAN-8 has no such prefix
  ])('of %s is %s', (barcode, expected) => {
    expect(isReceiptCode(barcode)).toBe(expected);
  });
});
