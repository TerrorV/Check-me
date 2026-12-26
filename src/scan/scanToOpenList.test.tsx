// "Scan a code" in the open-list dialog (CM-089, PLAN.md D20), in the whole app with a fake camera and detector.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey } from '../i18n/languages';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import type { CodeDetector, DetectedCode } from './detector';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
const noList = /^There is no list in that code\./;

/** What the camera sees. */
let inView: DetectedCode[] = [];
const loadQr = vi.fn(async (): Promise<CodeDetector> => ({ detect: async () => inView }));
const loadProducts = vi.fn(async (): Promise<CodeDetector> => ({ detect: async () => inView }));
vi.mock('./detector', () => ({ loadQrDetector: () => loadQr(), loadDetector: () => loadProducts() }));

const stop = vi.fn();
const getUserMedia = vi.fn<() => Promise<MediaStream>>();

const qr = (rawValue: string): DetectedCode => ({ rawValue, format: 'qr_code' });

function item(name: string): Item {
  return { id: crypto.randomUUID(), name, state: 'outstanding', updatedAt: '2026-12-01T00:00:00.000Z' };
}

beforeEach(() => {
  inView = [];
  loadQr.mockClear();
  loadProducts.mockClear();
  stop.mockClear();
  getUserMedia.mockReset().mockImplementation(async () => {
    const track = Object.assign(new EventTarget(), { stop });
    return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  });
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  // jsdom has no media playback.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { configurable: true, writable: true, value: null });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject');
  window.history.replaceState(null, '', '/');
});

/** The app on the list with milk, with the scanner opened from the open-list dialog. */
async function openScanner() {
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const store = new MemoryListStore({
    lists: [
      { id: listId, items: [item('milk')] },
      { id: otherListId, items: [item('nails')] },
    ],
  });
  const open = vi.spyOn(store, 'open');
  const user = userEvent.setup();
  render(<App store={store} />);
  await screen.findByRole('checkbox', { name: 'milk' });
  open.mockClear();
  await user.click(screen.getByRole('button', { name: 'Open list' }));
  await user.click(screen.getByRole('button', { name: 'Scan a code' }));
  return { user, open, scanner: screen.getByRole('dialog', { name: 'Scan a QR code' }) };
}

describe('scanning the code of a list', () => {
  it.each([
    ['a share link of this site', `${window.location.origin}/#/l/${otherListId}`],
    ['a share link of another address', `https://checkme.example/app/#/l/${otherListId}`],
    ['a bare ID', otherListId.toUpperCase()],
  ])('opens the list of %s here and releases the camera', async (_name, text) => {
    const { origin, pathname } = window.location;
    const { open, scanner } = await openScanner();
    expect(await within(scanner).findByText('Point the camera at the QR code of a list.')).toBeInTheDocument();

    inView = [qr(text)];
    expect(await screen.findByRole('checkbox', { name: 'nails' })).toBeInTheDocument();
    expect(open).toHaveBeenCalledExactlyOnceWith(otherListId);
    expect(window.location.href).toBe(`${origin}${pathname}#/l/${otherListId}`);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(stop).toHaveBeenCalledOnce();
  });

  it.each<[string, DetectedCode]>([
    ['a foreign web address', qr('https://elsewhere.example/menu?table=4')],
    ['a foreign web address with an ID in it', qr(`https://elsewhere.example/${otherListId}`)],
    ['a script address', qr(`javascript:alert('${otherListId}')`)],
    ['a store', qr(`${window.location.origin}/#/s/${otherListId}`)],
    ['a product barcode', { rawValue: '4006381333931', format: 'ean_13' }],
    ['an empty code', qr('')],
  ])('opens nothing for %s, says so and goes on', async (_name, code) => {
    const { open, scanner } = await openScanner();
    const address = window.location.href;
    const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null);

    inView = [code];
    expect(await within(scanner).findByRole('alert')).toHaveTextContent(noList);
    expect(open).not.toHaveBeenCalled();
    expect(windowOpen).not.toHaveBeenCalled();
    expect(window.location.href).toBe(address);
    expect(scanner.querySelector('a')).toBeNull();
    if (code.rawValue !== '') {
      expect(scanner).not.toHaveTextContent(code.rawValue);
    }

    inView = [qr(otherListId)];
    expect(await screen.findByRole('checkbox', { name: 'nails' })).toBeInTheDocument();
  });

  it('finds the code of a list next to another code', async () => {
    const { open } = await openScanner();
    inView = [qr('https://elsewhere.example/'), qr(`https://checkme.example/#/l/${otherListId}`)];
    expect(await screen.findByRole('checkbox', { name: 'nails' })).toBeInTheDocument();
    expect(open).toHaveBeenCalledExactlyOnceWith(otherListId);
  });

  it('asks for the QR reader and has no field for a barcode number', async () => {
    const { user, scanner } = await openScanner();
    await within(scanner).findByText('Point the camera at the QR code of a list.');
    expect(loadQr).toHaveBeenCalledOnce();
    expect(loadProducts).not.toHaveBeenCalled();
    expect(within(scanner).queryByRole('textbox')).not.toBeInTheDocument();

    await user.click(within(scanner).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Scan a QR code' })).not.toBeInTheDocument());
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog', { name: 'Open a list' })).toBeInTheDocument();
  });
});

