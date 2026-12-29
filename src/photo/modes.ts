/** What a photo is taken for: to tick off what was bought, or to find what is still to get on a shelf. */
export type PhotoPurpose = 'bought' | 'shelf';

/** The texts for each: what the dialog is called, what to aim at, and where the photo goes. */
export const photoTexts = {
  bought: { open: 'recognition.open', hint: 'recognition.hint', privacy: 'recognition.privacy' },
  shelf: { open: 'recognition.shelf.open', hint: 'recognition.shelf.hint', privacy: 'recognition.shelf.privacy' },
} as const satisfies Record<PhotoPurpose, object>;

/** The camera for what was bought also reads barcodes, in a build that has both. */
export const readsBarcodes = (purpose: PhotoPurpose): boolean => __FEATURE_SCAN__ && purpose === 'bought';
