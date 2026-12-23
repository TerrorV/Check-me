import { describe, expect, it } from 'vitest';
import { loadLanguage } from '../i18n/load';
import { formatChange, formatQuantity, formatWhen, movementNote, proposalTitle } from './stockFormat';

describe('amounts', () => {
  it('are in the language\'s numbers and unit words; an unknown unit stays as it is', async () => {
    const [en, bg, es] = await Promise.all([loadLanguage('en'), loadLanguage('bg'), loadLanguage('es')]);
    expect([en, bg, es].map((texts) => formatQuantity(1.5, 'kg', texts))).toEqual(['1.5 kg', '1,5 кг', '1,5 kg']);
    expect([en, bg, es].map((texts) => formatQuantity(1, 'pcs', texts))).toEqual(['1 pcs', '1 бр.', '1 ud.']);
    expect([en, bg, es].map((texts) => formatChange(-2, 'pcs', texts))).toEqual(['−2 pcs', '−2 бр.', '−2 uds.']);
    expect(formatQuantity(3, 'box', bg)).toBe('3 box');
    expect(formatChange(3, null, bg)).toBe('+3');
  });
});

describe('dates', () => {
  it('follow the language', async () => {
    const when = new Date(2026, 11, 14, 18, 5).toISOString();
    const words = await Promise.all((['en', 'bg', 'es'] as const).map(async (x) => formatWhen(when, await loadLanguage(x))));
    // Which kind of space stands before "PM" differs between ICU versions.
    expect(words.map((x) => x.replace(/\s/g, ' '))).toEqual(['Dec 14, 2026, 6:05 PM', '14.12.2026 г., 18:05', '14 dic 2026, 18:05']);
  });

  it('stay as they are when they do not parse', async () => {
    expect(formatWhen('yesterday', await loadLanguage('bg'))).toBe('yesterday');
  });
});

describe('the note InventoryService writes on a recipe\'s deduction', () => {
  it('is worded in the language, as the title and in the history', async () => {
    const bg = await loadLanguage('bg');
    const es = await loadLanguage('es');
    expect(proposalTitle({ kind: 'recipe', note: 'Палачинки for 6 servings' }, bg)).toBe('Палачинки за 6 порции');
    expect(proposalTitle({ kind: 'recipe', note: 'Soup for 2 for 1 serving' }, es)).toBe('Soup for 2 para 1 ración');
    expect(movementNote({ note: 'Палачинки for 6 servings', sourceRef: 'consumption:3' }, bg)).toBe('Палачинки за 6 порции');
  });

  it('is left alone when a person may have written it', async () => {
    const bg = await loadLanguage('bg');
    expect(proposalTitle({ kind: 'manual', note: 'Cake for 6 servings' }, bg)).toBe('Cake for 6 servings');
    expect(proposalTitle({ kind: 'recipe', note: 'Dinner' }, bg)).toBe('Dinner');
    expect(movementNote({ note: 'Cake for 6 servings', sourceRef: null }, bg)).toBe('Cake for 6 servings');
    expect(movementNote({ note: null, sourceRef: 'consumption:3' }, bg)).toBeNull();
  });
});
