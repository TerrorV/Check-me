// The camera in the app that the buttons open at once, and what they open where there is none (CM-121). What is made of a
// photo: photo.test.tsx and shelf.test.tsx. The barcodes that it reads: scanCamera.test.tsx.
import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import type { Capabilities } from '../inventory/client';
import { inventorySettingsKey } from '../inventory/settings';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, recognized } from '../test/fakeInventory';
import { preparePhoto } from './preparePhoto';

vi.mock('./preparePhoto', () => ({ preparePhoto: vi.fn() }));

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const smaller = new Blob(['small'], { type: 'image/jpeg' });
const still = new Blob(['a still of 12 megapixels'], { type: 'image/jpeg' });
const frame = new Blob(['a frame'], { type: 'image/jpeg' });
const picked = new File(['from the gallery'], 'photo.jpg', { type: 'image/jpeg' });

const words = {
  en: {
    bought: 'Scan',
    photoOnly: 'Scan a receipt or cart',
    scanHint: 'Show a barcode to tick it off, or take a photo of a product, a receipt or a cart.',
    shelf: 'Find on the shelf',
    picture: 'Camera picture',
    starting: 'Starting the camera…',
    taking: 'Taking the photo…',
    hint: 'A product, a receipt or a full cart. Go close enough to read it.',
    take: 'Take a photo',
    choose: 'Choose a photo',
    another: 'Another photo',
    light: 'Light',
    close: 'Close',
    cancel: 'Cancel',
    fromCamera: 'Photo from the camera',
    fromFiles: 'Photo from this device',
    number: 'Type a barcode number',
    privacy: 'What happens to the photo',
    kept: /^The photo goes to the server .* It is not kept\./,
    refused: /^The camera is blocked for this page\. To allow it, tap the icon next to the address/,
    missing: /^No camera was found\./,
    failed: /^The camera did not start\./,
    stopped: 'The camera stopped.',
    lost: /^The photo did not arrive/,
    check: 'Is this right?',
  },
  bg: {
    bought: 'Сканирай',
    photoOnly: 'Сканирай бон или количка',
    scanHint: 'Покажи баркод, за да отметнеш продукта, или снимай продукт, касов бон или количка.',
    shelf: 'Намери на рафта',
    picture: 'Картина от камерата',
    starting: 'Камерата се включва…',
    taking: 'Снима се…',
    hint: 'Продукт, касов бон или пълна количка. Снимай достатъчно отблизо, за да се чете.',
    take: 'Направи снимка',
    choose: 'Избери снимка',
    another: 'Друга снимка',
    light: 'Фенерче',
    close: 'Затвори',
    cancel: 'Отказ',
    fromCamera: 'Снимка от камерата',
    fromFiles: 'Снимка от това устройство',
    number: 'Въведи номера на баркод',
    privacy: 'Какво става със снимката',
    kept: /^Снимката се изпраща на сървъра .* Не се пази\./,
    refused: /^Камерата е блокирана за тази страница\. За да я разрешиш, докосни иконата до адреса/,
    missing: /^Не е намерена камера\./,
    failed: /^Камерата не се включи\./,
    stopped: 'Камерата спря.',
    lost: /^Снимката не пристигна/,
    check: 'Така ли е?',
  },
  es: {
    bought: 'Escanear',
    photoOnly: 'Escanear ticket o carrito',
    scanHint: 'Enseña un código de barras para tachar el producto, o haz una foto de un producto, un ticket o un carrito.',
    shelf: 'Buscar en el estante',
    picture: 'Imagen de la cámara',
    starting: 'Encendiendo la cámara…',
    taking: 'Haciendo la foto…',
    hint: 'Un producto, un ticket o un carrito lleno. Acércate lo suficiente para que se pueda leer.',
    take: 'Hacer una foto',
    choose: 'Elegir una foto',
    another: 'Otra foto',
    light: 'Linterna',
    close: 'Cerrar',
    cancel: 'Cancelar',
    fromCamera: 'Foto de la cámara',
    fromFiles: 'Foto de este dispositivo',
    number: 'Escribir el número del código',
    privacy: 'Qué pasa con la foto',
    kept: /^La foto se envía al servidor .* No se guarda\./,
    refused: /^La cámara está bloqueada para esta página\. Para permitirla, toca el icono junto a la dirección/,
    missing: /^No se ha encontrado ninguna cámara\./,
    failed: /^La cámara no se ha encendido\./,
    stopped: 'La cámara se ha parado.',
    lost: /^La foto no llegó/,
    check: '¿Es correcto?',
  },
} as const satisfies Record<Language, object>;

