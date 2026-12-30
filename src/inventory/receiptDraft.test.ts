// Putting a saved receipt right (CM-129): what is sent, what is wrong, and "How much is in a pack?". The receipts are made up.
import { beforeAll, describe, expect, it } from 'vitest';
import { loadLanguage } from '../i18n/load';
import type { Texts } from '../i18n/messages';
import { stockItem } from '../test/fakeInventory';
import type { Unit } from '../store/types';
import type { Receipt, ReceiptLine } from './insightsClient';
import { askedOf, emptyPack, missingAmount, readPack } from './packSize';
import { checkReceipt, contentOf, differentSum, draftOf, linkedTo, packQuestion, toRequest, type ReceiptDraft } from './receiptDraft';

const flour = stockItem(1, 'Flour', { baseUnit: 'g' });
const milk = stockItem(2, 'Milk', { baseUnit: 'l' });
const eggs = stockItem(3, 'Eggs');
const items = [flour, milk, eggs];

const line = (id: number, extra: Partial<ReceiptLine> = {}): ReceiptLine => ({
  ...{ id, name: `LINE ${id}`, quantity: null, unit: null, paid: null, itemId: null, listId: null, sourceItemId: null },
  ...extra,
});
const receipt: Receipt = {
  ...{ id: 9, shop: 'dm', day: '2026-12-28', currency: 'EUR', total: 5.5, fiscalId: 'x*1' },
  lines: [line(1, { paid: 1.5, quantity: 2, unit: 'pcs', itemId: 1 }), line(2, { paid: 4, listId: 'a', sourceItemId: 'b' })],
};

let texts: Texts;
beforeAll(async () => {
  texts = await loadLanguage('es'); // with a comma
});

const draft = (change: Partial<ReceiptDraft> = {}): ReceiptDraft => ({ ...draftOf(receipt, texts), ...change });
const withLine = (index: number, change: object): ReceiptDraft => draft({ lines: draft().lines.map((x, i) => (i === index ? { ...x, ...change } : x)) });
const checked = (typed: ReceiptDraft) => checkReceipt(typed, receipt, items, texts);

describe('a receipt that is put right', () => {
  it('shows amounts as the language writes them, and sends nothing when nothing changed', () => {
    expect(draft()).toMatchObject({ shop: 'dm', total: '5,50', lines: [{ price: '1,50', quantity: '2' }, { price: '4,00', quantity: '' }] });
    expect(checked(draft())).toEqual({ edit: { change: null, sizes: [] } });
    expect(contentOf(withLine(1, { price: '4,00 ', unit: 'kg' }))).toBe(contentOf(draft()));
  });

  it('sends only what changed, and names what is taken away', () => {
    expect(checked(draft({ shop: ' ', day: '2026-12-27', total: '6' }))).toEqual({ edit: { change: { shop: '', day: '2026-12-27', total: 6 }, sizes: [] } });
    expect(checked(withLine(0, { price: '', quantity: '', itemId: 3 }))).toEqual({
      edit: { change: { lines: [{ id: 1, itemId: 3, clear: ['quantity', 'unit', 'paid'] }] }, sizes: [] },
    });
  });

  it('says what is wrong at each field, and sends nothing', () => {
    const typed = { ...withLine(1, { price: '1,234', quantity: '0' }), day: '2099-01-01', total: '' };
    expect(checked(typed)).toEqual({ problems: { day: true, total: true, lines: new Map([[2, { price: true, quantity: 'amount.tooSmall' }]]) } });
    // The day it has may stay, whatever it is.
    const early = { ...receipt, day: '1999-01-01' };
    expect(checkReceipt({ ...draftOf(early, texts), total: '7' }, early, items, texts)).toEqual({ edit: { change: { total: 7 }, sizes: [] } });
  });

  it('says when the prices add up to something else', () => {
    expect(differentSum(draft())).toBeNull();
    expect(differentSum(draft({ total: '5,00' }))).toEqual({ sum: 5.5, total: 5 });
    expect(differentSum(draft({ total: 'x' }))).toBeNull();
  });

  it('is saved again as it was', () => {
    expect(toRequest(receipt)).toEqual({
      ...{ shop: 'dm', day: '2026-12-28', currency: 'EUR', total: 5.5, fiscalId: 'x*1' },
      lines: [{ name: 'LINE 1', quantity: 2, unit: 'pcs', paid: 1.5, itemId: 1 }, { name: 'LINE 2', paid: 4, listId: 'a', sourceItemId: 'b' }],
    });
    expect(toRequest({ ...receipt, shop: null, fiscalId: null, lines: [] })).toEqual({ day: '2026-12-28', currency: 'EUR', total: 5.5, lines: [] });
  });
});

