import { describe, expect, it } from 'vitest';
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
  });
});

describe('formatAmount', () => {
  it('shows the quantity and unit, a bare number, or nothing', () => {
    expect(formatAmount({ quantity: 2, unit: 'kg' })).toBe('2 kg');
    expect(formatAmount({ quantity: 0.25, unit: 'l' })).toBe('0.25 l');
    expect(formatAmount({ quantity: 3 })).toBe('3');
    expect(formatAmount({})).toBeNull();
  });

  it('gives the quantity back for editing', () => {
    expect(quantityText({ quantity: 1.5 })).toBe('1.5');
    expect(quantityText({})).toBe('');
  });
});
