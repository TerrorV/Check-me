import type { PhotoBox } from '../inventory/client';
import { preparePhoto } from '../photo/preparePhoto';

/** Longest side of an item's picture, in pixels (PLAN.md D24). */
export const maxPictureSide = 1280;
/** The server takes no larger one (api-v2.md). */
export const maxPictureBytes = 1_048_576;

/**
 * Makes a picture for an item from a file of the user: small, and without what the camera wrote into the file, such as
 * the place. Null when this browser cannot read the file as a picture.
 * @param part Only this part of it.
 */
export function preparePicture(file: Blob, part?: PhotoBox): Promise<Blob | null> {
  // The first quality is enough for nearly every photo; only noise fills a megabyte with this many pixels.
  return preparePhoto(file, { maxSide: maxPictureSide, qualities: [0.82, 0.6, 0.35], maxBytes: maxPictureBytes }, part);
}
