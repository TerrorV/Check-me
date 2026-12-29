import type { CodeDetector, DetectedCode } from './detector';

/** Pause between two frames; a phone reads one in well under this. */
const frameDelayMs = 150;
/** A code that stays in view is reported once; it counts as new after being away this long. */
const sameCodeMs = 2000;
/** Failed frames in a row before the scanner gives up. */
const maxFailedFrames = 10;

interface WatchOptions {
  /** What the codes of one frame say, in the order they are reported. */
  readonly read: (codes: readonly DetectedCode[]) => readonly string[];
  /** While true nothing is reported. A new code still in view afterwards is reported then. */
  readonly isPaused: () => boolean;
  readonly onCode: (code: string) => void;
  /** The detector fails with every frame; the watch is over. */
  readonly onBroken: () => void;
}

/** Reads the codes in the live picture until the function it gives is called. */
export function watchCodes(video: HTMLVideoElement, detector: CodeDetector, { read, isPaused, onCode, onBroken }: WatchOptions): () => void {
  let isOver = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failedFrames = 0;
  const lastSeen = new Map<string, number>();

  const readFrame = async (): Promise<void> => {
    let inView: readonly string[] = [];
    try {
      const codes = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? await detector.detect(video) : [];
      failedFrames = 0;
      inView = read(codes);
    } catch {
      failedFrames += 1;
    }
    if (isOver) {
      return;
    }
    if (failedFrames >= maxFailedFrames) {
      isOver = true;
      onBroken();
      return;
    }
    timer = setTimeout(() => void readFrame(), frameDelayMs);
    if (isPaused()) {
      // The product just dealt with is usually still at hand: it must be away for a while after the pause too.
      for (const code of lastSeen.keys()) {
        lastSeen.set(code, Date.now());
      }
      return;
    }
    const now = Date.now();
    const isKnown = (code: string): boolean => now - (lastSeen.get(code) ?? -Infinity) <= sameCodeMs;
    // One new code per frame; another new one next to it is reported from the next frame.
    const fresh = inView.find((code) => !isKnown(code));
    for (const code of inView) {
      if (code === fresh || isKnown(code)) {
        lastSeen.set(code, now);
      }
    }
    if (fresh !== undefined) {
      onCode(fresh);
    }
  };
  void readFrame();

  return () => {
    isOver = true;
    clearTimeout(timer);
  };
}
