// Every language has every text of every feature, with the same placeholders (CM-076). Missing keys are type errors
// too (`Translation`), as are missing parameters of `t`.
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { texts as english } from './core/en';
import { languages, type Language } from './languages';
import { loadLanguage } from './load';
import type { Plural, Translation } from './messages';

type Catalogue = Readonly<Record<string, string | Plural>>;

const files = import.meta.glob<Catalogue>('./*/*.ts', { eager: true, import: 'texts' });
const catalogue = (feature: string, language: Language): Catalogue => files[`./${feature}/${language}.ts`];
const features = ['business', 'core', 'day', 'household', 'insights', 'inventory', 'money', 'recognition', 'scan', 'shared', 'stock', 'stores'];
/** Those with the texts of more than one part of an app. */
const general = ['core', 'shared'];

const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const forms = (message: string | Plural): string[] => (typeof message === 'string' ? [message] : Object.values(message));

it('has one file per feature and language, and nothing else', () => {
  expect(Object.keys(files).sort()).toEqual(features.flatMap((feature) => languages.map((x) => `./${feature}/${x}.ts`)).sort());
});

describe.each(features)('%s', (feature) => {
  const source = catalogue(feature, 'en');

  it.each(languages)('is complete in %s, with the placeholders of the English text', (language) => {
    const texts = catalogue(feature, language);
    expect(Object.keys(texts)).toEqual(Object.keys(source));
    for (const [key, message] of Object.entries(texts)) {
      const english = source[key];
      expect(typeof message, key).toBe(typeof english);
      const expected = placeholders(typeof english === 'string' ? english : english.other);
      for (const text of forms(message)) {
        expect(text.trim(), key).toBe(text);
        expect(text, key).not.toBe('');
        expect(placeholders(text), `${key}: ${text}`).toEqual(expected);
        expect(text.replace(/\{\w+\}/g, ''), `${key}: a broken placeholder`).not.toMatch(/[{}]/);
      }
    }
  });

  it('is written in Cyrillic in Bulgarian', () => {
    for (const [key, message] of Object.entries(catalogue(feature, 'bg'))) {
      for (const text of forms(message)) {
        expect(text, key).toMatch(/\p{Script=Cyrillic}/u);
      }
    }
  });

  if (!general.includes(feature)) {
    it('names its keys after the feature, so that no two catalogues share one', () => {
      expect(Object.keys(source).filter((key) => !key.startsWith(`${feature}.`))).toEqual([]);
    });
  }
});

it('has each text of core and shared once', () => {
  const keys = general.flatMap((feature) => Object.keys(catalogue(feature, 'en')));
  expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
});

it('has the plural forms a small count needs in each language', () => {
  for (const language of languages) {
    const rules = new Intl.PluralRules(language);
    const needed = new Set(Array.from({ length: 200 }, (_, count) => rules.select(count)));
    for (const feature of features) {
      for (const [key, message] of Object.entries(catalogue(feature, language))) {
        if (typeof message !== 'string') {
          expect(Object.keys(message), `${language} ${key}`).toEqual(expect.arrayContaining([...needed]));
        }
      }
    }
  }
});

describe('t', () => {
  it('fills placeholders, once, and picks the plural form', async () => {
    const { t } = await loadLanguage('es');
    expect(t('edit.nameTaken', { name: '{count} $& leche' })).toBe('«{count} $& leche» ya está en la lista.');
    expect(t('list.doneCount', { count: 0 })).toBe('Tachados (0)');
    expect(t('list.doneCount', { count: 1 })).toBe('Tachado (1)');
    expect(t('list.doneCount', { count: 12500 })).toBe('Tachados (12.500)');
    // Spanish has the category "many" for whole millions; without a form of its own it takes `other`.
    expect(t('list.doneCount', { count: 1_000_000 })).toBe('Tachados (1.000.000)');
  });

  it('ends a sentence with one full stop when its last word is an abbreviation', async () => {
    const { t } = await loadLanguage('bg');
    expect(t('inventory.deduction.short', { available: '1 бр.', required: '2 бр.' })).toBe('Не стига: има 1 бр., а трябва 2 бр.');
    expect(t('inventory.deduction.short', { available: '1 л', required: '2 л' })).toBe('Не стига: има 1 л, а трябва 2 л.');
  });

  it('does not compile with an unknown key or without its parameters', async () => {
    const { t } = await loadLanguage('en');
    const wrong = () => [
      // @ts-expect-error no such text
      t('list.nothing'),
      // @ts-expect-error {name} is missing
      t('list.edit'),
      // @ts-expect-error {name} is misspelt
      t('list.edit', { nmae: 'milk' }),
      // @ts-expect-error a plural needs its count
      t('list.doneCount', {}),
      // @ts-expect-error count is a number
      t('list.doneCount', { count: '2' }),
    ];
    expect(wrong).toBeTypeOf('function');
  });

  it('types a translation so that a missing text or plural does not compile', () => {
    type Core = Translation<typeof english>;
    expectTypeOf<Omit<Core, 'list.empty'>>().not.toExtend<Core>();
    expectTypeOf<Omit<Core, 'list.doneCount'> & { 'list.doneCount': string }>().not.toExtend<Core>();
  });
});

it.each([
  ['en', 'December 2026', 'USD 1,234.50', 'USD 0.0312'],
  ['bg', 'декември 2026 г.', '1234,50 USD', '0,0312 USD'],
  ['es', 'diciembre de 2026', '1234,50 USD', '0,0312 USD'],
] as const)('writes months and money the way %s does', async (language, month, amount, small) => {
  const { formatMonth, formatMoney } = await loadLanguage(language);
  const plain = (text: string) => text.replace(/\s/g, ' ');
  expect(plain(formatMonth('2026-12'))).toBe(month);
  expect(formatMonth('soon')).toBe('soon');
  expect(plain(formatMoney(1234.5, 'USD'))).toBe(amount);
  expect(plain(formatMoney(0.0312, 'USD'))).toBe(small);
  expect(formatMoney(2, '')).toMatch(/^2[.,]00$/);
});
