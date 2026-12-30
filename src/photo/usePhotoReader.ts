import { useEffect, useRef, useState, type RefObject } from 'react';
import { writeAwaitedPicture } from '../account/deviceStorage';
import { useTexts } from '../i18n/context';
import type { CandidatePicture, Recognition } from '../inventory/client';
import type { Problem } from '../inventory/failures';
import { recentTicks } from '../scan/recentTicks';
import { useListStore } from '../store/StoreContext';
import type { Item } from '../store/types';
import { describePhotoFailure } from './failures';
import { preparePhoto } from './preparePhoto';
import { askAgain, type Ready } from './readiness';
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
  /** The same as the camera or the file had it. */
  readonly original: Blob;
  readonly recognition: Recognition;
  /** The items whose names went along, in that order, as they were then. For a shelf only those to get. */
  readonly asked: readonly Item[];
  /** Aborted once the user does not wait for this photo any more. */
  readonly signal: AbortSignal;
}

interface PhotoReaderOptions {
  /** Null while something is missing: then there is no way to a photo yet. */
  readonly ready: Ready | null;
  /** A reload has cut off the photo that was being taken, or its recognition. */
  readonly isLost: boolean;
  /** The user can enter a key of the household's own. */
  readonly canEnterKey: boolean;
  /** What of the items goes along beside their names; it must not take long. */
  readonly picturesOf?: (asked: readonly Item[]) => Promise<readonly CandidatePicture[]>;
  /** May take a moment longer; the reader is busy until then. */
  readonly onRead: (read: ReadPhoto) => void | Promise<void>;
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

/** Makes a photo smaller and has it recognised, with the names that are to get on the open list, or were just ticked off by barcode. */
export function usePhotoReader({ ready, isLost, canEnterKey, picturesOf, onRead }: PhotoReaderOptions): PhotoReader {
  const store = useListStore();
  const texts = useTexts();
  const { t, language } = texts;
  const [step, setStep] = useState<ReaderStep>(() => (isLost ? { kind: 'choose', error: { text: t('recognition.lost') } } : { kind: 'choose' }));
  const [hasPhoto, setHasPhoto] = useState(false);
  /** The photo and the smaller one, in memory only, until InventoryService has answered: "Try again" sends that once more. */
  const photo = useRef<Pick<ReadPhoto, 'photo' | 'original'> | null>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  const expect = (): void => {
    const list = store.getList();
    if (list !== null && ready !== null) {
      writeAwaitedPicture({ listId: list.id, mode: ready.mode });
    }
  };

  const start = (doing: Extract<ReaderStep, { kind: 'busy' }>['doing']): AbortSignal => {
    running.current?.abort();
    running.current = new AbortController();
    setStep({ kind: 'busy', doing });
    return running.current.signal;
  };

  const recognize = async (photos: Pick<ReadPhoto, 'photo' | 'original'>, { api, mode }: Ready): Promise<void> => {
    const signal = start('looking');
    const items = store.getList()?.items ?? [];
    // What was just ticked off by its barcode goes along too: the photo can have another name for it, and must not add it again.
    const ticked = __FEATURE_SCAN__ && mode !== 'shelf' ? recentTicks(items) : null;
    const asked = [...items.filter((item) => item.state === 'outstanding'), ...items.filter((item) => ticked?.has(item.id))].slice(0, maxCandidates);
    if (mode === 'shelf' && asked.length === 0) {
      writeAwaitedPicture(null);
      setStep({ kind: 'choose' }); // the last item was ticked off elsewhere: there is nothing to look for
      return;
    }
    const pictures = picturesOf === undefined ? [] : await picturesOf(asked);
    if (signal.aborted) {
      return;
    }
    const result = await api.recognize(photos.photo, mode, asked.map((item) => item.name), language, signal, pictures);
    if (signal.aborted) {
      return;
    }
    writeAwaitedPicture(null);
    const state = askAgain(api);
    if (!result.ok) {
      const { problem, again } = describePhotoFailure(result, texts);
      photo.current = again ? photos : null;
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
    const reading = onRead({ ...photos, recognition: result.value, asked, signal });
    if (reading !== undefined) {
      await reading;
      if (signal.aborted) {
        return;
      }
    }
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
      if (ready === null) {
        return;
      }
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
      await recognize({ photo: smaller, original: file }, ready);
    },
    tryAgain: () => {
      if (photo.current !== null && ready !== null) {
        void recognize(photo.current, ready);
      }
    },
  };
}
