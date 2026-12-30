import { afterEach, expect, it, vi } from 'vitest';
import { createFallbackDetector } from './fallbackDetector';

const readBarcodes = vi.hoisted(() => vi.fn(async () => [{ text: '4006381333931', format: 'EAN13' }]));
vi.mock('zxing-wasm/reader', () => ({ prepareZXingModule: async () => undefined, purgeZXingModule: () => undefined, readBarcodes }));

afterEach(() => {
  vi.restoreAllMocks();
});

// The camera that is open for a photo (CM-122) gives pictures of up to 12 megapixels, several times a second.
it.each([
  [1280, 720, 1280, 720],
  [4032, 3024, 1920, 1440],
  [3024, 4032, 1440, 1920],
])('reads a picture of %i by %i as one of %i by %i', async (videoWidth, videoHeight, width, height) => {
  const context = { drawImage: vi.fn(), getImageData: vi.fn(() => 'pixels') };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  const video = Object.defineProperties(document.createElement('video'), {
    videoWidth: { value: videoWidth },
    videoHeight: { value: videoHeight },
  });
  const detector = await createFallbackDetector(['ean_13']);
  expect(await detector.detect(video)).toEqual([{ rawValue: '4006381333931', format: 'ean_13' }]);
  expect(context.drawImage).toHaveBeenCalledWith(video, 0, 0, width, height);
  expect(context.getImageData).toHaveBeenCalledWith(0, 0, width, height);
});

it('reads a picture that is given to it in full', async () => {
  const context = { drawImage: vi.fn(), getImageData: vi.fn(() => 'pixels') };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  const picture = Object.assign(document.createElement('canvas'), { width: 4032, height: 3024 });
  const detector = await createFallbackDetector(['qr_code']);
  await detector.detect(picture);
  expect(context.drawImage).toHaveBeenCalledWith(picture, 0, 0, 4032, 3024);
  expect(await detector.detect(document.createElement('canvas'))).not.toEqual([]);
  expect(await detector.detect(Object.assign(picture, { width: 0 }))).toEqual([]);
});
