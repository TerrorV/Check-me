import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmDataUrl from 'zxing-wasm/reader/zxing_reader.wasm?url&inline';

const pixelsPerModule = 4;

/** The numbers of an SVG attribute such as `viewBox`. */
const numbers = (value: string | null): number[] => (value ?? '').split(/[\s,]+/).map(Number);

/**
 * Reads the QR code a `QrCode` drew. jsdom paints nothing, so its white square and black rectangles are painted here
 * on mid-grey, and the scanner's own reader (zxing) gets the pixels.
 */
export async function readQrCode(svg: Element): Promise<string[]> {
  const [, , size] = numbers(svg.getAttribute('viewBox'));
  const field = svg.querySelector('rect');
  const modules = svg.querySelector('path');
  if (field === null || modules === null || field.getAttribute('fill') !== '#fff' || modules.getAttribute('fill') !== '#000') {
    throw new Error('Not black modules on a white field');
  }

  const width = size * pixelsPerModule;
  const data = new Uint8ClampedArray(width * width * 4).fill(128);
  const paint = (left: number, top: number, right: number, bottom: number, shade: number): void => {
    for (let y = top * pixelsPerModule; y < bottom * pixelsPerModule; y += 1) {
      for (let x = left * pixelsPerModule; x < right * pixelsPerModule; x += 1) {
        data.set([shade, shade, shade, 255], (y * width + x) * 4);
      }
    }
  };
  paint(0, 0, Number(field.getAttribute('width')), Number(field.getAttribute('height')), 255);
  const rest = (modules.getAttribute('d') ?? '').replace(
    /M(\d+) (\d+)h(\d+)v1h-(\d+)z/g,
    (_, x: string, y: string, run: string, back: string) => {
      if (run !== back) {
        throw new Error('A rectangle is not closed');
      }
      paint(Number(x), Number(y), Number(x) + Number(run), Number(y) + 1, 0);
      return '';
    },
  );
  if (rest !== '') {
    throw new Error(`Cannot paint ${rest}`);
  }

  const wasmBinary = Uint8Array.from(atob(wasmDataUrl.slice(wasmDataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  prepareZXingModule({ overrides: { wasmBinary: wasmBinary.buffer } });
  const image = { data, width, height: width, colorSpace: 'srgb' } as ImageData;
  const results = await readBarcodes(image, { formats: ['QRCode'] });
  return results.map((result) => result.text);
}
