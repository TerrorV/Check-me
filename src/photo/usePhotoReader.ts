import { useEffect, useRef, useState, type RefObject } from 'react';
import { writeAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import type { InventoryApi, Recognition, RecognitionMode } from '../inventory/client';
import type { Problem } from '../inventory/failures';
import { useListStore } from '../store/StoreContext';
import type { Item } from '../store/types';
import { describePhotoFailure } from './failures';
import { preparePhoto } from './preparePhoto';
import { askAgain } from './readiness';
import { describeNoneLeft } from './status';

/** InventoryService accepts no more names than this. */
export const maxCandidates = 500;

export type ReaderStep =
  /** A photo is wanted. `noneLeft`: no included photos are left, and only a key of the household's own helps. */
  | { readonly kind: 'choose'; readonly error?: Problem; readonly again?: boolean; readonly noneLeft?: boolean }
  | { readonly kind: 'busy'; readonly doing: 'shrinking' | 'looking' }
  /** `onRead` has the answer. */
  | { readonly kind: 'read' };

export interface ReadPhoto {
  /** The photo as it was sent: smaller, and turned the way it is shown. */
  readonly photo: Blob;
  readonly recognition: Recognition;
  /** The items whose names went along, in that order, as they were then. */
  readonly asked: readonly Item[];
}

interface PhotoReaderOptions {
  readonly inventory: InventoryApi;
  readonly mode: RecognitionMode;
  /** A reload has cut off the photo that was being taken, or its recognition. */
  readonly isLost: boolean;
  /** The user can enter a key of the household's own. */
  readonly canEnterKey: boolean;
  readonly onRead: (read: ReadPhoto) => void;
}

export interface PhotoReader {
  readonly step: ReaderStep;
  /** There was a photo in this dialog, so the next one is another. */
  readonly hasPhoto: boolean;
  /** Opens a field for a photo; a reload before the photo was read does not go unnoticed. */
  readonly open: (input: RefObject<HTMLInputElement | null>) => void;
  /** Sends the photo that was taken or picked. */
  readonly pick: (file: Blob) => Promise<void>;
  /** Sends the same photo once more. */
  readonly tryAgain: () => void;
}

/** Makes a photo smaller and has it recognised, with the names that are still to get on the open list. */
export function usePhotoReader({ inventory, mode, isLost, canEnterKey, onRead }: PhotoReaderOptions): PhotoReader {
  const store = useListStore();
  const texts = useTexts();
  const { t, language } = texts;
  const [step, setStep] = useState<ReaderStep>(() => (isLost ? { kind: 'choose', error: { text: t('recognition.lost') } } : { kind: 'choose' }));
  const [hasPhoto, setHasPhoto] = useState(false);
  /** The smaller photo, in memory only, until InventoryService has answered: "Try again" sends it once more. */
  const photo = useRef<Blob | null>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  const expect = (): void => {
    const list = store.getList();
    if (list !== null) {
      writeAwaitedPicture({ listId: list.id, mode });
    }
  };

  const start = (doing: Extract<ReaderStep, { kind: 'busy' }>['doing']): AbortSignal => {
    running.current?.abort();
    running.current = new AbortController();
    setStep({ kind: 'busy', doing });
    return running.current.signal;
  };

  const recognize = async (toSend: Blob): Promise<void> => {
    const signal = start('looking');
    const asked = (store.getList()?.items ?? []).filter((item) => item.state === 'outstanding').slice(0, maxCandidates);
    if (mode === 'shelf' && asked.length === 0) {
      writeAwaitedPicture(null);
      setStep({ kind: 'choose' }); // the last item was ticked off elsewhere: there is nothing to look for
      return;
    }
    const result = await inventory.recognize(toSend, mode, asked.map((item) => item.name), language, signal);
    if (signal.aborted) {
      return;
    }
    writeAwaitedPicture(null);
    const state = askAgain(inventory);
    if (!result.ok) {
      const { problem, again } = describePhotoFailure(result, texts);
      photo.current = again ? toSend : null;
      // The limit may be the household's own, or that of what is included.
      const allowance = result.code === 'limit_reached' ? ((await state)?.allowance ?? null) : null;
      if (signal.aborted) {
        return;
      }
      const words = allowance === null ? null : describeNoneLeft(allowance, canEnterKey, texts, true);
      setStep({
        ...{ kind: 'choose', again, noneLeft: words !== null || result.code === 'total_reached' },
        error: words === null ? problem : { text: words.join(' ') },
      });
      return;
    }
    photo.current = null;
    onRead({ photo: toSend, recognition: result.value, asked });
    setStep({ kind: 'read' });
  };

  return {
    step,
    hasPhoto,
    open: (input) => {
      expect();
      input.current?.click();
    },
    pick: async (file) => {
      expect(); // from the camera in the app nothing was awaited until now
      const signal = start('shrinking');
      setHasPhoto(true);
      photo.current = null;
      const smaller = await preparePhoto(file);
      if (signal.aborted) {
        return;
      }
      if (smaller === null) {
        writeAwaitedPicture(null);
        setStep({ kind: 'choose', error: { text: t('recognition.notPhoto') } });
        return;
      }
      await recognize(smaller);
    },
    tryAgain: () => {
      if (photo.current !== null) {
        void recognize(photo.current);
      }
    },
  };
}