class FakeTrack extends EventTarget {
  isStopped = false;
  readonly applyConstraints = vi.fn<(constraints: MediaTrackConstraints) => Promise<void>>(async () => undefined);
  readonly getCapabilities = () => (hasLight ? { torch: true } : {});
  readonly stop = () => {
    this.isStopped = true;
  };
}

/** The camera hardware: every opened track is kept, so a test can see that all are released. */
const tracks: FakeTrack[] = [];
let hasLight = false;
/** The live picture of this camera. */
let live = { width: 0, height: 0 };
const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>();
const deny = (name: string) => getUserMedia.mockImplementation(async () => Promise.reject(new DOMException('no', name)));
const isReleased = () => tracks.length > 0 && tracks.every((track) => track.isStopped);

/** This browser takes a still of up to this size. */
const takePhoto = vi.fn<(settings?: PhotoSettings) => Promise<Blob>>();
function giveStills(width: number, height: number) {
  vi.stubGlobal(
    'ImageCapture',
    class {
      getPhotoCapabilities = async () => ({ imageWidth: { max: width }, imageHeight: { max: height } });
      takePhoto = takePhoto;
    },
  );
}
/** The size of each frame that was drawn. */
const frames: string[] = [];

/** The fields the browser was asked to open; `isTapped`: it still counts the tap, without which it opens none. */
const opened: string[] = [];
function onDevice(kind: 'phone' | 'computer', { isTapped = true } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)' && kind === 'phone',
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: isTapped } });
}

function setVisible(isVisible: boolean) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(isVisible ? 'visible' : 'hidden');
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
}

beforeAll(() => Promise.all([import('./PhotoTask'), loadLanguage('bg'), loadLanguage('es')]));

beforeEach(() => {
  tracks.length = 0;
  opened.length = 0;
  frames.length = 0;
  hasLight = false;
  live = { width: 1920, height: 1440 };
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(smaller);
  takePhoto.mockReset().mockResolvedValue(still);
  getUserMedia.mockReset().mockImplementation(async () => {
    const track = new FakeTrack();
    tracks.push(track);
    return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  });
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['ean_13', 'ean_8'];
      detect = async () => []; // there is no barcode in any picture here
    },
  );
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  onDevice('phone');
  URL.createObjectURL = () => 'blob:photo'; // jsdom has neither
  URL.revokeObjectURL = () => undefined;
  // jsdom plays and draws nothing.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { configurable: true, writable: true, value: null });
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockImplementation(() => live.width);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockImplementation(() => live.height);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => undefined } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
    frames.push(`${this.width}x${this.height}`);
    done(frame);
  });
  const click = HTMLInputElement.prototype.click;
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    if (this.type === 'file') {
      opened.push(this.getAttribute('aria-label') ?? '');
    } else {
      click.call(this);
    }
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
  Reflect.deleteProperty(navigator, 'userActivation');
  Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject');
});

const allModes: Capabilities['modes'] = ['item', 'receipt', 'cart', 'shelf', 'auto'];
const box = { x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 };

function makeApi() {
  const api = new FakeInventoryApi({ capabilities: { recognition: true, modes: allModes }, inPhoto: [recognized('milk')] });
  api.onShelf = { milk: { answer: 'yes', seen: null, boxes: [box] } };
  return api;
}

