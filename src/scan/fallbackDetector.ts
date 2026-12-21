import { prepareZXingModule, purgeZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import type { CodeDetector } from './detector';

// Import this module only with import() (detector.ts): it and its WebAssembly file are not part of
// the main bundle. scripts/check-pwa.mjs fails the build when they end up there.

// Without this the library downloads its WebAssembly file from a public CDN.
const overrides = { locateFile: () => wasmUrl };

const formatNames: Readonly<Record<string, string>> = { EAN13: 'ean_13', EAN8: 'ean_8', UPCA: 'upc_a', UPCE: 'upc_e' };

/** zxing-cpp compiled to WebAssembly, for browsers without BarcodeDetector (Safari, Firefox, desktop Chrome). */
export async function createFallbackDetector(): Promise<CodeDetector> {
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
      const { videoWidth: width, videoHeight: height } = video;
      if (width === 0 || height === 0) {
        return [];
      }
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.drawImage(video, 0, 0);
      const results = await readBarcodes(context.getImageData(0, 0, width, height), {
        formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'],
      });
      return results.map((result) => ({
        rawValue: result.text,
        format: formatNames[result.format] ?? result.format,
      }));
    },
  };
}
