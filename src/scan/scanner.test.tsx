import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LanguageProvider } from '../i18n/LanguageProvider';
import type { CodeDetector, DetectedCode } from './detector';
import { ScannerDialog } from './ScannerDialog';

const milk = '4006381333931';
const eggs = '96385074';

class FakeTrack extends EventTarget {
  stopped = false;
  applyConstraints = vi.fn<(constraints: MediaTrackConstraints) => Promise<void>>(async () => undefined);
  readonly capabilities: object;
  constructor(capabilities: object) {
    super();
    this.capabilities = capabilities;
  }
  getCapabilities = () => this.capabilities;
  stop = () => {
    this.stopped = true;
  };
}

/** The camera hardware: every opened track is kept, so a test can see that all are released. */
const tracks: FakeTrack[] = [];
let capabilities: object = {};
const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>();

function openStream(): MediaStream {
  const track = new FakeTrack(capabilities);
  tracks.push(track);
  return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
}

/** What the fake detector sees in the next frames. */
let inView: DetectedCode[] = [];
const detect = vi.fn<CodeDetector['detect']>();
const loadFake = vi.fn<() => Promise<CodeDetector>>();

const ean13 = (rawValue: string): DetectedCode => ({ rawValue, format: 'ean_13' });

beforeEach(() => {
  tracks.length = 0;
  capabilities = {};
  inView = [];
  getUserMedia.mockReset().mockImplementation(async () => openStream());
  detect.mockReset().mockImplementation(async () => inView);
  loadFake.mockReset().mockImplementation(async () => ({ detect }));
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  // jsdom has no media playback.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { configurable: true, writable: true, value: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject');
});

function renderScanner() {
  const onDetected = vi.fn();
  const onClose = vi.fn();
  const view = render(<ScannerDialog onDetected={onDetected} onClose={onClose} loadDetector={loadFake} />, { wrapper: LanguageProvider });
  return { onDetected, onClose, ...view };
}

const scanning = () => screen.findByText('Point the camera at a barcode.');
const deny = (name: string) => getUserMedia.mockImplementation(async () => Promise.reject(new DOMException('no', name)));

async function typeNumber(text: string) {
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Barcode number' }), text);
  await user.click(screen.getByRole('button', { name: 'Use' }));
}

describe('scanning', () => {
  it('opens the rear camera and reports a detected code', async () => {
    const { onDetected } = renderScanner();
    await scanning();
    expect(getUserMedia).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ audio: false, video: expect.objectContaining({ facingMode: { ideal: 'environment' } }) }),
    );
    expect(onDetected).not.toHaveBeenCalled();

    inView = [ean13(milk)];
    await waitFor(() => expect(onDetected).toHaveBeenCalledExactlyOnceWith(milk));
  });

  it('skips a misread and reports the valid code next to it', async () => {
    inView = [ean13('4006381333932'), { rawValue: '036000291452', format: 'upc_a' }];
    const { onDetected } = renderScanner();
    await waitFor(() => expect(onDetected).toHaveBeenCalledExactlyOnceWith('0036000291452'));
  });

  it('reports a code held in view once, the next code at once, and the first again after a pause', async () => {
    vi.useFakeTimers();
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    inView = [ean13(milk)];
    const { onDetected } = renderScanner();
    await pass(5000);
    expect(onDetected.mock.calls).toEqual([[milk]]);

    inView = [{ rawValue: eggs, format: 'ean_8' }];
    await pass(500);
    expect(onDetected.mock.calls).toEqual([[milk], [eggs]]);

    inView = [];
    await pass(3000);
    inView = [ean13(milk)];
    await pass(500);
    expect(onDetected.mock.calls).toEqual([[milk], [eggs], [milk]]);
  });

  it('goes on after a frame that fails, and stops with a message when all do', async () => {
    vi.useFakeTimers();
    detect.mockRejectedValueOnce(new Error('bad frame'));
    inView = [ean13(milk)];
    const { onDetected } = renderScanner();
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(onDetected).toHaveBeenCalledExactlyOnceWith(milk);

    detect.mockRejectedValue(new Error('broken'));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.getByRole('alert')).toHaveTextContent('The barcode reader did not load.');
    expect(tracks.every((track) => track.stopped)).toBe(true);
  });
});

