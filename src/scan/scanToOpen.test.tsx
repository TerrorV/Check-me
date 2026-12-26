// "Scan a code" where a list (CM-089) or a store (CM-090) is opened, PLAN.md D20: the whole app with a fake camera and
// detector.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey } from '../i18n/languages';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeCheckmeServer } from '../test/fakeServer';
import { device } from '../test/storesSetup';
import type { CodeDetector, DetectedCode } from './detector';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '9b2f3c1e-6d4a-4e8b-9f10-2a3b4c5d6e7f';
const storeId = '5c0e7a52-3f1b-4d6c-8a9e-7b1d2c3e4f50';
const noList = /^There is no list in that code\./;
const noStore = /^There is no store in that code\./;
const wasStore = 'That was the code of a store, not of a list, so the store opens instead.';
const wasList = 'That was the code of a list, not of a store, so the list opens instead.';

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

/** A device that does not know the store Lidl, which is on the server. */
let phone: ReturnType<typeof device>;

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(async () => {
  await import('../stores/StoresSection');
});

beforeEach(() => {
  const server = new FakeCheckmeServer();
  server.seedStore(storeId, 'Lidl', ['Bakery']);
  phone = device(server);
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

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await phone.closeAll();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject');
  window.history.replaceState(null, '', '/');
});

function startApp(hash: string) {
  window.history.replaceState(null, '', `/${hash}`);
  const store = new MemoryListStore({
    lists: [
      { id: listId, items: [item('milk')] },
      { id: otherListId, items: [item('nails')] },
    ],
  });
  const open = vi.spyOn(store, 'open');
  render(<App store={store} stores={phone.start()} />);
  return { user: userEvent.setup(), open };
}

/** The app on the list with milk, with the scanner opened from the open-list dialog. */
async function openScanner() {
  const { user, open } = startApp(`#/l/${listId}`);
  await screen.findByRole('checkbox', { name: 'milk' });
  open.mockClear();
  await user.click(screen.getByRole('button', { name: 'Open list' }));
  await user.click(screen.getByRole('button', { name: 'Scan a code' }));
  return { user, open, scanner: screen.getByRole('dialog', { name: 'Scan a QR code' }) };
}

