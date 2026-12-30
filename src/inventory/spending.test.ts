// "Spending" (CM-129): what InventoryService says was paid made ready for the page, and prices in words. Today is 30 December 2026.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { createTranslate } from '../i18n/messages';
import type { texts as english } from '../i18n/insights/en';
import type { FoodGroup } from './client';
import type { SentSpending } from './insightsClient';
import { loadInsightsTexts } from './insightsTexts';
import { describePriceChange, percentText, unitPriceText } from './priceFormat';
import { lastMonths, readSpending, type PriceChange } from './spending';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) });
});

afterEach(() => {
  vi.useRealTimers();
});

const periods = [{ start: '2026-11-01' }, { start: '2026-12-01' }];
const sent: SentSpending = {
  periods,
  currencies: [
    {
      ...{ currency: 'EUR', total: [0.1, 0.2], receipts: [1, 1] },
      shops: [{ shop: 'Billa', total: [0.1, 0.2], receipts: [1, 1] }, { shop: null, total: [0, 0], receipts: [0, 1] }, { shop: 'dm', total: [0, 0], receipts: [0, 0] }],
      groups: [
        { group: 'fruit', paid: [0.1, 0] },
        { group: 'sweets', paid: [0.1, 0.2] },
        { group: 'fish', paid: [0, 0] },
        { group: 'insects' as FoodGroup, paid: [0, 1] },
      ],
      ...{ unsorted: [0, 0.5], other: [0, -1.6] },
    },
    { currency: 'BGN', total: [0, 5], receipts: [0, 1], shops: [], other: [0, 0] },
  ],
};

describe('what was paid', () => {
  it('adds up each shop and group in cents, the most first, and keeps what is no product at the end', () => {
    const [euro, lev] = readSpending(sent).currencies;
    expect(euro.shops).toEqual([{ name: 'Billa', paid: 0.3 }, { name: null, paid: 0 }]);
    // A group that is new to this client is not sorted, and one without anything is not there.
    expect(euro.groups).toEqual([{ name: 'sweets', paid: 0.3 }, { name: 'fruit', paid: 0.1 }, { name: 'unsorted', paid: 1.5 }, { name: 'other', paid: -1.6 }]);
    expect(lev).toEqual({ currency: 'BGN', paid: [0, 5], receipts: [0, 1], shops: [], groups: null });
  });

  it('compares this month with the last one of the same currency, where there was one', () => {
    const spending = readSpending(sent);
    expect(lastMonths(spending, 'EUR')).toEqual({ now: { paid: 0.2, receipts: 1 }, before: { paid: 0.1, receipts: 1 } });
    expect(lastMonths(spending, 'USD')).toEqual({ now: { paid: 0, receipts: 0 }, before: { paid: 0, receipts: 0 } });
    expect(lastMonths(readSpending({ periods: periods.slice(1), currencies: [{ currency: 'EUR', total: [4], receipts: [2] }] }), 'EUR')).toEqual({ now: { paid: 4, receipts: 2 }, before: null });
  });

  it('is nothing for an empty answer', () => {
    expect(readSpending({})).toEqual({ starts: [], currencies: [], dearer: [], cheaper: [], products: [] });
  });
});

describe.each(languages)('a price in %s', (language) => {
  const plain = (text: string) => text.replace(/\s/g, ' ');
  const expected = {
    en: {
      ...{ kilo: '13.96 EUR/kg', screw: '0.0125 EUR/pcs', percent: ['+16.7%', '-3%'] },
      changes: [
        'Butter 3.49 EUR/pcs, was 2.99 at Billa in November',
        'Butter 3.49 EUR/pcs, was 2.99 in December 2025',
        'Butter 3.49 EUR/pcs, was 3.486 at Billa on Dec 2, 2026',
        'Butter 3.49 EUR/pcs, was 2.99 on Dec 2, 2026',
      ],
    },
    bg: {
      ...{ kilo: '13,96 EUR/кг', screw: '0,0125 EUR/бр.', percent: ['+16,7%', '-3%'] },
      changes: [
        'Butter 3,49 EUR/бр., преди 2,99 (Billa, ноември)',
        'Butter 3,49 EUR/бр., преди 2,99 (декември 2025 г.)',
        'Butter 3,49 EUR/бр., преди 3,486 (Billa, на 2.12.2026 г.)',
        'Butter 3,49 EUR/бр., преди 2,99 (на 2.12.2026 г.)',
      ],
    },
    es: {
      ...{ kilo: '13,96 EUR/kg', screw: '0,0125 EUR/ud.', percent: ['+16,7 %', '-3 %'] },
      changes: [
        'Butter 3,49 EUR/ud., antes 2,99 en Billa (noviembre)',
        'Butter 3,49 EUR/ud., antes 2,99 en diciembre de 2025',
        'Butter 3,49 EUR/ud., antes 3,486 en Billa (el 2 dic 2026)',
        'Butter 3,49 EUR/ud., antes 2,99 el 2 dic 2026',
      ],
    },
  }[language];

  it('says as many decimals as it needs', async () => {
    const texts = await loadLanguage(language);
    expect(plain(unitPriceText(13.96, 'EUR', 'kg', texts))).toBe(expected.kilo);
    expect(plain(unitPriceText(0.0125, 'EUR', 'pcs', texts))).toBe(expected.screw);
    expect([16.7, -3].map((x) => plain(percentText(x, texts)))).toEqual(expected.percent);
  });

  it('says what something cost before, where and when', async () => {
    const texts = await loadLanguage(language);
    const t = createTranslate<typeof english>(language, await loadInsightsTexts(language), texts.formatNumber);
    const paid = (day: string, unitPrice: number, shop: string | null) => ({ receiptId: 1, day, shop, unitPrice });
    const change = (before: PriceChange['before']): PriceChange => ({
      ...{ key: '1', name: 'Butter', currency: 'EUR', unit: 'pcs', percent: 16.7 },
      ...{ now: paid('2026-12-28', 3.49, 'dm'), before },
    });
    const befores = [paid('2026-11-05', 2.99, 'Billa'), paid('2025-12-05', 2.99, null), paid('2026-12-02', 3.486, 'Billa'), paid('2026-12-02', 2.99, null)];
    expect(befores.map((before) => plain(describePriceChange(change(before), texts, t)))).toEqual(expected.changes);
  });
});