function openApp(api = makeApi(), language: Language = 'en') {
  localStorage.setItem(languageKey, language);
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const milk = { id: '00000000-0000-4000-8000-000000000001', name: 'milk', state: 'outstanding', updatedAt: '2026-12-29T00:00:00.000Z' } as const;
  const store = new MemoryListStore({ lists: [{ id: listId, items: [milk] }] });
  // As in main.tsx: effects run twice.
  render(
    <StrictMode>
      <App store={store} inventoryApi={() => api} />
    </StrictMode>,
  );
  return { api, store, user: userEvent.setup({ applyAccept: false }), w: words[language] };
}

const button = (name: string) => screen.findByRole('button', { name });
/** Opens the app and makes the one tap. */
async function tap({ api = makeApi(), language = 'en', purpose = 'bought' }: { api?: FakeInventoryApi; language?: Language; purpose?: 'bought' | 'shelf' } = {}) {
  const app = openApp(api, language);
  await app.user.click(await button(app.w[purpose]));
  return app;
}
const shutter = async (name: string = words.en.take) => {
  const found = await button(name);
  await waitFor(() => expect(found).toBeEnabled());
  return found;
};
const picture = (w: { picture: string } = words.en) => screen.queryByLabelText(w.picture);
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const back = () => act(async () => window.history.back());
const sentFrom = () => vi.mocked(preparePhoto).mock.calls.map(([photo]) => photo);

describe.each(['en', 'bg', 'es'] as const)('in %s', (language) => {
  const w = words[language];

  it.each([
    ['with barcodes', true, w.bought, w.scanHint],
    ['in a build without scanning', false, w.photoOnly, w.hint],
  ])('goes from one tap over the shutter to the confirmation sheet, %s', async (_, scan, title, hint) => {
    vi.stubGlobal('__FEATURE_SCAN__', scan);
    giveStills(4000, 3000);
    hasLight = true;
    let start: () => void = () => undefined;
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValue(new Promise((resolve) => (start = resolve)));
    const { api, user } = await tap({ language });
    await screen.findByLabelText(w.picture);
    const dialog = screen.getByRole('dialog', { name: title });
    expect(within(dialog).getByRole('status')).toHaveTextContent(w.starting);
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    await act(async () => start());
    const take = await shutter(w.take);
    expect(within(dialog).getByRole('status')).toHaveTextContent(hint);
    expect(screen.queryAllByRole('button', { name: w.number })).toHaveLength(scan ? 1 : 0);
    expect(picture(w)).toBeInTheDocument();
    expect(take).toHaveFocus();
    for (const name of [w.choose, w.light, w.close, w.privacy]) {
      expect(within(dialog).getByRole('button', { name })).toBeEnabled();
    }

    let give: (photo: Blob) => void = () => undefined;
    takePhoto.mockReturnValue(new Promise((resolve) => (give = resolve)));
    await user.click(take);
    expect(within(dialog).getByRole('status')).toHaveTextContent(w.taking);
    await act(async () => give(still));
    expect(await screen.findByRole('dialog', { name: w.check })).toBeInTheDocument();
    expect(isReleased()).toBe(true);
    expect(sentFrom()).toEqual([still]);
    expect(api.recognitions).toMatchObject([{ photo: smaller, mode: 'auto', candidates: ['milk'], language }]);
    expect(opened).toEqual([]);
  });

  it('says where the photo goes one tap away', async () => {
    const { user } = await tap({ language });
    const more = await button(w.privacy);
    expect(screen.getByText(w.kept)).not.toBeVisible();
    await user.click(more);
    expect(screen.getByText(w.kept)).toBeVisible();
    expect(more).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens the camera of the phone with the same tap on plain http', async () => {
    vi.stubGlobal('isSecureContext', false);
    const { user } = await tap({ language });
    await waitFor(() => expect(opened).toEqual([w.fromCamera]));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); // there is nothing to put right
    expect(getUserMedia).not.toHaveBeenCalled();
    await user.upload(screen.getByLabelText(w.fromCamera), picked);
    expect(await screen.findByRole('dialog', { name: w.check })).toBeInTheDocument();
  });

  it.each([
    ['NotAllowedError', 'refused'],
    ['NotFoundError', 'missing'],
    ['NotReadableError', 'failed'],
  ] as const)('says what to do after %s, and the gallery works', async (error, text) => {
    onDevice('computer');
    deny(error);
    const { user } = await tap({ language });
    expect(await screen.findByRole('alert')).toHaveTextContent(w[text]);
    expect(picture(w)).not.toBeInTheDocument();
    expect(await button(w.take)).toBeInTheDocument();
    expect(opened).toEqual([]);
    await user.click(await button(w.choose));
    expect(opened).toEqual([w.fromFiles]);
    await user.upload(screen.getByLabelText(w.fromFiles), picked);
    expect(await screen.findByRole('dialog', { name: w.check })).toBeInTheDocument();
    expect(sentFrom()).toEqual([picked]);
  });

  it('finds things on a shelf, and "Another photo" goes back to the camera', async () => {
    const { api, user } = await tap({ language, purpose: 'shelf' });
    expect(await screen.findByRole('dialog', { name: w.shelf })).toBeInTheDocument();
    await user.click(await shutter(w.take));
    await user.click(await button(w.another));
    expect(await shutter(w.take)).toBeInTheDocument();
    expect(tracks.map((track) => track.isStopped)).toEqual([true, true, true, false].slice(-tracks.length));
    await back(); // to what the first photo shows
    expect(await button(w.another)).toBeInTheDocument();
    expect(isReleased()).toBe(true);
    expect(api.recognitions.map((x) => x.mode)).toEqual(['shelf']);
  });

  it('says so when the camera stops by itself, and starts it again', async () => {
    const { user } = await tap({ language });
    await shutter(w.take);
    act(() => void tracks[tracks.length - 1].dispatchEvent(new Event('ended')));
    expect(await screen.findByRole('alert')).toHaveTextContent(w.stopped);
    expect(opened).toEqual([]);
    await user.click(await button(w.take));
    await shutter(w.take);
    expect(picture(w)).toBeInTheDocument();
  });

  it('still says that a reload has lost the photo, before the camera opens again', async () => {
    const api = makeApi();
    vi.spyOn(api, 'recognize').mockReturnValue(new Promise(() => undefined));
    const { user } = await tap({ language, api });
    await user.click(await shutter(w.take));
    await waitFor(() => expect(api.recognize).toHaveBeenCalled());
    cleanup();
    getUserMedia.mockClear();
    openApp(makeApi(), language);
    expect(await screen.findByText(w.lost)).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
    await user.click(await button(w.take));
    await user.click(await shutter(w.take));
    expect(await screen.findByRole('dialog', { name: w.check })).toBeInTheDocument();
    expect(sessionStorage).toHaveLength(0);
  });
});

