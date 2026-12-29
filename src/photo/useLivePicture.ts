import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { cameraProblem, closeCamera, hasTorch, openRearCamera, setTorch } from '../scan/camera';
import { bestPicture, takeStill } from './takeStill';
import type { NoPicture } from './usePhotoSource';

function subscribeToVisibility(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

/** An open camera that shows its picture. */
interface Live {
  readonly track: MediaStreamTrack;
  /** null: this camera has no light. */
  readonly light: boolean | null;
}

export interface LivePicture {
  readonly state: 'starting' | 'ready' | 'taking';
  readonly light: boolean | null;
  readonly toggleLight: () => Promise<void>;
  readonly shoot: () => Promise<void>;
}

/** The camera, open while the component is there and its page is on screen; `videoRef` shows it. */
export function useLivePicture(
  videoRef: RefObject<HTMLVideoElement | null>,
  { onPhoto, onProblem }: { readonly onPhoto: (photo: Blob) => void; readonly onProblem: (problem: NoPicture) => void },
): LivePicture {
  const isVisible = useSyncExternalStore(subscribeToVisibility, () => document.visibilityState !== 'hidden');
  const [live, setLive] = useState<Live | null>(null);
  const [isTaking, setIsTaking] = useState(false);
  /** The track that is open now, also for what goes on after a wait. */
  const open = useRef<MediaStreamTrack | null>(null);
  const isShooting = useRef(false);
  const report = useEffectEvent(onProblem);

  useEffect(() => {
    const picture = videoRef.current;
    if (picture === null || !isVisible) {
      return;
    }
    let isClosed = false;
    let stream: MediaStream | null = null;
    const close = (): void => {
      isClosed = true;
      if (stream !== null) {
        closeCamera(stream);
      }
      open.current = null;
      isShooting.current = false;
      picture.srcObject = null;
      setLive(null);
      setIsTaking(false);
    };
    const fail = (why: NoPicture): void => {
      if (!isClosed) {
        close();
        report(why);
      }
    };
    const start = async (): Promise<void> => {
      try {
        const opened = await openRearCamera(bestPicture.width, bestPicture.height);
        if (isClosed) {
          closeCamera(opened); // closed while the browser was still asking
          return;
        }
        stream = opened;
        const [track] = opened.getVideoTracks();
        track.addEventListener('ended', () => fail('stopped'));
        picture.srcObject = opened;
        await picture.play();
        if (!isClosed) {
          open.current = track;
          setLive({ track, light: hasTorch(track) ? false : null });
        }
      } catch (error) {
        fail(cameraProblem(error));
      }
    };
    void start();
    return close;
  }, [videoRef, isVisible]);

  return {
    state: live === null ? 'starting' : isTaking ? 'taking' : 'ready',
    light: live?.light ?? null,
    toggleLight: async () => {
      if (live === null || live.light === null) {
        return;
      }
      const { track, light } = live;
      const now = await setTorch(track, !light).then(
        () => !light,
        () => null, // listed but refused by the camera: take the button away
      );
      setLive((current) => (current?.track === track ? { track, light: now } : current));
    },
    shoot: async () => {
      const track = open.current;
      if (track === null || videoRef.current === null || isShooting.current) {
        return;
      }
      isShooting.current = true;
      setIsTaking(true);
      const photo = await takeStill(track, videoRef.current);
      if (open.current !== track) {
        return; // the camera was released meanwhile
      }
      if (photo === null) {
        onProblem('failed');
      } else {
        onPhoto(photo);
      }
    },
  };
}
