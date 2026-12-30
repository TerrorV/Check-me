import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fitWithin, preparePhoto } from './preparePhoto';

describe('the size of the photo that is sent', () => {
  it.each([
    ['a landscape phone photo', 4032, 3024, 2048, 1536],
    ['a tall receipt', 1000, 8000, 256, 2048],
    ['a small photo, which is not enlarged', 640, 480, 640, 480],
    ['a line, which keeps at least a pixel', 9000, 1, 2048, 1],
  ])('fits %s', (_, width, height, toWidth, toHeight) => {
    expect(fitWithin(width, height, 2048)).toEqual({ width: toWidth, height: toHeight });
  });
});

describe('preparing a photo', () => {
  const file = new Blob(['photo'], { type: 'image/png' });
  const jpeg = new Blob(['small'], { type: 'image/jpeg' });
  const revoke = vi.fn();
  const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
  let decode: () => Promise<void>;
  let encodedAs: unknown[];

  beforeEach(() => {
    decode = async () => undefined;
    encodedAs = [];
    vi.clearAllMocks();
    // jsdom has neither pictures nor a canvas; a real browser was checked by hand (CM-064).
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: () => 'blob:photo', revokeObjectURL: revoke }));
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        naturalWidth = 4000;
        naturalHeight = 3000;
        decode = () => decode();
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as null);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type) {
      encodedAs.push([this.width, this.height, type]);
      done(jpeg);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('answers a smaller JPEG and lets go of the file', async () => {
    expect(await preparePhoto(file)).toBe(jpeg);
    expect(encodedAs).toEqual([[2048, 1536, 'image/jpeg']]);
    expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2048, 1536);
    expect(revoke).toHaveBeenCalledWith('blob:photo');
  });

  it('answers only a part of the photo on request', async () => {
    await preparePhoto(file, { maxSide: 1280, qualities: [0.8], maxBytes: 1_000 }, { x1: 0.25, y1: 0.5, x2: 0.75, y2: 1 });
    expect(encodedAs).toEqual([[1280, 960, 'image/jpeg']]);
    expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), 1000, 1500, 2000, 1500, 0, 0, 1280, 960);
  });

  it('takes a lower quality until the file is small enough, and the last one in any case', async () => {
    const sizes = new Map([[0.8, 30], [0.6, 20], [0.4, 10]]);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, _, quality) => {
      done(new Blob(['x'.repeat(sizes.get(quality as number) ?? 0)], { type: 'image/jpeg' }));
    });
    const prepare = (maxBytes: number) => preparePhoto(file, { maxSide: 1280, qualities: [0.8, 0.6, 0.4], maxBytes });
    expect((await prepare(30))?.size).toBe(30);
    expect((await prepare(25))?.size).toBe(20);
    expect((await prepare(5))?.size).toBe(10);
  });

  it('answers null for a file that is no picture', async () => {
    decode = () => Promise.reject(new DOMException('no', 'EncodingError'));
    expect(await preparePhoto(file)).toBeNull();
    expect(encodedAs).toEqual([]);
    expect(revoke).toHaveBeenCalledWith('blob:photo');
  });
});