it('the product scanner on the list still asks for the product reader and takes no list code', async () => {
  const { user, open, scanner } = await openScanner();
  await user.click(within(scanner).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Scan a QR code' })).not.toBeInTheDocument());
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  loadQr.mockClear();

  inView = [qr(`https://checkme.example/#/l/${otherListId}`)];
  await user.click(screen.getByRole('button', { name: 'Scan to tick off' }));
  await screen.findByText('Point the camera at a barcode.');
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(loadProducts).toHaveBeenCalledOnce();
  expect(loadQr).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Scan a barcode' })).toBeInTheDocument();
});

describe('when the camera cannot be used', () => {
  it('says that HTTPS is needed, without loading the reader', async () => {
    vi.stubGlobal('isSecureContext', false);
    Reflect.deleteProperty(navigator, 'mediaDevices'); // as browsers do on plain http
    const { scanner } = await openScanner();
    expect(within(scanner).getByRole('alert')).toHaveTextContent(
      'The camera only works over HTTPS. Open this page at its https:// address, or close this and enter the link to the list.',
    );
    expect(loadQr).not.toHaveBeenCalled();
  });

  it.each([
    ['NotFoundError', 'No camera was found. Close this and enter the link to the list.'],
    ['NotAllowedError', 'The camera was refused.'],
  ])('explains %s', async (name, message) => {
    getUserMedia.mockRejectedValue(new DOMException('no', name));
    const { scanner } = await openScanner();
    expect(await within(scanner).findByRole('alert')).toHaveTextContent(message);
  });
});

it.each([
  ['bg', 'Отвори списък', 'Сканирай QR код', 'Сканирай QR код', 'Насочи камерата към QR кода на списък.', /^В този код няма списък\./],
  ['es', 'Abrir lista', 'Escanear un código', 'Escanea un código QR', 'Apunta con la cámara al código QR de una lista.', /^En ese código no hay ninguna lista\./],
])('is worded in %s', async (language, openList, scan, title, aim, message) => {
  localStorage.setItem(languageKey, language);
  render(<App store={new MemoryListStore()} />);
  await userEvent.click(await screen.findByRole('button', { name: openList }));
  await userEvent.click(screen.getByRole('button', { name: scan }));
  const scanner = screen.getByRole('dialog', { name: title });
  expect(await within(scanner).findByText(aim)).toBeInTheDocument();
  inView = [qr('https://elsewhere.example/')];
  expect(await within(scanner).findByRole('alert')).toHaveTextContent(message);
});