describe('while paused', () => {
  const dialog = (paused: boolean, onDetected: (barcode: string) => void) => (
    <ScannerDialog onDetected={onDetected} onClose={vi.fn()} loadDetector={loadFake} paused={paused} />
  );

  it('keeps the camera, reports nothing, then a new code still in view but not the one just handled', async () => {
    vi.useFakeTimers();
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const onDetected = vi.fn();
    inView = [ean13(milk)];
    const { rerender } = render(dialog(false, onDetected), { wrapper: LanguageProvider });
    await pass(500);
    expect(onDetected.mock.calls).toEqual([[milk]]);

    rerender(dialog(true, onDetected));
    inView = [];
    await pass(10_000);
    inView = [{ rawValue: eggs, format: 'ean_8' }];
    await pass(1000);
    expect(onDetected.mock.calls).toEqual([[milk]]);

    rerender(dialog(false, onDetected));
    inView = [ean13(milk)];
    await pass(1000);
    expect(onDetected.mock.calls).toEqual([[milk]]);
    inView = [{ rawValue: eggs, format: 'ean_8' }];
    await pass(500);
    expect(onDetected.mock.calls).toEqual([[milk], [eggs]]);
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('takes no typed number', async () => {
    const onDetected = vi.fn();
    render(dialog(true, onDetected), { wrapper: LanguageProvider });
    await userEvent.type(screen.getByRole('textbox', { name: 'Barcode number' }), `${milk}{Enter}`);
    expect(screen.getByRole('button', { name: 'Use' })).toBeDisabled();
    expect(onDetected).not.toHaveBeenCalled();
  });
});

describe('releasing the camera', () => {
  it('stops the camera and the reading when it is closed', async () => {
    const { onClose, unmount } = renderScanner();
    await scanning();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(tracks[0].stopped).toBe(false); // the parent takes the dialog away

    unmount();
    expect(tracks[0].stopped).toBe(true);
    const frames = detect.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(detect.mock.calls.length).toBe(frames);
  });

  it('stops a camera the browser hands over after closing', async () => {
    let allow: (stream: MediaStream) => void = () => undefined;
    getUserMedia.mockImplementation(() => new Promise((resolve) => (allow = resolve)));
    const { unmount } = renderScanner();
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    unmount();
    await act(async () => allow(openStream()));
    expect(tracks).toHaveLength(1);
    expect(tracks[0].stopped).toBe(true);
  });

  it('leaves one camera open under StrictMode and none after closing', async () => {
    const { unmount } = render(
      <StrictMode>
        <ScannerDialog onDetected={vi.fn()} onClose={vi.fn()} loadDetector={loadFake} />
      </StrictMode>,
      { wrapper: LanguageProvider },
    );
    await scanning();
    expect(tracks.filter((track) => !track.stopped)).toHaveLength(1);
    unmount();
    expect(tracks.filter((track) => !track.stopped)).toHaveLength(0);
  });
});

describe('when the camera cannot be used', () => {
  it('says that HTTPS is needed, without asking for the camera or loading the reader', async () => {
    vi.stubGlobal('isSecureContext', false);
    Reflect.deleteProperty(navigator, 'mediaDevices'); // as browsers do on plain http
    const { onDetected } = renderScanner();
    expect(screen.getByRole('alert')).toHaveTextContent('The camera only works over HTTPS.');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(loadFake).not.toHaveBeenCalled();
    await typeNumber(milk);
    expect(onDetected).toHaveBeenCalledExactlyOnceWith(milk);
  });

  it('says that the browser has no camera support', async () => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
    const { onDetected } = renderScanner();
    expect(screen.getByRole('alert')).toHaveTextContent('This browser cannot use the camera.');
    await typeNumber(milk);
    expect(onDetected).toHaveBeenCalledExactlyOnceWith(milk);
  });

  it('says that the camera was refused, and scans after it is allowed', async () => {
    deny('NotAllowedError');
    const { onDetected } = renderScanner();
    expect(await screen.findByRole('alert')).toHaveTextContent('The camera was refused.');
    await typeNumber(eggs);
    expect(onDetected).toHaveBeenLastCalledWith(eggs);

    getUserMedia.mockImplementation(async () => openStream());
    inView = [ean13(milk)];
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await scanning();
    await waitFor(() => expect(onDetected).toHaveBeenLastCalledWith(milk));
  });

  it.each([
    ['NotFoundError', 'No camera was found.'],
    ['NotReadableError', 'The camera did not start'],
  ])('explains %s', async (name, message) => {
    deny(name);
    renderScanner();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('says so when the camera stops while scanning', async () => {
    renderScanner();
    await scanning();
    act(() => void tracks[0].dispatchEvent(new Event('ended')));
    expect(screen.getByRole('alert')).toHaveTextContent('The camera stopped.');
  });

  it('releases the camera when the reader cannot be loaded, and loads it again on request', async () => {
    loadFake.mockRejectedValueOnce(new Error('offline'));
    renderScanner();
    expect(await screen.findByRole('alert')).toHaveTextContent('The barcode reader did not load.');
    expect(tracks[0].stopped).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await scanning();
  });
});

describe('torch', () => {
  it('has no button when the camera has no torch', async () => {
    renderScanner();
    await scanning();
    expect(screen.queryByRole('button', { name: 'Light' })).not.toBeInTheDocument();
  });

  it.each([[true], [[false, true]]])('switches the torch on and off (capability %j)', async (torch) => {
    capabilities = { torch };
    renderScanner();
    const light = await screen.findByRole('button', { name: 'Light', pressed: false });
    await userEvent.click(light);
    expect(tracks[0].applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: true }] });
    expect(light).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(light);
    expect(tracks[0].applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: false }] });
    expect(light).toHaveAttribute('aria-pressed', 'false');
  });

  it('takes the button away when the camera refuses the torch', async () => {
    capabilities = { torch: true };
    renderScanner();
    const light = await screen.findByRole('button', { name: 'Light' });
    tracks[0].applyConstraints.mockRejectedValue(new DOMException('no', 'OverconstrainedError'));
    await userEvent.click(light);
    expect(light).not.toBeInTheDocument();
  });
});

describe('typing the number', () => {
  it('works while the camera is on, and empties the field', async () => {
    const { onDetected } = renderScanner();
    await scanning();
    await typeNumber('0 36000 29145 2');
    expect(onDetected).toHaveBeenCalledExactlyOnceWith('0036000291452');
    expect(screen.getByRole('textbox', { name: 'Barcode number' })).toHaveValue('');
  });

  it('refuses a wrong number with the reason', async () => {
    const { onDetected } = renderScanner();
    await typeNumber('4006381333932');
    expect(screen.getByText(/typing mistake/)).toBeInTheDocument();
    expect(onDetected).not.toHaveBeenCalled();
  });
});
