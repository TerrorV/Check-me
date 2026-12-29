// One camera for everything bought (CM-122): it reads barcodes all the time, and the shutter takes a photo. What a barcode
// ticks off, and what is asked about it: src/scan/scanToTick.test.tsx. The camera without barcodes: camera.test.tsx.
import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import type { InventoryResult, Capabilities, Recognition, RecognizedItem } from '../inventory/client';
import { inventorySettingsKey } from '../inventory/settings';
import type { DetectedCode } from '../scan/detector';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeInventoryApi, recognized, stockItem, type Answers } from '../test/fakeInventory';
import { preparePhoto } from './preparePhoto';

vi.mock('./preparePhoto', () => ({ preparePhoto: vi.fn() }));

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const milkCode = '4006381333931';
const eggsCode = '96385074';
const newCode = '9783161484100';
/** Printed on receipts and vouchers, never on a product. */
const receiptCodes = ['9801234567892', '9912345678909'];
const smaller = new Blob(['small'], { type: 'image/jpeg' });
const picked = new File(['from the gallery'], 'photo.jpg', { type: 'image/jpeg' });

const words = {
  en: {
    scan: 'Scan',
    hint: 'Show a barcode to tick it off, or take a photo of a product, a receipt or a cart.',
    unreadable: 'Barcodes cannot be read at the moment. Type the number, or take a photo.',
    onDevice: /Barcodes are read on this device, without a photo\.$/,
    take: 'Take a photo',
    privacy: 'What happens to the photo',
    type: 'Type a barcode number',
    number: 'Barcode number',
    ticked: 'Ticked off milk',
    undo: 'Undo milk',
    fresh: 'New barcode',
    which: 'Which item is this?',
    skip: 'Skip',
    check: 'Is this right?',
  },
  bg: {
    scan: 'Сканирай',
    hint: 'Покажи баркод, за да отметнеш продукта, или снимай продукт, касов бон или количка.',
    unreadable: 'В момента баркодовете не могат да се четат. Въведи номера или направи снимка.',
    onDevice: /Баркодовете се четат на това устройство, без снимка\.$/,
    take: 'Направи снимка',
    privacy: 'Какво става със снимката',
    type: 'Въведи номера на баркод',
    number: 'Баркод',
    ticked: 'Отметнато: milk',
    undo: 'Отмени: milk',
    fresh: 'Нов баркод',
    which: 'Кой продукт е това?',
    skip: 'Пропусни',
    check: 'Така ли е?',
  },
  es: {
    scan: 'Escanear',
    hint: 'Enseña un código de barras para tachar el producto, o haz una foto de un producto, un ticket o un carrito.',
    unreadable: 'Ahora no se pueden leer los códigos de barras. Escribe el número o haz una foto.',
    onDevice: /Los códigos de barras se leen en este dispositivo, sin foto\.$/,
    take: 'Hacer una foto',
    privacy: 'Qué pasa con la foto',
    type: 'Escribir el número del código',
    number: 'Código',
    ticked: 'Tachado: milk',
    undo: 'Deshacer: milk',
    fresh: 'Código nuevo',
    which: '¿Qué producto es?',
    skip: 'Omitir',
    check: '¿Es correcto?',
  },
} as const satisfies Record<Language, object>;

/** What the camera sees. */
let inView: DetectedCode[] = [];
const show = (...barcodes: string[]) => {
  inView = barcodes.map((rawValue) => ({ rawValue, format: rawValue.length === 8 ? 'ean_8' : 'ean_13' }));
};
const detect = vi.fn<() => Promise<DetectedCode[]>>();
/** Long enough for a few frames to be read. */
const someFrames = () => act(() => new Promise((resolve) => setTimeout(resolve, 500)));
const takePhoto = vi.fn<() => Promise<Blob>>();
/** The fields the browser was asked to open. */
const opened: string[] = [];

function onPhone() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)',
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
}

