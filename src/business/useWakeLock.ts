import { useEffect } from 'react';

/**
 * Keeps the screen on while this is shown, where the browser can. It lets go by itself when the page is hidden, so it is
 * asked for again whenever the page is back.
 */
export function useWakeLock(): void {
  useEffect(() => {
    const { wakeLock } = navigator as { readonly wakeLock?: WakeLock };
    if (wakeLock === undefined) {
      return;
    }
    let lock: WakeLockSentinel | null = null;
    let isAsking = false;
    let isOver = false;
    const hold = async (): Promise<void> => {
      if (isAsking || isOver || document.visibilityState !== 'visible' || (lock !== null && !lock.released)) {
        return;
      }
      isAsking = true;
      try {
        lock = await wakeLock.request('screen');
      } catch {
        // Refused, as with an empty battery: the screen goes off as it always does.
      }
      isAsking = false;
      if (isOver) {
        void lock?.release();
      }
    };
    const again = (): void => void hold();
    void hold();
    document.addEventListener('visibilitychange', again);
    return () => {
      isOver = true;
      document.removeEventListener('visibilitychange', again);
      void lock?.release();
    };
  }, []);
}
