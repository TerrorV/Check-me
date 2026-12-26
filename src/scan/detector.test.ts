import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDetector, loadQrDetector } from './detector';

const fallback = { detect: vi.fn() };
const createFallbackDetector = vi.fn<(formats: readonly string[]) => Promise<typeof fallback>>(async () => fallback);
vi.mock('./fallbackDetector', () => ({
  createFallbackDetector: (formats: readonly string[]) => createFallbackDetector(formats),
}));

const constructed: string[][] = [];
function stubNative(getSupportedFormats: () => Promise<string[]>) {
  class FakeNative {
    static getSupportedFormats = getSupportedFormats;
    constructor({ formats }: { formats: string[] }) {
      constructed.push(formats);
    }
    detect = async () => [];
  }
  vi.stubGlobal('BarcodeDetector', FakeNative);
  return FakeNative;
}

beforeEach(() => {
  constructed.length = 0;
  createFallbackDetector.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

it("uses the browser's detector for the EAN/UPC formats it has, and leaves the fallback alone", async () => {
  const Native = stubNative(async () => ['qr_code', 'ean_13', 'ean_8', 'upc_e']);
  expect(await loadDetector()).toBeInstanceOf(Native);
  expect(constructed).toEqual([['ean_13', 'ean_8', 'upc_e']]);
  expect(createFallbackDetector).not.toHaveBeenCalled();
});

it('uses the fallback without a BarcodeDetector, for EAN/UPC only', async () => {
  expect(await loadDetector()).toBe(fallback);
  expect(createFallbackDetector).toHaveBeenCalledExactlyOnceWith(['ean_13', 'ean_8', 'upc_a', 'upc_e']);
});

it.each([
  ['reads no EAN codes', async () => ['qr_code']],
  ['is there but has no service behind it', async () => []],
  ['fails when asked', async () => Promise.reject(new Error('no service'))],
])('uses the fallback when the BarcodeDetector %s', async (_name, supported) => {
  stubNative(supported);
  expect(await loadDetector()).toBe(fallback);
  expect(constructed).toEqual([]);
});

describe('for QR codes', () => {
  it("uses the browser's detector for QR codes only, also when it reads no EAN codes", async () => {
    const Native = stubNative(async () => ['aztec', 'qr_code']);
    expect(await loadQrDetector()).toBeInstanceOf(Native);
    expect(constructed).toEqual([['qr_code']]);
    expect(createFallbackDetector).not.toHaveBeenCalled();
  });

  it.each([
    ['is missing', null],
    ['reads no QR codes', async () => ['ean_13', 'ean_8']],
  ])('uses the fallback for QR codes only when the BarcodeDetector %s', async (_name, supported) => {
    if (supported !== null) {
      stubNative(supported);
    }
    expect(await loadQrDetector()).toBe(fallback);
    expect(createFallbackDetector).toHaveBeenCalledExactlyOnceWith(['qr_code']);
    expect(constructed).toEqual([]);
  });
});
