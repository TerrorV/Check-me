/** One code found in a frame. `format` uses the Barcode Detection API names (`ean_13`, `upc_e`, ...). */
export interface DetectedCode {
  readonly rawValue: string;
  readonly format: string;
}

/** The part of the browser's BarcodeDetector the scanner uses; the fallback and the tests' fake have it too. */
export interface CodeDetector {
  detect(source: HTMLVideoElement): Promise<readonly DetectedCode[]>;
}

export type LoadDetector = () => Promise<CodeDetector>;

interface NativeBarcodeDetector {
  new (options: { formats: string[] }): CodeDetector;
  getSupportedFormats(): Promise<readonly string[]>;
}

const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

/** The browser's own detector, or null when there is none or it cannot read EAN codes (no Play services, for one). */
async function nativeDetector(): Promise<CodeDetector | null> {
  const Native = (globalThis as { BarcodeDetector?: NativeBarcodeDetector }).BarcodeDetector;
  if (Native === undefined) {
    return null;
  }
  try {
    const supported = await Native.getSupportedFormats();
    // Some systems report UPC-A as the EAN-13 it is and do not list upc_a, so only the EANs are required.
    if (!supported.includes('ean_13') || !supported.includes('ean_8')) {
      return null;
    }
    return new Native({ formats: formats.filter((format) => supported.includes(format)) });
  } catch {
    return null;
  }
}

/** The browser's BarcodeDetector, else the bundled fallback, which is downloaded only then. */
export const loadDetector: LoadDetector = async () => {
  const native = await nativeDetector();
  if (native !== null) {
    return native;
  }
  // Without scanning the fallback and its WebAssembly file are not part of the build.
  if (__FEATURE_SCAN__) {
    const { createFallbackDetector } = await import('./fallbackDetector');
    return createFallbackDetector();
  }
  throw new Error('This build has no barcode scanner');
};