beforeAll(() => Promise.all([import('./PhotoTask'), loadLanguage('bg'), loadLanguage('es')]));

beforeEach(() => {
  show();
  opened.length = 0;
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(smaller);
  takePhoto.mockReset().mockImplementation(async () => new Blob(['a still'], { type: 'image/jpeg' }));
  detect.mockReset().mockImplementation(async () => inView);
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['ean_13', 'ean_8'];
      detect = detect;
    },
  );
  vi.stubGlobal(
    'ImageCapture',
    class {
      getPhotoCapabilities = async () => ({ imageWidth: { max: 4000 }, imageHeight: { max: 3000 } });
      takePhoto = takePhoto;
    },
  );
  const getUserMedia = async () => {
    const track = Object.assign(new EventTarget(), { stop: () => undefined, getCapabilities: () => ({}) });
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  URL.createObjectURL = () => 'blob:photo'; // jsdom has neither
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { configurable: true, writable: true, value: null });
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1920);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1440);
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
  Reflect.deleteProperty(navigator, 'userActivation');
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
  Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject');
});

let seq = 0;
function item(name: string, extra: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    name,
    state: 'outstanding',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...extra,
  };
}

const milk = () => item('milk', { barcode: milkCode });
const seeing = (...inPhoto: RecognizedItem[]) => new FakeInventoryApi({ capabilities: { recognition: true, modes: ['item', 'receipt', 'cart', 'auto'] }, inPhoto });

/** Opens the list and its camera; `api` null: this device knows no inventory. */
async function openScan(items: Item[], api: FakeInventoryApi | null = seeing(), language: Language = 'en') {
  localStorage.setItem(languageKey, language);
  if (api !== null) {
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  }
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const store = new MemoryListStore({ lists: [{ id: listId, items }] });
  // As in main.tsx: effects run twice.
  render(
    <StrictMode>
      <App store={store} inventoryApi={() => api as FakeInventoryApi} />
    </StrictMode>,
  );
  const user = userEvent.setup({ applyAccept: false });
  await user.click(await button(words[language].scan));
  return { store, user, api: api as FakeInventoryApi };
}

type User = ReturnType<typeof userEvent.setup>;
const button = (name: string) => screen.findByRole('button', { name });
const shutter = async (name: string = words.en.take) => {
  const found = await button(name);
  await waitFor(() => expect(found).toBeEnabled());
  return found;
};
const camera = () => screen.queryByLabelText('Camera picture');
const question = (name: string = words.en.which) => screen.findByRole('dialog', { name });
const queryQuestion = () => screen.queryByRole('dialog', { name: words.en.which });
const sheet = () => screen.findByRole('dialog', { name: 'Is this right?' });
/** The lines of the sheet as "x" (ticked) or "-" and their text. */
const lines = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole('checkbox')
    .map((line) => `${line.getAttribute('aria-checked') === 'true' ? 'x' : '-'} ${line.getAttribute('aria-label')}`);
const summary = (store: MemoryListStore) =>
  (store.getList()?.items ?? []).map((x) => [x.name, x.state, x.barcode].filter((part) => part !== undefined).join(' '));
const back = () => act(async () => window.history.back());
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

/** Ticks the milk off by its barcode. */
async function scanMilk() {
  show(milkCode);
  await screen.findByText('Ticked off milk');
  show();
}

