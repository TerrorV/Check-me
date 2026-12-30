import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CodeDetector } from './detector';
import { readQrCodes } from './readQrCodes';

const photo = new Blob(['photo']);
const revoke = vi.fn();
let size: readonly [number, number];
let decode: () => Promise<void>;
/** What the detector was shown, by size. */
let shown: string[];
/** What it finds at which longest side. */
let texts: Readonly<Record<number, string[]>>;

const detector: CodeDetector = {
  detect: async (source) => {
    const { width, height } = source as HTMLCanvasElement;
    shown.push(`${width} ${height}`);
    return (texts[Math.max(width, height)] ?? []).map((rawValue) => ({ rawValue, format: 'qr_code' }));
  },
};
const load = async () => detector;
const isEnough = (found: readonly string[]) => found.includes('it');

beforeEach(() => {
  size = [3024, 4032];
  decode = async () => undefined;
  shown = [];
  texts = {};
  revoke.mockClear();
  // jsdom has neither pictures nor a canvas; a real browser reads a real code in e2e/receipt.e2e.ts.
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: () => 'blob:photo', revokeObjectURL: revoke }));
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      naturalWidth = size[0];
      naturalHeight = size[1];
      decode = () => decode();
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('is done with the small picture when that is enough', async () => {
  texts = { 2048: ['another', 'it'], 4032: ['never read'] };
  expect(await readQrCodes(photo, isEnough, { load })).toEqual(['another', 'it']);
  expect(shown).toEqual(['1536 2048']);
  expect(revoke).toHaveBeenCalledOnce();
});

it('looks at every pixel when the small one has not what is wanted', async () => {
  texts = { 2048: ['another'], 4032: ['it'] };
  expect(await readQrCodes(photo, isEnough, { load })).toEqual(['it']);
  expect(shown).toEqual(['1536 2048', '3024 4032']);
});

it('looks once at a small photo, and finds nothing where nothing is', async () => {
  size = [800, 600];
  expect(await readQrCodes(photo, isEnough, { load })).toEqual([]);
  expect(shown).toEqual(['800 600']);
});

it.each([
  ['the photo cannot be read', () => (decode = () => Promise.reject(new Error('no picture'))), load],
  ['there is no reader', () => undefined, () => Promise.reject(new Error('offline'))],
])('has nothing when %s', async (_, prepare, loadIt) => {
  prepare();
  expect(await readQrCodes(photo, isEnough, { load: loadIt })).toEqual([]);
  expect(revoke).toHaveBeenCalledOnce();
});

it('does not let anybody wait for long', async () => {
  vi.useFakeTimers();
  texts = { 2048: ['it'] };
  let finish: () => void = () => {};
  decode = () => new Promise((resolve) => (finish = resolve));
  const reading = readQrCodes(photo, isEnough, { load, withinMs: 1_000 });
  await vi.advanceTimersByTimeAsync(1_000);
  expect(await reading).toEqual([]);
  finish();
  await vi.advanceTimersByTimeAsync(1);
  expect(shown).toEqual([]);
});
