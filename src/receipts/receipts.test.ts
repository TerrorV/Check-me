// What was paid (CM-128): amounts, days, the fiscal QR code, and receipts on their way to the household. The receipts are made up.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLanguage } from '../i18n/load';
import type { InventoryFailure, ReceiptRequest } from '../inventory/client';
import { FakeInventoryApi } from '../test/fakeInventory';
import { daysSince, isReceiptDay } from './day';
import { findFiscalCode, parseFiscalCode } from './fiscalCode';
import { keepsPrices, writeKeepsPrices } from './keepsPrices';
import { moneyInput, moneyText, parseMoney, sumOf } from './money';
import { ReceiptOutbox, type ReceiptOutboxOptions } from './ReceiptOutbox';
import { MemoryReceiptsDb, openReceiptsDb } from './receiptsDb';

const now = new Date(2026, 11, 30, 10);

describe('an amount', () => {
  it.each([
    ['2.5', 2.5],
    ['29,75', 29.75],
    [' 0 ', 0],
    ['1000000', 1_000_000],
    ['', null],
    ['1000000.01', undefined],
    ['1.234', undefined],
    ['-1', undefined],
    ['1.', undefined],
    ['two', undefined],
  ])('typed as "%s" is %s', (typed, amount) => {
    expect(parseMoney(typed)).toBe(amount);
  });

  it('adds up in cents', () => {
    expect(sumOf([0.1, 0.2])).toBe(0.3);
    expect(sumOf([1.15, 2.2, 4.35])).toBe(7.7);
    expect(sumOf([])).toBe(0);
  });

  it.each([
    ['en', '1,029.50 EUR', '1029.50'],
    ['bg', '1029,50 EUR', '1029,50'],
    ['es', '1029,50 EUR', '1029,50'],
  ] as const)('is written the way of the language: %s', async (language, text, input) => {
    const texts = await loadLanguage(language);
    expect(moneyText(1029.5, 'EUR', texts)).toBe(text.replace(' ', ' '));
    expect(moneyInput(1029.5, texts)).toBe(input);
    expect(moneyInput(undefined, texts)).toBe('');
  });
});

it.each([
  ['2026-12-30', true],
  ['2026-12-31', true],
  ['2027-01-01', false],
  ['2026-02-29', false],
  ['2026-13-01', false],
  ['1999-12-31', false],
  ['30.12.2026', false],
  ['', false],
])('%s can be the day of a receipt: %s', (day, expected) => {
  expect(isReceiptDay(day, now)).toBe(expected);
});

it('counts days by the calendar, not by hours', () => {
  expect(daysSince('2026-12-29', new Date(2026, 11, 30, 0, 5))).toBe(1);
  expect(daysSince('2026-03-28', new Date(2026, 2, 30, 1))).toBe(2); // the clocks change in between
});

describe('a fiscal QR code', () => {
  const code = '02345678*0001234*2026-12-29*18:05:59*29.75';

  it('says which receipt it is, its day and its total', () => {
    expect(parseFiscalCode(` ${code}\n`, now)).toEqual({ id: code, day: '2026-12-29', total: 29.75 });
    expect(parseFiscalCode('1*2*2026-12-29*00:00:00*5', now)?.total).toBe(5);
  });

  it.each([
    'https://shop.example/receipt/29.75',
    'https://suf.example/v/?vl=A0VCQUFBQUFB*1234*2026-12-29*18:05:59*29.75',
    'V0;123;Kassenbeleg-V1;Beleg^29.75_0.00_0.00_0.00_0.00^29.75:Bar;12;34;2026-12-29T18:05:59.000Z',
    '02345678*0001234*2026-12-29*18:05:59',
    `${code}*7`,
    '02345678*0001234*29.12.2026*18:05:59*29.75',
    '02345678*0001234*2026-02-30*18:05:59*29.75',
    '02345678*0001234*2027-01-05*18:05:59*29.75',
    '02345678*0001234*2026-12-29*24:05:59*29.75',
    '02345678*0001234*2026-12-29*18:05:59*29,75',
    '02345678*0001234*2026-12-29*18:05:59*-29.75',
    '02345678*0001234*2026-12-29*18:05:59*29.755',
    '02345678*0001234*2026-12-29*18:05:59*2000000.00',
    'FM345678*0001234*2026-12-29*18:05:59*29.75',
    '',
  ])('is no fiscal code, and is ignored: "%s"', (text) => {
    expect(parseFiscalCode(text, now)).toBeNull();
    expect(findFiscalCode([text, code], now)?.id).toBe(code);
  });

  it('is not taken from a photo of two receipts', () => {
    expect(findFiscalCode([code, code], now)?.id).toBe(code);
    expect(findFiscalCode([code, code.replace('1234', '1235')], now)).toBeNull();
    expect(findFiscalCode([], now)).toBeNull();
  });
});

