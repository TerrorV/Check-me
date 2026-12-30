import { useCallback, useEffect, useRef } from 'react';
import type { CandidatePicture } from '../inventory/client';
import { useListStore } from '../store/StoreContext';
import type { Item } from '../store/types';
import { preparePhoto, type PreparedSize } from './preparePhoto';

/** InventoryService takes no more pictures with a photo (INV-115), and no larger ones. */
export const maxShelfPictures = 12;
const forShelf: PreparedSize = { maxSide: 400, qualities: [0.8, 0.6, 0.35], maxBytes: 204_800 };
/** The photo does not wait longer for pictures that have to come from the server first. */
const maxWaitMs = 4_000;

/**
 * The pictures of what is looked for on a shelf, made smaller here (PLAN.md D34): those of the first items that have one.
 * They are made ready before there is a photo. One that cannot be loaded is left out; the next photo tries again.
 * @param wanted What is to get; null when no pictures can go along.
 */
export function useShelfPictures(wanted: readonly Item[] | null): (asked: readonly Item[]) => Promise<readonly CandidatePicture[]> {
  const store = useListStore();
  /** By the picture's ID, in memory only. */
  const prepared = useRef(new Map<string, Promise<Blob | null>>());

  const prepare = useCallback(
    (id: string): Promise<Blob | null> => {
      const before = prepared.current.get(id);
      if (before !== undefined) {
        return before;
      }
      const making = (async () => {
        const loaded = await store.loadPicture(id).catch(() => null);
        if (loaded?.state !== 'ready') {
          prepared.current.delete(id);
          return null;
        }
        const picture = await preparePhoto(loaded.picture, forShelf);
        return picture !== null && picture.size <= forShelf.maxBytes ? picture : null; // a larger one would cost the whole answer
      })();
      prepared.current.set(id, making);
      return making;
    },
    [store],
  );

  const ids = (wanted ?? []).flatMap(({ picture }) => picture ?? []).slice(0, maxShelfPictures).join(' ');
  useEffect(() => {
    for (const id of ids.split(' ').filter((x) => x !== '')) {
      void prepare(id);
    }
  }, [ids, prepare]);

  return useCallback(
    async (asked) => {
      const withPicture = asked.flatMap(({ picture }, index) => (picture === undefined ? [] : [{ index, id: picture }])).slice(0, maxShelfPictures);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tooLate = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), maxWaitMs);
      });
      const made = await Promise.all(
        withPicture.map(async ({ index, id }) => ({ index, picture: await Promise.race([prepare(id), tooLate]) })),
      );
      clearTimeout(timer);
      return made.flatMap(({ index, picture }) => (picture === null ? [] : [{ index, picture }]));
    },
    [prepare],
  );
}
