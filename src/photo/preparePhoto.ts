/** Longest side of the photo that is sent, in pixels: the small print of a receipt stays readable. */
export const maxPhotoSide = 2048;

const jpegQuality = 0.85;

/** The size within `maxSide` that keeps the proportions; a smaller photo is not enlarged. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Makes a photo ready to send: at most `maxPhotoSide` pixels, as a new JPEG, which also leaves out what the camera
 * wrote into the file, such as the place. Null when this browser cannot read the file as a picture.
 */
export async function preparePhoto(file: Blob): Promise<Blob | null> {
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
    const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight, maxPhotoSide);
    canvas.width = width;
    canvas.height = height;
    context.fillStyle = '#fff'; // JPEG has no transparency
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', jpegQuality));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 0; // frees the pixels at once; phones have little canvas memory
    canvas.height = 0;
  }
}