describe.each(['en', 'bg', 'es'] as const)('in %s', (language) => {
  const w = words[language];

  it('ticks off by barcode, has a note for an unknown one, and takes the photo, all in one camera', async () => {
    const api = seeing(recognized('bread'));
    const { store, user } = await openScan([milk(), item('bread')], api, language);
    await shutter(w.take);
    const dialog = screen.getByRole('dialog', { name: w.scan });
    expect(within(dialog).getByRole('status')).toHaveTextContent(w.hint);
    await user.click(await button(w.privacy));
    expect(screen.getByText(w.onDevice)).toBeVisible();

    show(milkCode);
    expect(await screen.findByText(w.ticked)).toBeInTheDocument();
    expect(summary(store)[0]).toBe(`milk done ${milkCode}`);
    await user.click(await button(w.undo));
    await waitFor(() => expect(summary(store)[0]).toBe(`milk outstanding ${milkCode}`));

    show(newCode);
    await user.click(await button(w.fresh));
    await user.click(within(await question(w.which)).getByRole('button', { name: w.skip }));
    show();

    await user.click(await button(w.type));
    await user.type(within(await screen.findByRole('dialog', { name: w.type })).getByRole('textbox', { name: w.number }), `${milkCode}{Enter}`);
    // The tick of this barcode was undone, so it asks.
    await user.click(within(await question(w.which)).getByRole('button', { name: w.skip }));

    await user.click(await shutter(w.take));
    expect(await screen.findByRole('dialog', { name: w.check })).toBeInTheDocument();
    expect(api.recognitions).toHaveLength(1);
  });

  it('says that barcodes cannot be read here; the rest works', async () => {
    detect.mockRejectedValue(new Error('broken'));
    const { user } = await openScan([milk()], seeing(recognized('milk')), language);
    await shutter(w.take);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(w.unreadable), { timeout: 5000 });
    expect(await button(w.type)).toBeEnabled();
    await user.click(await shutter(w.take));
    expect(await screen.findByRole('dialog', { name: w.check })).toBeInTheDocument();
  });
});

describe('while somebody aims for a photo', () => {
  it('an unknown barcode opens no dialog, and asks nobody what it is before the note is tapped', async () => {
    const api = seeing();
    api.capabilities = { ...api.capabilities, productLookup: true };
    api.products = { [newCode]: { name: 'Jam', packQuantity: null, packUnit: null, source: 'inventory' } };
    const { store, user } = await openScan([item('bread')], api);
    show(newCode);
    const note = await button('New barcode');
    await someFrames();
    expect(queryQuestion()).not.toBeInTheDocument();
    expect(await shutter()).toBeEnabled();
    expect(api.calls).not.toContain('getProduct');
    await user.click(note);
    const dialog = await question();
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('Jam');
    expect(screen.queryByText('New barcode')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'bread' }));
    expect(await screen.findByText('Ticked off bread')).toBeInTheDocument();
    expect(summary(store)).toEqual([`bread done ${newCode}`]);
    expect(camera()).toBeInTheDocument();
  });

  it('the note goes away by itself', async () => {
    await openScan([item('bread')]);
    await shutter();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], shouldAdvanceTime: true });
    show(newCode);
    // The timer of the first frame may be a real one.
    await screen.findByRole('button', { name: 'New barcode' });
    show();
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    expect(screen.getByRole('button', { name: 'New barcode' })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(screen.queryByRole('button', { name: 'New barcode' })).not.toBeInTheDocument();
    expect(queryQuestion()).not.toBeInTheDocument();
  });

  it('the note says what is known: that it is ticked off already, or not on the list', async () => {
    const api = seeing();
    api.items = [stockItem(1, 'Eggs')];
    api.barcodes = { [eggsCode]: 1 };
    await openScan([item('milk', { barcode: milkCode, state: 'done' })], api);
    show(milkCode);
    expect(await button('“milk” is already ticked off.')).toBeInTheDocument();
    show(eggsCode);
    expect(await button('“Eggs” is not on the list.')).toBeInTheDocument();
  });

  it('nothing on a receipt or a voucher counts as a barcode', async () => {
    await openScan([milk()]);
    await shutter();
    show(...receiptCodes);
    await someFrames();
    expect(screen.queryByRole('button', { name: 'New barcode' })).not.toBeInTheDocument();
    show(receiptCodes[0], milkCode); // the product next to it does
    expect(await screen.findByText('Ticked off milk')).toBeInTheDocument();
  });

  it('Back closes a question or the field for the number first, then the camera', async () => {
    const { user } = await openScan([item('bread')]);
    show(newCode);
    await user.click(await button('New barcode'));
    await question();
    show();
    await back();
    await waitFor(() => expect(queryQuestion()).not.toBeInTheDocument());
    await user.click(await button('Type a barcode number'));
    await screen.findByRole('dialog', { name: 'Type a barcode number' });
    await back();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Type a barcode number' })).not.toBeInTheDocument());
    expect(camera()).toBeInTheDocument();
    await back();
    await closed();
  });

  it('a number that is typed is asked about at once', async () => {
    const { store, user } = await openScan([]);
    await user.click(await button('Type a barcode number'));
    const field = await screen.findByRole('textbox', { name: 'Barcode number' });
    expect(field).toHaveFocus();
    await user.type(field, `${newCode}{Enter}`);
    const dialog = await question();
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'jam{Enter}');
    expect(await screen.findByText('Ticked off jam')).toBeInTheDocument();
    expect(summary(store)).toEqual([`jam done ${newCode}`]);
  });
});

