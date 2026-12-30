/** One code found in a frame. `format` uses the Barcode Detection API names (`ean_13`, `upc_e`, ...). */
export interface DetectedCode {
  readonly rawValue: string;
  readonly format: string;
}

/** The part of the browser's BarcodeDetector the scanner uses; the fallback and the tests' fake have it too. */
export interface CodeDetector {
  detect(source: HTMLVideoElement | HTMLCanvasElement): Promise<readonly DetectedCode[]>;
}

export type LoadDetector = () => Promise<CodeDetector>;

interface NativeBarcodeDetector {
  new (options: { formats: string[] }): CodeDetector;
  getSupportedFormats(): Promise<readonly string[]>;
}

/** What a scanner looks for: these formats and no others. */
interface Wanted {
  readonly formats: readonly string[];
  /** The browser's detector is used only when it can read all of these. */
  readonly required: readonly string[];
}

// Some systems report UPC-A as the EAN-13 it is and do not list upc_a, so only the EANs are required.
const products: Wanted = { formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'], required: ['ean_13', 'ean_8'] };
const qrCodes: Wanted = { formats: ['qr_code'], required: ['qr_code'] };

/** The browser's own detector, or null when there is none or it cannot read the codes (no Play services, for one). */
async function nativeDetector({ formats, required }: Wanted): Promise<CodeDetector | null> {
  const Native = (globalThis as { BarcodeDetector?: NativeBarcodeDetector }).BarcodeDetector;
  if (Native === undefined) {
    return null;
  }
  try {
    const supported = await Native.getSupportedFormats();
    if (!required.every((format) => supported.includes(format))) {
      return null;
    }
    return new Native({ formats: formats.filter((format) => supported.includes(format)) });
  } catch {
    return null;
  }
}

/** The browser's BarcodeDetector, else the bundled fallback, which is downloaded only then. */
async function load(wanted: Wanted): Promise<CodeDetector> {
  const native = await nativeDetector(wanted);
  if (native !== null) {
    return native;
  }
  // Without scanning the fallback and its WebAssembly file are not part of the build.
  if (__FEATURE_SCAN__) {
    const { createFallbackDetector } = await import('./fallbackDetector');
    return createFallbackDetector(wanted.formats);
  }
  throw new Error('This build has no barcode scanner');
}

/** Reads EAN and UPC only. */
export const loadDetector: LoadDetector = () => load(products);

/** Reads QR codes only. */
export const loadQrDetector: LoadDetector = () => load(qrCodes);
