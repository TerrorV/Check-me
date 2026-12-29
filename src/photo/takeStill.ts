/** Asked of the camera for the live picture: more than most have, so it gives its best. A frame of it may have to do. */
export const bestPicture = { width: 4096, height: 3072 } as const;

/** A still is made smaller before it is sent, so a sensor with more pixels than this on its longer side only costs time. */
const maxStillSide = 4096;
/** Some phones never answer when asked for a still. */
const maxWaitMs = 5_000;
/** The photo is made smaller, and compressed once more, before it is sent. */
const frameQuality = 0.95;

const longerSide = (width: number, height: number): number => Math.max(width, height);

/** A still, which has more pixels than the live picture on most phones. Null where that is not possible or not better. */
async function fromCamera(track: MediaStreamTrack, video: HTMLVideoElement): Promise<Blob | null> {
  if (typeof ImageCapture !== 'function') {
    return null;
  }
  const capture = new ImageCapture(track);
  const { imageWidth, imageHeight } = await capture.getPhotoCapabilities();
  const [width, height] = [imageWidth?.max ?? 0, imageHeight?.max ?? 0];
  if (width === 0 || height === 0 || longerSide(width, height) < longerSide(video.videoWidth, video.videoHeight)) {
    return null;
  }
  const scale = Math.min(1, maxStillSide / longerSide(width, height));
  // Without a size, a phone may give a photo no larger than the live picture.
  const still = await capture.takePhoto({ imageWidth: Math.round(width * scale), imageHeight: Math.round(height * scale) });
  return still.size === 0 ? null : still;
}

/** What the live picture shows at this moment. */
async function fromFrame(video: HTMLVideoElement): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  try {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (context === null || video.videoWidth === 0) {
      return null;
    }
    context.drawImage(video, 0, 0);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', frameQuality));
  } finally {
    canvas.width = 0; // frees the pixels at once; phones have little canvas memory
    canvas.height = 0;
  }
}

/** Takes a photo with an open camera, in the best quality this browser can; null when it cannot at all. */
export async function takeStill(track: MediaStreamTrack, video: HTMLVideoElement): Promise<Blob | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), maxWaitMs)));
  const still = await Promise.race([fromCamera(track, video).catch(() => null), tooLate]);
  clearTimeout(timer);
  return still ?? (await fromFrame(video).catch(() => null));
}