it('remembers for each household whether it keeps prices', () => {
  expect(keepsPrices('home')).toBe(true);
  writeKeepsPrices('home', false);
  writeKeepsPrices('home', false);
  expect([keepsPrices('home'), keepsPrices('work')]).toEqual([false, true]);
  writeKeepsPrices('home', true);
  expect(keepsPrices('home')).toBe(true);
  localStorage.setItem('checkme.noPrices', 'broken');
  expect(keepsPrices('home')).toBe(true);
});

describe('a receipt on its way', () => {
  const receipt: ReceiptRequest = { shop: 'dm', day: '2026-12-29', currency: 'EUR', total: 29.75, lines: [{ name: 'Soap', paid: 29.75 }] };
  const offline: InventoryFailure = { ok: false, status: 0 };
  const boxes: ReceiptOutbox[] = [];
  let connectivity: EventTarget;
  let api: FakeInventoryApi;
  let retries: (() => void)[];

  beforeEach(() => {
    connectivity = new EventTarget();
    api = new FakeInventoryApi({ receipt: {} });
    retries = [];
  });
  afterEach(async () => {
    vi.useRealTimers();
    await Promise.all(boxes.splice(0).map((box) => box.abandon()));
  });

  function open(options: Partial<ReceiptOutboxOptions> = {}): ReceiptOutbox {
    const box = new ReceiptOutbox({
      db: Promise.resolve(new MemoryReceiptsDb()),
      apiOf: (place) => (place === 'home' ? api : null),
      connectivity,
      setTimer: (run) => {
        retries.push(run);
        return () => {};
      },
      log: () => {},
      ...options,
    });
    boxes.push(box);
    return box;
  }
  const told = (box: ReceiptOutbox, state: string) => vi.waitFor(() => expect(box.getNotice()?.state).toBe(state));
  const keys = () => new Set(api.receiptCalls.map((call) => call.idempotencyKey));

  it('is saved and leaves this device; "Undo" takes it away again', async () => {
    const box = open();
    await box.save('home', receipt);
    await told(box, 'saved');
    expect(api.receipts?.map((x) => x.request)).toEqual([receipt]);
    expect(await box.unsent()).toBe(0);

    await box.undo();
    expect(box.getNotice()?.state).toBe('undone');
    await vi.waitFor(async () => expect(await box.unsent()).toBe(0));
    expect(api.receipts).toEqual([]);
    expect(api.receiptCalls).toHaveLength(1);
    await box.undo(); // there is nothing left to undo
    expect(api.calls.filter((x) => x === 'deleteReceipt')).toHaveLength(1);
  });

  it('waits without a connection, and goes out once when there is one', async () => {
    const box = open();
    api.failNext.set('createReceipt', offline);
    await box.save('home', receipt);
    await told(box, 'waiting');
    expect(await box.unsent()).toBe(1);
    box.dismissNotice();
    api.failNext.set('createReceipt', offline);
    retries.at(-1)?.();
    await vi.waitFor(() => expect(retries).toHaveLength(2));
    expect(box.getNotice()).toBeNull(); // said once

    connectivity.dispatchEvent(new Event('online'));
    await told(box, 'saved');
    expect(api.receipts).toHaveLength(1);
    expect(keys().size).toBe(1);
  });

  it('is saved once although the answer to it was lost', async () => {
    const box = open();
    api.loseNext.add('createReceipt');
    await box.save('home', receipt);
    await told(box, 'waiting');
    connectivity.dispatchEvent(new Event('online'));
    await told(box, 'saved');
    expect(api.receiptCalls).toHaveLength(2);
    expect(keys().size).toBe(1);
    expect(api.receipts).toHaveLength(1);
  });

  it.each([
    ['never arrived', 'failNext'],
    ['arrived without anybody hearing', 'loseNext'],
  ] as const)('that %s is gone after "Undo", with the next connection', async (_, how) => {
    const box = open();
    if (how === 'failNext') {
      api.failNext.set('createReceipt', offline);
    } else {
      api.loseNext.add('createReceipt');
    }
    await box.save('home', receipt);
    await told(box, 'waiting');
    api.failNext.set('createReceipt', offline);
    await box.undo();
    await vi.waitFor(() => expect(retries.length).toBeGreaterThan(1));
    expect(await box.unsent()).toBe(1);
    api.loseNext.add('deleteReceipt');
    connectivity.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(retries).toHaveLength(3));
    connectivity.dispatchEvent(new Event('online')); // the answer to the deletion was lost too: nothing is saved again
    await vi.waitFor(async () => expect(await box.unsent()).toBe(0));
    expect(api.receipts).toEqual([]);
    expect(box.getNotice()?.state).toBe('undone');
  });

  it('is not sent at all when it was undone while there was no way to the inventory', async () => {
    let way: FakeInventoryApi | null = null;
    vi.useFakeTimers();
    const box = open({ apiOf: () => way });
    await box.save('home', receipt);
    expect(box.getNotice()).toBeNull();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(box.getNotice()?.state).toBe('waiting');
    await box.undo();
    way = api;
    await box.sync();
    expect([api.receiptCalls, await box.unsent()]).toEqual([[], 0]);
  });

  it('says after a while that it waits, when there is no answer at all', async () => {
    vi.useFakeTimers();
    vi.spyOn(api, 'createReceipt').mockReturnValue(new Promise(() => {}));
    const box = open();
    await box.save('home', receipt);
    await vi.advanceTimersByTimeAsync(3_900);
    expect(box.getNotice()).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(box.getNotice()?.state).toBe('waiting');
    boxes.length = 0; // this call never ends
  });

  it('that the household has already is not saved again, and says since when and by whom', async () => {
    const fiscal = { ...receipt, fiscalId: '1*2*2026-12-29*10:00:00*29.75' };
    const box = open({ owner: 'me' });
    await box.save('home', fiscal);
    await told(box, 'saved');
    await box.save('home', fiscal);
    await told(box, 'exists');
    expect(box.getNotice()).toMatchObject({ savedAt: api.receipts?.[0].savedAt, byOther: false });
    api.receipts = api.receipts?.map((x) => ({ ...x, memberId: 'somebody' }));
    await box.save('home', fiscal);
    await vi.waitFor(() => expect(box.getNotice()?.byOther).toBe(true));
    expect(api.receipts).toHaveLength(1);
    expect(await box.unsent()).toBe(0);
    await box.undo(); // not of what somebody else saved
    expect(api.calls).not.toContain('deleteReceipt');
  });

  it.each([
    { status: 400, title: 'Bad.' },
    { status: 404, code: 'not_found' },
    { status: 409, code: 'idempotency-key-conflict' },
  ])('that the server never takes does not wait for ever: %o', async (failure) => {
    const box = open();
    api.failNext.set('createReceipt', { ok: false, ...failure });
    await box.save('home', receipt);
    await told(box, 'refused');
    expect(await box.unsent()).toBe(0);
    expect(retries).toEqual([]);
  });

  it.each([401, 403, 404, 408, 429, 500, 503])('waits after an answer %i', async (status) => {
    const box = open();
    api.failNext.set('createReceipt', { ok: false, status });
    await box.save('home', receipt);
    await told(box, 'waiting');
    expect(await box.unsent()).toBe(1);
  });

  it('outlives the page, and goes with its household', async () => {
    const first = open({ db: openReceiptsDb('receipts-test') });
    api.failNext.set('createReceipt', offline);
    await first.save('home', receipt);
    await told(first, 'waiting');
    await first.save('elsewhere', receipt);
    await first.abandon();

    const second = open({ db: openReceiptsDb('receipts-test') });
    await told(second, 'saved');
    expect(keys().size).toBe(1);
    expect(await second.unsent()).toBe(1);
    await second.forget('home');
    expect(await second.unsent()).toBe(1);
    await second.forget('elsewhere');
    expect(await second.unsent()).toBe(0);
  });

  it('is sent by one tab, and undone in one also counts in the other', async () => {
    const [one, two] = [open({ db: openReceiptsDb('receipts-tabs') }), open({ db: openReceiptsDb('receipts-tabs') })];
    await Promise.all([one.sync(), two.sync()]); // what they look for on start
    api.failNext.set('createReceipt', offline);
    await one.save('home', receipt);
    await told(one, 'waiting');
    await two.sync();
    expect(api.receipts).toHaveLength(1);
    await one.undo();
    await vi.waitFor(() => expect(api.receipts).toEqual([]));
    await Promise.all([one.sync(), two.sync()]);
    expect([await two.unsent(), api.receipts]).toEqual([0, []]);
  });

  describe('when its database is closed', () => {
    /** As another tab does when its account signs out there. */
    const remove = (name: string) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });

    it('still counts for this page, and nothing fails', async () => {
      const box = open({ db: openReceiptsDb('receipts-closed') });
      api.failNext.set('createReceipt', offline);
      await box.save('home', receipt);
      await told(box, 'waiting');
      await box.abandon();
      expect(await box.unsent()).toBe(1);
      await box.sync();
      await box.undo();
      expect(box.getNotice()?.state).toBe('waiting'); // nothing says that it is undone
      await expect(box.save('home', receipt)).rejects.toThrow(); // it is not stored, and must not seem to be
      expect(api.receipts).toEqual([]);
    });

    it('stores what the user did just before: "Undo"', async () => {
      const box = open({ db: openReceiptsDb('receipts-closing') });
      await box.save('home', receipt);
      await told(box, 'saved');
      const undone = box.undo();
      await box.abandon();
      await undone;
      const next = open({ db: openReceiptsDb('receipts-closing') });
      await vi.waitFor(async () => expect(await next.unsent()).toBe(0));
      expect(api.receipts).toEqual([]);
    });

    it('stores what the user did just before: a receipt', async () => {
      const box = open({ db: openReceiptsDb('receipts-closing-save') });
      const saved = box.save('home', receipt);
      await box.abandon();
      await saved;
      open({ db: openReceiptsDb('receipts-closing-save') });
      await vi.waitFor(() => expect(api.receipts).toHaveLength(1));
    });

    it('by another tab, it is counted and undone all the same', async () => {
      const box = open({ db: openReceiptsDb('receipts-deleted') });
      api.loseNext.add('createReceipt');
      await box.save('home', receipt);
      await told(box, 'waiting');
      expect(api.receipts).toHaveLength(1);
      await remove('receipts-deleted');
      expect(await box.unsent()).toBe(1);
      await box.undo();
      expect(box.getNotice()?.state).toBe('undone');
      await vi.waitFor(() => expect(api.receipts).toEqual([]));
      expect(await box.unsent()).toBe(0);
    });
  });

  it('is counted although the database cannot be read, and that is logged', async () => {
    const db = new MemoryReceiptsDb();
    const log = vi.fn();
    const box = open({ db: Promise.resolve(db), log });
    api.failNext.set('createReceipt', offline);
    await box.save('home', receipt);
    await told(box, 'waiting');
    vi.spyOn(db, 'all').mockRejectedValue(new Error('UnknownError'));
    expect(await box.unsent()).toBe(1);
    expect(log).toHaveBeenCalled();
    await expect(box.forget('home')).rejects.toThrow('UnknownError'); // it is still there
  });

  it('is still sent from a device that has no room for it', async () => {
    const full = new MemoryReceiptsDb();
    vi.spyOn(full, 'put').mockRejectedValue(new Error('QuotaExceededError'));
    const box = open({ db: Promise.resolve(full) });
    await box.save('home', receipt);
    await told(box, 'saved');
    expect(api.receipts).toHaveLength(1);
  });
});
