// How long a photo of a shelf waits for the pictures of the items (CM-133); what goes along: shelf.test.tsx.
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryListStore } from '../store/MemoryListStore';
import { ListStoreProvider } from '../store/StoreContext';
import type { Item, LoadedPicture } from '../store/types';
import { preparePhoto } from './preparePhoto';
import { useShelfPictures } from './useShelfPictures';

vi.mock('./preparePhoto', { spy: true });

const item = (n: number): Item => ({ id: `${n}`, name: `item ${n}`, state: 'outstanding', picture: `picture-${n}`, updatedAt: '2026-12-30T00:00:00.000Z' });
const small = new Blob(['small'], { type: 'image/jpeg' });

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(small);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(load: (id: string) => Promise<LoadedPicture>, wanted: readonly Item[] | null) {
  const store = new MemoryListStore();
  const loadPicture = vi.spyOn(store, 'loadPicture').mockImplementation(load);
  const wrapper = ({ children }: { readonly children: ReactNode }) => <ListStoreProvider store={store}>{children}</ListStoreProvider>;
  const { result } = renderHook(() => useShelfPictures(wanted), { wrapper });
  return { picturesOf: result.current, loadPicture };
}

it('goes on without a picture that takes too long, and with it once it is there', async () => {
  let arrive: (loaded: LoadedPicture) => void = () => undefined;
  const slow = new Promise<LoadedPicture>((resolve) => (arrive = resolve));
  const items = [item(1), item(2)];
  const { picturesOf, loadPicture } = setup((id) => (id === 'picture-1' ? slow : Promise.resolve({ state: 'ready', picture: small })), items);
  let isDone = false;
  const first = picturesOf(items).finally(() => (isDone = true));
  await vi.advanceTimersByTimeAsync(3_900);
  expect(isDone).toBe(false);
  await vi.advanceTimersByTimeAsync(200);
  expect(await first).toEqual([{ index: 1, picture: small }]);
  arrive({ state: 'ready', picture: small });
  expect(await picturesOf(items)).toEqual([{ index: 0, picture: small }, { index: 1, picture: small }]);
  // Each was asked for before there was a photo, and only once.
  expect(loadPicture.mock.calls).toEqual([['picture-1'], ['picture-2']]);
  expect(vi.getTimerCount()).toBe(0);
});

it('asks for nothing where no pictures can go along, and gets over one that fails', async () => {
  expect(setup(() => Promise.reject(new Error('closed')), null).loadPicture).not.toHaveBeenCalled();
  expect(await setup(() => Promise.reject(new Error('closed')), [item(1)]).picturesOf([item(1)])).toEqual([]);
});
