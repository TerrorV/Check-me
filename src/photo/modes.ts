import type { PhotoMode } from '../inventory/client';

/** What a photo is taken for: to tick off what was bought, or to find what is still to get on a shelf. */
export type PhotoPurpose = 'bought' | 'shelf';

/** The kinds of photos of what was bought, in the order they are shown. */
export const photoModes: readonly PhotoMode[] = ['item', 'receipt', 'cart'];
