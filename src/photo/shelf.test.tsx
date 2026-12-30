// Finding what is on the list on a photo of a shelf (CM-117). In the whole app with a fake InventoryService; what is
// missing before the first photo: photoTask.test.tsx.
import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { inventorySettingsKey } from '../inventory/settings';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeInventoryApi } from '../test/fakeInventory';
import { preparePhoto } from './preparePhoto';
import { placeWords } from './shelf';

vi.mock('./preparePhoto', { spy: true });

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const original = new File(['a large photo'], 'photo.jpg', { type: 'image/jpeg' });
const smaller = new Blob(['small'], { type: 'image/jpeg' });

let seq = 0;
function item(name: string, extra: Partial<Item> = {}): Item {
  seq += 1;
  return { id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`, name, state: 'outstanding', updatedAt: '2026-12-21T00:00:00.000Z', ...extra };
}

const box = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2 });
const left = box(0.1, 0.2, 0.3, 0.4);
const right = box(0.6, 0.2, 0.7, 0.4);
const low = box(0.4, 0.6, 0.65, 0.8);

/** Milk is on it twice, and something that may be the bread. */
const shelf: FakeInventoryApi['onShelf'] = {
  milk: { answer: 'yes', seen: null, boxes: [left, right] },
  bread: { answer: 'unsure', seen: 'Rye loaf', boxes: [low] },
};

interface Setup {
  /** The server takes pictures of what is looked for. */
  readonly takesPictures?: boolean;
  /** The items with a picture; what it shows is the item's name. */
  readonly pictured?: readonly Item[];
}

async function openApp(listItems: Item[], onShelf: FakeInventoryApi['onShelf'] = shelf, { takesPictures = false, pictured = [] }: Setup = {}) {
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const store = new MemoryListStore({ lists: [{ id: listId, items: listItems }] });
  for (const { id, name } of pictured) {
    await store.setPicture(id, new Blob([name], { type: 'image/jpeg' }), listId);
  }
  const api = new FakeInventoryApi({ capabilities: { recognition: true, modes: ['shelf'], pictures: takesPictures } });
  api.onShelf = onShelf;
  // As in main.tsx: effects run twice.
  render(
    <StrictMode>
      <App store={store} inventoryApi={() => api} />
    </StrictMode>,
  );
  return { api, store, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

async function openShelf(listItems: Item[], onShelf?: FakeInventoryApi['onShelf'], setup?: Setup) {
  const opened = await openApp(listItems, onShelf, setup);
  await opened.user.click(await screen.findByRole('button', { name: 'Find on the shelf' }));
  await screen.findByLabelText('Photo from the camera');
  return opened;
}

const take = (user: User) => user.upload(screen.getByLabelText('Photo from the camera'), original);
const photo = () => screen.findByRole('group', { name: 'Photo of the shelf' });
const picture = async () => (await photo()).querySelector('img') as HTMLImageElement;
const marks = async () => within(await photo()).getAllByRole('button').map((mark) => mark.getAttribute('aria-label'));
const mark = async (name: string) => within(await photo()).getByRole('button', { name });
const names = () => within(screen.getByRole('list', { name: 'Seen on the photo' }));
const nameButton = (name: string, number: number) => names().getByRole('button', { name: `Show ${name} on the photo, number ${number}` });
const tick = (name: string) => names().getByRole('checkbox', { name });
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const back = async () => act(async () => window.history.back());
const question = () => screen.findByRole('alertdialog', { name: 'Discard this photo?' });
const states = (store: MemoryListStore) => (store.getList()?.items ?? []).map((x) => `${x.name} ${x.state}`);

const firstMilk = 'Number 1: milk, mark 1 of 2';
const secondMilk = 'Number 1: milk, mark 2 of 2';
const theBread = 'Number 2: bread, not sure';

/** The photos that are shown, by the address they have; one that was let go of is not among them. */
const urls = new Map<string, unknown>();

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => Promise.all([import('./PhotoTask'), loadLanguage('bg'), loadLanguage('es')]));

beforeEach(() => {
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(smaller);
  urls.clear();
  // jsdom has neither.
  let made = 0;
  URL.createObjectURL = (blob) => {
    made += 1;
    urls.set(`blob:${made}`, blob);
    return `blob:${made}`;
  };
  URL.revokeObjectURL = (url) => void urls.delete(url);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

describe('what was found', () => {
  it('has a numbered mark in every place, with a name for a screen reader, and the names below', async () => {
    const { api, store, user } = await openShelf([item('eggs'), item('milk', { quantity: 2, unit: 'l' }), item('bread'), item('jam', { state: 'done' })]);
    await take(user);
    expect(await marks()).toEqual([firstMilk, secondMilk, theBread]);
    expect(api.recognitions).toHaveLength(1);
    expect(api.recognitions[0]).toMatchObject({ mode: 'shelf', candidates: ['eggs', 'milk', 'bread'], language: 'en' });
    expect((await mark(secondMilk)).style).toMatchObject({ left: '60%', top: '20%', height: '20%' });
    expect(parseFloat((await mark(secondMilk)).style.width)).toBeCloseTo(10);

    expect(screen.getByText('2 products from your list are marked.')).toBeInTheDocument();
    expect(screen.getByText('There may be more in places without a mark.')).toBeInTheDocument();
    expect(names().getAllByRole('checkbox').map((x) => x.getAttribute('aria-label'))).toEqual(['milk', 'bread']);
    expect(nameButton('milk', 1)).toHaveTextContent('milk · 2 l');
    expect(nameButton('milk', 1)).toHaveAccessibleDescription('2 marks on the photo');
    expect(nameButton('bread', 2)).toHaveAccessibleDescription('Not sure about this one. In the photo: Rye loaf');
    expect(screen.getByText('Not seen here: eggs.')).toBeInTheDocument();
    // It ticks nothing by itself.
    expect(states(store)).toEqual(['eggs outstanding', 'milk outstanding', 'bread outstanding', 'jam done']);
  });

  it('does not depend on colour: an unsure one has a question mark, a ticked one a tick', async () => {
    const { user } = await openShelf([item('milk'), item('bread')]);
    await take(user);
    expect(await mark(firstMilk)).toHaveTextContent(/^1$/);
    expect(await mark(theBread)).toHaveTextContent(/^2\?$/);
    expect(await mark(theBread)).toHaveStyle({ borderStyle: 'dashed' });
    expect(nameButton('bread', 2)).toHaveTextContent(/^2\?bread/);
    await user.click(tick('bread'));
    expect(await mark(`${theBread}, ticked off`)).toHaveTextContent('2? ✓');
  });

  it('is brought into view by a tap on its name, one mark after the other', async () => {
    const { user } = await openShelf([item('milk'), item('bread')]);
    await take(user);
    const frame = await photo();
    const inside = (await picture()).parentElement as HTMLElement;
    // jsdom has no layout: a photo of 1000 by 2000 in a frame of 400 by 300.
    for (const [element, sizes] of [
      [inside, { offsetLeft: 0, offsetTop: 0, offsetWidth: 1000, offsetHeight: 2000 }],
      [frame, { clientWidth: 400, clientHeight: 300 }],
    ] as const) {
      for (const [name, value] of Object.entries(sizes)) {
        Object.defineProperty(element, name, { configurable: true, value });
      }
    }
    const isAt = (x: number, y: number) => {
      expect(frame.scrollLeft).toBeCloseTo(x);
      expect(frame.scrollTop).toBeCloseTo(y);
    };
    await user.click(nameButton('milk', 1));
    isAt(200 - 200, 600 - 150);
    expect(nameButton('milk', 1)).toHaveAttribute('aria-pressed', 'true');
    await user.click(nameButton('milk', 1));
    isAt(650 - 200, 600 - 150);
    await user.click(nameButton('milk', 1));
    isAt(0, 450);
    await user.click(nameButton('bread', 2));
    isAt(525 - 200, 1400 - 150);
    expect(await mark(theBread)).toHaveAttribute('aria-pressed', 'true');
    expect(await mark(firstMilk)).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the name of a mark that is tapped', async () => {
    const { user } = await openShelf([item('milk'), item('bread')]);
    await take(user);
    await user.click(await mark(theBread));
    expect(nameButton('bread', 2)).toHaveAttribute('aria-pressed', 'true');
    expect(nameButton('milk', 1)).toHaveAttribute('aria-pressed', 'false');
  });

  it('can be looked at larger, and smaller again', async () => {
    const { user } = await openShelf([item('milk')]);
    await take(user);
    const inside = (await picture()).parentElement as HTMLElement;
    const [larger, smallerButton] = ['larger', 'smaller'].map((how) => screen.getByRole('button', { name: `Make the photo ${how}` }));
    const width = () => inside.style.width;
    expect(smallerButton).toBeDisabled();
    const all = width();
    await user.click(larger);
    await user.click(larger);
    expect(width()).toMatch(/\b4 \*|\* 4\b/);
    expect(larger).toBeDisabled();
    // The marks are placed in parts of the photo, so they grow with it.
    expect((await mark(firstMilk)).parentElement).toBe(inside);
    await user.click(smallerButton);
    expect(width()).toMatch(/\b2 \*|\* 2\b/);
    await user.click(smallerButton);
    expect(width()).toBe(all);
  });

  it('has one mark for two things of the list in the same place', async () => {
    const { user } = await openShelf([item('milk'), item('oat milk')], {
      milk: { answer: 'yes', seen: null, boxes: [left] },
      'oat milk': { answer: 'unsure', seen: null, boxes: [left] },
    });
    await take(user);
    expect(await marks()).toEqual(['Number 1: milk; Number 2: oat milk, not sure']);
    expect(await mark('Number 1: milk; Number 2: oat milk, not sure')).toHaveTextContent('1, 2?');
  });

  it('fits a photo that the camera has turned: the marks are on the photo as it was sent', async () => {
    vi.mocked(preparePhoto).mockReset(); // the real one
    const upright = new Blob(['upright'], { type: 'image/jpeg' });
    // A browser turns a photo by what the camera has noted, also when it is drawn: 4000 by 3000 is upright here.
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        naturalWidth = 3000;
        naturalHeight = 4000;
        decode = async () => undefined;
      },
    );
    const drawn = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawn as unknown as null);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(upright));

    const { api, user } = await openShelf([item('milk')]);
    await take(user);
    const image = await picture();
    // At least 2000 pixels on the longer side.
    expect(drawn.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1536, 2048);
    expect(api.recognitions[0].photo).toBe(upright);
    expect(urls.get(image.getAttribute('src') as string)).toBe(upright);
    Object.defineProperties(image, { naturalWidth: { value: 1536 }, naturalHeight: { value: 2048 } });
    fireEvent.load(image);
    expect(image.parentElement?.style.width).toContain('33.75vh'); // three quarters of the 45 it may be high
    expect((await mark(firstMilk)).style).toMatchObject({ left: '10%', top: '20%' });
  });
});

describe('ticking off', () => {
  it('is done right there, and can be taken back', async () => {
    const { store, user } = await openShelf([item('milk'), item('bread')]);
    await take(user);
    await photo();
    await user.click(tick('milk'));
    expect(tick('milk')).toHaveAttribute('aria-checked', 'true');
    expect(await marks()).toEqual([`${firstMilk}, ticked off`, `${secondMilk}, ticked off`, theBread]);
    expect(states(store)).toEqual(['milk done', 'bread outstanding']);
    await user.click(tick('milk'));
    expect(states(store)).toEqual(['milk outstanding', 'bread outstanding']);
  });

  it('leaves what is ticked off out of the next photo, which takes the place of this one', async () => {
    const { api, user } = await openShelf([item('milk'), item('bread'), item('eggs')]);
    await take(user);
    await photo();
    await user.click(tick('milk'));
    expect(screen.getByRole('button', { name: 'Another photo' })).toBeEnabled();
    const opened = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    await user.click(screen.getByRole('button', { name: 'Another photo' }));
    expect(opened).toHaveBeenCalledTimes(1);
    opened.mockRestore();
    expect(await photo()).toBeInTheDocument(); // until there is another
    await take(user);
    await waitFor(async () => expect(await marks()).toEqual(['Number 1: bread, not sure']));
    expect(api.recognitions[1].candidates).toEqual(['bread', 'eggs']);
    expect(screen.getByText('Not seen here: eggs.')).toBeInTheDocument();
    expect(urls.size).toBe(1);
  });

  it('ends when everything is ticked off', async () => {
    const { user } = await openShelf([item('milk')]);
    await take(user);
    await photo();
    await user.click(tick('milk'));
    expect(screen.queryByRole('button', { name: 'Another photo' })).not.toBeInTheDocument();
    await back(); // nothing is lost, so there is no question
    await closed();
  });

  it('is not possible for what was removed from the list meanwhile', async () => {
    const milk = item('milk');
    const { store, user } = await openShelf([milk, item('bread')]);
    await take(user);
    await photo();
    await act(async () => void (await store.remove(milk.id)));
    expect(tick('milk')).toBeDisabled();
  });
});

describe('what was not found', () => {
  const others = ['eggs', 'jam', 'rice', 'salt', 'tea'];

  it.each([
    [4, 'Not seen here: eggs, jam, rice, and salt.'],
    [5, 'Not seen here: eggs, jam, rice, and 2 more.'],
  ])('is one short line, also for %i names', async (count, text) => {
    const { user } = await openShelf([item('milk'), ...others.slice(0, count).map((name) => item(name))]);
    await take(user);
    await photo();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('has no line when everything was found', async () => {
    const { user } = await openShelf([item('milk'), item('bread')]);
    await take(user);
    await photo();
    expect(screen.queryByText(/^Not seen here/)).not.toBeInTheDocument();
  });

  it('is said when it is everything, with the way to another photo', async () => {
    const { user } = await openShelf([item('eggs')]);
    await take(user);
    const nothing = /^Nothing from your list was seen on this photo\./;
    expect(await screen.findByText(nothing)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Photo of the shelf' })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/shop/i);
    expect(screen.getByRole('button', { name: 'Another photo' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await closed();
  });
});

it('sends no photo when nothing is left on the list', async () => {
  await openShelf([item('milk', { state: 'done' })]);
  expect(screen.getByText('Nothing is left to get on this list, so there is nothing to look for.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Take a photo' })).not.toBeInTheDocument();
});

it('says what is happening, and can be stopped', async () => {
  const { api, user } = await openShelf([item('milk'), item('bread')]);
  vi.spyOn(api, 'recognize').mockImplementation(() => new Promise(() => undefined));
  await take(user);
  expect(await screen.findByText('Looking for 2 products on the shelf… This takes about 10 seconds.')).toBeInTheDocument();
  const signal = vi.mocked(api.recognize).mock.calls[0][4];
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await closed();
  expect(signal?.aborted).toBe(true);
});

it('says what went wrong, and sends the same photo once more', async () => {
  const { api, user } = await openShelf([item('milk')]);
  api.failNext.set('recognize', { ok: false, status: 504 });
  await take(user);
  await user.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await marks()).toEqual([firstMilk, secondMilk]);
  expect(api.recognitions.map((x) => x.photo)).toEqual([smaller, smaller]);
});

describe('the pictures of the items', () => {
  const sizes = { maxSide: 400, maxBytes: 204_800 };
  const same: FakeInventoryApi['onShelf'][string] = { answer: 'yes', seen: null, boxes: [{ ...left, pack: 'same' }] };
  const other: FakeInventoryApi['onShelf'][string] = { answer: 'yes', seen: 'Crunchy nut', boxes: [low] };
  const theMilk = 'Number 1: milk, This is the one';
  const anotherMuesli = 'Number 2: Another kind of: muesli';
  /** What was sent with the last photo: the position of the name, and what the picture shows. */
  const sent = async (api: FakeInventoryApi) =>
    Promise.all((api.recognitions.at(-1)?.pictures ?? []).map(async ({ index, picture: sentPicture }) => `${index} ${await sentPicture.text()}`));

  beforeEach(() => {
    vi.mocked(preparePhoto).mockImplementation(async (file, size, part) =>
      size === undefined ? smaller : new Blob([part === undefined ? await file.text() : 'a part'], { type: 'image/jpeg' }),
    );
  });

  it('go along, made smaller: of the first 12 to get that have one', async () => {
    const all = Array.from({ length: 16 }, (_, i) => item(`x${i}`, i === 2 ? { state: 'done' } : {}));
    const { api, user } = await openShelf(all, { x5: same }, { takesPictures: true, pictured: all.filter((_, i) => i !== 0) });
    await take(user);
    await photo();
    expect(api.recognitions[0].candidates).toHaveLength(15);
    // By the position among the names that were sent: x2 is ticked off, x0 has no picture.
    expect(await sent(api)).toEqual(['1 x1', '2 x3', '3 x4', '4 x5', '5 x6', '6 x7', '7 x8', '8 x9', '9 x10', '10 x11', '11 x12', '12 x13']);
    expect(vi.mocked(preparePhoto).mock.calls.filter(([, size]) => size?.maxSide === 400)).toHaveLength(12);
    expect(preparePhoto).toHaveBeenCalledWith(expect.anything(), expect.objectContaining(sizes));
  });

  it('do not go to a server that does not take them, and nothing else is there', async () => {
    const milk = item('milk');
    const { api, user } = await openShelf([milk, item('bread')], undefined, { pictured: [milk] });
    await take(user);
    expect(await marks()).toEqual([firstMilk, secondMilk, theBread]);
    expect(api.recognitions[0].pictures).toEqual([]);
    expect(preparePhoto).toHaveBeenCalledTimes(1);
    await user.click(tick('bread'));
    expect(screen.queryByRole('button', { name: 'Keep a picture of it' })).not.toBeInTheDocument();
  });

  it('that cannot be loaded, read or made small enough are left out, and are tried again with the next photo', async () => {
    const [milk, bread, tea, jam] = ['milk', 'bread', 'tea', 'jam'].map((name) => item(name));
    const setup = { takesPictures: true, pictured: [milk, bread, tea, jam] };
    vi.mocked(preparePhoto).mockImplementation(async (file, size) => {
      const text = size === undefined ? '' : await file.text();
      return size === undefined ? smaller : text === 'tea' ? null : new Blob([text === 'jam' ? 'x'.repeat(204_801) : text]);
    });
    const { loadPicture } = MemoryListStore.prototype;
    let isAway = true;
    vi.spyOn(MemoryListStore.prototype, 'loadPicture').mockImplementation(function (this: MemoryListStore, id) {
      const isBread = this.getList()?.items.some((x) => x.name === 'bread' && x.picture === id);
      return isBread && isAway ? Promise.resolve({ state: 'unavailable' }) : loadPicture.call(this, id);
    });
    const { api, user } = await openShelf([milk, bread, tea, jam], { milk: same }, setup);
    await take(user);
    await photo();
    expect(await sent(api)).toEqual(['0 milk']);
    isAway = false;
    await take(user);
    await waitFor(() => expect(api.recognitions).toHaveLength(2));
    await photo();
    expect(await sent(api)).toEqual(['0 milk', '1 bread']);
  });

  it('tell the pack itself from another of its kind, in words and by the shape of the mark', async () => {
    const [milk, muesli, bread] = ['milk', 'muesli', 'bread'].map((name) => item(name));
    const { user } = await openShelf([milk, muesli, bread], { milk: same, muesli: { ...other, boxes: [right] }, bread: shelf.bread }, { takesPictures: true, pictured: [milk, muesli] });
    await take(user);
    expect(await marks()).toEqual([theMilk, anotherMuesli, 'Number 3: bread, not sure']);
    expect(await mark(theMilk)).toHaveTextContent('1 ★ This is the one');
    expect(await mark(theMilk)).toHaveStyle({ borderStyle: 'double', borderRadius: '16px' });
    expect(await mark(anotherMuesli)).toHaveTextContent('2 Another kind of: muesli');
    expect(await mark(anotherMuesli)).toHaveStyle({ borderStyle: 'solid', borderRadius: '6px' });
    expect(await mark('Number 3: bread, not sure')).toHaveTextContent(/^3\?$/);
    expect(nameButton('milk', 1)).toHaveTextContent(/^1 ★milk/);
    expect(nameButton('milk', 1)).toHaveAccessibleDescription('This is the one');
    expect(nameButton('muesli', 2)).toHaveAccessibleDescription('Only another kind was seen here, not the pack in your picture. In the photo: Crunchy nut');
    expect(screen.getByText('3 products from your list are marked.')).toBeInTheDocument();
    await user.click(tick('milk'));
    expect(await mark(`${theMilk}, ticked off`)).toHaveTextContent('1 ✓ ★ This is the one');
  });

  it('say so at the top when only others were found', async () => {
    const muesli = item('muesli');
    const { user } = await openShelf([muesli, item('milk')], { muesli: other }, { takesPictures: true, pictured: [muesli] });
    await take(user);
    expect(await marks()).toEqual(['Number 1: Another kind of: muesli']);
    expect(screen.getByText('None of the packs in your pictures was seen here, only others of the kind.')).toBeInTheDocument();
  });

  it('share a mark in the same place, and one that is not certain says that as well', async () => {
    const [milk, muesli] = ['milk', 'muesli'].map((name) => item(name));
    const { user } = await openShelf(
      [milk, muesli],
      { milk: { ...same, answer: 'unsure', boxes: [{ ...left, pack: 'same' }, { ...right, pack: 'other' }] }, muesli: { ...other, boxes: [left] } },
      { takesPictures: true, pictured: [milk, muesli] },
    );
    await take(user);
    const name = 'Number 1: milk, This is the one, not sure; Number 2: Another kind of: muesli';
    expect(await marks()).toEqual([name]); // where the pack is, other places do not count
    expect(await mark(name)).toHaveTextContent('1? ★ This is the one2 Another kind of: muesli');
  });

  describe('can come from the photo', () => {
    const keep = () => screen.queryByRole('button', { name: 'Keep a picture of it' });
    const pictureOf = async (store: MemoryListStore, name: string) => {
      const id = store.getList()?.items.find((x) => x.name === name)?.picture;
      const loaded = id === undefined ? null : await store.loadPicture(id);
      return loaded?.state === 'ready' ? loaded.picture.text() : null;
    };

    it('for one that has none, once it is ticked off, on a tap only, and undone', async () => {
      const muesli = item('muesli');
      const { store, user } = await openShelf([item('milk'), muesli], { milk: shelf.milk, muesli: same }, { takesPictures: true, pictured: [muesli] });
      await take(user);
      await photo();
      expect(keep()).not.toBeInTheDocument();
      await user.click(tick('muesli'));
      expect(keep()).not.toBeInTheDocument(); // it has one
      await user.click(tick('milk'));
      expect(keep()).toHaveAccessibleDescription('milk');
      expect(await pictureOf(store, 'milk')).toBeNull();

      await user.click(keep() as HTMLElement);
      expect(await screen.findByText('The picture of milk is saved.')).toBeInTheDocument();
      expect(keep()).not.toBeInTheDocument();
      expect(await pictureOf(store, 'milk')).toBe('a part');
      // Of the photo as the camera had it, a little more than the first mark, as large as any picture of an item.
      const [photoUsed, size, part] = vi.mocked(preparePhoto).mock.calls.at(-1) as Parameters<typeof preparePhoto>;
      expect([photoUsed, size?.maxSide]).toEqual([original, 1280]);
      expect([part?.x1, part?.y1, part?.x2, part?.y2].map((x) => x?.toFixed(3))).toEqual(['0.092', '0.192', '0.308', '0.408']);

      await user.click(screen.getByRole('button', { name: 'Undo' }));
      expect(await screen.findByText('The last change to the picture of milk is undone.')).toBeInTheDocument();
      expect(await pictureOf(store, 'milk')).toBeNull();
      expect(keep()).toBeInTheDocument();
      expect(states(store)).toEqual(['milk done', 'muesli done']);
    });

    it('and is of the mark that was tapped last', async () => {
      const { user } = await openShelf([item('milk')], shelf, { takesPictures: true });
      await take(user);
      await photo();
      await user.click(tick('milk'));
      await user.click(await mark(`${secondMilk}, ticked off`));
      await user.click(keep() as HTMLElement);
      await screen.findByText('The picture of milk is saved.');
      expect(vi.mocked(preparePhoto).mock.calls.at(-1)?.[2]?.x1).toBeCloseTo(0.596);
    });
  });
});

describe('the photo', () => {
  it('is let go of when the screen is closed', async () => {
    const { user } = await openShelf([item('milk')]);
    await take(user);
    await photo();
    expect([...urls.values()]).toEqual([smaller]);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await closed();
    expect(urls.size).toBe(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it('is not lost by a tap beside it, and Back asks while something found is not ticked off', async () => {
    const { store, user } = await openShelf([item('milk'), item('bread')]);
    await take(user);
    await photo();
    await user.click(tick('milk'));
    await user.click(document.querySelector('.MuiDialog-container') as HTMLElement);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await back();
    await user.click(within(await question()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await photo();
    await user.keyboard('{Escape}');
    expect(await screen.findByText('You would have to take it again. What you have ticked off stays ticked off.')).toBeInTheDocument();
    await user.click(within(await question()).getByRole('button', { name: 'Discard' }));
    await closed();
    expect(states(store)).toEqual(['milk done', 'bread outstanding']);
    expect(window.location.hash).toBe(`#/l/${listId}`);
  });

  it('that was cut off by a reload is asked for again, for a shelf', async () => {
    const { user } = await openShelf([item('milk')]);
    await user.click(screen.getByRole('button', { name: 'Take a photo' }));
    cleanup();
    await openApp([item('milk')]);
    expect(await screen.findByText(/^The photo did not arrive, because the page was loaded again meanwhile\./)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Find on the shelf' })).toBeInTheDocument();
    await take(user);
    await photo();
    expect(sessionStorage).toHaveLength(0);
  });
});

