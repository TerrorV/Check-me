import { loadQrDetector, type LoadDetector } from './detector';

/**
 * Longest sides in pixels, tried in this order: the code of a long receipt is a small part of its photo and may need every
 * pixel of a phone's camera, but most do without, in a quarter of the time.
 */
const sizes = [2048, 4096];

/**
 * The texts of the QR codes in a photo, read on this device; from the first size at which `isEnough` says so. None when the
 * photo or its codes cannot be read, or after `withinMs`: they are only a help.
 */
export async function readQrCodes(
  photo: Blob,
  isEnough: (texts: readonly string[]) => boolean,
  { withinMs = 4_000, load = loadQrDetector }: { readonly withinMs?: number; readonly load?: LoadDetector } = {},
): Promise<readonly string[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => resolve('late'), withinMs);
  });
  const url = URL.createObjectURL(photo);
  const canvas = document.createElement('canvas');
  let isOver = false;
  const read = async (): Promise<readonly string[]> => {
    const image = new Image();
    image.src = url;
    const [detector] = await Promise.all([load(), image.decode()]);
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    const context = canvas.getContext('2d');
    for (const size of context === null ? [] : sizes.filter((_, i) => i === 0 || longest > sizes[i - 1])) {
      if (isOver) {
        break;
      }
      const scale = Math.min(1, size / longest);
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      context?.drawImage(image, 0, 0, canvas.width, canvas.height);
      const texts = (await detector.detect(canvas)).map(({ rawValue }) => rawValue);
      if (isEnough(texts)) {
        return texts;
      }
    }
    return [];
  };
  try {
    const texts = await Promise.race([read(), late]);
    return texts === 'late' ? [] : texts;
  } catch {
    return [];
  } finally {
    isOver = true;
    clearTimeout(timer);
    URL.revokeObjectURL(url);
    canvas.width = 0; // frees the pixels at once; phones have little canvas memory
    canvas.height = 0;
  }
}