describe('“How much is in a pack?”', () => {
  it('is asked of a line with a price whose amount does not fit the item', () => {
    expect(packQuestion(draft().lines[0], items)).toMatchObject({ key: '1 pcs', asked: 'pcs' });
    expect(packQuestion(draft().lines[1], items)).toBeNull(); // no item
    expect(packQuestion({ ...draft().lines[1], itemId: 1 }, items)).toMatchObject({ asked: 'pcs' }); // one of it
    expect(packQuestion({ ...draft().lines[1], itemId: 3 }, items)).toBeNull();
    expect(packQuestion({ ...draft().lines[0], price: '' }, items)).toBeNull();
    expect([askedOf({ quantity: 1, unit: 'l' }, flour), askedOf({ quantity: 300, unit: 'g' }, milk), askedOf({ quantity: 1, unit: 'kg' }, flour)]).toEqual(['l', 'kg', null]);
  });

  it('keeps the answer for the item, once for two lines, and says that these were packs', () => {
    const typed = { ...draft({ packs: { '1 pcs': { quantity: '0,5', unit: 'kg' } } }), lines: draft().lines.map((x) => ({ ...x, itemId: 1 })) };
    expect(checked(typed)).toEqual({
      edit: { change: { lines: [{ id: 2, itemId: 1, quantity: 1, unit: 'pcs' }] }, sizes: [{ itemId: 1, size: { unit: 'pcs', unitAmount: 1, baseAmount: 500 } }] },
    });
    // Nobody has to answer; half an answer is none.
    expect(checked({ ...typed, packs: {} })).toMatchObject({ edit: { change: { lines: [{ id: 2, itemId: 1 }] }, sizes: [] } });
    expect(checked({ ...typed, packs: { '1 pcs': { quantity: '500', unit: null } } })).toMatchObject({ problems: { lines: { size: 2 } } });
  });

  it('takes no unit for granted where there is a choice', () => {
    expect([emptyPack(flour).unit, emptyPack(eggs).unit]).toEqual([null, 'pcs']);
  });

  it.each<[Unit, string, Unit, object]>([
    ['g', '500', 'g', { unitAmount: 1, baseAmount: 500 }],
    ['g', '1,5', 'kg', { unitAmount: 1, baseAmount: 1500 }],
    ['kg', '250', 'g', { unitAmount: 1, baseAmount: 0.25 }],
    ['kg', '0,5', 'g', { unitAmount: 1000, baseAmount: 0.5 }],
    ['pcs', '10', 'pcs', { unitAmount: 1, baseAmount: 10 }],
  ])('in %s: a pack of %s %s', (baseUnit, quantity, unit, size) => {
    expect(readPack('pcs', { quantity, unit }, stockItem(1, 'X', { baseUnit }), texts)).toEqual({ size: { unit: 'pcs', ...size } });
  });

  it('counts a line without an amount as one, where that is enough', () => {
    const [, second] = draft().lines;
    expect(linkedTo(second, eggs)).toMatchObject({ itemId: 3, quantity: '1', unit: 'pcs' });
    expect(linkedTo({ ...second, quantity: '6' }, eggs)).toMatchObject({ quantity: '6', unit: 'pcs' });
    expect(linkedTo(second, flour)).toMatchObject({ itemId: 1, quantity: '', unit: null });
    expect(linkedTo(draft().lines[0], null)).toMatchObject({ itemId: null, quantity: '2', unit: 'pcs' });
    expect(missingAmount({ quantity: 2, unit: 'pcs' }, eggs)).toBeNull();
  });
});
