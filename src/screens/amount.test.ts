import { describe, expect, it } from 'vitest';
import { loadLanguage } from '../i18n/load';
import type { Amount } from '../store/types';
import { formatAmount, parseAmount, quantityText } from './amount';

describe('parseAmount', () => {
  it('reads a quantity with a unit, a bare number, and nothing', () => {
    expect(parseAmount(' 2 ', 'kg')).toEqual({ ok: true, amount: { quantity: 2, unit: 'kg' } });
    expect(parseAmount('3', null)).toEqual({ ok: true, amount: { quantity: 3 } });
    expect(parseAmount('', 'kg')).toEqual({ ok: true, amount: null });
  });

  it('takes a dot or a comma as the decimal mark, up to 3 places', () => {
    expect(parseAmount('1.5', 'l')).toEqual({ ok: true, amount: { quantity: 1.5, unit: 'l' } });
    expect(parseAmount('0,125', 'kg')).toEqual({ ok: true, amount: { quantity: 0.125, unit: 'kg' } });
  });

  it('refuses what the API would refuse', () => {
    for (const text of ['0', '0.000', '-1', '1.2345', 'abc', '1e3', '1.', '.5']) {
      expect(parseAmount(text, 'pcs').ok, text).toBe(false);
    }
    expect(parseAmount('0', 'pcs')).toEqual({ ok: false, error: 'amount.tooSmall' });
    expect(parseAmount('1.2345', 'pcs')).toEqual({ ok: false, error: 'amount.decimals' });
  });
});

describe('formatAmount', () => {
  it('shows the quantity and unit, a bare number, or nothing', async () => {
    const texts = await loadLanguage('en');
    expect(formatAmount({ quantity: 2, unit: 'kg' }, texts)).toBe('2 kg');
    expect(formatAmount({ quantity: 0.25, unit: 'l' }, texts)).toBe('0.25 l');
    expect(formatAmount({ quantity: 3 }, texts)).toBe('3');
    expect(formatAmount({}, texts)).toBeNull();
  });

  it.each([
    ['bg', ['1 бр.', '2 бр.', '1,5 кг', '250 г', '0,125 л', '5 мл']],
    ['es', ['1 ud.', '2 uds.', '1,5 kg', '250 g', '0,125 l', '5 ml']],
  ] as const)('writes numbers and units the way %s does', async (language, expected) => {
    const texts = await loadLanguage(language);
    const amounts: Amount[] = [
      { quantity: 1, unit: 'pcs' },
      { quantity: 2, unit: 'pcs' },
      { quantity: 1.5, unit: 'kg' },
      { quantity: 250, unit: 'g' },
      { quantity: 0.125, unit: 'l' },
      { quantity: 5, unit: 'ml' },
    ];
    expect(amounts.map((amount) => formatAmount(amount, texts))).toEqual(expected);
  });
});

describe('quantityText', () => {
  it.each([
    ['en', '1234.5'],
    ['bg', '1234,5'],
    ['es', '1234,5'],
  ] as const)('gives the quantity back for editing in %s, and it reads back as the same number', async (language, expected) => {
    const texts = await loadLanguage(language);
    expect(quantityText({}, texts)).toBe('');
    const text = quantityText({ quantity: 1234.5 }, texts);
    expect(text).toBe(expected);
    expect(parseAmount(text, null)).toEqual({ ok: true, amount: { quantity: 1234.5 } });
  });
});
