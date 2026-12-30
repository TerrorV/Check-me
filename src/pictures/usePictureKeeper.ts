import { useState } from 'react';
import { readAwaitedPicture, writeAwaitedPicture } from '../account/deviceStorage';
import { brand } from '../brand';
import type { PhotoBox } from '../inventory/client';
import { useListStore } from '../store/StoreContext';
import type { Item, ListStore } from '../store/types';
import { preparePicture } from './preparePicture';

/** How long a new picture waits for the one it replaces, which "Undo" needs and which may have to come from the server. */
const maxWaitForEarlierMs = 3_000;

/** What became of the last picture that was taken, chosen or removed, for the item it is of. */
export type PictureChange = { readonly itemId: string; readonly name: string } & (
  | { readonly state: 'preparing' | 'saving' | 'undone' | 'unreadable' }
  /** The page was loaded again while the camera was open or the picture was made smaller. */
  | { readonly state: 'lost' }
  /** `undo` is null when the earlier picture could not be loaded. */
  | { readonly state: 'kept' | 'removed'; readonly undo: (() => void) | null }
  | { readonly state: 'notSaved'; readonly retry: () => void }
);

export interface PictureKeeper {
  readonly change: PictureChange | null;
  /** Another picture has to wait. */
  readonly busy: boolean;
  /** The camera or the choice of files opens for this item, so that a reload meanwhile does not go unnoticed. */
  readonly expect: (item: Item) => void;
  readonly expectNone: () => void;
  readonly give: (item: Item, file: Blob) => Promise<void>;
  /** Gives it what is in this place of a photo. */
  readonly cut: (item: Item, photo: Blob, part: PhotoBox) => Promise<void>;
  /** Gives it a picture that was one of this list already (`ListStore.findEarlierPicture`). */
  readonly reuse: (item: Item, picture: Blob) => Promise<void>;
  readonly remove: (item: Item) => Promise<void>;
  /** The item's dialog closes. What the user has not been told yet stays, and so does the undo unless `isDone`. */
  readonly leave: (isDone: boolean) => void;
  readonly dismiss: () => void;
}

/** The item's picture before a change; null for none, undefined when it cannot be loaded now. */
async function loadEarlier(store: ListStore, { picture }: Item): Promise<Blob | null | undefined> {
  if (picture === undefined) {
    return null;
  }
  const tooLate = new Promise<null>((resolve) => setTimeout(() => resolve(null), maxWaitForEarlierMs));
  const loaded = await Promise.race([store.loadPicture(picture), tooLate]);
  return loaded?.state === 'ready' ? loaded.picture : loaded?.state === 'missing' ? null : undefined;
}

/**
 * Keeps the pictures of a list's items as soon as they are taken, chosen or removed (CM-116). It belongs to the list and
 * not to the item's dialog, so that closing that, in whatever way, does not stop it.
 */
export function usePictureKeeper(listId: string): PictureKeeper {
  const store = useListStore();
  const [change, setChange] = useState<PictureChange | null>(() => {
    const awaited = readAwaitedPicture();
    return awaited?.listId === listId && awaited.itemId !== undefined ? { itemId: awaited.itemId, name: '', state: 'lost' } : null;
  });

  const save = async (item: Item, picture: Blob | null, saved: PictureChange): Promise<void> => {
    const about = { itemId: item.id, name: item.name };
    try {
      const { status } = await store.setPicture(item.id, picture, listId);
      setChange(status === 'rejected' ? null : saved); // rejected: somebody has removed the item
    } catch (failure) {
      console.warn(`${brand.name}: a picture could not be saved`, failure);
      const retry = (): void => {
        setChange({ ...about, state: 'saving' });
        void save(item, picture, saved);
      };
      setChange({ ...about, state: 'notSaved', retry });
    }
  };

  /** `earlier` as `loadEarlier` gives it. */
  const saveWithUndo = (item: Item, picture: Blob | null, earlier: Blob | null | undefined): Promise<void> => {
    const about = { itemId: item.id, name: item.name };
    const undo = (before: Blob | null): void => {
      setChange({ ...about, state: 'saving' });
      void save(item, before, { ...about, state: 'undone' });
    };
    return save(item, picture, {
      ...about,
      state: picture === null ? 'removed' : 'kept',
      undo: earlier === undefined ? null : () => undo(earlier),
    });
  };

  const prepareAndSave = async (item: Item, file: Blob, part?: PhotoBox): Promise<void> => {
    const about = { itemId: item.id, name: item.name };
    setChange({ ...about, state: 'preparing' });
    const loading = loadEarlier(store, item);
    const picture = await preparePicture(file, part);
    if (picture === null) {
      setChange({ ...about, state: 'unreadable' });
    } else {
      await saveWithUndo(item, picture, await loading);
    }
  };

  const give = async (item: Item, file: Blob): Promise<void> => {
    await prepareAndSave(item, file);
    writeAwaitedPicture(null);
  };

  const reuse = async (item: Item, picture: Blob): Promise<void> => {
    setChange({ itemId: item.id, name: item.name, state: 'saving' });
    await saveWithUndo(item, picture, await loadEarlier(store, item));
  };

  const remove = async (item: Item): Promise<void> => {
    setChange({ itemId: item.id, name: item.name, state: 'saving' });
    await saveWithUndo(item, null, await loadEarlier(store, item));
  };

  const busy = change?.state === 'preparing' || change?.state === 'saving';
  const leave = (isDone: boolean): void => {
    if (busy) {
      return;
    }
    writeAwaitedPicture(null);
    const canUndo = change?.state === 'kept' || change?.state === 'removed';
    if (change?.state !== 'notSaved' && (isDone || !canUndo)) {
      setChange(null);
    }
  };

  return {
    change,
    busy,
    expect: (item) => writeAwaitedPicture({ listId, itemId: item.id }),
    expectNone: () => writeAwaitedPicture(null),
    give,
    cut: prepareAndSave,
    reuse,
    remove,
    leave,
    dismiss: () => setChange(null),
  };
}
