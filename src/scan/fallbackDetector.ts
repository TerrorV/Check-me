import { prepareZXingModule, purgeZXingModule, readBarcodes, type ReadInputBarcodeFormat } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import type { CodeDetector } from './detector';

// Import this module only with import() (detector.ts): it and its WebAssembly file are not part of
// the main bundle. scripts/check-pwa.mjs fails the build when they end up there.

// Without this the library downloads its WebAssembly file from a public CDN.
const overrides = { locateFile: () => wasmUrl };

/** The library's names of the formats the scanner uses, and the Barcode Detection API's. */
const formatNames: readonly (readonly [ReadInputBarcodeFormat, string])[] = [
  ['EAN13', 'ean_13'],
  ['EAN8', 'ean_8'],
  ['UPCA', 'upc_a'],
  ['UPCE', 'upc_e'],
  ['QRCode', 'qr_code'],
];

/** Longest side of the picture that is read, in pixels: a camera that is open for a photo gives far more, too much for each frame. */
const longestSide = 1920;

/**
 * zxing-cpp compiled to WebAssembly, for browsers without BarcodeDetector (Safari, Firefox, desktop Chrome).
 * It reads the given formats (Barcode Detection API names) only.
 */
export async function createFallbackDetector(wanted: readonly string[]): Promise<CodeDetector> {
  const formats = formatNames.filter(([, name]) => wanted.includes(name)).map(([format]) => format);
  try {
    await prepareZXingModule({ overrides, fireImmediately: true });
  } catch (error) {
    // The library keeps the failed load; forget it so that "Try again" downloads the file again.
    purgeZXingModule();
    throw error;
  }

  // One canvas for all frames: Safari limits the total canvas memory of a page.
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) {
    throw new Error('No 2D canvas');
  }

  return {
    async detect(video) {
      const { videoWidth, videoHeight } = video;
      if (videoWidth === 0 || videoHeight === 0) {
        return [];
      }
      const scale = Math.min(1, longestSide / Math.max(videoWidth, videoHeight));
      const width = Math.round(videoWidth * scale);
      const height = Math.round(videoHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.drawImage(video, 0, 0, width, height);
      const results = await readBarcodes(context.getImageData(0, 0, width, height), { formats });
      return results.map((result) => ({
        rawValue: result.text,
        format: formatNames.find(([format]) => format === result.format)?.[1] ?? result.format,
      }));
    },
  };
}
