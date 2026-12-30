// Sales on their way to the server: each counted once whatever happens to the connection, in the order they were made.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countWaiting } from '../../account/accountStorage';
import type { InventoryFailure, Sale } from '../../inventory/client';
import { FakeInventoryApi, stockItem } from '../../test/fakeInventory';
import { SalesDb, type SoldLine } from './salesDb';
import { SalesOutbox } from './SalesOutbox';

const offline: InventoryFailure = { ok: false, status: 0 };
const place = 'bakery';
const roll = (quantity: number): SoldLine[] => [{ itemId: 1, quantity, unit: 'pcs', name: 'Roll' }];

let api: FakeInventoryApi;
let name = '';
let run = 0;
const opened: SalesOutbox[] = [];
/** Runs what waits for the next try. */
let retry: (() => void) | null = null;

function open(options: { readonly patienceMs?: number; readonly apiOf?: (place: string) => FakeInventoryApi | null } = {}) {
  const outbox = new SalesOutbox({
    db: new SalesDb(name),
    owner: 'ana',
    apiOf: () => api,
    connectivity: null,
    setTimer: (again) => {
      retry = again;
      return () => {
        retry = null;
      };
    },
    ...options,
  });
  opened.push(outbox);
  return outbox;
}
const amount = (): number => api.items[0].amount;
const again = async (outbox: SalesOutbox): Promise<void> => {
  retry?.();
  await outbox.sync();
};

