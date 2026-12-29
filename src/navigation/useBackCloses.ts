import { useCallback, useEffect, useRef } from 'react';

/** Marks the history entry of an open dialog. */
const marker = 'checkme.dialog';
/** For a browser that does not say that it has gone back. */
const maxWaitMs = 500;

const isDialogEntry = (): boolean => (window.history.state as Record<string, unknown> | null)?.[marker] === true;

/** The entry of a dialog that went without `close`; one that opens at once takes it over (as React's StrictMode does). */
let abandoned: ReturnType<typeof setTimeout> | undefined;

/**
 * While the component is there, the browser's Back is for it and not for the page below: it calls `onClose` if `mayClose`
 * gives true; otherwise the dialog stays. The address stays the same. For dialogs in which something can be lost.
 *
 * Gives the function to close it with in any other way: it takes the entry of the dialog out of the history first, so
 * that the browser is not still on its way back when the dialog is gone.
 */
export function useBackCloses(mayClose: () => boolean, onClose: () => void): (close: () => void) => void {
  const latest = useRef({ mayClose, onClose });
  const closing = useRef<(() => void) | null>(null);
  const hasLeft = useRef(false);
  useEffect(() => {
    latest.current = { mayClose, onClose };
  });

  const finish = useCallback((): void => {
    const close = closing.current;
    closing.current = null;
    close?.();
  }, []);

  useEffect(() => {
    clearTimeout(abandoned);
    const { href } = window.location;
    const enter = (): void => {
      if (!isDialogEntry()) {
        window.history.pushState({ [marker]: true }, '');
      }
    };
    enter(); // after a reload the entry is there already
    const onPopState = (): void => {
      if (closing.current !== null) {
        finish();
        // Another address is no way out of the dialog: the page changes, and the dialog goes with it.
      } else if (window.location.href === href && !isDialogEntry()) {
        if (latest.current.mayClose()) {
          latest.current.onClose();
        } else {
          enter();
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      abandoned = setTimeout(() => {
        if (!hasLeft.current && isDialogEntry() && window.location.href === href) {
          window.history.back();
        }
      });
    };
  }, [finish]);

  return useCallback(
    (close) => {
      if (closing.current !== null) {
        return; // a second tap
      }
      if (!isDialogEntry()) {
        close(); // Back has been here
        return;
      }
      closing.current = close;
      hasLeft.current = true;
      window.history.back();
      setTimeout(finish, maxWaitMs);
    },
    [finish],
  );
}
