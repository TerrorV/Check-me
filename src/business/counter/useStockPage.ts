import { useEffect } from 'react';
import type { Counter } from './Counter';

/** While the page is open others sell and make too. */
const rereadMs = 60_000;

/** Reads the products when a page with them opens, when the user is back at it, and every minute. */
export function useStockPage(counter: Counter): void {
  useEffect(() => {
    counter.open();
    const again = (): void => {
      if (document.visibilityState === 'visible') {
        void counter.refresh();
      }
    };
    const timer = setInterval(again, rereadMs);
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', again);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('online', again);
    };
  }, [counter]);
}