describe('the photo', () => {
  const asked = () => getUserMedia.mock.calls[0][0].video as MediaTrackConstraints;

  it('is asked of the rear camera in more detail than the barcode scanner needs', async () => {
    await tap();
    await shutter();
    expect(asked()).toMatchObject({ facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } });
  });

  it('is a still in the size of the camera, but not a needlessly large one', async () => {
    giveStills(8000, 6000);
    const { user } = await tap();
    await user.click(await shutter());
    await waitFor(() => expect(takePhoto).toHaveBeenCalledExactlyOnceWith({ imageWidth: 4096, imageHeight: 3072 }));
    expect(frames).toEqual([]);
  });

  it.each([
    ['the browser takes no stills', () => undefined],
    ['stills would be smaller', () => giveStills(1280, 720)],
    [
      'the still fails',
      () => {
        giveStills(4000, 3000);
        takePhoto.mockRejectedValue(new DOMException('no', 'UnknownError'));
      },
    ],
  ])('is a whole frame of the live picture when %s', async (_, prepare) => {
    live = { width: 3840, height: 2160 };
    prepare();
    const { user } = await tap();
    await user.click(await shutter());
    await waitFor(() => expect(sentFrom()).toEqual([frame]));
    expect(frames).toEqual(['3840x2160']);
  });

  it('is a frame when the still does not come', async () => {
    giveStills(4000, 3000);
    takePhoto.mockReturnValue(new Promise(() => undefined));
    await tap();
    const take = await shutter();
    vi.useFakeTimers();
    fireEvent.click(take);
    await act(() => vi.advanceTimersByTimeAsync(4_900));
    expect(sentFrom()).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(sentFrom()).toEqual([frame]);
  });

  it('is one, however often the shutter is tapped', async () => {
    giveStills(4000, 3000);
    const { api } = await tap();
    const take = await shutter();
    fireEvent.click(take);
    fireEvent.click(take);
    await screen.findByRole('dialog', { name: 'Is this right?' });
    expect(takePhoto).toHaveBeenCalledTimes(1);
    expect(api.recognitions).toHaveLength(1);
  });

  it('comes from the gallery out of the camera, which is released', async () => {
    const { user } = await tap();
    await shutter();
    await user.click(await button('Choose a photo'));
    expect(opened).toEqual(['Photo from this device']);
    await user.upload(screen.getByLabelText('Photo from this device'), picked);
    await screen.findByRole('dialog', { name: 'Is this right?' });
    expect(sentFrom()).toEqual([picked]);
    expect(isReleased()).toBe(true);
  });
});

