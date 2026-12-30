import { useEffect } from 'react';

/** Runs when the user comes back to the page: another day may have begun, or somebody else changed something. */
export function useOnReturn(onReturn: () => void): void {
  useEffect(() => {
    const onChange = (): void => {
      if (document.visibilityState === 'visible') {
        onReturn();
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [onReturn]);
}