/** The app on the overview of the stores, with the scanner opened from the open-store dialog. */
async function openStoreScanner() {
  const { user, open } = startApp('#/stores');
  await user.click(await screen.findByRole('button', { name: 'Open by link' }));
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
    expect(screen.queryByText(wasList)).not.toBeInTheDocument();
  });

  it.each([
    ['this site', () => `${window.location.origin}/#/s/${storeId}`],
    ['another address', () => `https://checkme.example/app/#/s/${storeId}`],
  ])("opens the store of a store's code from %s, and says so until the user goes on", async (_name, text) => {
    const { origin, pathname } = window.location;
    const { user, open } = await openScanner();
    inView = [qr(text())];
    expect(await screen.findByRole('heading', { name: 'Lidl' })).toBeInTheDocument();
    expect(window.location.href).toBe(`${origin}${pathname}#/s/${storeId}`);
    expect(screen.getByText(wasStore)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: 'Back to the stores' }));
    expect(await screen.findByRole('link', { name: /Lidl/ })).toBeInTheDocument();
    expect(screen.queryByText(wasStore)).not.toBeInTheDocument();
  });

  it.each<[string, DetectedCode]>([
    ['a foreign web address', qr('https://elsewhere.example/menu?table=4')],
    ['a foreign web address with an ID in it', qr(`https://elsewhere.example/${otherListId}`)],
    ['a script address', qr(`javascript:alert('${otherListId}')`)],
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

  it("takes a store's code for any other text in a build without stores", async () => {
    vi.stubGlobal('__FEATURE_STORES__', false);
    const { open, scanner } = await openScanner();
    const address = window.location.href;
    inView = [qr(`${window.location.origin}/#/s/${storeId}`)];
    expect(await within(scanner).findByRole('alert')).toHaveTextContent(noList);
    expect(open).not.toHaveBeenCalled();
    expect(window.location.href).toBe(address);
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

describe('scanning the code of a store', () => {
  it.each([
    ['a share link of this site', `${window.location.origin}/#/s/${storeId}`],
    ['a share link of another address', `https://checkme.example/app/#/s/${storeId}`],
    ['a bare ID', storeId.toUpperCase()],
  ])('opens the store of %s here and releases the camera', async (_name, text) => {
    const { origin, pathname } = window.location;
    const { open, scanner } = await openStoreScanner();
    expect(await within(scanner).findByText('Point the camera at the QR code of a store.')).toBeInTheDocument();
    expect(loadQr).toHaveBeenCalledOnce();

    inView = [qr(text)];
    expect(await screen.findByRole('heading', { name: 'Lidl' })).toBeInTheDocument();
    expect(window.location.href).toBe(`${origin}${pathname}#/s/${storeId}`);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(stop).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByText(wasStore)).not.toBeInTheDocument();
  });

  it("opens the list of a list's code, and says so until the user goes on", async () => {
    const { origin, pathname } = window.location;
    const { user, open } = await openStoreScanner();
    inView = [qr(`https://checkme.example/#/l/${otherListId}`)];
    expect(await screen.findByRole('checkbox', { name: 'nails' })).toBeInTheDocument();
    expect(open).toHaveBeenCalledExactlyOnceWith(otherListId);
    expect(window.location.href).toBe(`${origin}${pathname}#/l/${otherListId}`);
    expect(screen.getByText(wasList)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(stop).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: 'Stores' }));
    expect(await screen.findByRole('button', { name: 'Open by link' })).toBeInTheDocument();
    expect(screen.queryByText(wasList)).not.toBeInTheDocument();
  });

  it('opens nothing for another code, says so and goes on', async () => {
    const { open, scanner } = await openStoreScanner();
    inView = [qr(`https://elsewhere.example/${storeId}`)];
    expect(await within(scanner).findByRole('alert')).toHaveTextContent(noStore);
    expect(scanner).not.toHaveTextContent('elsewhere');
    expect(window.location.hash).toBe('#/stores');
    expect(open).not.toHaveBeenCalled();

    inView = [qr(storeId)];
    expect(await screen.findByRole('heading', { name: 'Lidl' })).toBeInTheDocument();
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
      'The camera only works over HTTPS. Open this page at its https:// address, or close this and enter the link.',
    );
    expect(loadQr).not.toHaveBeenCalled();
  });

  it.each([
    ['NotFoundError', 'No camera was found. Close this and enter the link.'],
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

it.each([
  ['bg', 'Отвори по връзка', 'Сканирай QR код', 'Насочи камерата към QR кода на магазин.', /^В този код няма магазин\./, /^Това беше код на списък, а не на магазин/],
  ['es', 'Abrir con enlace', 'Escanear un código', 'Apunta con la cámara al código QR de una tienda.', /^En ese código no hay ninguna tienda\./, /^Ese código era de una lista, no de una tienda/],
])('is worded in %s for a store', async (language, openStore, scan, aim, message, listInstead) => {
  localStorage.setItem(languageKey, language);
  const { user } = startApp('#/stores');
  await user.click(await screen.findByRole('button', { name: openStore }));
  await user.click(screen.getByRole('button', { name: scan }));
  expect(await screen.findByText(aim)).toBeInTheDocument();
  inView = [qr('https://elsewhere.example/')];
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  inView = [qr(`https://checkme.example/#/l/${otherListId}`)];
  expect(await screen.findByText(listInstead)).toBeInTheDocument();
});

it.each([
  ['bg', 'Отвори списък', 'Сканирай QR код', /^Това беше код на магазин, а не на списък/],
  ['es', 'Abrir lista', 'Escanear un código', /^Ese código era de una tienda, no de una lista/],
])("says in %s that a store's code was scanned for a list", async (language, openList, scan, storeInstead) => {
  localStorage.setItem(languageKey, language);
  const { user } = startApp(`#/l/${listId}`);
  await user.click(await screen.findByRole('button', { name: openList }));
  await user.click(screen.getByRole('button', { name: scan }));
  inView = [qr(`https://checkme.example/#/s/${storeId}`)];
  expect(await screen.findByText(storeInstead)).toBeInTheDocument();
});
