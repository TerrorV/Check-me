import { useEffect, useState } from 'react';
import { useListStore } from '../store/StoreContext';
import type { LoadedPicture } from '../store/types';

export type PictureView =
  | { readonly state: 'loading' }
  /** `url` is for an `<img>` of the component that asked; it ends with it. */
  | { readonly state: 'ready'; readonly url: string }
  | { readonly state: 'missing' }
  | { readonly state: 'unavailable' };

const loading: PictureView = { state: 'loading' };
const firstRetryMs = 5_000;
const maxRetryMs = 60_000;

/**
 * A picture to show: the ID of one of the open list, or one that was chosen just now; null for none yet. One that cannot
 * be loaded is asked for again after a while, and at once when the connection is back.
 */
export function usePicture(source: string | Blob | null): PictureView {
  const store = useListStore();
  const [loaded, setLoaded] = useState<{ readonly source: string | Blob; readonly view: PictureView } | null>(null);

  useEffect(() => {
    if (source === null) {
      return;
    }
    let stopped = false;
    let url: string | null = null;
    /** There is nothing more to ask for. */
    let isSettled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retryMs = firstRetryMs;

    const load = async (): Promise<void> => {
      const result: LoadedPicture = typeof source === 'string' ? await store.loadPicture(source) : { state: 'ready', picture: source };
      if (stopped || isSettled) {
        return;
      }
      isSettled = result.state !== 'unavailable';
      if (result.state === 'ready') {
        url = URL.createObjectURL(result.picture);
        setLoaded({ source, view: { state: 'ready', url } });
        return;
      }
      setLoaded({ source, view: result });
      if (!isSettled) {
        clearTimeout(retry);
        retry = setTimeout(() => void load(), retryMs);
        retryMs = Math.min(retryMs * 2, maxRetryMs);
      }
    };
    const onOnline = (): void => {
      if (!isSettled) {
        void load();
      }
    };
    void load();
    window.addEventListener('online', onOnline);
    return () => {
      stopped = true;
      clearTimeout(retry);
      window.removeEventListener('online', onOnline);
      if (url !== null) {
        URL.revokeObjectURL(url);
      }
    };
  }, [store, source]);

  // What was loaded for another source does not count: its address has ended.
  return loaded !== null && loaded.source === source ? loaded.view : loading;
}