describe('no barcode counts', () => {
  it('while a photo is being taken or read', async () => {
    let give: (photo: Blob) => void = () => undefined;
    takePhoto.mockReturnValue(new Promise((resolve) => (give = resolve)));
    const api = seeing();
    let answer: (result: InventoryResult<Recognition>) => void = () => undefined;
    vi.spyOn(api, 'recognize').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { store, user } = await openScan([milk()], api);
    await user.click(await shutter());
    show(milkCode);
    await someFrames();
    expect(summary(store)).toEqual([`milk outstanding ${milkCode}`]);
    await act(async () => give(new Blob(['a still'])));
    await waitFor(() => expect(api.recognize).toHaveBeenCalled());
    await someFrames();
    expect(summary(store)).toEqual([`milk outstanding ${milkCode}`]);

    // Nothing was found; the camera reads again.
    await act(async () => answer({ ok: true, value: { items: [], answers: null } }));
    await user.click(await button('Another photo'));
    expect(await screen.findByText('Ticked off milk')).toBeInTheDocument();
  });

  it('that was still being looked up when the shutter was tapped', async () => {
    const api = seeing(recognized('bread'));
    let answer: (result: Awaited<ReturnType<FakeInventoryApi['getItemByBarcode']>>) => void = () => undefined;
    vi.spyOn(api, 'getItemByBarcode').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { store, user } = await openScan([item('eggs'), item('bread')], api);
    show(eggsCode);
    await screen.findByText('Looking the product up…');
    await user.click(await shutter());
    await sheet();
    await act(async () => answer({ ok: true, value: stockItem(1, 'Eggs') }));
    await someFrames();
    expect(summary(store)).toEqual(['eggs outstanding', 'bread outstanding']);
  });

  it('that the photo of a receipt shows', async () => {
    const api = seeing();
    const items = [recognized('bread', { barcode: milkCode }), recognized('jam', { barcode: eggsCode })];
    vi.spyOn(api, 'recognize').mockResolvedValue({ ok: true, value: { kind: 'receipt', items, answers: null } });
    const { store, user } = await openScan([milk(), item('bread')], api);
    await user.click(await shutter());
    expect(lines(await sheet())).toEqual(['x bread', 'x jam']); // and not the milk, which has that barcode
    await user.click(await button('Confirm (2)'));
    await closed();
    expect(summary(store)).toEqual([`milk outstanding ${milkCode}`, 'bread done', 'jam done']);
  });
});

