import { useRef, useState } from 'react';
import { useTexts } from '../i18n/context';
import { useBackCloses } from '../navigation/useBackCloses';
import type { InventoryFailure, InventoryResult } from './client';
import { describeFailure, isNotRecorded, mayHaveArrived, type Problem } from './failures';

interface RecordingOptions {
  /** Something is entered that would be lost. */
  readonly isChanged: boolean;
  readonly onClose: () => void;
}

export interface Recording {
  readonly busy: boolean;
  /**
   * Nobody knows whether the last one arrived. Then only the same request can be sent again, which counts once;
   * anything else could record it twice. That ends only when InventoryService says that it is recorded or that it is not.
   */
  readonly unanswered: Problem | null;
  /** It was to close with something that would be lost, or while `unanswered`. */
  readonly asking: boolean;
  /** How often it was stopped: what is wrong is to be shown. */
  readonly stops: number;
  /** Sends it. `onDone` comes when the dialog is closed; it stays open after a refusal. */
  readonly run: <T>(send: () => Promise<InventoryResult<T>>, onDone: (value: T) => void, onRefused: (failure: InventoryFailure) => Promise<void> | void) => void;
  readonly runAgain: () => void;
  /** What is entered cannot be sent. */
  readonly stop: () => void;
  /** Closes the dialog, or asks first. */
  readonly leave: () => void;
  readonly stay: () => void;
  readonly discard: () => void;
  /** Closes the dialog for something else to follow, with nothing entered. */
  readonly closeFor: (next: () => void) => void;
}

/** Sends what a dialog records, once, whatever happens to the connection, and closes the dialog. */
export function useRecording({ isChanged, onClose }: RecordingOptions): Recording {
  const texts = useTexts();
  const [busy, setBusy] = useState(false);
  const [unanswered, setUnanswered] = useState<Problem | null>(null);
  const [asking, setAsking] = useState(false);
  const [stops, setStops] = useState(0);
  const running = useRef(false);
  /** The last request, its key included; true when the dialog is on its way out. */
  const again = useRef<(() => Promise<boolean>) | null>(null);
  /** Whether it may be recorded although no answer said so. */
  const isOpen = useRef(false);

  const mayClose = (): boolean => {
    if (busy) {
      return false;
    }
    if (asking || unanswered !== null || isChanged) {
      setAsking(!asking);
      return false;
    }
    return true;
  };
  const close = useBackCloses(mayClose, onClose);

  const start = async (attempt: () => Promise<boolean>): Promise<void> => {
    running.current = true;
    setBusy(true);
    setAsking(false);
    setUnanswered(null);
    // Once it is recorded nothing more may be sent, also while the dialog is still closing.
    if (!(await attempt())) {
      running.current = false;
      setBusy(false);
      setStops((n) => n + 1);
    }
  };

  return {
    busy,
    unanswered,
    asking,
    stops,
    run: (send, onDone, onRefused) => {
      // Also for a second tap that comes before the button is seen to be disabled.
      if (running.current) {
        return;
      }
      isOpen.current = false;
      again.current = async () => {
        const result = await send();
        if (result.ok) {
          close(() => onDone(result.value));
          return true;
        }
        // Being refused on the way, such as after signing out, says nothing about an earlier try.
        isOpen.current = mayHaveArrived(result) || (isOpen.current && !isNotRecorded(result));
        if (isOpen.current) {
          setUnanswered(describeFailure(result, texts));
        } else {
          await onRefused(result);
        }
        return false;
      };
      void start(again.current);
    },
    runAgain: () => {
      if (again.current !== null && !running.current) {
        void start(again.current);
      }
    },
    stop: () => {
      setAsking(false);
      setStops((n) => n + 1);
    },
    leave: () => {
      if (mayClose()) {
        close(onClose);
      }
    },
    stay: () => setAsking(false),
    discard: () => close(onClose),
    closeFor: close,
  };
}
