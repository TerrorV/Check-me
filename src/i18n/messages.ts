// Catalogue types and the lookup. English is the source: its keys and `{placeholders}` type `t`, and the other
// languages must have the same (checked by `Translation` and by catalogues.test.ts).
// scripts/check-brand.mjs reads the catalogues with plain Node, so they import types only.
import type { Localization } from '@mui/material/locale';
import type { texts as core } from './core/en';
import type { texts as inventory } from './inventory/en';
import type { Language } from './languages';
import type { texts as recognition } from './recognition/en';
import type { texts as scan } from './scan/en';
import type { texts as shared } from './shared/en';
import type { texts as stores } from './stores/en';

/** A text that depends on `count`, by the plural categories of Intl.PluralRules; a category left out uses `other`. */
export interface Plural {
  readonly zero?: string;
  readonly one: string;
  readonly two?: string;
  readonly few?: string;
  readonly many?: string;
  readonly other: string;
}

/** What a catalogue in another language must have to match the English one. */
export type Translation<English> = { readonly [Key in keyof English]: English[Key] extends string ? string : Plural };

/** What both apps have. */
export type SharedMessages = typeof shared;

export type Messages = SharedMessages & typeof core & typeof scan & typeof recognition & typeof inventory & typeof stores;

/** What a language's chunk holds (language-<code>.ts). */
export interface LanguagePack {
  readonly messages: Translation<Messages>;
  /** MUI's own texts. */
  readonly mui: Localization;
}

type Placeholders<Text> = Text extends `${string}{${infer Name}}${infer Rest}` ? Name | Placeholders<Rest> : never;

type Params<Names extends string> = { readonly [Name in Names]: Name extends 'count' ? number : string | number };

type Args<Text> = Text extends string
  ? [Placeholders<Text>] extends [never]
    ? []
    : [params: Params<Placeholders<Text>>]
  : [params: Params<'count' | Placeholders<Text[keyof Text]>>];

/** The text for a key of one catalogue; numbers in `params` are written the way the language does. */
export type TranslateFrom<Catalogue> = <Key extends keyof Catalogue>(key: Key, ...args: Args<Catalogue[Key]>) => string;

export type Translate = TranslateFrom<Messages>;

/** Everything a component needs to word something in the active language. */
export interface Texts {
  readonly language: Language;
  readonly t: Translate;
  readonly formatNumber: (value: number) => string;
  /** "." or ",". */
  readonly decimalSign: string;
  /** Day and time, such as "14.12.2026 г., 8:00", in the device's time zone. */
  readonly formatDateTime: (date: Date) => string;
  /** Day only, such as "14.12.2026 г.", in the device's time zone. */
  readonly formatDate: (date: Date) => string;
  /** "December 2026", from "2026-12"; the text itself when it is no month. */
  readonly formatMonth: (month: string) => string;
  /** "USD 0.31", "0,31 USD"; a small amount keeps up to 4 decimals. */
  readonly formatMoney: (value: number, currency: string) => string;
  /** "Dairy, Bakery and Drinks". */
  readonly formatList: (words: readonly string[]) => string;
  /** "ml or l". */
  readonly formatChoice: (words: readonly string[]) => string;
  readonly mui: Localization;
}

/** `t` for a catalogue. Those that load with a page of their own (insights/) use it too. */
export function createTranslate<Catalogue>(
  language: Language,
  messages: Translation<Catalogue>,
  formatNumber: (value: number) => string,
): TranslateFrom<Catalogue> {
  const pluralRules = new Intl.PluralRules(language);
  const translate = (key: keyof Catalogue, params: Readonly<Record<string, string | number>> = {}): string => {
    // Absent when the text belongs to a feature this build leaves out.
    const message = messages[key] as string | Plural | undefined;
    if (message === undefined) {
      return String(key);
    }
    const text = typeof message === 'string' ? message : (message[pluralRules.select(Number(params.count))] ?? message.other);
    return text.replace(/\{(\w+)\}(\.?)/g, (place, name: string, stop: string) => {
      const value = params[name];
      if (value === undefined) {
        return place;
      }
      const shown = typeof value === 'number' ? formatNumber(value) : value;
      // A sentence that ends with an abbreviation ("2 uds.", "2 бр.") has one full stop.
      return shown.endsWith('.') ? shown : shown + stop;
    });
  };
  return translate as TranslateFrom<Catalogue>;
}

export function createTexts(language: Language, { messages, mui }: LanguagePack): Texts {
  const numberFormat = new Intl.NumberFormat(language, { maximumFractionDigits: 3 });
  const dateTimeFormat = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: 'medium' });
  const monthFormat = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const listFormat = new Intl.ListFormat(language, { type: 'conjunction' });
  const choiceFormat = new Intl.ListFormat(language, { type: 'disjunction' });
  const formatNumber = (value: number): string => numberFormat.format(value);

  const formatMonth = (month: string): string => {
    const date = new Date(`${month}-01T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? month : monthFormat.format(date);
  };
  const formatMoney = (value: number, currency: string): string => {
    const digits = { minimumFractionDigits: 2, maximumFractionDigits: 4 };
    return /^[A-Za-z]{3}$/.test(currency)
      ? new Intl.NumberFormat(language, { style: 'currency', currency, currencyDisplay: 'code', ...digits }).format(value)
      : `${new Intl.NumberFormat(language, digits).format(value)} ${currency}`.trim();
  };

  return {
    language,
    t: createTranslate<Messages>(language, messages, formatNumber),
    formatNumber,
    decimalSign: numberFormat.formatToParts(1.5).find((part) => part.type === 'decimal')?.value ?? '.',
    formatDateTime: (date) => dateTimeFormat.format(date),
    formatDate: (date) => dateFormat.format(date),
    formatMonth,
    formatMoney,
    formatList: (words) => listFormat.format(words),
    formatChoice: (words) => choiceFormat.format(words),
    mui,
  };
}