describe('a product ticked off by its barcode is not counted again by the photo that follows', () => {
  const answering = (answers: Answers, ...inPhoto: RecognizedItem[]) => Object.assign(seeing(...inPhoto), { answers });
  const bread = recognized('bread');
  it.each([
    ['by its name', () => seeing(recognized('Milk', { quantity: 2, unit: 'pcs' }), bread), '- milk · 2 pcs'],
    ['by its barcode', () => seeing(recognized('Whole milk 3.5%', { barcode: milkCode }), bread), '- milk'],
    ['by the answer of the photo', () => answering({ milk: ['yes', 0], bread: ['yes', 1] }, recognized('Lidl Milbona 3.5%'), bread), '- milk'],
    [
      'also when the photo is not sure, under its own name then',
      () => answering({ milk: ['unsure', 0], bread: ['yes', 1] }, recognized('Lidl Milbona'), bread),
      '- Lidl Milbona',
    ],
  ])('%s', async (_, make, again) => {
    const api = make();
    const { store, user } = await openScan([milk(), item('bread')], api);
    await scanMilk();
    await user.click(await shutter());
    const dialog = await sheet();
    expect(lines(dialog).sort()).toEqual([again, 'x bread']);
    expect(api.recognitions[0].candidates).toEqual(['bread', 'milk']); // what is still to get comes first
    await user.click(await button('Confirm (1)'));
    await closed();
    expect(summary(store)).toEqual([`milk done ${milkCode}`, 'bread done']);
  });

  it('nor when the camera was closed in between', async () => {
    const { user } = await openScan([milk(), item('bread')], seeing(recognized('milk'), bread));
    await scanMilk();
    await user.click(await button('Close'));
    await closed();
    await user.click(await button('Scan'));
    await user.click(await shutter());
    const dialog = await sheet();
    expect(lines(dialog).sort()).toEqual(['- milk', 'x bread']);
    expect(dialog).toHaveTextContent('Already ticked off. Tick it here only if you bought it again.');
  });

  it('nor does it tick a similar thing that is still to get', async () => {
    const api = answering({ milk: ['yes', 0], 'oat milk': ['yes', 0] }, recognized('Milbona'));
    const { user } = await openScan([milk(), item('oat milk')], api);
    await scanMilk();
    await user.click(await shutter());
    expect(lines(await sheet()).filter((line) => line.startsWith('x'))).toEqual([]);
  });

  describe('but the numbers on a receipt say nothing about that', () => {
    const jam = recognized('jam', { barcode: milkCode });
    it.each([
      ['an item still to get', ['bread'], [recognized('bread', { barcode: milkCode }), recognized('jam')], ['x bread', 'x jam']],
      ['a product that is not on the list', [], [jam], ['x jam']],
      ['the product itself, by its name', [], [recognized('Milk', { barcode: eggsCode }), jam], ['- milk', 'x jam']],
    ])('%s', async (_, others, items, expected) => {
      const api = seeing();
      vi.spyOn(api, 'recognize').mockResolvedValue({ ok: true, value: { kind: 'receipt', items, answers: null } });
      const { store, user } = await openScan([milk(), ...others.map((name) => item(name))], api);
      await scanMilk();
      await user.click(await shutter());
      expect(lines(await sheet())).toEqual(expected);
      const bought = expected.filter((line) => line.startsWith('x')).map((line) => line.slice(2));
      await user.click(await button(`Confirm (${bought.length})`));
      await closed();
      expect(summary(store)).toEqual([`milk done ${milkCode}`, ...bought.map((name) => `${name} done`)]);
    });
  });

  it('but is after "Undo"', async () => {
    const api = seeing(recognized('milk'));
    const { user } = await openScan([milk()], api);
    await scanMilk();
    await user.click(await button('Undo milk'));
    await user.click(await shutter());
    expect(lines(await sheet())).toEqual(['x milk']);
    expect(api.recognitions[0].candidates).toEqual(['milk']);
  });
});

