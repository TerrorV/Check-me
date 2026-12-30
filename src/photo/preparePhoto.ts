import type { PhotoBox } from '../inventory/client';

/** Longest side of the photo that is sent, in pixels: the small print of a receipt stays readable. */
export const maxPhotoSide = 2048;

const jpegQuality = 0.85;

export interface PreparedSize {
  /** Longest side in pixels. */
  readonly maxSide: number;
  /** Tried in this order until the file is within `maxBytes`; the last one counts in any case. */
  readonly qualities: readonly number[];
  readonly maxBytes: number;
}

const forRecognition: PreparedSize = { maxSide: maxPhotoSide, qualities: [jpegQuality], maxBytes: Number.POSITIVE_INFINITY };

/** The size within `maxSide` that keeps the proportions; a smaller photo is not enlarged. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Makes a photo ready to send: at most `maxSide` pixels, as a new JPEG drawn from the pixels alone, which also leaves out what the camera
 * wrote into the file, such as the place. Null when this browser cannot read the file as a picture.
 * @param part Only this part of it, as the photo is shown; without it all of it.
 */
export async function preparePhoto(file: Blob, { maxSide, qualities, maxBytes }: PreparedSize = forRecognition, part?: PhotoBox): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const image = new Image(); // unlike createImageBitmap, turned as the camera was held in every browser
    image.src = url;
    await image.decode();
    const context = canvas.getContext('2d');
    if (context === null || image.naturalWidth === 0 || image.naturalHeight === 0) {
      return null;
    }
    const [left, top] = [(part?.x1 ?? 0) * image.naturalWidth, (part?.y1 ?? 0) * image.naturalHeight];
    const [partWidth, partHeight] = [(part?.x2 ?? 1) * image.naturalWidth - left, (part?.y2 ?? 1) * image.naturalHeight - top];
    const { width, height } = fitWithin(partWidth, partHeight, maxSide);
    canvas.width = width;
    canvas.height = height;
    context.fillStyle = '#fff'; // JPEG has no transparency
    context.fillRect(0, 0, width, height);
    if (part === undefined) {
      context.drawImage(image, 0, 0, width, height);
    } else {
      context.drawImage(image, left, top, partWidth, partHeight, 0, 0, width, height);
    }
    let smaller: Blob | null = null;
    for (const quality of qualities) {
      smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (smaller !== null && smaller.size <= maxBytes) {
        break;
      }
    }
    return smaller;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 0; // frees the pixels at once; phones have little canvas memory
    canvas.height = 0;
  }
}