describe.each([
  [
    'bg',
    {
      open: 'Намери на рафта',
      camera: 'Снимка от камерата',
      photo: 'Снимка на рафта',
      marks: ['Номер 1: мляко, отбелязано място 1 от 2', 'Номер 1: мляко, отбелязано място 2 от 2', 'Номер 2: хляб, не е сигурно'],
      found: 'Отбелязани са 2 продукта от списъка.',
      packs: ['Номер 1: мляко, Точно това е', 'Номер 2: Друг вид: хляб'],
      same: '1 ★ Точно това е',
      onlyOther: 'Тук се вижда само друг вид, а не опаковката от твоята снимка.',
      foundOther: 'Тук не се вижда нито една от опаковките от твоите снимки, само други от същия вид.',
      keep: 'Запази снимка',
      kept: 'Снимката на яйца е запазена.',
      notSeen: 'Тук не се вижда: яйца, сол, ориз и още 2.',
    },
  ],
  [
    'es',
    {
      open: 'Buscar en el estante',
      camera: 'Foto de la cámara',
      photo: 'Foto del estante',
      marks: ['Número 1: мляко, marca 1 de 2', 'Número 1: мляко, marca 2 de 2', 'Número 2: хляб, no es seguro'],
      found: 'Están marcados 2 productos de tu lista.',
      packs: ['Número 1: мляко, Es este', 'Número 2: Otro tipo de: хляб'],
      same: '1 ★ Es este',
      onlyOther: 'Aquí solo se ve otro tipo, no el envase de tu foto.',
      foundOther: 'Aquí no se ve ningún envase de tus fotos, solo otros del mismo tipo.',
      keep: 'Guardar una foto',
      kept: 'La foto de яйца está guardada.',
      notSeen: 'Aquí no se ve: яйца, сол, ориз y 2 más.',
    },
  ],
] as const)('in %s', (language, words) => {
  it('words the marks and what was not seen', async () => {
    localStorage.setItem(languageKey, language);
    const { user } = await openApp(['мляко', 'хляб', 'яйца', 'сол', 'ориз', 'чай', 'кафе'].map((name) => item(name)), { мляко: shelf.milk, хляб: shelf.bread });
    await user.click(await screen.findByRole('button', { name: words.open }));
    await user.upload(await screen.findByLabelText(words.camera), original);
    const frame = await screen.findByRole('group', { name: words.photo });
    expect(within(frame).getAllByRole('button').map((x) => x.getAttribute('aria-label'))).toEqual(words.marks);
    expect(screen.getByText(words.found)).toBeInTheDocument();
    expect(screen.getByText(words.notSeen)).toBeInTheDocument();
  });

  it('words what the pictures of the items are for', async () => {
    localStorage.setItem(languageKey, language);
    const [milk, bread, eggs] = ['мляко', 'хляб', 'яйца'].map((name) => item(name));
    const boxes = [{ ...left, pack: 'same' as const }];
    const { user } = await openApp(
      [milk, bread, eggs],
      { мляко: { answer: 'yes', seen: null, boxes }, хляб: { answer: 'yes', seen: null, boxes: [low] }, яйца: { answer: 'yes', seen: null, boxes: [right] } },
      { takesPictures: true, pictured: [milk, bread] },
    );
    await user.click(await screen.findByRole('button', { name: words.open }));
    await user.upload(await screen.findByLabelText(words.camera), original);
    const frame = within(await screen.findByRole('group', { name: words.photo }));
    expect(frame.getAllByRole('button').slice(0, 2).map((x) => x.getAttribute('aria-label'))).toEqual(words.packs);
    expect(frame.getByRole('button', { name: words.packs[0] })).toHaveTextContent(words.same);
    expect(screen.getByText(words.onlyOther)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'яйца' }));
    await user.click(screen.getByRole('button', { name: words.keep }));
    expect(await screen.findByText(words.kept)).toBeInTheDocument();
  });

  it('words that only others were found', async () => {
    localStorage.setItem(languageKey, language);
    const bread = item('хляб');
    const { user } = await openApp([bread], { хляб: { answer: 'yes', seen: null, boxes: [low] } }, { takesPictures: true, pictured: [bread] });
    await user.click(await screen.findByRole('button', { name: words.open }));
    await user.upload(await screen.findByLabelText(words.camera), original);
    expect(await screen.findByText(words.foundOther)).toBeInTheDocument();
  });
});

it.each([
  ['up to the right edge', box(0.4, 0.6, 0.65, 0.8), [left, right], { isLeft: true, room: 0.6 }],
  ['up to the next mark beside it', left, [left, right, low], { isLeft: true, room: 0.5 }],
  ['in two lines when that one is close', left, [box(0.3, 0.25, 0.4, 0.4)], { isLeft: true, room: 0.35 }],
  ['to the left near the right edge', box(0.8, 0.2, 0.95, 0.4), [left, low], { isLeft: false, room: 0.65 }],
])('has room for the words on a mark: %s', (_, place, others, expected) => {
  const { isLeft, room } = placeWords(place, others);
  expect({ isLeft, room: Number(room.toFixed(3)) }).toEqual(expected);
});
