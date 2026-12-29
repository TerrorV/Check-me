export type CameraProblem = 'insecure' | 'unsupported' | 'refused' | 'missing' | 'failed';

/** Why this page cannot ask for a camera at all, or null when it can. */
export function cameraBlocked(): CameraProblem | null {
  // Browsers hide navigator.mediaDevices on plain http, so this comes first: it is what the user can fix.
  if (!window.isSecureContext) {
    return 'insecure';
  }
  return typeof navigator.mediaDevices?.getUserMedia === 'function' ? null : 'unsupported';
}

/** The picture comes as near to `width` x `height` as the camera can. */
export function openRearCamera(width = 1280, height = 720): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    // "ideal": a laptop without a rear camera uses the one it has.
    video: { facingMode: { ideal: 'environment' }, width: { ideal: width }, height: { ideal: height } },
  });
}

/** What a rejected getUserMedia means. */
export function cameraProblem(error: unknown): CameraProblem {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'refused';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    default:
      return 'failed';
  }
}

export function closeCamera(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

// `torch` is from the Image Capture spec and not in TypeScript's DOM types; it is a boolean or a list of the possible values.
export function hasTorch(track: MediaStreamTrack): boolean {
  const capabilities = track.getCapabilities?.() as { torch?: boolean | readonly boolean[] } | undefined;
  const torch = capabilities?.torch;
  return typeof torch === 'object' ? torch.includes(true) : torch === true;
}

export function setTorch(track: MediaStreamTrack, on: boolean): Promise<void> {
  return track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
}