describe('the camera is released', () => {
  it.each([
    ['Back', back],
    ['"Close"', async () => userEvent.click(await button('Close'))],
    ['Escape', async () => userEvent.keyboard('{Escape}')],
  ])('on %s, which leads to the list', async (_, leave) => {
    await tap();
    await shutter();
    await leave();
    await closed();
    expect(isReleased()).toBe(true);
    expect(window.location.hash).toBe(`#/l/${listId}`);
    expect(sessionStorage).toHaveLength(0);
  });

  it('when it is closed before the browser has let the page have it', async () => {
    let allow: () => void = () => undefined;
    const open = getUserMedia.getMockImplementation() as typeof getUserMedia;
    getUserMedia.mockImplementation(async (constraints) => {
      await new Promise<void>((resolve) => {
        const before = allow;
        allow = () => (before(), resolve());
      });
      return open(constraints);
    });
    await tap();
    await screen.findByText('Starting the camera…');
    await back();
    await closed();
    await act(async () => allow());
    expect(isReleased()).toBe(true);
  });

  it('while the page is hidden, and comes back with it', async () => {
    await tap();
    await shutter();
    const before = tracks.length;
    setVisible(false);
    expect(isReleased()).toBe(true);
    expect(await button('Take a photo')).toBeDisabled();
    expect(tracks).toHaveLength(before);
    setVisible(true);
    await shutter();
    expect(tracks).toHaveLength(before + 1);
    expect(isReleased()).toBe(false);
  });

  it('when the page is hidden during a photo, which is then not sent', async () => {
    giveStills(4000, 3000);
    let give: (photo: Blob) => void = () => undefined;
    takePhoto.mockReturnValue(new Promise((resolve) => (give = resolve)));
    const { user } = await tap();
    await user.click(await shutter());
    setVisible(false);
    await act(async () => give(still));
    setVisible(true);
    await shutter();
    expect(sentFrom()).toEqual([]);
  });
});