describe('something is missing for a photo', () => {
  it('barcodes work without, and the shutter leads to it before a photo is taken; from there it goes back to the camera', async () => {
    const { store, user } = await openScan([milk(), item('bread')], null);
    await scanMilk();
    expect(summary(store)[0]).toBe(`milk done ${milkCode}`);
    await user.click(await shutter());
    expect(await screen.findByLabelText('InventoryService address')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Scan a receipt or cart' })).toBeInTheDocument();
    expect(camera()).not.toBeInTheDocument();
    expect(takePhoto).not.toHaveBeenCalled();
    await user.click(await button('Cancel'));
    await shutter();
    show(newCode);
    expect(await button('New barcode')).toBeInTheDocument();
  });

  it('the shutter goes on to the photo when it is there now', async () => {
    const api = seeing(recognized('milk'));
    api.capabilities = { ...api.capabilities, recognition: false, modes: [] };
    const { user } = await openScan([milk()], api);
    await user.click(await shutter());
    expect(await screen.findByLabelText('Admin key')).toBeInTheDocument();
    api.capabilities = { ...api.capabilities, recognition: true, modes: ['auto'] };
    await user.click(await button('Try again'));
    await user.click(await shutter());
    expect(lines(await sheet())).toEqual(['x milk']);
  });

  it('a photo that is wanted before that is known waits for it, and no barcode counts meanwhile', async () => {
    const api = seeing(recognized('milk'));
    let answer: () => void = () => undefined;
    const { capabilities } = api;
    vi.spyOn(api, 'getCapabilities').mockReturnValue(
      new Promise<InventoryResult<Capabilities>>((resolve) => (answer = () => resolve({ ok: true, value: capabilities }))),
    );
    const { store, user } = await openScan([milk()], api);
    await user.click(await shutter());
    expect(await screen.findByText('One moment…')).toBeInTheDocument();
    show(milkCode);
    await someFrames();
    expect(takePhoto).not.toHaveBeenCalled();
    expect(summary(store)).toEqual([`milk outstanding ${milkCode}`]);
    await act(async () => answer());
    expect(lines(await sheet())).toEqual(['x milk']);
    expect(takePhoto).toHaveBeenCalledTimes(1);
  });
});

describe('on plain http', () => {
  beforeEach(() => {
    vi.stubGlobal('isSecureContext', false);
    onPhone();
  });
  const enter = async (user: User, barcode: string) => user.type(await screen.findByRole('textbox', { name: 'Barcode number' }), `${barcode}{Enter}`);

  it("has both ways in: the phone's camera for a photo, the number field for a barcode", async () => {
    const { store, user } = await openScan([milk(), item('bread')], seeing(recognized('bread'), recognized('milk')));
    await waitFor(() => expect(opened).toEqual(['Photo from the camera']));
    fireEvent(screen.getByLabelText('Photo from the camera'), new Event('cancel'));
    await enter(user, milkCode);
    expect(await screen.findByText('Ticked off milk')).toBeInTheDocument();
    await user.click(await button('Take a photo'));
    expect(opened).toHaveLength(2);
    await user.upload(screen.getByLabelText('Photo from the camera'), picked);
    expect(lines(await sheet()).sort()).toEqual(['- milk', 'x bread']);
    await user.click(await button('Confirm (1)'));
    await closed();
    expect(summary(store)).toEqual([`milk done ${milkCode}`, 'bread done']);
  });

  it('asks about an unknown number at once', async () => {
    const { user } = await openScan([item('bread')]);
    await enter(user, newCode);
    expect(await question()).toHaveTextContent('This product is new here.');
    await back();
    await waitFor(() => expect(queryQuestion()).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Scan' })).toBeInTheDocument();
  });

  it('takes numbers also when something is missing for a photo, and asks for that only when one is wanted', async () => {
    const { user } = await openScan([milk()], null);
    await enter(user, milkCode);
    expect(await screen.findByText('Ticked off milk')).toBeInTheDocument();
    expect(opened).toEqual([]);
    await user.click(await button('Take a photo'));
    expect(await screen.findByLabelText('InventoryService address')).toBeInTheDocument();
    expect(opened).toEqual([]);
  });
});
