import type { ListView } from '../store/types';

/** The server did not take the last picture of this item. */
export const isRefused = (list: ListView, itemId: string): boolean => list.refusedPictures?.some((x) => x.itemId === itemId) ?? false;