beforeEach(() => {
  run += 1;
  name = `checkme-sales@test-${run}`;
  api = new FakeInventoryApi({ items: [stockItem(1, 'Roll', { amount: 10 })] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => {
  await Promise.all(opened.splice(0).map((outbox) => outbox.close()));
  vi.restoreAllMocks();
});

describe('with a connection', () => {
  it('sends a sale at once and keeps nothing', async () => {
    const outbox = open();
    const heard = vi.fn();
    outbox.onSent(heard);
    const outcome = await outbox.record('a', place, roll(2), false);
    expect(outcome).toMatchObject({ kind: 'sent', sale: { items: [{ name: 'Roll', quantity: 2 }] } });
    expect(heard).toHaveBeenCalledOnce();
    expect(amount()).toBe(8);
    await vi.waitFor(() => expect(outbox.getState()).toMatchObject({ sales: [], awaited: new Set() }));
  });

  it('asks whoever stands there when the stock is short, and records nothing', async () => {
    const outbox = open();
    expect(await outbox.record('a', place, roll(12), false)).toEqual({ kind: 'short', shortfalls: [{ itemId: 1, baseUnit: 'pcs', available: 10, required: 12 }] });
    expect(api.sales).toEqual([]);
    expect(await countWaiting(`test-${run}`)).toBe(0);
    // They say that it was sold all the same.
    expect(await outbox.record('b', place, roll(12), true)).toMatchObject({ kind: 'sent', sale: { missing: [{ quantity: 2 }] } });
    expect(api.sales).toHaveLength(1);
  });

  it('gives back what the server refuses for good, and goes on with the next', async () => {
    const outbox = open();
    const gone = outbox.record('a', place, [{ itemId: 9, quantity: 1, unit: 'pcs', name: 'Gone' }], false);
    const next = outbox.record('b', place, roll(1), false);
    expect(await gone).toMatchObject({ kind: 'refused', failure: { status: 400 } });
    expect(await next).toMatchObject({ kind: 'sent' });
  });
});

describe('without a connection', () => {
  it('keeps them, also when the page is closed, and sends them in the order they were made', async () => {
    const first = open();
    api.failNext.set('createSale', offline);
    expect(await first.record('a', place, roll(1), false)).toEqual({ kind: 'waiting' });
    api.failNext.set('createSale', offline);
    expect(await first.record('b', place, roll(2), false)).toEqual({ kind: 'waiting' });
    api.failNext.set('createSale', offline);
    expect(await first.record('c', place, roll(3), false)).toEqual({ kind: 'waiting' });
    expect(api.sold.map(({ idempotencyKey }) => idempotencyKey)).toEqual(['a', 'a', 'a']); // never one past another
    expect(await countWaiting(`test-${run}`)).toBe(3);
    await first.close();

    const next = open();
    await next.sync();
    expect(api.sales.map(({ items }) => items[0].quantity)).toEqual([3, 2, 1]); // newest first
    expect(amount()).toBe(4);
    expect(next.getState().sales).toEqual([]);
  });

  it('counts one whose answer was lost only once', async () => {
    const outbox = open();
    api.loseNext.add('createSale');
    expect(await outbox.record('a', place, roll(2), false)).toEqual({ kind: 'waiting' });
    expect(amount()).toBe(8); // it did arrive
    await again(outbox);
    expect(api.sales).toHaveLength(1);
    expect(amount()).toBe(8);
    expect(outbox.getState().sales).toEqual([]);
  });

  it.each([401, 403, 404, 408, 429, 502])('does not take a %s from something on the way for an answer', async (status) => {
    const outbox = open();
    api.failNext.set('createSale', { ok: false, status });
    expect(await outbox.record('a', place, roll(2), false)).toEqual({ kind: 'waiting' });
    expect(outbox.getState().problems.get(place)).toMatchObject({ status });
    await again(outbox);
    expect(api.sales).toHaveLength(1);
    expect(outbox.getState().problems.size).toBe(0);
  });

  it('records one that turns out short later, once and with what was missing: it was sold', async () => {
    const outbox = open();
    const heard: Sale[] = [];
    outbox.onSent((_, sale) => heard.push(sale));
    api.failNext.set('createSale', offline);
    await outbox.record('a', place, roll(12), false);
    api.failNext.set('createSale', offline);
    await outbox.record('b', place, roll(1), false);
    await again(outbox);
    expect(heard.map(({ missing }) => missing)).toEqual([[{ itemId: 1, quantity: 2, unit: 'pcs' }], [{ itemId: 1, quantity: 1, unit: 'pcs' }]]);
    expect(api.sales).toHaveLength(2);
    // The same sale with another body has a key of its own, which stays the same too.
    const [, , plain, short] = api.sold;
    expect(plain).toMatchObject({ idempotencyKey: 'a', request: { recordShort: false } });
    expect(short.request.recordShort).toBe(true);
    expect(short.idempotencyKey).not.toBe('a');
  });

  it('keeps the key of a short one when its answer is lost', async () => {
    const outbox = open();
    api.failNext.set('createSale', offline);
    await outbox.record('a', place, roll(12), false);
    const createSale = api.createSale.bind(api);
    vi.spyOn(api, 'createSale').mockImplementation((request, key) => {
      if (request.recordShort && api.sales.length === 0) {
        api.loseNext.add('createSale');
      }
      return createSale(request, key);
    });
    await again(outbox);
    await again(outbox);
    expect(api.sales).toHaveLength(1);
    expect(new Set(api.sold.filter(({ request }) => request.recordShort).map((x) => x.idempotencyKey)).size).toBe(1);
  });

  it('sets aside what the server refuses then, and sends the rest', async () => {
    const outbox = open();
    api.failNext.set('createSale', offline);
    await outbox.record('a', place, [{ itemId: 9, quantity: 1, unit: 'pcs', name: 'Gone' }], false);
    api.failNext.set('createSale', offline);
    await outbox.record('b', place, roll(1), false);
    await again(outbox);
    expect(api.sales).toHaveLength(1);
    expect(outbox.getState().sales).toMatchObject([{ id: 'a', refusal: { status: 400 } }]);
    await outbox.remove('a');
    expect(outbox.getState().sales).toEqual([]);
  });

  it('does not keep anybody waiting for a server that says nothing, and still counts it once', async () => {
    const outbox = open({ patienceMs: 20 });
    let answer = (): void => {};
    const createSale = api.createSale.bind(api);
    vi.spyOn(api, 'createSale').mockImplementationOnce(async (request, key) => {
      await new Promise<void>((resolve) => {
        answer = resolve;
      });
      return createSale(request, key);
    });
    expect(await outbox.record('a', place, roll(12), false)).toEqual({ kind: 'waiting' });
    answer();
    await outbox.sync();
    // The answer "short" came when nobody was asked any more.
    expect(api.sales).toMatchObject([{ missing: [{ quantity: 2 }] }]);
  });

  it('sends nothing for a business the user does not belong to, and keeps it', async () => {
    const outbox = open({ apiOf: (of) => (of === place ? api : null) });
    expect(await outbox.record('a', 'other', roll(1), false)).toEqual({ kind: 'waiting' });
    expect(await outbox.record('b', place, roll(2), false)).toMatchObject({ kind: 'sent' }); // it does not hold up the others
    await vi.waitFor(() => expect(outbox.getState().sales.map(({ id }) => id)).toEqual(['a']));
  });
});

describe('undo', () => {
  const undoWaiting = async (loses: boolean): Promise<SalesOutbox> => {
    const outbox = open();
    if (loses) {
      api.loseNext.add('createSale');
    } else {
      api.failNext.set('createSale', offline);
    }
    await outbox.record('a', place, roll(2), false);
    expect(await outbox.undo('a')).toBe(true);
    await again(outbox);
    return outbox;
  };

  it.each([
    ['that never arrived', false],
    ['whose answer was lost', true],
  ])('takes back one %s: the server ends without it', async (_, loses) => {
    const outbox = await undoWaiting(loses);
    expect(amount()).toBe(10);
    expect(api.sales.filter(({ undoneAt }) => undoneAt === null)).toEqual([]);
    expect(outbox.getState().sales).toEqual([]);
  });

  it('never sends one that was not tried', async () => {
    const outbox = open();
    api.failNext.set('createSale', offline);
    await outbox.record('a', place, roll(1), false);
    api.failNext.set('createSale', offline);
    await outbox.record('b', place, roll(2), false);
    await outbox.undo('b');
    await again(outbox);
    expect(api.sold.some(({ idempotencyKey }) => idempotencyKey === 'b')).toBe(false);
    expect(amount()).toBe(9);
  });

  it('says that one is at the server already', async () => {
    const outbox = open();
    await outbox.record('a', place, roll(1), false);
    expect(await outbox.undo('a')).toBe(false);
  });

  it('tries again to take it back, and says when the server never does', async () => {
    const outbox = open();
    api.loseNext.add('createSale');
    await outbox.record('a', place, roll(2), false);
    api.failNext.set('undoSale', offline);
    await outbox.undo('a');
    await vi.waitFor(() => expect(outbox.getState().problems.get(place)).toMatchObject({ status: 0 }));
    api.failNext.set('undoSale', { ok: false, status: 403, title: 'Staff cannot do this.', code: 'owner_or_member_only' });
    await again(outbox);
    expect(outbox.getState().sales).toMatchObject([{ id: 'a', isUndone: true, refusal: { status: 403 } }]);
  });
});

it('lets the page on which it was sold ask first, when another one is open', async () => {
  const [here, there] = [open(), open()];
  const createSale = api.createSale.bind(api);
  vi.spyOn(api, 'createSale').mockImplementationOnce(async (request, key) => {
    await there.sync(); // the other page looks at the same queue meanwhile
    return createSale(request, key);
  });
  const outcome = await here.record('a', place, roll(12), false);
  expect(outcome.kind).toBe('short');
  expect(api.sales).toEqual([]);
});

it('keeps them on the page where the browser stores nothing', async () => {
  vi.stubGlobal('indexedDB', undefined);
  try {
    const outbox = open();
    api.failNext.set('createSale', offline);
    expect(await outbox.record('a', place, roll(2), false)).toEqual({ kind: 'waiting' });
    expect(outbox.inMemory).toBe(1);
    await again(outbox);
    expect(amount()).toBe(8);
  } finally {
    vi.unstubAllGlobals();
  }
});