describe('without a live picture', () => {
  it('opens the camera of a phone with the tap also after a refusal, and says how to allow the one in the app', async () => {
    deny('NotAllowedError');
    const { user } = await tap();
    expect(await screen.findByRole('alert')).toHaveTextContent(words.en.refused);
    expect(opened).toEqual(['Photo from the camera']);
    fireEvent(screen.getByLabelText('Photo from the camera'), new Event('cancel'));
    await user.click(await button('Take a photo'));
    expect(opened).toEqual(['Photo from the camera', 'Photo from the camera']);
  });

  it('shows the two ways to a photo when the browser no longer counts the tap', async () => {
    vi.stubGlobal('isSecureContext', false);
    onDevice('phone', { isTapped: false });
    const { user } = await tap();
    expect(await button('Choose a photo')).toBeInTheDocument();
    expect(opened).toEqual([]);
    await user.click(await button('Take a photo'));
    expect(opened).toEqual(['Photo from the camera']);
  });

  it('shows them on a computer, where the field for the camera would open files', async () => {
    vi.stubGlobal('isSecureContext', false);
    onDevice('computer');
    await tap();
    expect(await button('Take a photo')).toBeInTheDocument();
    expect(await button('Choose a photo')).toBeInTheDocument();
    expect(opened).toEqual([]);
  });

  it('tries once more on a computer, where the camera was allowed meanwhile', async () => {
    onDevice('computer');
    const open = getUserMedia.getMockImplementation() as typeof getUserMedia;
    deny('NotAllowedError');
    const { user } = await tap();
    await screen.findByRole('alert');
    getUserMedia.mockImplementation(open);
    await user.click(await button('Take a photo'));
    await shutter();
    expect(picture()).toBeInTheDocument();
  });

  it('opens the files on a computer when trying once more does not help', async () => {
    onDevice('computer');
    deny('NotFoundError');
    const { user } = await tap();
    await screen.findByRole('alert');
    expect(opened).toEqual([]);
    await user.click(await button('Take a photo'));
    expect(await screen.findByRole('alert')).toHaveTextContent(words.en.missing);
    expect(opened).toEqual(['Photo from the camera']);
  });
});

describe('the light', () => {
  it('is switched on and off', async () => {
    hasLight = true;
    const { user } = await tap();
    await shutter();
    const light = await button('Light');
    await user.click(light);
    expect(light).toHaveAttribute('aria-pressed', 'true');
    await user.click(light);
    expect(light).toHaveAttribute('aria-pressed', 'false');
    expect(tracks[tracks.length - 1].applyConstraints.mock.calls).toEqual([[{ advanced: [{ torch: true }] }], [{ advanced: [{ torch: false }] }]]);
  });

  it('has no button where the camera has none', async () => {
    await tap();
    await shutter();
    expect(screen.queryByRole('button', { name: 'Light' })).not.toBeInTheDocument();
  });
});

describe('a second photo', () => {
  it('waits for no check', async () => {
    const { api, user } = await tap();
    await user.click(await shutter());
    await user.click(await button('Confirm (1)'));
    await closed();
    // From now on the server does not answer.
    vi.spyOn(api, 'getCapabilities').mockReturnValue(new Promise(() => undefined));
    await user.click(await button('Scan'));
    await shutter();
    await back();
    await closed();
    await user.click(await button('Find on the shelf'));
    expect(screen.queryByText('One moment…')).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Find on the shelf' })).toBeInTheDocument();
    expect(api.getCapabilities).not.toHaveBeenCalled();
  });

  it('leads to what is missing when the last one has used up what is included', async () => {
    const { api, user } = await tap();
    await user.click(await shutter());
    await screen.findByRole('dialog', { name: 'Is this right?' });
    await waitFor(() => expect(api.calls.filter((x) => x === 'getCapabilities').length).toBeGreaterThan(1));
    api.capabilities = { ...api.capabilities, recognition: false, modes: [] };
    await user.click(await button('Cancel'));
    await closed();
    await user.click(await button('Scan'));
    await user.click(await shutter()); // not known here yet
    await screen.findByRole('dialog', { name: 'Is this right?' });
    await user.click(await button('Cancel'));
    await closed();
    await user.click(await button('Scan'));
    await user.click(await shutter());
    expect(await screen.findByLabelText('Admin key')).toBeInTheDocument();
    expect(isReleased()).toBe(true);
    expect(sentFrom()).toHaveLength(2);
  });
});

it('goes back to the camera after a photo without a product, and from there to what was said', async () => {
  const api = makeApi();
  api.inPhoto = [];
  const { user } = await tap({ api });
  await user.click(await shutter());
  expect(await screen.findByText(/^No products were found in this photo/)).toBeInTheDocument();
  await user.click(await button('Another photo'));
  await shutter();
  await user.keyboard('{Escape}');
  expect(await screen.findByText(/^No products were found in this photo/)).toBeInTheDocument();
  expect(isReleased()).toBe(true);
  await user.click(await button('Another photo'));
  await user.click(await shutter());
  await waitFor(() => expect(api.recognitions).toHaveLength(2));
});
