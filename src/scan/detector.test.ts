import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadDetector } from './detector';

const fallback = { detect: vi.fn() };
const createFallbackDetector = vi.fn(async () => fallback);
vi.mock('./fallbackDetector', () => ({ createFallbackDetector: () => createFallbackDetector() }));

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

it('uses the fallback without a BarcodeDetector', async () => {
  expect(await loadDetector()).toBe(fallback);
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
