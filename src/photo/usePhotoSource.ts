import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { cameraBlocked, type CameraProblem } from '../scan/camera';
import type { Readiness } from './readiness';
import type { PhotoReader } from './usePhotoReader';

/** Why there is no live picture; `stopped`: there was one. */
export type NoPicture = CameraProblem | 'stopped';

/** A finger is what the device is used with, so its file field for a photo opens a camera. On a computer it opens files. */
const isPhone = (): boolean => window.matchMedia?.('(pointer: coarse)').matches ?? false;

interface PhotoSourceOptions {
  readonly reader: PhotoReader;
  /** A photo is of use now; without that no camera opens. */
  readonly hasUse: boolean;
  /** The fields below are there only when it is `ready`. */
  readonly readiness: Readiness;
  /** The user wants a photo and something is missing for it. */
  readonly onMissing: () => void;
  /** The browser's fields for a photo (`PhotoFields`): one that opens the phone's own camera, and one for the files. */
  readonly camera: RefObject<HTMLInputElement | null>;
  readonly files: RefObject<HTMLInputElement | null>;
}

export interface PhotoSource {
  /** The camera in the app is to be on screen (`PhotoCamera`). */
  readonly isAiming: boolean;
  readonly problem: NoPicture | null;
  /** The user has asked for a photo, and goes on once it is known whether something is missing. */
  readonly isWaiting: boolean;
  /** The fields are there now: where there can be no live picture, the tap that led here opens the phone's own camera. */
  readonly start: () => void;
  /** To the camera, in the app if possible. Call it in the tap: a browser opens a field for nothing else. */
  readonly take: () => void;
  readonly choose: () => void;
  readonly pick: (photo: Blob) => Promise<void>;
  /** The camera in the app cannot go on. */
  readonly fail: (problem: NoPicture) => void;
  /** The user has done something since the first tap, such as typing a number: `start` opens nothing by itself any more. */
  readonly touch: () => void;
  /** Closes the camera in the app and goes back to what was there before. */
  readonly leave: () => void;
}

/**
 * Where a photo comes from (PLAN.md D29): at first, and for each further one, the camera in the app. Where that is not
 * possible, a phone's own camera opens with the same tap, if the browser still counts it; else the user has the buttons.
 */
export function usePhotoSource({ reader, hasUse, readiness, onMissing, camera, files }: PhotoSourceOptions): PhotoSource {
  const { step } = reader;
  /** After a reload the user is told first that the photo was lost. */
  const [isWanted, setIsWanted] = useState(step.kind === 'choose' && step.error === undefined);
  const [problem, setProblem] = useState<NoPicture | null>(cameraBlocked);

  /** "Take a photo" was tapped although there was no live picture: that must not end without anything either. */
  const isRetry = useRef(false);

  /** The field that was asked for before it was known whether something is missing. */
  const [asked, setAsked] = useState<'camera' | 'files' | null>(null);
  const isTouched = useRef(false);

  const ask = (field: 'camera' | 'files'): void => {
    if (readiness === 'ready') {
      reader.open(field === 'camera' ? camera : files);
    } else if (readiness === 'missing') {
      onMissing();
    } else {
      setAsked(field);
    }
  };
  /** The phone's own camera, without having been asked for it. */
  const openByItself = (): void => {
    // Browsers from before 2023 do not say whether the tap still counts; a field they refuse to open would go unnoticed.
    if (readiness === 'ready' && isPhone() && navigator.userActivation?.isActive) {
      reader.open(camera);
    }
  };
  const hasStarted = useRef(false);

  const tellMissing = useEffectEvent(() => {
    if (asked !== null) {
      onMissing();
    }
  });
  useEffect(() => {
    if (readiness === 'missing') {
      tellMissing();
    }
  }, [readiness]);

  return {
    isAiming: isWanted && problem === null && hasUse && step.kind !== 'busy',
    problem,
    isWaiting: asked !== null && readiness === 'pending',
    start: () => {
      if (hasStarted.current) {
        return;
      }
      hasStarted.current = true;
      if (asked !== null) {
        setAsked(null);
        if (navigator.userActivation?.isActive !== false) {
          reader.open(asked === 'camera' ? camera : files); // else it takes another tap
        }
      } else if (hasUse && isWanted && problem !== null && !isTouched.current) {
        openByItself();
      }
    },
    touch: () => {
      isTouched.current = true;
    },
    take: () => {
      // On a phone its own camera is the better second try: the reason may still be there, and the tap would be used up.
      const isWorthATry = problem === null || problem === 'stopped' || (cameraBlocked() === null && !isPhone());
      isRetry.current = problem !== null;
      if (isWorthATry) {
        setProblem(null);
        setIsWanted(true);
      } else {
        ask('camera');
      }
    },
    choose: () => ask('files'),
    pick: (photo) => {
      setIsWanted(false);
      return reader.pick(photo);
    },
    fail: (why) => {
      setProblem(why);
      if (why === 'stopped') {
        return;
      }
      if (!isRetry.current) {
        openByItself();
      } else if (readiness !== 'ready' || navigator.userActivation?.isActive) {
        ask('camera');
      }
    },
    leave: () => setIsWanted(false),
  };
}
